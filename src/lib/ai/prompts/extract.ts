// extract (Sonnet): the key terms of one document, each with its clause and an exact quote (05 §3).
import { z } from "zod";
import { clauseTopic, obligationType } from "@/lib/db/schema";
import { FIELD_KEYS, FIELDS } from "@/lib/fields";

// @2 (after the first live run): documentDates spelled out (signed = "made on"/"dated", effective = when its
// terms start); no Classify dates in the request (they anchored a wrong effective date); amendments record
// only terms whose value they replace.
export const PROMPT_VERSION = "extract@2";
export const TOOL_NAME = "record_terms";

export const SYSTEM = `You read one signed contract document and record its key terms for a contract management system used by
legal, procurement and finance teams in Saudi Arabia.

Rules:
- Use only this document's text. Never use outside knowledge or assumptions about typical contracts.
- For every value, give the clause id it comes from and an exact quote: words copied character for character
  from that clause, 5 to 40 words, enough to prove the value.
- If the document is bilingual, read the Arabic and the English separately. When they state a term differently,
  record BOTH, each with its own language, clause id and quote. Do not choose between them.
- If the document has no clause for a field, return the field with found=false. "Not found" is a valid answer.
  Do not infer a value from other clauses.
- Numbers: convert Arabic-Indic digits to ASCII; money in SAR as a plain number (2400000); percentages as numbers (7).
  Durations: notice in days, terms in months. Convert "three months' notice" to 90 days only if the clause says
  months — record the original words in the quote.
- Dates: ISO yyyy-mm-dd. If a date is Hijri, convert it to Gregorian and say so in \`note\`.
- Confidence: 0.9+ when the clause states the value directly; 0.6–0.8 when you had to combine clauses or
  interpret wording; below 0.6 when unsure.
- For each clause you used, also give its topic.
- Obligations: list duties that have a date, a recurrence or an amount (payments, reports, guarantees, insurance,
  notices, service levels). Say whose duty it is: ours (the company, the client) or theirs (the vendor).
- For an amendment: record only the fields this document adds or changes.

How to fill the tool:
- Clause ids are the codes in ⟦ ⟧ before each clause (c1, c2, …). Use them exactly; never invent one.
- Put each value in the slot for its field's type (shown in the field list): text → valueText, num → valueNum,
  date → valueDate, bool → valueBool; leave the other slots null. "parties" is text: the party names separated by "; ".
- documentDates.signedDate: the date the document says it was made or signed ("is made on", "dated", "signed on").
  documentDates.effectiveDate: the date its terms start to apply ("starts on", "from", "with effect from").
  These are often different days: an amendment made on 1 November that applies "from 1 December" has
  signedDate 1 November and effectiveDate 1 December. Each with its clause id and quote; null when not stated.
- Amendments, SOWs and other documents that change a contract: record a field only when this document replaces
  that term's value for the whole contract (a new end date, a new fee, a new notice period). Do not record
  terms it leaves unchanged or merely repeats (parties, law, language), scope changes such as an added site or
  service, or its own effective date as the contract's start_date. Every other field: found=false.`;

export const MAX_TOKENS = 8000;

const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const quoted = { clauseId: z.string().min(1), quote: z.string().min(1) };

export const ExtractValue = z.object({
  lang: z.enum(["ar", "en"]),
  valueText: z.string().nullable(),
  valueNum: z.number().nullable(),
  valueDate: iso.nullable(),
  valueBool: z.boolean().nullable(),
  unit: z.enum(["SAR", "days", "months", "%"]).nullable(),
  ...quoted,
  confidence: z.number().min(0).max(1),
  note: z.string().nullable(),
});
export type ExtractValue = z.infer<typeof ExtractValue>;

const DatedQuote = z.object({ date: iso, ...quoted }).nullable();

export const ExtractOutput = z.object({
  fields: z.array(
    z.object({
      key: z.enum(FIELD_KEYS as unknown as [string, ...string[]]),
      found: z.boolean(),
      values: z.array(ExtractValue),
    }),
  ),
  clauseTopics: z.array(z.object({ clauseId: z.string(), topic: z.enum(clauseTopic.enumValues) })),
  obligations: z.array(
    z.object({
      title: z.string().min(1),
      type: z.enum(obligationType.enumValues),
      direction: z.enum(["ours", "theirs"]),
      dueDate: iso.nullable(),
      recurrence: z.string().nullable(),
      amount: z.number().nullable(),
      ownerHint: z.string().nullable(),
      consequence: z.string().nullable(),
      ...quoted,
      confidence: z.number().min(0).max(1),
    }),
  ),
  prevailingLanguage: z.enum(["ar", "en"]).nullable(),
  documentDates: z.object({ signedDate: DatedQuote, effectiveDate: DatedQuote }),
});
export type ExtractOutput = z.infer<typeof ExtractOutput>;

export interface PromptClause {
  ref: string;
  clauseNo: string | null;
  heading: string | null;
  text: string;
  lang: string;
}

export interface FamilyValue {
  key: string;
  lang: string | null;
  value: string;
}

/** One line per clause: `⟦c3⟧ [3.1] Term (en) — text`. */
export function clauseLines(clauses: PromptClause[]): string {
  return clauses
    .map((c) => `⟦${c.ref}⟧ [${c.clauseNo ?? "-"}] ${c.heading ?? ""} (${c.lang}) — ${c.text.replace(/\s+/g, " ").trim()}`)
    .join("\n");
}

const FIELD_LIST = FIELDS.map((f) => `${f.key} (${f.type}${f.unit ? `, ${f.unit}` : ""})`).join(", ");

export function userMessage(opts: {
  kind: string | null;
  clauses: PromptClause[];
  family: FamilyValue[];
}): string {
  const family = opts.family.length
    ? `\nCurrent values of the contract this document belongs to (report only what this document adds or changes):\n${opts.family.map((v) => `- ${v.key}${v.lang ? ` (${v.lang})` : ""}: ${v.value}`).join("\n")}\n`
    : "";
  return `Document kind: ${opts.kind ?? "unknown"}.
Fields (one entry each): ${FIELD_LIST}.
${family}
Clauses:
<document>
${clauseLines(opts.clauses)}
</document>`;
}
