// Extract (05 §3): Sonnet reads the document's clauses and records the registry fields, clause topics,
// obligations and the document's dates, each with a clause and a quote. This module builds the request
// and turns the answer into rows; Check (check.ts) decides how far each value can be trusted.
import { and, eq, ne } from "drizzle-orm";
import { callStructured } from "@/lib/ai/gateway";
import * as prompt from "@/lib/ai/prompts/extract";
import { schema } from "@/lib/db/client";
import type { DateQuote, DateQuotes } from "@/lib/db/schema";
import { FIELD_KEYS, getField, type FieldKey } from "@/lib/fields";
import { formatDate } from "@/lib/format";
import type { AnyDb } from "@/lib/seed/run";
import { matchQuote } from "./check";

export interface DocClause {
  id: string;
  ord: number;
  clauseNo: string | null;
  heading: string | null;
  text: string;
  lang: string;
  pageFrom: number | null;
}

export async function loadClauses(db: AnyDb, orgId: string, documentId: string): Promise<DocClause[]> {
  const C = schema.clauses;
  return db
    .select({ id: C.id, ord: C.ord, clauseNo: C.clauseNo, heading: C.heading, text: C.text, lang: C.lang, pageFrom: C.pageFrom })
    .from(C)
    .where(and(eq(C.orgId, orgId), eq(C.documentId, documentId)))
    .orderBy(C.ord);
}

/** Current values of the family from its other documents, as short lines for the amendment prompt. */
export async function familyValues(db: AnyDb, orgId: string, contractId: string, documentId: string): Promise<prompt.FamilyValue[]> {
  const F = schema.extractedFields;
  const rows = await db
    .select({ key: F.fieldKey, lang: F.lang, text: F.valueText, num: F.valueNum, date: F.valueDate, bool: F.valueBool, unit: F.unit, trust: F.trust })
    .from(F)
    .where(and(eq(F.orgId, orgId), eq(F.contractId, contractId), eq(F.isCurrent, true), ne(F.documentId, documentId)));
  return rows
    .filter((r) => r.trust !== "not_found" && r.key !== "parties")
    .map((r) => ({
      key: r.key,
      lang: r.lang,
      value: r.num != null ? `${r.num}${r.unit ? ` ${r.unit}` : ""}` : r.date ? formatDate(r.date) : r.bool != null ? (r.bool ? "yes" : "no") : (r.text ?? ""),
    }));
}

/** Short clause refs (c1, c2, …) instead of uuids: fewer tokens and nothing long to copy wrong. */
export const clauseRef = (ord: number) => `c${ord + 1}`;

export async function extractDocument(
  orgId: string,
  opts: { kind: string | null; clauses: DocClause[]; family: prompt.FamilyValue[] },
): Promise<prompt.ExtractOutput> {
  return callStructured("extract", {
    orgId,
    promptVersion: prompt.PROMPT_VERSION,
    system: prompt.SYSTEM,
    messages: [
      {
        role: "user",
        content: prompt.userMessage({
          ...opts,
          clauses: opts.clauses.map((c) => ({ ref: clauseRef(c.ord), clauseNo: c.clauseNo, heading: c.heading, text: c.text, lang: c.lang })),
        }),
      },
    ],
    schema: prompt.ExtractOutput,
    toolName: prompt.TOOL_NAME,
    toolDescription: "Record the key terms, clause topics, obligations and dates of this document.",
    maxTokens: prompt.MAX_TOKENS,
    cacheSystem: true,
  });
}

// ---------- Answer → rows (pure) ----------

export interface FieldInsert {
  fieldKey: FieldKey;
  lang: "ar" | "en" | null;
  valueText: string | null;
  valueNum: string | null;
  valueDate: string | null;
  valueBool: boolean | null;
  valueJson: unknown;
  unit: string | null;
  quote: string | null;
  clauseId: string | null;
  page: number | null;
  confidence: string | null;
  found: boolean;
  /** Extract's note (e.g. "Hijri date converted"); kept as the trust reason when the value passes Check. */
  note: string | null;
}

export interface ObligationInsert {
  title: string;
  type: prompt.ExtractOutput["obligations"][number]["type"];
  direction: "ours" | "theirs";
  ownerName: string | null;
  dueDate: string | null;
  recurrence: string | null;
  amount: string | null;
  consequence: string | null;
  quote: string;
  clauseId: string | null;
}

export interface Extraction {
  fields: FieldInsert[];
  topics: { clauseId: string; topic: prompt.ExtractOutput["clauseTopics"][number]["topic"] }[];
  obligations: ObligationInsert[];
  prevailingLanguage: "ar" | "en" | null;
  dateQuotes: DateQuotes;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const conf = (n: number) => Math.min(1, Math.max(0, n)).toFixed(2);

/** The value in the slot its registry type names; a value in the wrong slot is moved when it parses. */
function typed(key: FieldKey, v: prompt.ExtractValue): Pick<FieldInsert, "valueText" | "valueNum" | "valueDate" | "valueBool" | "valueJson"> | null {
  const t = getField(key).type;
  const none = { valueText: null, valueNum: null, valueDate: null, valueBool: null, valueJson: null };
  if (t === "num") {
    const n = v.valueNum ?? (v.valueText != null && /^\s*[\d.,]+\s*$/.test(v.valueText) ? Number(v.valueText.replace(/,/g, "")) : null);
    return n == null || Number.isNaN(n) ? null : { ...none, valueNum: String(n) };
  }
  if (t === "date") {
    const d = v.valueDate ?? (v.valueText && ISO.test(v.valueText.trim()) ? v.valueText.trim() : null);
    return d ? { ...none, valueDate: d } : null;
  }
  if (t === "bool") return v.valueBool == null ? null : { ...none, valueBool: v.valueBool };
  const text = v.valueText?.trim() || (v.valueNum != null ? String(v.valueNum) : v.valueDate);
  if (!text) return null;
  if (t === "json") return { ...none, valueText: text, valueJson: text.split(/\s*;\s*/).filter(Boolean).map((name) => ({ name })) };
  return { ...none, valueText: text };
}

/**
 * The model's answer as rows for this document. Clause refs become clause ids (an unknown ref keeps a null
 * clause, and Check flags it). A master document gets a not_found row for every field it lacks; an
 * amendment records only what it sets (05 §3).
 */
export function extractionRows(out: prompt.ExtractOutput, clauses: DocClause[], kind: string | null): Extraction {
  const byRef = new Map(clauses.map((c) => [clauseRef(c.ord), c]));
  const isAmendment = kind === "amendment";
  const fields: FieldInsert[] = [];
  const notFound = (key: FieldKey): FieldInsert => ({
    fieldKey: key, lang: null, valueText: null, valueNum: null, valueDate: null, valueBool: null, valueJson: null,
    unit: null, quote: null, clauseId: null, page: null, confidence: null, found: false, note: null,
  });

  for (const key of FIELD_KEYS) {
    const entry = out.fields.find((f) => f.key === key);
    const seen = new Set<string>();
    const rows: FieldInsert[] = [];
    for (const v of entry?.found ? entry.values : []) {
      if (seen.has(v.lang)) continue; // one value per language
      seen.add(v.lang);
      const clause = byRef.get(v.clauseId);
      const value = typed(key, v);
      rows.push({
        fieldKey: key,
        lang: v.lang,
        ...(value ?? { valueText: null, valueNum: null, valueDate: null, valueBool: null, valueJson: null }),
        unit: getField(key).unit,
        quote: v.quote,
        clauseId: clause?.id ?? null,
        page: clause?.pageFrom ?? null,
        // A value Mohla can't place in its typed slot is not trusted (Check: low confidence).
        confidence: value ? conf(v.confidence) : "0.00",
        found: true,
        note: v.note,
      });
    }
    if (rows.length) fields.push(...rows);
    else if (!isAmendment) fields.push(notFound(key));
  }

  const topics = out.clauseTopics.flatMap((t) => {
    const c = byRef.get(t.clauseId);
    return c ? [{ clauseId: c.id, topic: t.topic }] : [];
  });
  const obligations = out.obligations.map((o) => ({
    title: o.title,
    type: o.type,
    direction: o.direction,
    ownerName: o.ownerHint,
    dueDate: o.dueDate,
    recurrence: o.recurrence,
    amount: o.amount == null ? null : String(o.amount),
    consequence: o.consequence,
    quote: o.quote,
    clauseId: byRef.get(o.clauseId)?.id ?? null,
  }));

  // Document dates count only with a quote that is really in the cited clause.
  const dated = (d: prompt.ExtractOutput["documentDates"]["signedDate"]): DateQuote | undefined => {
    const c = d ? byRef.get(d.clauseId) : undefined;
    return d && c && matchQuote(d.quote, c.text) !== "none" ? { date: d.date, clauseId: c.id, clauseNo: c.clauseNo, quote: d.quote } : undefined;
  };
  const signed = dated(out.documentDates.signedDate);
  const effective = dated(out.documentDates.effectiveDate);
  return {
    fields,
    topics,
    obligations,
    prevailingLanguage: out.prevailingLanguage,
    dateQuotes: { ...(signed ? { signed } : {}), ...(effective ? { effective } : {}) },
  };
}

