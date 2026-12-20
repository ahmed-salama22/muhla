// Playbook check (05 §7): plain code over a contract's current terms and the org's playbook_rules.check_json.
// Used after Check in the upload pipeline (T7); Compare, the brief, Reports and the viewer reuse it.
import { z } from "zod";

export const PlaybookCheck = z.object({
  field: z.string(),
  rule: z.enum(["missing", "ratio_below", "above", "above_without_cap", "at_least", "conflict", "is_false_and_no_break", "equals_when"]),
  value: z.union([z.number(), z.string(), z.boolean()]).optional(),
  of: z.string().optional(),
  cap_field: z.string().optional(),
  except_types: z.array(z.string()).optional(),
  when_field: z.string().optional(),
  when_value: z.union([z.number(), z.string(), z.boolean()]).optional(),
  message: z.string(),
});
export type PlaybookCheck = z.infer<typeof PlaybookCheck>;

export interface PlaybookRule {
  clause: string;
  checks: unknown;
}

export interface TermValue {
  num: number | null;
  text: string | null;
  bool: boolean | null;
  date: string | null;
  conflict: boolean;
}

export interface Terms {
  contractType: string;
  values: Record<string, TermValue | undefined>;
}

export interface Flag {
  clause: string;
  field: string;
  rule: PlaybookCheck["rule"];
  message: string;
}

export interface TermRow {
  fieldKey: string;
  lang: string | null;
  valueText: string | null;
  valueNum: string | number | null;
  valueDate: string | null;
  valueBool: boolean | null;
  trust: string;
}

/** Current field rows → one value per field (English row first when both languages agree). */
export function termsFromRows(rows: TermRow[], contractType: string): Terms {
  const values: Terms["values"] = {};
  const keys = new Set(rows.map((r) => r.fieldKey));
  for (const key of keys) {
    const list = rows.filter((r) => r.fieldKey === key && r.trust !== "not_found");
    if (!list.length) continue;
    const r = list.find((x) => x.lang === "en") ?? list[0]!;
    values[key] = {
      num: r.valueNum == null ? null : Number(r.valueNum),
      text: r.valueText,
      bool: r.valueBool,
      date: r.valueDate,
      conflict: list.some((x) => x.trust === "conflict"),
    };
  }
  return { contractType, values };
}

function failed(c: PlaybookCheck, t: Terms): boolean {
  const v = t.values[c.field];
  const n = v?.num ?? null;
  const limit = typeof c.value === "number" ? c.value : Number(c.value);
  switch (c.rule) {
    case "missing":
      return !v && !(c.except_types ?? []).includes(t.contractType);
    case "ratio_below": {
      const of = c.of ? t.values[c.of]?.num : null;
      return n != null && of != null && of > 0 && n / of < limit;
    }
    case "above":
      return n != null && n > limit;
    case "above_without_cap":
      return n != null && n > limit && !(c.cap_field && t.values[c.cap_field]);
    case "at_least":
      return n != null && n >= limit;
    case "conflict":
      return !!v?.conflict;
    case "is_false_and_no_break":
      return v?.bool === false && !t.values.break_option_from && !t.values.break_option_to;
    case "equals_when": {
      const w = c.when_field ? t.values[c.when_field] : undefined;
      const whenOk = w != null && (w.bool ?? w.text ?? w.num) === c.when_value;
      return whenOk && (v?.text ?? "").toLowerCase() === String(c.value ?? "").toLowerCase();
    }
  }
}

/** Every playbook check the contract breaks. Malformed checks are skipped, never thrown. */
export function checkContract(terms: Terms, rules: PlaybookRule[]): Flag[] {
  const flags: Flag[] = [];
  for (const rule of rules) {
    const list = Array.isArray(rule.checks) ? rule.checks : [rule.checks];
    for (const raw of list) {
      const c = PlaybookCheck.safeParse(raw);
      if (c.success && failed(c.data, terms)) flags.push({ clause: rule.clause, field: c.data.field, rule: c.data.rule, message: c.data.message });
    }
  }
  return flags;
}
