// Reads for the Renewals page and its APIs (01 §4.7, 04 "Dates, renewals, reminders"): events with their
// contract and vendor, the event drawer's facts with citations, and the reminder rules. Every query is
// scoped by org_id. The numbers and dates come from contract_events (dates engine) and v_contract_terms.
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { daysBetween } from "../dates/days";
import type { EventType } from "../dates/engine";
import { listContracts } from "../contracts/list";
import type { StatusBadge } from "../contracts/status";
import { summarise, type RenewalSummary, type SummaryEvent } from "./summary";

export interface RenewalEvent {
  id: string;
  contractId: string;
  obligationId: string | null;
  type: EventType;
  date: string;
  endDate: string | null;
  label: string;
  basis: string | null;
  vendor: string;
  contractTitle: string;
}

export interface Cite {
  n: number;
  href: string;
  title: string;
}

export interface DrawerContract {
  id: string;
  vendor: string;
  title: string;
  type: string;
  department: string | null;
  status: StatusBadge;
  signit: boolean;
  start: string | null;
  end: string | null;
  autoRenew: boolean;
  renewalTermMonths: number | null;
  noticeDays: number | null;
  /** In an unresolved conflict, the English value when it differs from the one used. */
  noticeOther: number | null;
  /** The notice period's Arabic and English values disagree and nobody has resolved it yet. */
  noticeConflict: boolean;
  optOut: { date: string; daysLeft: number; basis: string | null } | null;
  breakFrom: string | null;
  breakTo: string | null;
  guaranteeExpiry: string | null;
  guaranteeAmount: number | null;
  annualValue: number | null;
  totalValue: number | null;
  increasePct: number | null;
  increaseCapPct: number | null;
  payment: string | null;
  owner: string | null;
  ownerRole: string | null;
  contactName: string;
  contactEmail: string;
  masterDocId: string | null;
  cites: Partial<Record<"term" | "renewal" | "break" | "guarantee", Cite>>;
}

export interface DrawerObligation {
  id: string;
  contractId: string;
  title: string;
  type: string;
  direction: string;
  due: string | null;
  recurrence: string | null;
  amount: number | null;
  owner: string | null;
  consequence: string | null;
  doneAt: string | null;
  source: { href: string; label: string } | null;
}

export interface ReminderRule {
  id: string;
  daysBefore: number;
  eventKind: string;
  scope: string;
  notify: string;
  channel: string;
  /** How many simulated reminders this rule has planned. */
  planned: number;
}

const num = (v: unknown) => (v == null || v === "" ? null : Number(v));

export async function listEvents(
  orgId: string,
  f: { year?: number; types?: EventType[] } = {},
): Promise<RenewalEvent[]> {
  const E = schema.contractEvents;
  const rows = await getDb()
    .select({
      id: E.id,
      contractId: E.contractId,
      obligationId: E.obligationId,
      type: E.type,
      date: E.date,
      endDate: E.endDate,
      label: E.label,
      basis: E.basis,
      vendor: schema.vendors.name,
      contractTitle: schema.contracts.title,
    })
    .from(E)
    .innerJoin(schema.contracts, eq(schema.contracts.id, E.contractId))
    .leftJoin(schema.vendors, eq(schema.vendors.id, schema.contracts.vendorId))
    .where(
      and(
        eq(E.orgId, orgId),
        f.year
          ? sql`(${E.date} >= ${`${f.year}-01-01`} and ${E.date} < ${`${f.year + 1}-01-01`}
                 or ${E.endDate} >= ${`${f.year}-01-01`} and ${E.date} < ${`${f.year + 1}-01-01`})`
          : undefined,
      ),
    )
    .orderBy(asc(E.date), asc(schema.contracts.createdAt), asc(E.type));
  return rows
    .filter((r) => !f.types?.length || f.types.includes(r.type))
    .map((r) => ({ ...r, vendor: r.vendor ?? "Unknown vendor" }));
}

interface TermsRaw {
  contract_id: string;
  start_date: string | null;
  end_date: string | null;
  auto_renew: boolean | null;
  renewal_term_months: string | null;
  annual_value: string | null;
  total_value: string | null;
  price_increase_pct: string | null;
  price_increase_cap_pct: string | null;
  payment_terms: string | null;
  break_option_from: string | null;
  break_option_to: string | null;
  guarantee_amount: string | null;
  guarantee_expiry: string | null;
  has_conflict: boolean | null;
  owner_role: string | null;
  notices: { lang: string | null; days: number; trust: string }[] | null;
  cites:
    | { key: string; doc: string; clause: string; doc_name: string; clause_no: string | null }[]
    | null;
}

async function termsRows(orgId: string): Promise<TermsRaw[]> {
  return (await getDb().execute(sql`
    select t.contract_id, t.start_date, t.end_date, t.auto_renew, t.renewal_term_months, t.annual_value,
           t.total_value, t.price_increase_pct, t.price_increase_cap_pct, t.payment_terms,
           t.break_option_from, t.break_option_to, t.guarantee_amount, t.guarantee_expiry, t.has_conflict,
           c.owner_role,
           (select json_agg(json_build_object('lang', f.lang, 'days', f.value_num, 'trust', f.trust))
              from extracted_fields f
             where f.org_id = ${orgId} and f.contract_id = c.id and f.is_current
               and f.field_key = 'notice_days' and f.trust <> 'not_found') as notices,
           (select json_agg(json_build_object('key', f.field_key, 'doc', f.document_id, 'clause', f.clause_id,
                                              'doc_name', d.name, 'clause_no', cl.clause_no)
                            order by (f.lang = 'en') desc)
              from extracted_fields f
              join clauses cl on cl.id = f.clause_id
              join documents d on d.id = f.document_id
             where f.org_id = ${orgId} and f.contract_id = c.id and f.is_current
               and f.field_key in ('end_date', 'renewal_term_months', 'auto_renew', 'break_option_from',
                                   'guarantee_expiry')) as cites
      from v_contract_terms t
      join contracts c on c.id = t.contract_id
     where t.org_id = ${orgId}`)) as unknown as TermsRaw[];
}

function citesOf(raw: TermsRaw["cites"]): DrawerContract["cites"] {
  const out: DrawerContract["cites"] = {};
  const make = (n: number, keys: string[]): Cite | undefined => {
    for (const k of keys) {
      const c = raw?.find((x) => x.key === k);
      if (c)
        return {
          n,
          href: `/documents/${c.doc}?clause=${c.clause}`,
          title: `${c.doc_name}${c.clause_no ? `, clause ${c.clause_no}` : ""}`,
        };
    }
  };
  // Numbered as the prototype's evDrawer: term 1, renewal or break 2, guarantee 3.
  const term = make(1, ["end_date"]);
  const renewal = make(2, ["renewal_term_months", "auto_renew"]);
  const brk = make(2, ["break_option_from"]);
  const guarantee = make(3, ["guarantee_expiry"]);
  if (term) out.term = term;
  if (renewal) out.renewal = renewal;
  if (brk) out.break = brk;
  if (guarantee) out.guarantee = guarantee;
  return out;
}

export async function listObligations(orgId: string): Promise<DrawerObligation[]> {
  const O = schema.obligations;
  const rows = await getDb()
    .select({
      id: O.id,
      contractId: O.contractId,
      title: O.title,
      type: O.type,
      direction: O.direction,
      due: O.dueDate,
      recurrence: O.recurrence,
      amount: O.amount,
      owner: O.ownerName,
      consequence: O.consequence,
      doneAt: O.doneAt,
      clauseId: O.clauseId,
      clauseNo: schema.clauses.clauseNo,
      docId: schema.clauses.documentId,
      docName: schema.documents.name,
    })
    .from(O)
    .leftJoin(schema.clauses, eq(schema.clauses.id, O.clauseId))
    .leftJoin(schema.documents, eq(schema.documents.id, schema.clauses.documentId))
    .where(eq(O.orgId, orgId));
  return rows.map((r) => ({
    id: r.id,
    contractId: r.contractId,
    title: r.title,
    type: r.type,
    direction: r.direction,
    due: r.due,
    recurrence: r.recurrence,
    amount: num(r.amount),
    owner: r.owner,
    consequence: r.consequence,
    doneAt: r.doneAt ? String(r.doneAt) : null,
    source:
      r.clauseId && r.docId
        ? {
            href: `/documents/${r.docId}?clause=${r.clauseId}`,
            label: `${r.clauseNo ? `Clause ${r.clauseNo}, ` : ""}${r.docName ?? "document"}`,
          }
        : null,
  }));
}

export async function listRules(orgId: string): Promise<ReminderRule[]> {
  const R = schema.reminderRules;
  const rows = await getDb()
    .select({
      id: R.id,
      daysBefore: R.daysBefore,
      eventKind: R.eventKind,
      scope: R.scope,
      notify: R.notify,
      channel: R.channel,
      planned: sql<number>`(select count(*)::int from reminders m where m.rule_id = reminder_rules.id and m.org_id = ${orgId})`,
    })
    .from(R)
    .where(and(eq(R.orgId, orgId), eq(R.active, true)))
    .orderBy(asc(R.createdAt), desc(R.daysBefore), desc(R.eventKind));
  return rows.map((r) => ({ ...r, planned: Number(r.planned) }));
}

export interface RenewalsData {
  today: string;
  contractCount: number;
  /** Contract ids in the order they were added: the timeline's row order (the prototype's order). */
  contractOrder: string[];
  events: RenewalEvent[];
  contracts: Record<string, DrawerContract>;
  obligations: Record<string, DrawerObligation>;
  rules: ReminderRule[];
  summary: RenewalSummary;
}

/** Drawer facts per contract, keyed by id. */
export async function drawerContracts(
  orgId: string,
  today: string,
  events: RenewalEvent[],
): Promise<Record<string, DrawerContract>> {
  const [rows, terms] = await Promise.all([listContracts(orgId, today), termsRows(orgId)]);
  const byId = new Map(terms.map((t) => [t.contract_id, t]));
  const out: Record<string, DrawerContract> = {};
  for (const r of rows) {
    const t = byId.get(r.id);
    const notices = t?.notices ?? [];
    const inConflict = notices.filter((x) => x.trust === "conflict").length > 1;
    const used = notices.length ? Math.max(...notices.map((x) => Number(x.days))) : null;
    const en = notices.find((x) => x.lang === "en");
    const oo = events.find((e) => e.contractId === r.id && e.type === "optout");
    out[r.id] = {
      id: r.id,
      vendor: r.vendorName,
      title: r.title,
      type: r.type,
      department: r.department === "—" ? null : r.department,
      status: r.status,
      signit: r.source === "Signit",
      start: t?.start_date ?? null,
      end: t?.end_date ?? null,
      autoRenew: !!t?.auto_renew,
      renewalTermMonths: num(t?.renewal_term_months),
      noticeDays: inConflict ? used : en ? Number(en.days) : (num(notices[0]?.days) ?? null),
      noticeOther: inConflict && en && Number(en.days) !== used ? Number(en.days) : null,
      noticeConflict: inConflict,
      optOut: oo ? { date: oo.date, daysLeft: daysBetween(today, oo.date), basis: oo.basis } : null,
      breakFrom: t?.break_option_from ?? null,
      breakTo: t?.break_option_to ?? null,
      guaranteeExpiry: t?.guarantee_expiry ?? null,
      guaranteeAmount: num(t?.guarantee_amount),
      annualValue: num(t?.annual_value),
      totalValue: num(t?.total_value),
      increasePct: num(t?.price_increase_pct),
      increaseCapPct: num(t?.price_increase_cap_pct),
      payment: t?.payment_terms ?? null,
      owner: r.owner || null,
      ownerRole: t?.owner_role ?? null,
      contactName: r.contactName,
      contactEmail: r.contactEmail,
      masterDocId: r.docs[0]?.id ?? null,
      cites: citesOf(t?.cites ?? null),
    };
  }
  return out;
}

/** Summary inputs from the events and contracts (GET /api/renewals/summary and the page). */
export function summaryFrom(
  events: RenewalEvent[],
  contracts: Record<string, DrawerContract>,
  today: string,
  days = 90,
): RenewalSummary {
  const input: SummaryEvent[] = events.map((e) => {
    const c = contracts[e.contractId];
    return {
      type: e.type,
      date: e.date,
      contractId: e.contractId,
      vendor: e.vendor,
      annualValue: c?.annualValue ?? null,
      renewalTermMonths: c?.renewalTermMonths ?? null,
      increasePct: c?.increasePct ?? null,
      hasConflict: !!c?.noticeConflict,
    };
  });
  return summarise(input, today, days);
}

export async function loadRenewals(orgId: string, today: string): Promise<RenewalsData> {
  const C = schema.contracts;
  const [events, obligations, rules, order] = await Promise.all([
    listEvents(orgId),
    listObligations(orgId),
    listRules(orgId),
    getDb()
      .select({ id: C.id })
      .from(C)
      .where(eq(C.orgId, orgId))
      .orderBy(asc(C.createdAt), asc(C.id)),
  ]);
  const contracts = await drawerContracts(orgId, today, events);
  return {
    today,
    contractCount: Object.keys(contracts).length,
    contractOrder: order.map((r) => r.id),
    events,
    contracts,
    obligations: Object.fromEntries(obligations.map((o) => [o.id, o])),
    rules,
    summary: summaryFrom(events, contracts, today),
  };
}
