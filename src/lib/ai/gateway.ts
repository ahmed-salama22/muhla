// The LLM gateway (05 §0): the only module that imports @anthropic-ai/sdk. Every model call goes through
// callStructured: model per step, tool-shaped structured output checked with zod (one retry with the zod
// error), SDK retries on 429/5xx/overloaded, a daily budget, and one llm_calls row per call.
import { mkdirSync, writeFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { gte, sql } from "drizzle-orm";
import type { ZodType } from "zod";
import { getDb, schema } from "@/lib/db/client";
import type { AnyDb } from "@/lib/seed/run";
import { costUsd } from "./prices";
import { toToolSchema } from "./tool-schema";

export type Step =
  | "read.ocr"
  | "classify"
  | "extract"
  | "search.understand"
  | "compare.plan"
  | "report.plan"
  | "ask.contract"
  | "ask.portfolio"
  | "brief"
  | "agent.test";

export type MessageParam = Anthropic.MessageParam;
type CreateParams = Anthropic.MessageCreateParamsNonStreaming;
type Message = Anthropic.Message;

/** The model did not return valid output after one retry. Callers turn this into needs_review / "not found". */
export class AiOutputError extends Error {
  constructor(
    message: string,
    readonly step: Step,
  ) {
    super(message);
    this.name = "AiOutputError";
  }
}

/** Today's AI spend is at or over DAILY_AI_BUDGET_USD. */
export class BudgetExceeded extends Error {
  constructor() {
    super("Mohla's AI is resting for today; everything already read still works.");
    this.name = "BudgetExceeded";
  }
}

/** The API could not be reached or kept failing after retries (or no key is set). */
export class AiUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiUnavailable";
  }
}

const FAST_STEPS = new Set<Step>(["classify", "search.understand"]);

export function modelFor(step: Step): string {
  return FAST_STEPS.has(step)
    ? process.env.MODEL_FAST || "claude-haiku-5-5"
    : process.env.MODEL_SMART || "claude-sonnet-5-5";
}

/**
 * Request settings per model family. Sonnet 5.5, Opus 5.5 and Fable/Mythos 5.1+ reject a forced
 * tool_choice, so they get `auto` + strict tool + an instruction to call the tool. Thinking is off where
 * the model allows it (these steps are transcription and classification, not reasoning).
 */
export function modelSettings(model: string): Pick<CreateParams, "tool_choice" | "thinking"> & { strict: boolean } {
  const noForcedTool = /^claude-(opus-5-5|sonnet-5-5|fable-5-[12]|mythos-5-[12])/.test(model);
  const thinking: CreateParams["thinking"] = /^claude-sonnet-5-5/.test(model)
    ? { type: "between_tools" }
    : /^claude-(opus-5-5|fable|mythos)/.test(model)
      ? undefined
      : { type: "disabled" };
  return {
    strict: noForcedTool,
    tool_choice: noForcedTool ? { type: "auto", disable_parallel_tool_use: true } : undefined,
    thinking,
  };
}

const TIMEOUT_MS: Partial<Record<Step, number>> = { extract: 90_000 };

// ---------- Dependencies (replaced in tests: never call the real API from a unit test) ----------

export type Send = (params: CreateParams, opts: { timeoutMs: number }) => Promise<Message>;

let client: Anthropic | undefined;
const realSend: Send = (params, { timeoutMs }) => {
  if (!process.env.ANTHROPIC_API_KEY) throw new AiUnavailable("ANTHROPIC_API_KEY is not set.");
  client ??= new Anthropic({ maxRetries: 2 });
  return client.messages.create(params, { timeout: timeoutMs });
};

let deps: { send: Send; db: () => AnyDb } = { send: realSend, db: () => getDb() as unknown as AnyDb };

export function setGatewayDeps(next: Partial<typeof deps>): void {
  deps = { ...deps, ...next };
}
export function resetGatewayDeps(): void {
  deps = { send: realSend, db: () => getDb() as unknown as AnyDb };
}

// ---------- Budget and logging ----------

/** Sum of today's llm_calls cost (real clock: the budget protects real money, not demo dates). */
export async function spentToday(db: AnyDb): Promise<number> {
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const [row] = await db
    .select({ usd: sql<string | null>`coalesce(sum(${schema.llmCalls.costUsd}), 0)` })
    .from(schema.llmCalls)
    .where(gte(schema.llmCalls.createdAt, startOfDay));
  return Number(row?.usd ?? 0);
}

async function logCall(
  db: AnyDb,
  row: { orgId: string; step: Step; model: string; promptVersion: string; latencyMs: number; ok: boolean; error?: string; usage?: Anthropic.Usage },
): Promise<void> {
  const u = row.usage;
  const usage = u
    ? { input: u.input_tokens, cacheWrite: u.cache_creation_input_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, output: u.output_tokens }
    : null;
  await db.insert(schema.llmCalls).values({
    orgId: row.orgId,
    step: row.step,
    model: row.model,
    promptVersion: row.promptVersion,
    inputTokens: usage ? usage.input + usage.cacheWrite + usage.cacheRead : null,
    outputTokens: usage?.output ?? null,
    costUsd: usage ? (costUsd(row.model, usage)?.toFixed(5) ?? null) : null,
    latencyMs: row.latencyMs,
    ok: row.ok,
    error: row.error?.slice(0, 500) ?? null,
  });
}

/** AI_RECORD_DIR=<dir>: write each response to <dir>/<step>-<n>.json, to refresh the test fixtures. */
function record(step: Step, params: CreateParams, res: Message): void {
  const dir = process.env.AI_RECORD_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  const name = `${dir}/${step}-${Date.now()}.json`;
  const request = { model: params.model, max_tokens: params.max_tokens, tool: params.tools?.[0] && "name" in params.tools[0] ? params.tools[0].name : null };
  writeFileSync(name, JSON.stringify({ request, response: res }, null, 2));
}

// ---------- callStructured ----------

export interface StructuredOpts<T> {
  orgId: string;
  promptVersion: string;
  system: string;
  messages: MessageParam[];
  schema: ZodType<T>;
  toolName: string;
  toolDescription: string;
  maxTokens: number;
  /** Mark the system prompt for prompt caching (long, stable prompts: extract, ask). */
  cacheSystem?: boolean;
}

function toolInput(res: Message, toolName: string): unknown {
  const block = res.content.find((b) => b.type === "tool_use" && b.name === toolName);
  return block && block.type === "tool_use" ? block.input : undefined;
}

export async function callStructured<T>(step: Step, opts: StructuredOpts<T>): Promise<T> {
  const db = deps.db();
  const budget = Number(process.env.DAILY_AI_BUDGET_USD || 5);
  if ((await spentToday(db)) >= budget) throw new BudgetExceeded();

  const model = modelFor(step);
  const settings = modelSettings(model);
  const tool: Anthropic.Tool = {
    name: opts.toolName,
    description: opts.toolDescription,
    input_schema: toToolSchema(opts.schema),
    ...(settings.strict ? { strict: true } : {}),
  };
  const system = `${opts.system}\n\nAnswer only by calling the tool ${opts.toolName}, once.`;
  let messages = opts.messages;

  for (let attempt = 1; attempt <= 2; attempt++) {
    const params: CreateParams = {
      model,
      max_tokens: opts.maxTokens,
      system: opts.cacheSystem ? [{ type: "text", text: system, cache_control: { type: "ephemeral" } }] : system,
      messages,
      tools: [tool],
      tool_choice: settings.tool_choice ?? { type: "tool", name: opts.toolName },
      ...(settings.thinking ? { thinking: settings.thinking } : {}),
    };
    const started = Date.now();
    let res: Message;
    try {
      res = await deps.send(params, { timeoutMs: TIMEOUT_MS[step] ?? 45_000 });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      await logCall(db, { orgId: opts.orgId, step, model, promptVersion: opts.promptVersion, latencyMs: Date.now() - started, ok: false, error: message });
      if (e instanceof AiUnavailable) throw e;
      if (e instanceof Anthropic.APIError && e.status === 400) throw new AiOutputError(`Request refused: ${message}`, step);
      throw new AiUnavailable(message);
    }
    record(step, params, res);
    const latencyMs = Date.now() - started;
    const input = toolInput(res, opts.toolName);
    const parsed = input === undefined ? null : opts.schema.safeParse(input);
    const problem =
      res.stop_reason === "refusal"
        ? "The model declined this request."
        : res.stop_reason === "max_tokens"
          ? `Output hit max_tokens (${opts.maxTokens}).`
          : !parsed
            ? `No ${opts.toolName} call in the response.`
            : parsed.success
              ? null
              : `Output failed validation: ${parsed.error.message}`;
    await logCall(db, { orgId: opts.orgId, step, model, promptVersion: opts.promptVersion, latencyMs, ok: !problem, error: problem ?? undefined, usage: res.usage });
    if (!problem && parsed?.success) return parsed.data;
    // A refusal or a cut-off answer will not improve by asking again with the same limits.
    if (attempt === 2 || res.stop_reason === "refusal" || res.stop_reason === "max_tokens") throw new AiOutputError(problem!, step);
    const toolUse = res.content.find((b) => b.type === "tool_use");
    messages = toolUse
      ? [
          ...opts.messages,
          { role: "assistant", content: [toolUse] },
          { role: "user", content: [{ type: "tool_result", tool_use_id: toolUse.id, is_error: true, content: `${problem} Call ${opts.toolName} again with corrected input.` }] },
        ]
      : [...opts.messages, { role: "user", content: `${problem} Call the tool ${opts.toolName} with your answer.` }];
  }
  throw new AiOutputError("unreachable", step);
}
