// Check (05 §4): plain code over what Extract wrote. Clause exists, the quote is really in the clause, the
// confidence is high enough, Arabic and English agree; then the document's status. No AI here.
import { getField, isFieldKey } from "@/lib/fields";
import { normalizeForMatch } from "./arabic";

/** Below this the value needs a person (05 §4 rule 3). */
export const MIN_CONFIDENCE = 0.8;
/** Share of the quote's words found in the clause for an approximate match (rule 2). */
export const MIN_OVERLAP = 0.9;
/** Fields that feed dates: a needs_review value here sends the whole document to review. */
export const DATE_FIELDS = new Set(["end_date", "notice_days", "auto_renew", "renewal_term_months", "break_option_from", "break_option_to"]);

/**
 * Quote-matching copy: NFKC, no diacritics or tatweel, one alef / yaa / taa marbuta, ASCII digits, one kind
 * of quote mark and dash, single spaces, lower-case Latin.
 */
export function normalizeQuote(s: string): string {
  return normalizeForMatch(s)
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[‘’ʼ`´]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

const tokens = (s: string) => s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

export type QuoteMatch = "exact" | "approx" | "none";

export function matchQuote(quote: string, clauseText: string): QuoteMatch {
  const q = normalizeQuote(quote);
  const c = normalizeQuote(clauseText);
  if (!q) return "none";
  if (c.includes(q)) return "exact";
  const qt = tokens(q);
  if (!qt.length) return "none";
  const pool = new Map<string, number>();
  for (const t of tokens(c)) pool.set(t, (pool.get(t) ?? 0) + 1);
  let hit = 0;
  for (const t of qt) {
    const n = pool.get(t) ?? 0;
    if (n > 0) {
      hit++;
      pool.set(t, n - 1);
    }
  }
  return hit / qt.length >= MIN_OVERLAP ? "approx" : "none";
}

export type Trust = "ai_read" | "needs_review" | "conflict" | "not_found";

export interface CheckRow {
  id: string;
  fieldKey: string;
  lang: string | null;
  valueText: string | null;
  valueNum: string | number | null;
  valueDate: string | null;
  valueBool: boolean | null;
  quote: string | null;
  clauseId: string | null;
  confidence: string | number | null;
  /** not_found rows stay not_found; everything else is checked. */
  found: boolean;
  /** A note from Extract (e.g. a Hijri date converted), kept on values that pass. */
  note?: string | null;
}

export interface CheckClause {
  clauseNo: string | null;
  text: string;
}

export interface CheckUpdate {
  id: string;
  trust: Trust;
  trustReason: string | null;
  conflictGroup: string | null;
}

export interface CheckResult {
  updates: CheckUpdate[];
  status: "ready" | "needs_review";
  reason: string | null;
}

const LANG_NAME = { ar: "Arabic", en: "English" } as const;

/** The value as words, for a conflict reason ("90 days", "31 Dec 2026"). */
export function valueWords(r: CheckRow): string {
  const unit = isFieldKey(r.fieldKey) ? getField(r.fieldKey).unit : null;
  if (r.valueNum != null) {
    const n = Number(r.valueNum);
    return unit === "SAR" ? `SAR ${n.toLocaleString("en-US")}` : unit === "%" ? `${n}%` : unit ? `${n} ${unit}` : String(n);
  }
  if (r.valueDate) return r.valueDate;
  if (r.valueBool != null) return r.valueBool ? "yes" : "no";
  return r.valueText ?? "";
}

function sameValue(a: CheckRow, b: CheckRow): boolean {
  if (a.valueNum != null || b.valueNum != null) return a.valueNum != null && b.valueNum != null && Number(a.valueNum) === Number(b.valueNum);
  if (a.valueDate || b.valueDate) return a.valueDate === b.valueDate;
  if (a.valueBool != null || b.valueBool != null) return a.valueBool === b.valueBool;
  // Text in two languages can't be compared word for word; only flag different numbers and dates inside it.
  const nums = (s: string | null) => (normalizeQuote(s ?? "").match(/\d+(?:\.\d+)?/g) ?? []).sort().join(",");
  return nums(a.valueText) === nums(b.valueText);
}

const clauseLabel = (c: CheckClause | undefined) => (c?.clauseNo ? `clause ${c.clauseNo}` : "its clause");

/**
 * Rules 1–5 and 7 of 05 §4 for one document's rows, then its status. Rule 6 (amendments) needs the family
 * and runs in the pipeline. `newGroup` makes conflict group ids (injectable for tests).
 */
export function checkRows(
  rows: CheckRow[],
  clauses: Map<string, CheckClause>,
  opts: { prevailing: "ar" | "en" | null; prevailingClause?: string | null; hardPages: number[]; newGroup?: () => string },
): CheckResult {
  const newGroup = opts.newGroup ?? (() => crypto.randomUUID());
  const out = new Map<string, CheckUpdate>();
  const passed = new Set<string>();

  for (const r of rows) {
    if (!r.found) {
      out.set(r.id, { id: r.id, trust: "not_found", trustReason: null, conflictGroup: null });
      continue;
    }
    const clause = r.clauseId ? clauses.get(r.clauseId) : undefined;
    let trust: Trust = "ai_read";
    let reason: string | null = null;
    if (!clause) {
      trust = "needs_review";
      reason = "Cited clause not found";
    } else {
      const m = matchQuote(r.quote ?? "", clause.text);
      if (m === "none") {
        trust = "needs_review";
        reason = `Quote not found in ${clauseLabel(clause)}`;
      } else {
        passed.add(r.id);
        if (m === "approx") reason = "Quote matched approximately";
        if (Number(r.confidence ?? 0) < MIN_CONFIDENCE) {
          trust = "needs_review";
          reason = "Low confidence";
        }
      }
    }
    if (trust === "ai_read" && !reason && r.note) reason = r.note;
    out.set(r.id, { id: r.id, trust, trustReason: reason, conflictGroup: null });
  }

  // Rule 4: an Arabic and an English value of the same field that differ (both with a real quote).
  const byField = new Map<string, CheckRow[]>();
  for (const r of rows) if (r.found && passed.has(r.id)) byField.set(r.fieldKey, [...(byField.get(r.fieldKey) ?? []), r]);
  for (const list of byField.values()) {
    const ar = list.find((r) => r.lang === "ar");
    const en = list.find((r) => r.lang === "en");
    if (!ar || !en || sameValue(ar, en)) continue;
    const group = newGroup();
    const prevails = opts.prevailing
      ? ` (${LANG_NAME[opts.prevailing]} prevails${opts.prevailingClause ? ` per clause ${opts.prevailingClause}` : ""})`
      : "";
    const reason = `Arabic says ${valueWords(ar)}, English says ${valueWords(en)}${prevails}`;
    for (const r of [ar, en]) out.set(r.id, { id: r.id, trust: "conflict", trustReason: reason, conflictGroup: group });
  }

  const updates = rows.map((r) => out.get(r.id)!);
  const label = (k: string) => (isFieldKey(k) ? (getField(k).label ?? k) : k);
  const blocking = rows.find((r) => DATE_FIELDS.has(r.fieldKey) && out.get(r.id)!.trust === "needs_review");
  const reason = opts.hardPages.length
    ? `Page ${opts.hardPages.join(", ")} ${opts.hardPages.length > 1 ? "are" : "is"} hard to read`
    : blocking
      ? `${label(blocking.fieldKey)}: ${out.get(blocking.id)!.trustReason}`
      : null;
  return { updates, status: reason ? "needs_review" : "ready", reason };
}

/** "Ready: N values found": the fields with at least one value (not_found rows don't count). */
export function valuesFound(updates: Pick<CheckUpdate, "trust">[], rows: Pick<CheckRow, "fieldKey">[]): number {
  const keys = new Set<string>();
  updates.forEach((u, i) => {
    if (u.trust !== "not_found") keys.add(rows[i]!.fieldKey);
  });
  return keys.size;
}
