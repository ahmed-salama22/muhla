// Agents, Knowledge base and Integrations (01 §4.11-4.13, Simulated): read-only reads of the seeded org tables.
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { lastRunLabel } from "./reports";

export interface AgentCard {
  id: string;
  name: string;
  trigger: string;
  condition: string;
  task: string;
  sendsTo: string;
  on: boolean;
  last: string;
}

const SENDS: Record<string, string> = {
  slack: "Slack",
  teams: "Microsoft Teams",
  gmail_team: "Gmail",
};

export async function loadAgents(orgId: string, today: string): Promise<AgentCard[]> {
  const rows = await getDb()
    .select()
    .from(schema.agents)
    .where(eq(schema.agents.orgId, orgId))
    .orderBy(asc(schema.agents.createdAt), asc(schema.agents.id));
  return rows.map((a) => {
    const base = a.lastRunAt ? lastRunLabel(a.lastRunAt, today) : "Never run";
    return {
      id: a.id,
      name: a.name,
      trigger: a.triggerText,
      condition: a.conditionText ?? "Included in the trigger",
      task: a.taskPrompt,
      sendsTo:
        a.action === "gmail_vendor_draft"
          ? "Gmail draft to the vendor contact (a person sends it)"
          : a.action === "task"
            ? "Task in Mohla"
            : `${SENDS[a.action] ?? a.action}${a.recipient ? `: ${a.recipient}` : ""}`,
      on: a.enabled,
      last: a.lastResult && a.lastRunAt ? `${base} · ${a.lastResult}` : base,
    };
  });
}

export interface PlaybookRow {
  id: string;
  clause: string;
  preferred: string;
  fallback: string | null;
  notAcceptable: string | null;
  appliesTo: string;
}
export interface KbDoc {
  id: string;
  name: string;
  jurisdiction: string | null;
  area: string | null;
  usedByAi: boolean;
  added: string;
}

export async function loadPlaybook(orgId: string): Promise<PlaybookRow[]> {
  const rows = await getDb()
    .select()
    .from(schema.playbookRules)
    .where(eq(schema.playbookRules.orgId, orgId))
    .orderBy(asc(schema.playbookRules.ord));
  return rows.map((r) => ({
    id: r.id,
    clause: r.clause,
    preferred: r.preferred,
    fallback: r.fallback,
    notAcceptable: r.notAcceptable,
    appliesTo: r.appliesTo,
  }));
}

export async function loadKbDocs(orgId: string, kind: "law" | "company_doc"): Promise<KbDoc[]> {
  const K = schema.kbDocuments;
  const rows = await getDb()
    .select()
    .from(K)
    .where(eq(K.orgId, orgId))
    .orderBy(asc(K.addedAt), asc(K.name));
  return rows
    .filter((r) => r.kind === kind)
    .map((r) => ({
      id: r.id,
      name: r.name,
      jurisdiction: r.jurisdiction,
      area: r.area,
      usedByAi: r.usedByAi,
      added: String(r.addedAt).slice(0, 10),
    }));
}

export interface IntegrationCard {
  provider: string;
  name: string;
  icon: string;
  desc: string;
  connected: boolean;
}

// Prototype M.integrations, in its order; `connected` comes from the integrations table (simulated).
const INTEGRATIONS: Omit<IntegrationCard, "connected">[] = [
  {
    provider: "signit",
    name: "Signit",
    icon: "fa-solid fa-file-signature",
    desc: "Contracts arrive at the moment of signing.",
  },
  {
    provider: "google_drive",
    name: "Google Drive",
    icon: "fa-brands fa-google-drive",
    desc: "Import contracts from shared folders.",
  },
  {
    provider: "onedrive",
    name: "Microsoft OneDrive",
    icon: "fa-brands fa-microsoft",
    desc: "Import contracts from OneDrive and SharePoint.",
  },
  {
    provider: "slack",
    name: "Slack",
    icon: "fa-brands fa-slack",
    desc: "Agents post alerts and briefs to channels and DMs.",
  },
  {
    provider: "gmail",
    name: "Gmail",
    icon: "fa-solid fa-envelope",
    desc: "Agents send emails or save drafts.",
  },
  {
    provider: "teams",
    name: "Microsoft Teams",
    icon: "fa-brands fa-microsoft",
    desc: "Agents post to Teams channels.",
  },
];

export async function loadIntegrations(orgId: string | null): Promise<IntegrationCard[]> {
  const rows = orgId
    ? await getDb().select().from(schema.integrations).where(eq(schema.integrations.orgId, orgId))
    : [];
  const on = new Map(rows.map((r) => [r.provider, r.connected]));
  return INTEGRATIONS.map((i) => ({ ...i, connected: on.get(i.provider) ?? false }));
}
