// One read of the whole portfolio for the Simulated screens (Quick Search compare, Vendors, AI reports):
// every contract's current terms with the clause each came from, its playbook flags and its key date.
// Plain code over v_contract_terms, extracted_fields and playbook_rules; every query is scoped by org_id.
import { asc, eq, and, sql } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { keyDate, type KeyDate } from "../contracts/status";
import { checkContract, termsFromRows, type Flag, type TermRow } from "../playbook/check";

export interface TermRef {
  href: string;
  title: string;
}

export interface PortfolioContract {
  id: string;
  vendorId: string | null;
  vendor: string;
  category: string | null;
  critical: boolean;
  title: string;
  type: string;
  department: string | null;
  /** Yearly value, or the contract's total for a one-off contract (the prototype's `annual` + `oneOff`). */
  value: number | null;
  oneOff: boolean;
  endDate: string | null;
  autoRenew: boolean;
  renewalTermMonths: number | null;
  noticeDays: number | null;
  conflict: { ar: number; en: number } | null;
  key: KeyDate | null;
  masterDocId: string | null;
  /** Current value per field, English row first, with the clause it came from. */
  fields: Record<
    string,
    { num: number | null; text: string | null; bool: boolean | null; ref: TermRef | null }
  >;
  flags: Flag[];
}

const num = (v: unknown) => (v == null || v === "" ? null : Number(v));

interface Raw {
  contract_id: string;
  vendor_id: string | null;
  vendor_name: string | null;
  vendor_category: string | null;
  vendor_critical: boolean | null;
  title: string;
  type: string;
  department: string | null;
  annual_value: string | null;
  total_value: string | null;
  end_date: string | null;
  auto_renew: boolean | null;
  renewal_term_months: string | null;
  notice_days: string | null;
  break_option_to: string | null;
  guarantee_expiry: string | null;
}

/** Portfolio in the order contracts were added (the prototype's order). */
export async function loadPortfolio(orgId: string): Promise<PortfolioContract[]> {
  const db = getDb();
  const F = schema.extractedFields;
  const [rows, fields, rules, masters] = await Promise.all([
    db.execute(sql`
      select t.contract_id, t.vendor_id, t.vendor_name, t.vendor_category, t.vendor_critical, t.title, t.type,
             t.department, t.annual_value, t.total_value, t.end_date, t.auto_renew, t.renewal_term_months,
             t.notice_days, t.break_option_to, t.guarantee_expiry
        from v_contract_terms t join contracts c on c.id = t.contract_id
       where t.org_id = ${orgId}
       order by c.created_at, c.id`) as unknown as Promise<Raw[]>,
    db
      .select({
        contractId: F.contractId,
        fieldKey: F.fieldKey,
        lang: F.lang,
        valueText: F.valueText,
        valueNum: F.valueNum,
        valueDate: F.valueDate,
        valueBool: F.valueBool,
        trust: F.trust,
        clauseId: F.clauseId,
        documentId: F.documentId,
        clauseNo: schema.clauses.clauseNo,
        docName: schema.documents.name,
      })
      .from(F)
      .leftJoin(schema.clauses, eq(schema.clauses.id, F.clauseId))
      .leftJoin(schema.documents, eq(schema.documents.id, F.documentId))
      .where(and(eq(F.orgId, orgId), eq(F.isCurrent, true))),
    db
      .select({ clause: schema.playbookRules.clause, checks: schema.playbookRules.checkJson })
      .from(schema.playbookRules)
      .where(eq(schema.playbookRules.orgId, orgId))
      .orderBy(asc(schema.playbookRules.ord)),
    db.execute(sql`
      select distinct on (contract_id) contract_id, id from documents
       where org_id = ${orgId} and contract_id is not null
       order by contract_id, (kind <> 'master'), signed_date, created_at`) as unknown as Promise<
      { contract_id: string; id: string }[]
    >,
  ]);
  const masterOf = new Map(masters.map((m) => [m.contract_id, m.id]));
  const byContract = new Map<string, typeof fields>();
  for (const f of fields) {
    if (!f.contractId) continue;
    const list = byContract.get(f.contractId) ?? [];
    list.push(f);
    byContract.set(f.contractId, list);
  }
  return rows.map((r) => {
    const list = byContract.get(r.contract_id) ?? [];
    const termRows: TermRow[] = list.map((f) => ({
      fieldKey: f.fieldKey,
      lang: f.lang,
      valueText: f.valueText,
      valueNum: f.valueNum,
      valueDate: f.valueDate ? String(f.valueDate).slice(0, 10) : null,
      valueBool: f.valueBool,
      trust: f.trust,
    }));
    const found = list.filter((f) => f.trust !== "not_found");
    const out: PortfolioContract["fields"] = {};
    for (const key of new Set(found.map((f) => f.fieldKey))) {
      const same = found.filter((f) => f.fieldKey === key);
      const f = same.find((x) => x.lang === "en") ?? same[0]!;
      out[key] = {
        num: num(f.valueNum),
        text: f.valueText,
        bool: f.valueBool,
        ref:
          f.clauseId && f.documentId
            ? {
                href: `/documents/${f.documentId}?clause=${f.clauseId}`,
                title: `${f.docName ?? "Document"}${f.clauseNo ? `, clause ${f.clauseNo}` : ""}`,
              }
            : null,
      };
    }
    const nc = found.filter((f) => f.fieldKey === "notice_days" && f.trust === "conflict");
    const ar = nc.find((f) => f.lang === "ar");
    const en = nc.find((f) => f.lang === "en");
    const annual = num(r.annual_value);
    const total = num(r.total_value);
    const autoRenew = !!r.auto_renew;
    return {
      id: r.contract_id,
      vendorId: r.vendor_id,
      vendor: r.vendor_name ?? "Unknown vendor",
      category: r.vendor_category,
      critical: !!r.vendor_critical,
      title: r.title,
      type: r.type,
      department: r.department,
      value: annual ?? total,
      oneOff: annual == null && total != null,
      endDate: r.end_date,
      autoRenew,
      renewalTermMonths: num(r.renewal_term_months),
      noticeDays: num(r.notice_days),
      conflict: ar && en ? { ar: Number(ar.valueNum), en: Number(en.valueNum) } : null,
      key: keyDate({
        type: r.type,
        endDate: r.end_date,
        autoRenew,
        noticeDays: num(r.notice_days),
        breakOptionTo: r.break_option_to,
        guaranteeExpiry: r.guarantee_expiry,
      }),
      masterDocId: masterOf.get(r.contract_id) ?? null,
      fields: out,
      flags: checkContract(termsFromRows(termRows, r.type), rules),
    };
  });
}

/** Category spend: contracts with a yearly value (one-off works do not count), as the prototype's catTot. */
export function categoryTotals(list: PortfolioContract[]): Record<string, number> {
  const tot: Record<string, number> = {};
  for (const c of list) {
    if (c.oneOff || !c.value || !c.category) continue;
    tot[c.category] = (tot[c.category] ?? 0) + c.value;
  }
  return tot;
}

/** How many contracts the org holds (the first-day state shows when it is zero). */
export async function countContracts(orgId: string): Promise<number> {
  const rows = (await getDb().execute(
    sql`select count(*)::int as n from contracts where org_id = ${orgId}`,
  )) as unknown as { n: number }[];
  return Number(rows[0]?.n ?? 0);
}
