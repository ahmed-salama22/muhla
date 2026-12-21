// Org-level seed rows that are not contracts: users, playbook, knowledge base, agents, reports,
// integrations, reminder rules. Values come from samples/expected.json (= prototype/data.js); the
// machine-checkable parts (check_json, report specs, trigger kinds) follow 05-AI-PIPELINES §6–§7.
import type { schema } from "../db/client";
import { EXPECTED } from "./data";

type Insert<T extends { $inferInsert: unknown }> = T["$inferInsert"];
type Id = () => string;

const ROLE_BY_TITLE: Record<string, "legal" | "procurement" | "executive"> = {
  legal: "legal",
  procurement: "procurement",
  executive: "executive",
};

export function userRows(orgId: string, id: Id): Insert<typeof schema.users>[] {
  return Object.entries(EXPECTED.users).map(([key, u]) => ({
    id: id(),
    orgId,
    name: u.name,
    initials: u.initials,
    role: ROLE_BY_TITLE[key] ?? "legal",
    title: u.role,
  }));
}

/** One check list per playbook row (05 §7); the prototype's COLS.*.bad rules, as data. */
export const PLAYBOOK_CHECKS: Record<string, object[]> = {
  "Liability cap": [
    {
      field: "liability_cap_amount",
      rule: "missing",
      except_types: ["Insurance policy", "NDA"],
      message: "No cap found: liability may be unlimited",
    },
    {
      field: "liability_cap_amount",
      rule: "ratio_below",
      of: "annual_value",
      value: 1,
      message: "Below playbook: at least 1× yearly fees",
    },
  ],
  "Price increase on renewal": [
    { field: "price_increase_pct", rule: "above", value: 5, message: "Above playbook: at most 5%" },
    {
      field: "price_increase_pct",
      rule: "above_without_cap",
      value: 3,
      cap_field: "price_increase_cap_pct",
      message: "Uncapped increase",
    },
  ],
  "Renewal term": [
    {
      field: "renewal_term_months",
      rule: "at_least",
      value: 36,
      message: "Above playbook: 12 months preferred",
    },
  ],
  "Notice period to stop renewal": [
    { field: "notice_days", rule: "above", value: 90, message: "Above playbook: at most 90 days" },
    { field: "notice_days", rule: "conflict", message: "Languages conflict" },
  ],
  "Data protection": [
    {
      field: "data_protection",
      rule: "equals_when",
      value: "No",
      when_field: "personal_data",
      when_value: true,
      message: "Required: vendor handles personal data",
    },
  ],
  "Termination for convenience": [
    {
      field: "termination_for_convenience",
      rule: "is_false_and_no_break",
      message: "No exit right",
    },
  ],
};

export function playbookRows(orgId: string, id: Id): Insert<typeof schema.playbookRules>[] {
  return EXPECTED.playbook.map((p, i) => {
    const checks = PLAYBOOK_CHECKS[p.clause];
    if (!checks) throw new Error(`Seed: no check_json for playbook rule "${p.clause}"`);
    return {
      id: id(),
      orgId,
      clause: p.clause,
      preferred: p.preferred,
      fallback: p.fallback,
      notAcceptable: p.no,
      appliesTo: p.applies,
      checkJson: checks,
      ord: i,
    };
  });
}

export function lawRows(orgId: string, id: Id): Insert<typeof schema.kbDocuments>[] {
  return EXPECTED.laws.map((l) => ({
    id: id(),
    orgId,
    kind: "law" as const,
    name: l.name,
    jurisdiction: l.juris,
    area: l.area,
    usedByAi: l.used,
    addedAt: l.added,
  }));
}

export function companyDocRows(orgId: string, id: Id): Insert<typeof schema.kbDocuments>[] {
  return EXPECTED.companyDocs.map((d) => ({
    id: id(),
    orgId,
    kind: "company_doc" as const,
    name: d.name,
    area: d.area,
    usedByAi: d.used,
    addedAt: d.added,
  }));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * The prototype's "last run" labels ("Today, 08:00", "19 Dec, 09:40") as a timestamp in Riyadh time
 * (UTC+3), in the year of `today`. null for "Never run".
 */
export function parseLastRun(label: string, today: string): Date | null {
  const year = today.slice(0, 4);
  const m = /^(?:Today|(\d{1,2}) ([A-Z][a-z]{2})), (\d{2}):(\d{2})/.exec(label);
  if (!m) return null;
  const [, day, mon, hh, mm] = m;
  const date =
    day && mon
      ? `${year}-${String(MONTHS.indexOf(mon) + 1).padStart(2, "0")}-${day.padStart(2, "0")}`
      : today;
  return new Date(`${date}T${hh}:${mm}:00+03:00`);
}

/** Agent trigger kinds are the prototype's TRIG list (app.js); params carry the numbers. */
const AGENT_TRIGGERS: Record<string, { kind: string; params: object }> = {
  ag1: { kind: "Days before an opt-out deadline", params: { days: 90 } },
  ag2: {
    kind: "On a schedule (daily, weekly, monthly)",
    params: { every: "week", day: "Sunday", time: "08:00" },
  },
  ag3: { kind: "A new contract is signed on Signit", params: { alsoUploaded: true } },
  ag4: {
    kind: "Days before a guarantee or insurance expires",
    params: { days: 30, of: "guarantee" },
  },
};

/** The prototype's action label → agent_action enum and the recipient shown after the colon. */
function agentAction(label: string): {
  action: "slack" | "teams" | "gmail_team" | "gmail_vendor_draft" | "task";
  recipient: string | null;
} {
  const after = label.includes(":") ? label.slice(label.indexOf(":") + 1).trim() : null;
  if (label.startsWith("Slack")) return { action: "slack", recipient: after };
  if (label.startsWith("Microsoft Teams")) return { action: "teams", recipient: after };
  if (label.startsWith("Gmail draft"))
    return { action: "gmail_vendor_draft", recipient: "Vendor contact" };
  if (label.startsWith("Gmail")) return { action: "gmail_team", recipient: after };
  return { action: "task", recipient: after };
}

export function agentRows(orgId: string, id: Id, today: string): Insert<typeof schema.agents>[] {
  return EXPECTED.agents.map((a, i) => {
    const trig = AGENT_TRIGGERS[a.id];
    if (!trig) throw new Error(`Seed: no trigger kind for agent ${a.id}`);
    const lastRun = parseLastRun(a.last, today);
    return {
      id: id(),
      orgId,
      name: a.name,
      triggerKind: trig.kind,
      triggerText: a.trigger,
      triggerParams: trig.params,
      conditionText: a.cond,
      taskPrompt: a.task,
      ...agentAction(a.action),
      enabled: a.on,
      lastRunAt: lastRun,
      lastResult: lastRun ? (a.last.split("·")[1]?.trim() ?? null) : null,
      // One second apart in the prototype's order (the Agents screen lists them as it does).
      createdAt: new Date(Date.parse(`${today}T08:00:00Z`) + i * 1000),
    };
  });
}

/** ReportSpec for the four prototype reports (05 §6). Validated by zod in T14 (src/lib/reports/spec.ts). */
const REPORT_SPECS: Record<string, object> = {
  r1: {
    supported: true,
    title: "Committed spend by department, 2027",
    metric: "committed_spend",
    groupBy: "department",
    filters: { year: 2027 },
    panels: ["kpis", "bars"],
  },
  r2: {
    supported: true,
    title: "Renewals and expiries in the next 6 months",
    metric: "upcoming_events",
    filters: { withinDays: 182, eventTypes: ["optout", "renewal", "expiry"] },
    panels: ["kpis", "table"],
  },
  r3: {
    supported: true,
    title: "Vendors above half of their category's spend",
    metric: "category_share",
    groupBy: "vendor_category",
    panels: ["bars", "table"],
  },
  r4: {
    supported: true,
    title: "Contracts that break the playbook",
    metric: "playbook_issues",
    panels: ["kpis", "table"],
  },
};

export function reportRows(orgId: string, id: Id, today: string): Insert<typeof schema.reports>[] {
  return EXPECTED.reports.map((r, i) => {
    const spec = REPORT_SPECS[r.id];
    if (!spec) throw new Error(`Seed: no spec for report ${r.id}`);
    return {
      id: id(),
      orgId,
      question: r.q,
      spec,
      lastRunAt: parseLastRun(r.last, today),
      // One second apart: r1 to r4 in the prototype's order.
      createdAt: new Date(Date.parse(`${today}T08:00:00Z`) + i * 1000),
    };
  });
}

const PROVIDERS: Record<string, string> = {
  Signit: "signit",
  "Google Drive": "google_drive",
  "Microsoft OneDrive": "onedrive",
  Slack: "slack",
  Gmail: "gmail",
  "Microsoft Teams": "teams",
};

export function integrationRows(orgId: string, id: Id): Insert<typeof schema.integrations>[] {
  return EXPECTED.integrations.map((i) => {
    const provider = PROVIDERS[i.name];
    if (!provider) throw new Error(`Seed: unknown integration "${i.name}"`);
    return { id: id(), orgId, provider, connected: i.on };
  });
}

/** The prototype's starting reminder rules (app.js `rules`). */
export function reminderRuleRows(orgId: string, id: Id): Insert<typeof schema.reminderRules>[] {
  return [
    {
      daysBefore: 90,
      eventKind: "opt-out deadline",
      scope: "All contracts",
      notify: "Contract owner",
      channel: "Slack",
    },
    {
      daysBefore: 30,
      eventKind: "opt-out deadline",
      scope: "All contracts",
      notify: "Contract owner and Procurement",
      channel: "Email",
    },
    {
      daysBefore: 30,
      eventKind: "expiry (guarantees, insurance)",
      scope: "All contracts",
      notify: "Contract owner",
      channel: "Email",
    },
  ].map((r) => ({ id: id(), orgId, ...r }));
}
