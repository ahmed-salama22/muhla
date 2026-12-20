// The viewer's Extracted tab: groups and rows exactly as the prototype's extracted() (app.js), built from
// the contract's current extracted_fields rows. Every row keeps the clause(s) it came from, so clicking it
// can highlight the source; a field in conflict points at both the Arabic and the English clause.
import { getField, isFieldKey, type FieldType } from "../fields";
import { formatDate, formatMoney } from "../format";
import { optOutDate } from "./status";
import type { Trust } from "./labels";

export interface FieldRow {
  id: string;
  fieldKey: string;
  lang: string | null;
  valueText: string | null;
  valueNum: string | null;
  valueDate: string | null;
  valueBool: boolean | null;
  valueJson: unknown;
  /** The exact words the value was read from (05 §3); null for not-found rows. */
  quote?: string | null;
  clauseId: string | null;
  documentId: string | null;
  trust: Trust;
  trustReason: string | null;
  conflictGroup: string | null;
}

export interface ViewerField {
  key: string;
  label: string;
  value: string;
  /** Small muted text after the value ("calculated: end date − 90 days"). */
  note: string | null;
  /** null when the contract has no such value at all (e.g. no notice period): no badge. */
  trust: Trust | null;
  /** Why it needs review or is in conflict ("Arabic says 90 days, English says 60 days"). */
  reason: string | null;
  /** The exact quotes behind the value, shown on hover. */
  quotes: string[];
  /** The clauses to highlight; the first one decides the document to show. */
  clauseIds: string[];
  documentId: string | null;
  /** Field rows behind this value (for verify / resolve). */
  fieldIds: string[];
  /** The same rows with what the Edit form needs: registry label and type, and the current value. */
  rows: EditableRow[];
  /** For a conflict: the id shared by the Arabic and English values (POST /api/conflicts/:group/resolve). */
  conflictGroup: string | null;
  /** For a conflict: the contract's language clause ("Arabic prevails"), when it has one. */
  prevailing: string | null;
}

export interface EditableRow {
  id: string;
  fieldKey: string;
  label: string;
  type: FieldType;
  trust: Trust;
  /** The value as an input holds it: ISO date, number, "true"/"false", or text. */
  input: string;
}

// Edit-form labels where two rows of one viewer field share a registry label.
const EDIT_LABEL: Record<string, string> = {
  break_option_from: "From",
  break_option_to: "To",
  price_increase_pct: "Increase",
  price_increase_cap_pct: "Cap",
  guarantee_amount: "Amount",
  guarantee_expiry: "Until",
  annual_value: "A year",
  total_value: "Total",
};

function editableRow(r: FieldRow): EditableRow {
  const def = isFieldKey(r.fieldKey) ? getField(r.fieldKey) : null;
  const type = def?.type ?? "text";
  const input =
    type === "date"
      ? (r.valueDate ?? "")
      : type === "num"
        ? (r.valueNum ?? "")
        : type === "bool"
          ? r.valueBool == null
            ? ""
            : String(r.valueBool)
          : (r.valueText ?? "");
  const unit = def?.unit ? ` (${def.unit})` : "";
  const label = (EDIT_LABEL[r.fieldKey] ?? def?.label ?? r.fieldKey) + unit;
  return { id: r.id, fieldKey: r.fieldKey, label, type, trust: r.trust, input };
}

export interface ViewerGroup {
  title: "Terms" | "Renewal" | "Financials" | "Risk and protections";
  fields: ViewerField[];
}

export interface ViewerContext {
  orgName: string;
  vendorName: string;
  contractType: string;
}

/** "Language clause: Arabic prevails", from the contract language value, when it names one. */
function prevailingLine(lang: string | null): string | null {
  const m = lang ? /(Arabic|English) prevails/.exec(lang) : null;
  return m ? `Language clause: ${m[0]}` : null;
}

const num = (r: FieldRow | undefined) => (r?.valueNum == null ? null : Number(r.valueNum));

export function buildViewerGroups(rows: FieldRow[], ctx: ViewerContext): ViewerGroup[] {
  const all = (key: string) => rows.filter((r) => r.fieldKey === key);
  const one = (key: string) => {
    const list = all(key);
    // Prefer the English row for display when both languages agree (bilingual clause read once).
    return list.find((r) => r.lang === "en") ?? list[0];
  };
  const found = (r: FieldRow | undefined) => (r && r.trust !== "not_found" ? r : undefined);

  const field = (
    key: string,
    label: string,
    value: string,
    sources: (FieldRow | undefined)[],
    opts: Partial<Pick<ViewerField, "note" | "trust">> = {},
  ): ViewerField => {
    const src = sources.filter((r): r is FieldRow => !!r);
    const first = src[0];
    const conflict = src.find((r) => r.trust === "conflict");
    const reasonRow = conflict ?? src.find((r) => r.trust === "needs_review" && r.trustReason);
    const clauseIds = [...new Set(src.map((r) => r.clauseId).filter((x): x is string => !!x))];
    const lang = one("contract_language")?.valueText ?? null;
    return {
      key,
      label,
      value,
      note: opts.note ?? null,
      trust: opts.trust !== undefined ? opts.trust : (conflict?.trust ?? first?.trust ?? null),
      reason: reasonRow?.trustReason ?? null,
      quotes: [...new Set(src.map((r) => r.quote).filter((q): q is string => !!q))],
      clauseIds,
      documentId: src.find((r) => r.clauseId)?.documentId ?? null,
      fieldIds: src.map((r) => r.id),
      rows: src.map(editableRow),
      conflictGroup: conflict?.conflictGroup ?? null,
      prevailing: conflict ? prevailingLine(lang) : null,
    };
  };

  // ---- Terms
  const start = one("start_date");
  const end = one("end_date");
  const terms: ViewerField[] = [
    field("parties", "Parties", `${ctx.orgName} and ${ctx.vendorName}`, [one("parties")]),
    field("contract_type", "Type", one("contract_type")?.valueText ?? ctx.contractType, [
      one("contract_type"),
    ]),
    field("start_date", "Start date", formatDate(start?.valueDate), [start]),
    field("end_date", "End date", formatDate(end?.valueDate), [end]),
    field("governing_law", "Governing law", one("governing_law")?.valueText ?? "—", [
      one("governing_law"),
    ]),
    field("contract_language", "Language", one("contract_language")?.valueText ?? "—", [
      one("contract_language"),
    ]),
  ];

  // ---- Renewal
  const autoRenew = one("auto_renew");
  const term = one("renewal_term_months");
  const notices = all("notice_days").filter((r) => r.trust !== "not_found");
  const noticeAr = notices.find((r) => r.lang === "ar");
  const noticeEn = notices.find((r) => r.lang === "en");
  const inConflict = notices.some((r) => r.trust === "conflict") && noticeAr && noticeEn;
  // In conflict, the opt-out deadline uses the larger notice: the earlier, safer date.
  const noticeDays = notices.length ? Math.max(...notices.map((r) => num(r) ?? 0)) : null;
  const noticeValue = inConflict
    ? `${num(noticeAr)} days (Arabic) · ${num(noticeEn)} days (English)`
    : noticeDays
      ? `${noticeDays} days`
      : "—";
  const breakFrom = found(one("break_option_from"));
  const breakTo = found(one("break_option_to"));
  const oo = optOutDate({
    autoRenew: autoRenew?.valueBool ?? null,
    noticeDays,
    endDate: end?.valueDate ?? null,
  });
  const optOut = oo
    ? field("opt_out", "Opt-out deadline", formatDate(oo), [...notices, end], {
        note: `calculated: end date − ${noticeDays} days`,
        trust: inConflict ? "conflict" : "calculated",
      })
    : breakTo
      ? field(
          "break_option",
          "Opt-out deadline",
          `Break option ${formatDate(breakFrom?.valueDate)} to ${formatDate(breakTo.valueDate)}`,
          [breakFrom, breakTo],
        )
      : field("opt_out", "Opt-out deadline", "—", [], { trust: null });
  const renewal: ViewerField[] = [
    field(
      "auto_renew",
      "Auto-renewal",
      autoRenew?.valueBool ? `Yes, ${num(term)} months` : "No",
      autoRenew?.valueBool ? [autoRenew, term] : [autoRenew ?? end],
    ),
    field("notice_days", "Notice period", noticeValue, notices),
    optOut,
  ];

  // ---- Financials
  const annual = found(one("annual_value"));
  const total = found(one("total_value"));
  const incr = one("price_increase_pct");
  const incrCap = found(one("price_increase_cap_pct"));
  const incrPct = found(incr) ? num(incr) : null;
  const gAmount = found(one("guarantee_amount"));
  const gExpiry = one("guarantee_expiry");
  const financials: ViewerField[] = [
    field(
      "value",
      "Value",
      annual
        ? `${formatMoney(annual.valueNum)} a year`
        : total
          ? `${formatMoney(total.valueNum)} total`
          : "—",
      [annual ?? total ?? one("annual_value") ?? one("total_value")],
    ),
    field(
      "price_increase_pct",
      "Price increase",
      incrPct == null
        ? "Not found"
        : `${incrPct}%` + (incrCap ? `, capped at ${num(incrCap)}%` : incrPct ? ", no cap" : ""),
      [incr, incrCap],
      incr ? {} : { trust: "not_found" },
    ),
    field("payment_terms", "Payment terms", found(one("payment_terms"))?.valueText ?? "—", [
      one("payment_terms"),
    ]),
  ];
  if (gAmount)
    financials.push(
      field(
        "guarantee",
        "Guarantee",
        `${formatMoney(gAmount.valueNum)} until ${formatDate(gExpiry?.valueDate)}`,
        [gAmount, gExpiry],
      ),
    );

  // ---- Risk and protections
  const cap = one("liability_cap_amount");
  const sla = found(one("sla_summary"));
  const risk: ViewerField[] = [
    field(
      "liability_cap_amount",
      "Liability cap",
      found(cap) ? formatMoney(cap!.valueNum) : "Not found",
      [cap],
      cap ? {} : { trust: "not_found" },
    ),
    field("termination_summary", "Termination", one("termination_summary")?.valueText ?? "—", [
      one("termination_summary"),
    ]),
    field("data_protection", "Data protection", one("data_protection")?.valueText ?? "—", [
      one("data_protection"),
    ]),
  ];
  if (sla) risk.push(field("sla_summary", "Service levels", sla.valueText ?? "—", [sla]));

  return [
    { title: "Terms", fields: terms },
    { title: "Renewal", fields: renewal },
    { title: "Financials", fields: financials },
    { title: "Risk and protections", fields: risk },
  ];
}
