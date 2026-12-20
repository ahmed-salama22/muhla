import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  AiOutputError,
  AiUnavailable,
  BudgetExceeded,
  callStructured,
  modelFor,
  modelSettings,
  resetGatewayDeps,
  setGatewayDeps,
  spentToday,
} from "@/lib/ai/gateway";
import { costUsd, PRICES } from "@/lib/ai/prices";
import { toToolSchema } from "@/lib/ai/tool-schema";
import { schema } from "@/lib/db/client";
import type { AnyDb } from "@/lib/seed/run";
import { fakeSend, toolMessage } from "./helpers/ai";

// T6 gateway (05 §0), against a fake transport and PGlite: no real API calls.
const Out = z.object({ label: z.enum(["a", "b"]), score: z.number().min(0).max(1) });
const opts = (orgId: string) => ({
  orgId,
  promptVersion: "test@1",
  system: "Label it.",
  messages: [{ role: "user" as const, content: "text" }],
  schema: Out,
  toolName: "label",
  toolDescription: "Label the text.",
  maxTokens: 256,
});

describe("models, settings and prices (pure)", () => {
  it("picks the model per step from env defaults", () => {
    expect(modelFor("classify")).toBe(process.env.MODEL_FAST || "claude-haiku-5-5");
    expect(modelFor("read.ocr")).toBe(process.env.MODEL_SMART || "claude-sonnet-5-5");
  });
  it("Sonnet 5.5 rejects a forced tool: auto + strict, thinking off between tools; Haiku 5.5: forced tool, thinking off", () => {
    expect(modelSettings("claude-sonnet-5-5")).toEqual({
      strict: true,
      tool_choice: { type: "auto", disable_parallel_tool_use: true },
      thinking: { type: "between_tools" },
    });
    expect(modelSettings("claude-haiku-5-5")).toEqual({ strict: false, tool_choice: undefined, thinking: { type: "disabled" } });
    expect(modelSettings("claude-opus-5-5").thinking).toBeUndefined();
  });
  it("prices are filled and dated; cost covers cache tiers and Haiku's long-prompt tier", () => {
    for (const p of Object.values(PRICES)) expect(p.verified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(costUsd("claude-sonnet-5-5", { input: 1_000_000, cacheWrite: 0, cacheRead: 0, output: 100_000 })).toBe(3);
    expect(costUsd("claude-sonnet-5-5", { input: 0, cacheWrite: 1_000_000, cacheRead: 1_000_000, output: 0 })).toBe(2.6);
    expect(costUsd("claude-haiku-5-5", { input: 50_000, cacheWrite: 0, cacheRead: 0, output: 1000 })).toBe(0.0055);
    expect(costUsd("claude-haiku-5-5", { input: 200_000, cacheWrite: 0, cacheRead: 0, output: 0 })).toBe(0.1);
    expect(costUsd("some-unknown-model", { input: 1, cacheWrite: 0, cacheRead: 0, output: 1 })).toBeNull();
  });
  it("tool schemas are strict-ready: no numeric limits, no extra properties", () => {
    const s = toToolSchema(Out) as unknown as { properties: { score: Record<string, unknown> }; additionalProperties: boolean; required: string[] };
    expect(s.additionalProperties).toBe(false);
    expect(s.required).toEqual(["label", "score"]);
    expect(s.properties.score).toEqual({ type: "number" });
  });
});

describe("callStructured", () => {
  const pg = new PGlite({ extensions: { pgcrypto } });
  const db = drizzle(pg) as unknown as AnyDb;
  const orgId = crypto.randomUUID();
  const calls = () => db.select().from(schema.llmCalls).orderBy(schema.llmCalls.createdAt);

  beforeAll(async () => {
    await migrate(drizzle(pg), { migrationsFolder: "drizzle" });
    await db.insert(schema.orgs).values({ id: orgId, name: "Test", slug: "test" });
  }, 60_000);
  beforeEach(async () => {
    await db.delete(schema.llmCalls);
    delete process.env.DAILY_AI_BUDGET_USD;
  });
  afterEach(() => resetGatewayDeps());
  afterAll(async () => pg.close());

  it("sends one tool, returns parsed output and logs one llm_calls row with tokens and cost", async () => {
    const fake = fakeSend(() => toolMessage("label", { label: "a", score: 0.9 }, { input: 1000, output: 100 }));
    setGatewayDeps({ send: fake.send, db: () => db });
    await expect(callStructured("read.ocr", opts(orgId))).resolves.toEqual({ label: "a", score: 0.9 });
    const req = fake.calls[0]!;
    expect(req.model).toBe("claude-sonnet-5-5");
    expect(req.max_tokens).toBe(256);
    expect(req.tools).toHaveLength(1);
    expect(req.tools![0]).toMatchObject({ name: "label", strict: true });
    expect(req.system).toContain("Answer only by calling the tool label");
    const [row] = await calls();
    expect(row).toMatchObject({ orgId, step: "read.ocr", model: "claude-sonnet-5-5", promptVersion: "test@1", inputTokens: 1000, outputTokens: 100, ok: true, error: null });
    expect(Number(row!.costUsd)).toBeCloseTo(0.003, 5); // 1000 × $2/M + 100 × $10/M
  });

  it("Haiku steps force the tool", async () => {
    const fake = fakeSend(() => toolMessage("label", { label: "b", score: 0.1 }, {}, "claude-haiku-5-5"));
    setGatewayDeps({ send: fake.send, db: () => db });
    await callStructured("classify", opts(orgId));
    expect(fake.calls[0]!.tool_choice).toEqual({ type: "tool", name: "label" });
    expect(fake.calls[0]!.thinking).toEqual({ type: "disabled" });
  });

  it("invalid output → one retry with the zod error as a tool_result → success; two rows logged", async () => {
    const fake = fakeSend((_p, n) => toolMessage("label", n === 1 ? { label: "c", score: 2 } : { label: "b", score: 0.5 }));
    setGatewayDeps({ send: fake.send, db: () => db });
    await expect(callStructured("read.ocr", opts(orgId))).resolves.toEqual({ label: "b", score: 0.5 });
    expect(fake.calls).toHaveLength(2);
    const retry = fake.calls[1]!.messages;
    expect(retry).toHaveLength(3);
    expect(retry[1]!.role).toBe("assistant");
    const result = (retry[2]!.content as { type: string; is_error: boolean; content: string }[])[0]!;
    expect(result).toMatchObject({ type: "tool_result", is_error: true });
    expect(result.content).toContain("failed validation");
    expect((await calls()).map((r) => r.ok)).toEqual([false, true]);
  });

  it("invalid twice → AiOutputError", async () => {
    const fake = fakeSend(() => toolMessage("label", { nope: true }));
    setGatewayDeps({ send: fake.send, db: () => db });
    await expect(callStructured("read.ocr", opts(orgId))).rejects.toBeInstanceOf(AiOutputError);
    expect(fake.calls).toHaveLength(2);
    expect(await calls()).toHaveLength(2);
  });

  it("a cut-off answer (max_tokens) is not retried", async () => {
    const msg = { ...toolMessage("label", { label: "a" }), stop_reason: "max_tokens" as const };
    const fake = fakeSend(() => msg);
    setGatewayDeps({ send: fake.send, db: () => db });
    await expect(callStructured("read.ocr", opts(orgId))).rejects.toThrow(/max_tokens/);
    expect(fake.calls).toHaveLength(1);
  });

  it("a transport failure (after the SDK's own retries) → AiUnavailable, logged as not ok", async () => {
    const fake = fakeSend(() => new Error("overloaded"));
    setGatewayDeps({ send: fake.send, db: () => db });
    await expect(callStructured("read.ocr", opts(orgId))).rejects.toBeInstanceOf(AiUnavailable);
    const [row] = await calls();
    expect(row).toMatchObject({ ok: false, error: "overloaded", costUsd: null });
  });

  it("stops before calling when today's spend reaches DAILY_AI_BUDGET_USD", async () => {
    await db.insert(schema.llmCalls).values({ orgId, step: "extract", model: "claude-sonnet-5-5", promptVersion: "x", ok: true, costUsd: "0.50000" });
    process.env.DAILY_AI_BUDGET_USD = "0.5";
    const fake = fakeSend(() => toolMessage("label", { label: "a", score: 1 }));
    setGatewayDeps({ send: fake.send, db: () => db });
    expect(await spentToday(db)).toBe(0.5);
    await expect(callStructured("read.ocr", opts(orgId))).rejects.toBeInstanceOf(BudgetExceeded);
    expect(fake.calls).toHaveLength(0);
  });
});
