// The Check step of the upload pipeline (05 §4): code-only checks on what Extract wrote, the amendment
// order inside the family (rule 6), the document's final status, then the playbook check and the dates.
import { and, eq, inArray, ne, or, isNull } from "drizzle-orm";
import { schema } from "@/lib/db/client";
import { recomputeContract } from "@/lib/dates/recompute";
import { checkContract, termsFromRows, type Flag } from "@/lib/playbook/check";
import type { AnyDb } from "@/lib/seed/run";
import { checkRows, valuesFound, type CheckClause } from "./check";
import { MAX_ILLEGIBLE } from "./read";
import type { AdvanceResult } from "./pipeline";

const D = schema.documents;
const F = schema.extractedFields;
type Doc = typeof D.$inferSelect;

export async function runCheck(db: AnyDb, orgId: string, doc: Doc): Promise<AdvanceResult> {
  const contractId = doc.contractId;
  if (!contractId) {
    const reason = "Mohla couldn't file this document under a contract";
    await db.update(D).set({ status: "needs_review", statusReason: reason, updatedAt: new Date() }).where(and(eq(D.orgId, orgId), eq(D.id, doc.id)));
    return { status: "needs_review", step: "check", reason };
  }
  const [rows, clauseRows, pageRows] = await Promise.all([
    db.select().from(F).where(and(eq(F.orgId, orgId), eq(F.documentId, doc.id))).orderBy(F.fieldKey, F.lang),
    db
      .select({ id: schema.clauses.id, clauseNo: schema.clauses.clauseNo, text: schema.clauses.text })
      .from(schema.clauses)
      .where(and(eq(schema.clauses.orgId, orgId), eq(schema.clauses.documentId, doc.id))),
    db.select({ pageNo: schema.pages.pageNo, quality: schema.pages.quality }).from(schema.pages).where(and(eq(schema.pages.orgId, orgId), eq(schema.pages.documentId, doc.id))),
  ]);
  const clauses = new Map<string, CheckClause>(clauseRows.map((c) => [c.id, { clauseNo: c.clauseNo, text: c.text }]));
  const hardPages = pageRows
    .filter((p) => Number((p.quality as { illegibleRatio?: number } | null)?.illegibleRatio ?? 0) > MAX_ILLEGIBLE)
    .map((p) => p.pageNo)
    .sort((a, b) => a - b);
  const prevailing = doc.prevailingLanguage === "ar" || doc.prevailingLanguage === "en" ? doc.prevailingLanguage : null;
  const langRow = rows.find((r) => r.fieldKey === "prevailing_language" && r.clauseId) ?? rows.find((r) => r.fieldKey === "contract_language" && r.clauseId);
  const checkInput = rows.map((r) => ({ ...r, found: r.trust !== "not_found", note: r.trustReason }));
  const result = checkRows(checkInput, clauses, {
    prevailing,
    prevailingClause: langRow?.clauseId ? (clauses.get(langRow.clauseId)?.clauseNo ?? null) : null,
    hardPages,
  });

  const flags = await db.transaction(async (tx) => {
    for (const u of result.updates) {
      await tx.update(F).set({ trust: u.trust, trustReason: u.trustReason, conflictGroup: u.conflictGroup }).where(and(eq(F.orgId, orgId), eq(F.id, u.id)));
    }
    await applyFamilyOrder(tx, orgId, contractId, doc);
    await tx
      .update(D)
      .set({ status: result.status, statusReason: result.reason, updatedAt: new Date() })
      .where(and(eq(D.orgId, orgId), eq(D.id, doc.id)));
    await recomputeContract(tx, orgId, contractId);
    return playbookFlags(tx, orgId, contractId);
  });

  return {
    status: result.status,
    step: "check",
    reason: result.reason,
    contractId,
    valuesFound: valuesFound(result.updates, checkInput),
    groupedWith: await groupedWith(db, orgId, contractId, doc.id),
    playbookFlags: flags.map((f) => f.message),
  };
}

/** The vendor (or title) of the family this document joined, or null when it is the only document. */
export async function groupedWith(db: AnyDb, orgId: string, contractId: string, documentId: string): Promise<string | null> {
  const [other] = await db
    .select({ id: D.id })
    .from(D)
    .where(and(eq(D.orgId, orgId), eq(D.contractId, contractId), ne(D.id, documentId)))
    .limit(1);
  if (!other) return null;
  const [c] = await db
    .select({ title: schema.contracts.title, vendor: schema.vendors.name })
    .from(schema.contracts)
    .leftJoin(schema.vendors, eq(schema.vendors.id, schema.contracts.vendorId))
    .where(and(eq(schema.contracts.orgId, orgId), eq(schema.contracts.id, contractId)));
  return c ? (c.vendor ?? c.title) : null;
}

const docDate = (d: { effectiveDate: string | null; signedDate: string | null }) => d.effectiveDate ?? d.signedDate;

/**
 * Rule 6: in a family, the document with the later effective date wins a field. The loser's rows become
 * is_current=false and its clause gets superseded_by. A not_found row never hides a value another document
 * found. A person's edit counts as the newest value until a later document changes the field.
 */
export async function applyFamilyOrder(tx: AnyDb, orgId: string, contractId: string, doc: Doc): Promise<void> {
  const current = await tx
    .select({
      id: F.id,
      fieldKey: F.fieldKey,
      documentId: F.documentId,
      clauseId: F.clauseId,
      trust: F.trust,
      effectiveDate: D.effectiveDate,
      signedDate: D.signedDate,
    })
    .from(F)
    .leftJoin(D, eq(D.id, F.documentId))
    .where(and(eq(F.orgId, orgId), eq(F.contractId, contractId), eq(F.isCurrent, true)));

  const mineDate = docDate(doc);
  const retire = new Set<string>();
  const supersede: { clauseId: string; by: string }[] = [];
  // A value that failed Check never replaces a checked value from another document: it is kept for the
  // record (is_current=false) and the earlier value stays (first live run: a low-confidence "start date"
  // from Hayat Amendment 2 would have replaced the master's).
  const othersHave = (key: string) => current.some((r) => r.fieldKey === key && r.documentId !== doc.id && r.trust !== "not_found");
  for (const r of current)
    if (r.documentId === doc.id && r.trust === "needs_review" && othersHave(r.fieldKey)) retire.add(r.id);
  const mine = current.filter((r) => r.documentId === doc.id && r.trust !== "not_found" && !retire.has(r.id));

  for (const key of new Set(mine.map((r) => r.fieldKey))) {
    const ours = mine.filter((r) => r.fieldKey === key);
    const theirs = current.filter((r) => r.fieldKey === key && r.documentId !== doc.id && r.trust !== "not_found");
    for (const t of theirs) {
      const theirDate = t.documentId ? docDate(t) : null;
      // Unknown dates: the newer upload wins (it was filed into an existing family on purpose).
      const oursLater = !mineDate || !theirDate || mineDate >= theirDate;
      if (oursLater) {
        retire.add(t.id);
        if (t.clauseId && ours[0]?.clauseId && t.clauseId !== ours[0].clauseId) supersede.push({ clauseId: t.clauseId, by: ours[0].clauseId });
      } else ours.forEach((o) => retire.add(o.id));
    }
  }
  // Not-found rows give way to any value found for the same field in the family.
  const foundKeys = new Set(current.filter((r) => r.trust !== "not_found" && !retire.has(r.id)).map((r) => r.fieldKey));
  for (const r of current) if (r.trust === "not_found" && foundKeys.has(r.fieldKey)) retire.add(r.id);

  if (retire.size) await tx.update(F).set({ isCurrent: false }).where(and(eq(F.orgId, orgId), inArray(F.id, [...retire])));
  for (const s of supersede) {
    await tx
      .update(schema.clauses)
      .set({ supersededBy: s.by })
      .where(and(eq(schema.clauses.orgId, orgId), eq(schema.clauses.id, s.clauseId), or(isNull(schema.clauses.supersededBy), ne(schema.clauses.supersededBy, s.by))));
  }
}

async function playbookFlags(tx: AnyDb, orgId: string, contractId: string): Promise<Flag[]> {
  const [contract] = await tx.select({ type: schema.contracts.type }).from(schema.contracts).where(and(eq(schema.contracts.orgId, orgId), eq(schema.contracts.id, contractId)));
  const [rows, rules] = await Promise.all([
    tx
      .select({ fieldKey: F.fieldKey, lang: F.lang, valueText: F.valueText, valueNum: F.valueNum, valueDate: F.valueDate, valueBool: F.valueBool, trust: F.trust })
      .from(F)
      .where(and(eq(F.orgId, orgId), eq(F.contractId, contractId), eq(F.isCurrent, true))),
    tx.select({ clause: schema.playbookRules.clause, checks: schema.playbookRules.checkJson }).from(schema.playbookRules).where(eq(schema.playbookRules.orgId, orgId)).orderBy(schema.playbookRules.ord),
  ]);
  return checkContract(termsFromRows(rows, contract?.type ?? ""), rules);
}
