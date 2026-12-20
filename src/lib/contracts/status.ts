// The Contracts table's "next date to act" and status badge: ports of the prototype's keyDate() and
// statusBadge() (app.js), on the seeded values. Plain code, no AI (CLAUDE.md "AI reads; code decides").
// The full dates engine (contract_events, reminders) is T10; this only orders and badges the table.
import { addDays, daysBetween } from "../dates/days";
import { formatDate } from "../format";

export interface KeyDateInput {
  type: string;
  endDate: string | null;
  autoRenew: boolean | null;
  /** For a notice period in conflict, the larger value: the earlier, safer opt-out deadline. */
  noticeDays: number | null;
  breakOptionTo: string | null;
  guaranteeExpiry: string | null;
}

export type KeyDateLabel =
  "Opt-out deadline" | "Break option closes" | "Guarantee expires" | "Policy ends" | "Ends";

export interface KeyDate {
  date: string;
  label: KeyDateLabel;
}

/** Opt-out deadline: end date minus the notice period, for contracts that renew automatically. */
export function optOutDate(c: Pick<KeyDateInput, "autoRenew" | "noticeDays" | "endDate">) {
  return c.autoRenew && c.noticeDays && c.endDate ? addDays(c.endDate, -c.noticeDays) : null;
}

export function keyDate(c: KeyDateInput): KeyDate | null {
  const oo = optOutDate(c);
  if (oo) return { date: oo, label: "Opt-out deadline" };
  if (c.breakOptionTo) return { date: c.breakOptionTo, label: "Break option closes" };
  if (c.guaranteeExpiry) return { date: c.guaranteeExpiry, label: "Guarantee expires" };
  if (!c.endDate) return null;
  if (c.type === "Insurance policy") return { date: c.endDate, label: "Policy ends" };
  return { date: c.endDate, label: "Ends" };
}

// Tooltip wording, verbatim from the prototype's KT.
const KT: Record<KeyDateLabel, string> = {
  "Opt-out deadline":
    "the last day to send written notice if you do not want the contract to renew. Mohla calculates it: end date minus the notice period.",
  "Break option closes": "the last day to use the one-time right to end this contract early.",
  "Guarantee expires":
    "the day the vendor’s bank guarantee stops covering you unless it is renewed.",
  "Policy ends": "the day cover ends. There is no automatic renewal, so a new quote is needed.",
  Ends: "the day the contract ends. It does not renew automatically.",
};

export interface StatusInput extends KeyDateInput {
  hasConflict: boolean;
  /** Both language values of the field in conflict, for the tooltip. */
  conflict: { ar: number; en: number } | null;
  /** The contract was read from a scan and has a value Mohla could not confirm (needs review or not found). */
  scanNeedsReview: boolean;
}

export interface StatusBadge {
  cls: "b-err" | "b-warn" | "b-ok";
  label: string;
  title: string;
}

export function statusBadge(c: StatusInput, today: string): StatusBadge {
  const k = keyDate(c);
  if (c.hasConflict) {
    const what = k ? k.label.toLowerCase() : "next date";
    const detail = c.conflict ? ` (${c.conflict.ar} vs ${c.conflict.en} days)` : "";
    return {
      cls: "b-err",
      label: "Conflict to review",
      title: `Conflict to review — the Arabic and English wordings give different notice periods${detail}, so the ${what} cannot be trusted yet. Legal chooses which language controls.`,
    };
  }
  if (c.scanNeedsReview) {
    return {
      cls: "b-warn",
      label: "Needs review",
      title:
        "Needs review — this contract is a scan and Mohla read some values with low confidence. Open it and confirm the fields marked Needs review.",
    };
  }
  if (k) {
    const d = daysBetween(today, k.date);
    const head = `${k.label}: ${formatDate(k.date)}, ${d} days left — ${KT[k.label]}`;
    if (d >= 0 && d <= 30)
      return {
        cls: "b-err",
        label: `${k.label} in ${d} days`,
        title: `${head} Red means less than 30 days to act.`,
      };
    if (d >= 0 && d <= 90)
      return {
        cls: "b-warn",
        label: `${k.label} in ${d} days`,
        title: `${head} Orange means less than 90 days to act.`,
      };
  }
  return {
    cls: "b-ok",
    label: "Active",
    title: k
      ? `Active — nothing needs a decision in the next 90 days. Next date: ${k.label.toLowerCase()} on ${formatDate(k.date)}.`
      : "Active — nothing needs a decision in the next 90 days.",
  };
}
