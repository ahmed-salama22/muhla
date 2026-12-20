// Dates engine (05 §8): a contract's calculated events from its current fields and obligations.
// Pure and plain code (CLAUDE.md "AI reads; code decides"): no database, no clock — "today" is passed in.
// recompute.ts writes the result to contract_events and regenerates the simulated reminders.
import { addDays, daysBetween } from "./days";
import { formatDate } from "../format";

export type EventType =
  | "optout"
  | "decision_window"
  | "renewal"
  | "expiry"
  | "option_opens"
  | "option_closes"
  | "guarantee_expiry"
  | "obligation";

export interface EventField {
  id: string;
  fieldKey: string;
  lang: string | null;
  valueNum: string | null;
  valueDate: string | null;
  valueBool: boolean | null;
  trust: string;
  trustReason: string | null;
}

export interface EventObligation {
  id: string;
  title: string;
  dueDate: string | null;
  doneAt: string | Date | null;
}

export interface DerivedEvent {
  type: EventType;
  date: string;
  endDate: string | null;
  label: string;
  basis: string;
  sourceFieldIds: string[];
  obligationId: string | null;
}

export type ObligationStatus = "done" | "overdue" | "due" | "upcoming";

/** The decision window opens this many days before the opt-out deadline (05 §8, prototype). */
export const DECISION_WINDOW_DAYS = 120;
/** An open obligation is "due" from this many days before its due date. */
export const DUE_SOON_DAYS = 14;

/** done → done; due before today → overdue; due within 14 days → due; else upcoming. */
export function obligationStatus(
  o: Pick<EventObligation, "dueDate" | "doneAt">,
  today: string,
): ObligationStatus {
  if (o.doneAt) return "done";
  if (!o.dueDate) return "upcoming";
  const d = daysBetween(today, o.dueDate);
  if (d < 0) return "overdue";
  return d <= DUE_SOON_DAYS ? "due" : "upcoming";
}

const LANG: Record<string, string> = { ar: "Arabic", en: "English" };

/** The notice period to use, and why (05 §8 "Notice to use"). */
export function noticeToUse(
  fields: EventField[],
): { days: number; why: string; ids: string[] } | null {
  const notices = fields.filter(
    (r) => r.fieldKey === "notice_days" && r.trust !== "not_found" && r.valueNum != null,
  );
  if (!notices.length) return null;
  const ids = notices.map((r) => r.id);
  const conflict = notices.filter((r) => r.trust === "conflict");
  if (conflict.length > 1) {
    // Unresolved conflict: the larger number of days, i.e. the earlier (safer) deadline.
    const days = Math.max(...conflict.map((r) => Number(r.valueNum)));
    const parts = [...conflict]
      .sort((a, b) => (a.lang === "ar" ? -1 : b.lang === "ar" ? 1 : 0))
      .map((r) => `${LANG[r.lang ?? ""] ?? "One version"} ${Number(r.valueNum)}`);
    return { days, why: `${parts.join(" vs ")} — using the earlier deadline until resolved`, ids };
  }
  const one = notices.find((r) => r.lang === "en") ?? notices[0]!;
  const resolved = notices.find((r) => /prevails/.test(r.trustReason ?? ""));
  if (resolved)
    return {
      days: Number(resolved.valueNum),
      why: (resolved.trustReason ?? "").replace(/^Resolved: /, ""),
      ids,
    };
  return { days: Number(one.valueNum), why: "", ids };
}

/**
 * Every event for one contract, sorted by date (05 §8). Contract types follow the prototype's events():
 * auto-renewing → opt-out, decision window and "Renews for N months"; insurance → "Policy ends" (expiry);
 * other fixed-term contracts → "Contract ends" (legend "Renewal or end"); an NDA's end is not a decision date.
 */
export function computeEvents(
  fields: EventField[],
  obligations: EventObligation[],
  contractType: string,
  today: string,
): DerivedEvent[] {
  const pick = (key: string) => {
    const list = fields.filter((r) => r.fieldKey === key && r.trust !== "not_found");
    return list.find((r) => r.lang === "en") ?? list[0];
  };
  const ev = (e: Omit<DerivedEvent, "endDate" | "obligationId"> & Partial<DerivedEvent>) =>
    out.push({ endDate: null, obligationId: null, ...e });
  const out: DerivedEvent[] = [];

  const end = pick("end_date");
  const autoRenew = pick("auto_renew");
  const term = pick("renewal_term_months");
  const renews = !!autoRenew?.valueBool;
  const notice = noticeToUse(fields);

  if (renews && end?.valueDate && notice && notice.days > 0) {
    const optout = addDays(end.valueDate, -notice.days);
    const ids = [end.id, autoRenew!.id, ...notice.ids];
    const basis = `End ${formatDate(end.valueDate)} − ${notice.days} days notice${notice.why ? ` (${notice.why})` : ""}`;
    ev({ type: "optout", date: optout, label: "Opt-out deadline", basis, sourceFieldIds: ids });
    ev({
      type: "decision_window",
      date: addDays(optout, -DECISION_WINDOW_DAYS),
      endDate: optout,
      label: "Decision window",
      basis: `${DECISION_WINDOW_DAYS} days before the opt-out deadline (${formatDate(optout)})`,
      sourceFieldIds: ids,
    });
  }
  if (end?.valueDate) {
    const ids = [end.id, ...(autoRenew ? [autoRenew.id] : [])];
    const basis = `End date ${formatDate(end.valueDate)}`;
    if (renews) {
      const months = term?.valueNum ? Number(term.valueNum) : null;
      ev({
        type: "renewal",
        date: end.valueDate,
        label: months ? `Renews for ${months} months` : "Renews",
        basis,
        sourceFieldIds: term ? [...ids, term.id] : ids,
      });
    } else if (contractType === "Insurance policy") {
      ev({ type: "expiry", date: end.valueDate, label: "Policy ends", basis, sourceFieldIds: ids });
    } else if (contractType !== "NDA") {
      ev({
        type: "renewal",
        date: end.valueDate,
        label: "Contract ends",
        basis,
        sourceFieldIds: ids,
      });
    }
  }

  const bFrom = pick("break_option_from");
  const bTo = pick("break_option_to");
  if (bFrom?.valueDate)
    ev({
      type: "option_opens",
      date: bFrom.valueDate,
      endDate: bTo?.valueDate ?? null,
      label: "Break option opens",
      basis: `Break option from ${formatDate(bFrom.valueDate)}`,
      sourceFieldIds: [bFrom.id],
    });
  if (bTo?.valueDate)
    ev({
      type: "option_closes",
      date: bTo.valueDate,
      label: "Break option closes",
      basis: `Break option until ${formatDate(bTo.valueDate)}`,
      sourceFieldIds: [bTo.id],
    });

  const gExp = pick("guarantee_expiry");
  if (gExp?.valueDate)
    ev({
      type: "guarantee_expiry",
      date: gExp.valueDate,
      label: "Bank guarantee expires",
      basis: `Guarantee valid until ${formatDate(gExp.valueDate)}`,
      sourceFieldIds: [gExp.id],
    });

  for (const o of obligations) {
    if (!o.dueDate || obligationStatus(o, today) === "done") continue;
    ev({
      type: "obligation",
      date: o.dueDate,
      label: o.title,
      basis: `Due ${formatDate(o.dueDate)}`,
      sourceFieldIds: [],
      obligationId: o.id,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
