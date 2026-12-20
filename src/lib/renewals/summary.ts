// "Next 90 days, summarised by Mohla" (01 §4.7): counts and the sentence are a template filled by code
// from the events, exactly like the prototype's pRenewals. No AI.
import { daysBetween } from "../dates/days";
import type { EventType } from "../dates/engine";
import { formatMoney } from "../format";
import { groupOf, type EventGroup } from "./legend";

export interface SummaryEvent {
  type: EventType;
  date: string;
  contractId: string;
  vendor: string;
  annualValue: number | null;
  renewalTermMonths: number | null;
  increasePct: number | null;
  hasConflict: boolean;
}

export interface SummaryChip {
  contractId: string;
  vendor: string;
  date: string;
  type: EventType;
  group: EventGroup;
}

export interface RenewalSummary {
  days: number;
  counts: { optout: number; expiry: number; optionOpens: number };
  valueAtStake: number;
  mostUrgent: {
    contractId: string;
    vendor: string;
    date: string;
    daysLeft: number;
    renewalTermMonths: number | null;
    increasePct: number | null;
  } | null;
  conflictNote: string | null;
  chips: SummaryChip[];
}

const CHIP_TYPES: EventType[] = ["optout", "expiry", "guarantee_expiry", "option_opens"];

export function summarise(events: SummaryEvent[], today: string, days = 90): RenewalSummary {
  const soon = events
    .filter((e) => {
      const d = daysBetween(today, e.date);
      return d >= 0 && d <= days;
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  const opt = soon.filter((e) => e.type === "optout");
  const exp = soon.filter((e) => e.type === "expiry" || e.type === "guarantee_expiry");
  const opn = soon.filter((e) => e.type === "option_opens");
  const first = opt[0];
  return {
    days,
    counts: { optout: opt.length, expiry: exp.length, optionOpens: opn.length },
    valueAtStake: opt.reduce((n, e) => n + (e.annualValue ?? 0), 0),
    mostUrgent: first
      ? {
          contractId: first.contractId,
          vendor: first.vendor,
          date: first.date,
          daysLeft: daysBetween(today, first.date),
          renewalTermMonths: first.renewalTermMonths,
          increasePct: first.increasePct,
        }
      : null,
    conflictNote: first?.hasConflict ? "its notice period needs legal review" : null,
    chips: soon
      .filter((e) => CHIP_TYPES.includes(e.type))
      .slice(0, 6)
      .map((e) => ({
        contractId: e.contractId,
        vendor: e.vendor,
        date: e.date,
        type: e.type,
        group: groupOf(e.type)!,
      })),
  };
}

export interface Segment {
  text: string;
  bold?: boolean;
}

/** The summary sentence as segments (bold where the prototype bolds), so the UI can render it. */
export function summarySegments(s: RenewalSummary): Segment[] {
  const { optout, expiry, optionOpens } = s.counts;
  if (!optout && !expiry && !optionOpens)
    return [
      { text: `Nothing reaches an opt-out deadline, expires or opens in the next ${s.days} days.` },
    ];
  const out: Segment[] = [];
  if (optout)
    out.push(
      { text: `${optout} contract${optout === 1 ? "" : "s"} worth ` },
      { text: `${formatMoney(s.valueAtStake)} a year`, bold: true },
      { text: ` ${optout === 1 ? "reaches its" : "reach their"} opt-out deadline, ` },
    );
  else out.push({ text: "No contract reaches its opt-out deadline, " });
  out.push({
    text: `${expiry} protection${expiry === 1 ? " expires" : "s expire"} and ${optionOpens} break option${optionOpens === 1 ? " opens" : "s open"}.`,
  });
  const m = s.mostUrgent;
  if (m) {
    const what = m.renewalTermMonths ? `a ${m.renewalTermMonths}-month renewal` : "its renewal";
    const rise = m.increasePct != null ? ` at +${m.increasePct}%` : "";
    out.push(
      { text: " Most urgent: " },
      { text: m.vendor, bold: true },
      {
        text: `, ${m.daysLeft} days left to stop ${what}${rise}${s.conflictNote ? `, and ${s.conflictNote}` : ""}.`,
      },
    );
  }
  return out;
}

export function summarySentence(s: RenewalSummary): string {
  return summarySegments(s)
    .map((x) => x.text)
    .join("");
}
