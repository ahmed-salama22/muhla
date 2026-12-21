import { afterEach, describe, expect, it, vi } from "vitest";
import { guard } from "@/lib/api-route";
import { hitLimit, limitFor, limitMessage, windowStart, WINDOW_MS } from "@/lib/rate-limit";
import type { AnyDb } from "@/lib/seed/run";

// A fake Postgres counter: execute() returns the running count for the (key, window) it was called with.
function fakeDb() {
  let n = 0;
  return { execute: vi.fn(async () => [{ count: ++n }]) } as unknown as AnyDb;
}

afterEach(() => vi.unstubAllEnvs());

describe("rate limit", () => {
  it("allows up to the limit and then blocks with minutes left in the window", async () => {
    const db = fakeDb();
    const now = Date.UTC(2026, 11, 20, 10, 45);
    for (let i = 0; i < 3; i++)
      expect(await hitLimit("upload", "1.2.3.4", { db, now, limit: 3 })).toEqual({ ok: true });
    expect(await hitLimit("upload", "1.2.3.4", { db, now, limit: 3 })).toEqual({
      ok: false,
      retryAfterMin: 15,
    });
  });

  it("starts a new window on the hour", () => {
    const t = Date.UTC(2026, 11, 20, 10, 45);
    expect(windowStart(t).toISOString()).toBe("2026-12-20T10:00:00.000Z");
    expect(windowStart(t + WINDOW_MS).toISOString()).toBe("2026-12-20T11:00:00.000Z");
  });

  it("reads the limits from env, with defaults", () => {
    expect(limitFor("upload")).toBe(10);
    vi.stubEnv("RATE_LIMIT_UPLOADS_PER_HOUR", "2");
    vi.stubEnv("RATE_LIMIT_ASKS_PER_HOUR", "nope");
    expect(limitFor("upload")).toBe(2);
    expect(limitFor("ask")).toBe(30);
  });

  it("does not block users when the counter itself fails", async () => {
    const db = { execute: vi.fn().mockRejectedValue(new Error("db down")) } as unknown as AnyDb;
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await hitLimit("ask", "x", { db })).toEqual({ ok: true });
  });

  it("words the friendly message", () => {
    expect(limitMessage("uploads", 1)).toBe(
      "You've reached the hourly limit for uploads. Try again in 1 minute.",
    );
    expect(limitMessage("renewal briefs", 12)).toContain("12 minutes");
  });
});

describe("error envelope guard", () => {
  it("turns a thrown error into {error:{code:'internal'}} with status 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await guard(async () => {
      throw new Error("boom");
    })();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: { code: "internal", message: "Something went wrong. Try again." },
    });
  });

  it("passes a normal response through", async () => {
    const res = await guard(async () => new Response("ok"))();
    expect(await res.text()).toBe("ok");
  });
});
