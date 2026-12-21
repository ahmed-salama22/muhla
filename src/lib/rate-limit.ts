// Fixed-window rate limit kept in Postgres (the rate_limits table from db/schema.sql), so it holds across
// Vercel serverless instances. One atomic upsert per request: insert-or-increment, read the new count.
import { sql } from "drizzle-orm";
import { getDb } from "./db/client";
import type { AnyDb } from "./seed/run";

export const WINDOW_MS = 60 * 60 * 1000;

export type Bucket = "upload" | "ask";

const DEFAULTS: Record<Bucket, number> = { upload: 10, ask: 30 };
const ENV: Record<Bucket, string> = {
  upload: "RATE_LIMIT_UPLOADS_PER_HOUR",
  ask: "RATE_LIMIT_ASKS_PER_HOUR",
};

export function limitFor(bucket: Bucket): number {
  const n = Number(process.env[ENV[bucket]]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULTS[bucket];
}

export const windowStart = (now: number): Date => new Date(Math.floor(now / WINDOW_MS) * WINDOW_MS);

/** The caller's address from the proxy headers (Vercel sets x-forwarded-for). */
export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || req.headers.get("x-real-ip") || "local";
}

export type LimitResult = { ok: true } | { ok: false; retryAfterMin: number };

/** Count this request against `bucket:<ip>`; not ok once the hour's limit is passed. Never blocks on a DB error. */
export async function hitLimit(
  bucket: Bucket,
  ip: string,
  opts: { db?: AnyDb; now?: number; limit?: number } = {},
): Promise<LimitResult> {
  const now = opts.now ?? Date.now();
  const limit = opts.limit ?? limitFor(bucket);
  const start = windowStart(now);
  try {
    const db = opts.db ?? (getDb() as unknown as AnyDb);
    const rows = (await db.execute(sql`
      insert into rate_limits (key, window_start, count)
      values (${`${bucket}:${ip}`}, ${start.toISOString()}, 1)
      on conflict (key, window_start) do update set count = rate_limits.count + 1
      returning count`)) as unknown as { count: number }[];
    const count = Number(rows[0]?.count ?? 1);
    if (count <= limit) return { ok: true };
    return {
      ok: false,
      retryAfterMin: Math.max(1, Math.ceil((start.getTime() + WINDOW_MS - now) / 60000)),
    };
  } catch (e) {
    console.error("rate limit check failed (allowing the request)", e);
    return { ok: true };
  }
}

export const limitMessage = (what: string, retryAfterMin: number) =>
  `You've reached the hourly limit for ${what}. Try again in ${retryAfterMin} minute${retryAfterMin === 1 ? "" : "s"}.`;
