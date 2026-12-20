// Loads a renewal brief's inputs for one contract (all queries scoped by org_id): current fields with their
// clauses, the opt-out event, playbook rules, same-category peers and the vendor's share of category spend.
import { and, asc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import type { BriefInput, BriefValue } from "./brief-facts";

const num = (v: unknown) => (v == null || v === "" ? null : Number(v));
const iso = (v: unknown) =>
  v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);

export async function loadBriefInput(
  orgId: string,
  contractId: string,
  today: string,
): Promise<BriefInput | null> {
  const db = getDb();
  const C = schema.contracts;
  const [c] = await db
    .select({
      id: C.id,
      title: C.title,
      type: C.type,
      department: C.department,
      owner: C.ownerName,
      vendor: schema.vendors.name,
      category: schema.vendors.category,
    })
    .from(C)
    .leftJoin(schema.vendors, eq(schema.vendors.id, C.vendorId))
    .where(and(eq(C.orgId, orgId), eq(C.id, contractId)))
    .limit(1);
  if (!c) return null;

  const F = schema.extractedFields;
  const [fields, events, playbook, peerRows, shareRows] = await Promise.all([
    db
      .select({
        key: F.fieldKey,
        lang: F.lang,
        text: F.valueText,
        num: F.valueNum,
        date: F.valueDate,
        bool: F.valueBool,
        trust: F.trust,
        clauseId: F.clauseId,
        documentId: F.documentId,
        clauseNo: schema.clauses.clauseNo,
        docName: schema.documents.name,
      })
      .from(F)
      .leftJoin(schema.clauses, eq(schema.clauses.id, F.clauseId))
      .leftJoin(schema.documents, eq(schema.documents.id, F.documentId))
      .where(and(eq(F.orgId, orgId), eq(F.contractId, contractId), eq(F.isCurrent, true))),
    db
      .select({ date: schema.contractEvents.date })
      .from(schema.contractEvents)
      .where(
        and(
          eq(schema.contractEvents.orgId, orgId),
          eq(schema.contractEvents.contractId, contractId),
          eq(schema.contractEvents.type, "optout"),
        ),
      )
      .orderBy(asc(schema.contractEvents.date)),
    db
      .select({
        clause: schema.playbookRules.clause,
        checks: schema.playbookRules.checkJson,
        preferred: schema.playbookRules.preferred,
        fallback: schema.playbookRules.fallback,
      })
      .from(schema.playbookRules)
      .where(eq(schema.playbookRules.orgId, orgId))
      .orderBy(asc(schema.playbookRules.ord)),
    db.execute(sql`
      select price_increase_pct, price_increase_cap_pct from v_contract_terms
       where org_id = ${orgId} and contract_id <> ${contractId} and price_increase_pct is not null
         and vendor_category is not distinct from ${c.category}`),
    db.execute(sql`
      select coalesce(sum(t.annual_value) filter (where t.vendor_name = ${c.vendor}), 0) as mine,
             coalesce(sum(t.annual_value), 0) as total,
             (select count(*) from vendors v where v.org_id = ${orgId} and v.category = ${c.category}) as vendors
        from v_contract_terms t
       where t.org_id = ${orgId} and t.vendor_category = ${c.category}`),
  ]);

  // One value per field: English first (termsFromRows' rule), "not found" rows left out.
  const values: Record<string, BriefValue> = {};
  const found = fields.filter((f) => f.trust !== "not_found");
  for (const key of new Set(found.map((f) => f.key))) {
    const list = found.filter((f) => f.key === key);
    const f = list.find((x) => x.lang === "en") ?? list[0]!;
    values[key] = {
      num: num(f.num),
      text: f.text,
      date: iso(f.date),
      bool: f.bool,
      ref:
        f.clauseId && f.documentId
          ? {
              clauseId: f.clauseId,
              documentId: f.documentId,
              label: `${f.docName ?? "Document"}${f.clauseNo ? `, clause ${f.clauseNo}` : ""}`,
            }
          : null,
    };
  }
  const notices = found.filter((f) => f.key === "notice_days" && f.trust === "conflict");
  const ar = notices.find((f) => f.lang === "ar");
  const en = notices.find((f) => f.lang === "en");

  const share = (shareRows as unknown as { mine: string; total: string; vendors: string }[])[0];
  const total = Number(share?.total ?? 0);
  return {
    today,
    vendor: c.vendor ?? "Unknown vendor",
    category: c.category,
    title: c.title,
    contractType: c.type,
    department: c.department,
    owner: c.owner,
    values,
    noticeConflict: ar && en ? { ar: Number(ar.num), en: Number(en.num) } : null,
    optOut:
      events.map((e) => iso(e.date)).find((d) => d && d >= today) ?? iso(events[0]?.date) ?? null,
    playbook: playbook.map((p) => ({ clause: p.clause, checks: p.checks })),
    positions: playbook.map((p) => ({
      clause: p.clause,
      preferred: p.preferred,
      fallback: p.fallback,
    })),
    peers: (
      peerRows as unknown as { price_increase_pct: string; price_increase_cap_pct: string | null }[]
    ).map((r) => ({
      increasePct: Number(r.price_increase_pct),
      capPct: num(r.price_increase_cap_pct),
    })),
    share:
      c.category && total > 0
        ? {
            pct: Math.round((Number(share!.mine) / total) * 100),
            multi: Number(share!.vendors) > 1,
          }
        : null,
  };
}
