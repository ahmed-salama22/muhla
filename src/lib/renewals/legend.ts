// Renewals legend (prototype EVC / EVT): the five event groups the page shows, their colors, tooltips,
// and which engine event types fall in each. Shared by the server (summary) and the client (calendar).
import type { EventType } from "../dates/engine";

export type EventGroup = "optout" | "renewal" | "expiry" | "option" | "obligation";

export const GROUPS: EventGroup[] = ["optout", "renewal", "expiry", "option", "obligation"];

export const GROUP_LABEL: Record<EventGroup, string> = {
  optout: "Opt-out deadline",
  renewal: "Renewal or end",
  expiry: "Expiry",
  option: "Option window",
  obligation: "Obligation due",
};

export const GROUP_COLOR: Record<EventGroup, string> = {
  optout: "#E27122",
  renewal: "#456EB2",
  expiry: "#C92316",
  option: "#475569",
  obligation: "#3B873E",
};

// Tooltips, verbatim from the prototype's EVT.
export const GROUP_TIP: Record<EventGroup, string> = {
  optout:
    "Opt-out deadline — the last day to send written notice if you do not want the contract to renew. Mohla calculates it: end date minus the notice period.",
  renewal:
    "Renewal or end — the day the term ends: the contract either renews automatically for a new term, or simply stops.",
  expiry:
    "Expiry — the day a protection stops covering you, such as a bank guarantee or an insurance policy, unless it is renewed.",
  option:
    "Option window — the period in which you may use a one-time right, such as a lease break option. It has an opening and a closing date.",
  obligation:
    "Obligation due — the day something owed under a contract falls due, by us or by the vendor, such as a report, a payment or an SLA credit claim.",
};

/** The prototype's starting checkboxes: obligations hidden. */
export const DEFAULT_ON: Record<EventGroup, boolean> = {
  optout: true,
  renewal: true,
  expiry: true,
  option: true,
  obligation: false,
};

/** The legend group of an engine event; null for the decision window (drawn as a bar, under opt-out). */
export function groupOf(type: EventType): EventGroup | null {
  switch (type) {
    case "optout":
      return "optout";
    case "renewal":
      return "renewal";
    case "expiry":
    case "guarantee_expiry":
      return "expiry";
    case "option_opens":
    case "option_closes":
      return "option";
    case "obligation":
      return "obligation";
    default:
      return null;
  }
}

/** The calendar's wording: the opt-out deadline is marked as calculated (prototype events()). */
export function displayLabel(e: { type: EventType; label: string }): string {
  return e.type === "optout" ? `${e.label} (calculated)` : e.label;
}
