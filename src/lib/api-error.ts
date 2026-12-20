import { NextResponse } from "next/server";

// Error envelope used by every endpoint (04-API): {error:{code, message, fields?}}.
export type ErrorCode =
  | "invalid_input"
  | "not_found"
  | "rate_limited"
  | "ai_unavailable"
  | "budget_exceeded"
  | "conflict"
  | "internal";

const STATUS: Record<ErrorCode, number> = {
  invalid_input: 400,
  not_found: 404,
  rate_limited: 429,
  ai_unavailable: 503,
  budget_exceeded: 503,
  conflict: 409,
  internal: 500,
};

export function apiError(code: ErrorCode, message: string, fields?: Record<string, string[]>) {
  return NextResponse.json(
    { error: { code, message, ...(fields ? { fields } : {}) } },
    { status: STATUS[code] },
  );
}
