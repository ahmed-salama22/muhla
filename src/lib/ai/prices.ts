// Anthropic API prices in USD per million tokens, first-party API, global routing (05 §0).
// Source: https://platform.claude.com/docs/en/about-claude/pricing — verified 2026-12-20.
// Update by hand from that page; never guess. A model not listed here gets cost null in llm_calls.

export interface Price {
  input: number;
  /** 5-minute cache write (the default TTL). */
  cacheWrite: number;
  cacheRead: number;
  output: number;
}

interface ModelPrice extends Price {
  verified: string;
  /** Higher prices for prompts over `overTokens` input tokens (cache reads and writes included). */
  long?: Price & { overTokens: number };
}

export const PRICES: Record<string, ModelPrice> = {
  // MODEL_SMART: OCR, extract, answers, plans
  "claude-sonnet-5-5": {
    input: 2,
    cacheWrite: 2.5,
    cacheRead: 0.1,
    output: 10,
    verified: "2026-12-20",
  },
  // MODEL_FAST: classify, search understanding
  "claude-haiku-5-5": {
    input: 0.1,
    cacheWrite: 0.125,
    cacheRead: 0.01,
    output: 0.5,
    verified: "2026-12-20",
    long: { overTokens: 100_000, input: 0.5, cacheWrite: 0.625, cacheRead: 0.05, output: 2.5 },
  },
};

export interface TokenUsage {
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
}

/** Cost of one call in USD, or null when the model has no verified price. */
export function costUsd(model: string, u: TokenUsage): number | null {
  const p = PRICES[model];
  if (!p) return null;
  const prompt = u.input + u.cacheWrite + u.cacheRead;
  const r: Price = p.long && prompt > p.long.overTokens ? p.long : p;
  const usd = (u.input * r.input + u.cacheWrite * r.cacheWrite + u.cacheRead * r.cacheRead + u.output * r.output) / 1e6;
  return Math.round(usd * 1e5) / 1e5;
}
