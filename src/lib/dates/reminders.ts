// Reminder rules → simulated reminders (01 §4.7, 05 §8). Pure: which rule applies to which event, and the
// day a reminder would go out. Nothing is ever sent in this slice; rows carry status 'simulated'.
import { addDays } from "./days";
import type { EventType } from "./engine";

/** The "Before" choices in the Reminder rules form (prototype rulesModal), and the events each covers. */
export const EVENT_KINDS = {
  "opt-out deadline": ["optout"],
  "renewal or end date": ["renewal"],
  "expiry (guarantees, insurance)": ["expiry", "guarantee_expiry"],
  "obligation due date": ["obligation"],
} as const satisfies Record<string, readonly EventType[]>;
export type EventKind = keyof typeof EVENT_KINDS;

export const SCOPES = [
  "All contracts",
  "Contracts above SAR 1M",
  "IT department",
  "Facilities department",
] as const;
export const NOTIFY = [
  "Contract owner",
  "Contract owner and Procurement",
  "Legal",
  "Finance",
] as const;
export const CHANNELS = ["Email", "Slack", "Teams"] as const;

export interface RuleLike {
  id: string;
  daysBefore: number;
  eventKind: string;
  scope: string;
  active?: boolean;
}

export interface ScopeContract {
  department: string | null;
  /** Yearly value, or the total for one-off contracts (SAR). */
  value: number | null;
}

/** Does a rule's "Applies to" cover this contract? */
export function inScope(scope: string, c: ScopeContract): boolean {
  if (scope === "All contracts") return true;
  if (scope === "Contracts above SAR 1M") return (c.value ?? 0) > 1_000_000;
  const dept = /^(.+) department$/.exec(scope)?.[1];
  if (dept) return (c.department ?? "").toLowerCase() === dept.toLowerCase();
  return false;
}

/** Does a rule cover this event type? */
export function coversType(eventKind: string, type: EventType): boolean {
  const types = (EVENT_KINDS as Record<string, readonly EventType[]>)[eventKind];
  return !!types?.includes(type);
}

export function ruleApplies(
  rule: RuleLike,
  event: { type: EventType },
  contract: ScopeContract,
): boolean {
  return (
    rule.active !== false && coversType(rule.eventKind, event.type) && inScope(rule.scope, contract)
  );
}

/** The simulated reminders for these events: one per (rule, event) that applies. */
export function plannedReminders<E extends { id: string; type: EventType; date: string }>(
  rules: RuleLike[],
  events: E[],
  contract: ScopeContract,
): { ruleId: string; eventId: string; sendOn: string }[] {
  const out: { ruleId: string; eventId: string; sendOn: string }[] = [];
  for (const r of rules)
    for (const e of events)
      if (ruleApplies(r, e, contract))
        out.push({ ruleId: r.id, eventId: e.id, sendOn: addDays(e.date, -r.daysBefore) });
  return out;
}

/** "60 days before the opt-out deadline → Contract owner, by Slack" (prototype evDrawer). */
export function ruleSentence(r: {
  daysBefore: number;
  eventKind: string;
  notify: string;
  channel: string;
}): string {
  return `${r.daysBefore} days before the ${r.eventKind} → ${r.notify}, by ${r.channel}`;
}
