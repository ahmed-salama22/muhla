// AI reports screen (01 §4.10, Simulated). The four saved reports r1-r4 are computed here, in plain code, from
// the seeded database (v_contract_terms, contract_events, playbook flags). Nothing is hard-coded and no AI is
// called: generating a new question is scripted in the UI (r1 for the example question, "Simulated" otherwise).
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { addDays } from "../dates/days";
import { formatDate, formatMoney as money } from "../format";
import { GROUP_COLOR, groupOf } from "../renewals/legend";
import { categoryTotals, loadPortfolio, type PortfolioContract, type TermRef } from "./portfolio";

export interface Kpi {
  label: string;
  value: string;
  hint?: string;
  small?: boolean;
}
export interface Bar {
  label: string;
  value: number;
  text: string;
}
export interface Panel {
  title: string;
  bars?: Bar[];
  lines?: string[];
}
export interface Cell {
  text: string;
  num?: boolean;
  strong?: boolean;
  nowrap?: boolean;
  href?: string;
  dot?: string;
  cite?: TermRef & { n: number };
}
export interface Dashboard {
  kpis: Kpi[];
  panels: Panel[];
  table?: { head: { label: string; num?: boolean }[]; rows: Cell[][] };
}
export interface ReportItem {
  id: string;
  question: string;
  /** "19 Dec, 09:40" or "Today, 08:00" (Riyadh time), as the prototype's labels. */
  lastRun: string;
  dashboard: Dashboard;
}
export interface ReportsData {
  contractCount: number;
  reports: ReportItem[];
}

const bars = (rows: { label: string; value: number }[], pct = false): Bar[] =>
  rows.map((r) => ({ ...r, text: pct ? `${r.value}%` : money(r.value) }));

/** r1: committed spend by department for 2027 (contracts with a value that run into 2027). */
export function committedSpend(list: PortfolioContract[]): Dashboard {
  const live = list.filter((c) => c.value && c.endDate && c.endDate >= "2027-01-01");
  const by: Record<string, number> = {};
  for (const c of live) by[c.department ?? "—"] = (by[c.department ?? "—"] ?? 0) + (c.value ?? 0);
  const data = Object.entries(by)
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
  const total = data.reduce((n, d) => n + d.value, 0);
  const top = data[0];
  return {
    kpis: [
      { label: "Committed in 2027", value: money(total), hint: `${live.length} contracts` },
      {
        label: "Largest department",
        value: top?.label ?? "—",
        hint: top ? money(top.value) : undefined,
      },
      {
        label: "Renews if nobody acts",
        value: money(live.filter((c) => c.autoRenew).reduce((n, c) => n + (c.value ?? 0), 0)),
        hint: "Auto-renewing contracts",
      },
    ],
    panels: [
      { title: "Committed spend by department", bars: bars(data) },
      {
        title: "Largest contracts",
        bars: bars(
          [...live]
            .sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
            .slice(0, 6)
            .map((c) => ({ label: c.vendor, value: c.value ?? 0 })),
        ),
      },
    ],
  };
}

interface EventRow {
  contractId: string;
  type: (typeof schema.contractEvents.$inferSelect)["type"];
  date: string;
  label: string;
}

/** r2: opt-out, renewal, expiry and break-option dates in the next 6 months. */
export function upcomingDates(list: PortfolioContract[], events: EventRow[]): Dashboard {
  const byId = new Map(list.map((c) => [c.id, c]));
  const ev = events.filter((e) => byId.has(e.contractId));
  const optouts = ev.filter((e) => e.type === "optout").length;
  const value = [...new Set(ev.map((e) => e.contractId))].reduce(
    (n, id) => n + (byId.get(id)?.value ?? 0),
    0,
  );
  return {
    kpis: [
      { label: "Dates in the next 6 months", value: String(ev.length) },
      { label: "Opt-out deadlines", value: String(optouts) },
      { label: "Yearly value at stake", value: money(value) },
    ],
    panels: [],
    table: {
      head: [
        { label: "Date" },
        { label: "Vendor" },
        { label: "What happens" },
        { label: "Yearly value", num: true },
      ],
      rows: ev.map((e) => {
        const c = byId.get(e.contractId)!;
        const g = groupOf(e.type);
        return [
          { text: formatDate(e.date), nowrap: true },
          {
            text: c.vendor,
            strong: true,
            href: c.masterDocId ? `/documents/${c.masterDocId}` : undefined,
          },
          { text: e.label, dot: g ? GROUP_COLOR[g] : undefined },
          { text: money(c.value), num: true },
        ];
      }),
    },
  };
}

/** r3: vendors' share of their category's spend, for categories with more than one vendor. */
export function categoryShare(
  list: PortfolioContract[],
  vendorsInCategory: Record<string, number>,
): Dashboard {
  const tot = categoryTotals(list);
  const byVendor = new Map<
    string,
    { name: string; category: string; yearly: number; value: number; critical: boolean }
  >();
  for (const c of list) {
    if (!c.vendorId || !c.category) continue;
    const v = byVendor.get(c.vendorId) ?? {
      name: c.vendor,
      category: c.category,
      yearly: 0,
      value: 0,
      critical: c.critical,
    };
    if (!c.oneOff) v.yearly += c.value ?? 0;
    v.value += c.value ?? 0;
    byVendor.set(c.vendorId, v);
  }
  const rows = [...byVendor.values()]
    .filter((v) => (vendorsInCategory[v.category] ?? 0) > 1 && tot[v.category])
    .map((v) => ({ ...v, share: Math.round((v.yearly / tot[v.category]!) * 100) }))
    .sort((a, b) => b.share - a.share);
  return {
    kpis: [],
    panels: [
      {
        title: "Share of category spend",
        bars: bars(
          rows.map((r) => ({ label: r.name, value: r.share })),
          true,
        ),
      },
      {
        title: "Above 50% of their category",
        lines: rows
          .filter((r) => r.share > 50)
          .map(
            (r) =>
              `${r.name} holds ${r.share}% of ${r.category} spend (${money(r.value)} a year)${r.critical ? " and runs a critical service" : ""}.`,
          ),
      },
    ],
  };
}

const COLUMNS: { field: string; label: string }[] = [
  { field: "liability_cap_amount", label: "Liability cap" },
  { field: "price_increase_pct", label: "Price increase" },
  { field: "notice_days", label: "Notice to stop renewal" },
  { field: "renewal_term_months", label: "Renewal term" },
  { field: "termination_for_convenience", label: "Termination" },
  { field: "data_protection", label: "Data protection" },
];
const CITE_FIELD: Record<string, string> = {
  termination_for_convenience: "termination_summary",
};

/** r4: contracts that break the playbook, and on what (NDAs are not checked, as the prototype). */
export function playbookIssues(list: PortfolioContract[]): Dashboard {
  const rows: Cell[][] = [];
  const perColumn: Record<string, number> = {};
  const affected = new Set<string>();
  let n = 0;
  for (const c of list.filter((x) => x.type !== "NDA")) {
    for (const col of COLUMNS) {
      const flag = [...c.flags]
        .sort((a, b) => Number(b.rule === "conflict") - Number(a.rule === "conflict"))
        .find((f) => f.field === col.field);
      if (!flag) continue;
      n += 1;
      affected.add(c.id);
      perColumn[col.label] = (perColumn[col.label] ?? 0) + 1;
      const ref = c.fields[CITE_FIELD[col.field] ?? col.field]?.ref ?? null;
      rows.push([
        { text: c.vendor, strong: true },
        { text: col.label },
        { text: flag.message },
        ref ? { text: "", cite: { n, ...ref } } : { text: "—" },
      ]);
    }
  }
  const common = Object.entries(perColumn).sort((a, b) => b[1] - a[1])[0];
  return {
    kpis: [
      { label: "Playbook issues", value: String(n) },
      { label: "Contracts affected", value: String(affected.size) },
      { label: "Most common", value: common?.[0] ?? "—", small: true },
    ],
    panels: [],
    table: {
      head: [{ label: "Vendor" }, { label: "Clause" }, { label: "Issue" }, { label: "Source" }],
      rows,
    },
  };
}

/** "Today, 08:00" or "19 Dec, 09:40", in Riyadh time (UTC+3), as the prototype's labels. */
export function lastRunLabel(at: Date | string | null, today: string): string {
  if (!at) return "Never run";
  const riyadh = new Date(new Date(at).getTime() + 3 * 3600_000).toISOString();
  const [date, time] = [riyadh.slice(0, 10), riyadh.slice(11, 16)];
  if (date === today) return `Today, ${time}`;
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${Number(date.slice(8, 10))} ${MON[Number(date.slice(5, 7)) - 1]}, ${time}`;
}

export async function loadReports(orgId: string, today: string): Promise<ReportsData> {
  const db = getDb();
  const E = schema.contractEvents;
  const [list, saved, events, vendors] = await Promise.all([
    loadPortfolio(orgId),
    db
      .select()
      .from(schema.reports)
      .where(eq(schema.reports.orgId, orgId))
      .orderBy(asc(schema.reports.createdAt), asc(schema.reports.id)),
    db
      .select({ contractId: E.contractId, type: E.type, date: E.date, label: E.label })
      .from(E)
      .where(and(eq(E.orgId, orgId), gte(E.date, today), lte(E.date, addDays(today, 182))))
      .orderBy(asc(E.date), asc(E.type)),
    db
      .select({ category: schema.vendors.category })
      .from(schema.vendors)
      .where(eq(schema.vendors.orgId, orgId)),
  ]);
  const inCat: Record<string, number> = {};
  for (const v of vendors) inCat[v.category] = (inCat[v.category] ?? 0) + 1;
  // r2 lists the dates a person must act on: opt-out, renewal or end, expiry, and a break option opening.
  const wanted = new Set(["optout", "renewal", "expiry", "guarantee_expiry", "option_opens"]);
  const upcoming = events
    .filter((e) => wanted.has(e.type))
    .map((e) => ({ ...e, date: String(e.date).slice(0, 10) }));
  // The stored spec's metric (05 §6) picks the compiler; the saved order gives the ids r1, r2, ...
  const compile: Record<string, () => Dashboard> = {
    committed_spend: () => committedSpend(list),
    upcoming_events: () => upcomingDates(list, upcoming),
    category_share: () => categoryShare(list, inCat),
    playbook_issues: () => playbookIssues(list),
  };
  const reports: ReportItem[] = [];
  for (const r of saved) {
    const metric = (r.spec as { metric?: string } | null)?.metric ?? "";
    const build = compile[metric];
    if (!build) continue;
    reports.push({
      id: `r${reports.length + 1}`,
      question: r.question,
      lastRun: lastRunLabel(r.lastRunAt, today),
      dashboard: build(),
    });
  }
  return { contractCount: list.length, reports };
}
