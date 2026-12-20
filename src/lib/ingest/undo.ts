// Retry and Delete for a document (04: POST /api/documents/:id/retry, DELETE /api/documents/:id).
// Both first take back what the document did to its family: values it superseded become current again,
// and a contract that only this upload created goes away with it.
import { and, eq, inArray, ne } from "drizzle-orm";
import { schema } from "@/lib/db/client";
import { recomputeContract } from "@/lib/dates/recompute";
import type { AnyDb } from "@/lib/seed/run";
import { clearExtraction } from "./extract-step";

const D = schema.documents;
const F = schema.extractedFields;
const C = schema.clauses;
type Doc = typeof D.$inferSelect;

/** Undo the document's effect on its contract. Returns the contract id when the contract still exists. */
async function undo(tx: AnyDb, orgId: string, doc: Doc): Promise<string | null> {
  const clauseIds = (await tx.select({ id: C.id }).from(C).where(and(eq(C.orgId, orgId), eq(C.documentId, doc.id)))).map((c) => c.id);
  await clearExtraction(tx, orgId, doc.id, clauseIds);
  if (!doc.contractId) return null;
  const contractId = doc.contractId;

  // Clauses this document superseded, and the rows citing them.
  const superseded = clauseIds.length
    ? (await tx.select({ id: C.id }).from(C).where(and(eq(C.orgId, orgId), inArray(C.supersededBy, clauseIds)))).map((c) => c.id)
    : [];
  if (superseded.length) await tx.update(C).set({ supersededBy: null }).where(and(eq(C.orgId, orgId), inArray(C.id, superseded)));

  // A field left with no current row gets back its superseded or not_found rows.
  const rows = await tx
    .select({ id: F.id, fieldKey: F.fieldKey, isCurrent: F.isCurrent, clauseId: F.clauseId, trust: F.trust, setBy: F.setBy })
    .from(F)
    .where(and(eq(F.orgId, orgId), eq(F.contractId, contractId)));
  const live = new Set(rows.filter((r) => r.isCurrent).map((r) => r.fieldKey));
  const back = rows.filter(
    (r) => !r.isCurrent && !live.has(r.fieldKey) && (r.trust === "not_found" || (r.clauseId != null && superseded.includes(r.clauseId))),
  );
  if (back.length) await tx.update(F).set({ isCurrent: true }).where(and(eq(F.orgId, orgId), inArray(F.id, back.map((r) => r.id))));

  // A contract created by this upload alone is removed with it.
  const [contract] = await tx.select({ source: schema.contracts.source }).from(schema.contracts).where(and(eq(schema.contracts.orgId, orgId), eq(schema.contracts.id, contractId)));
  const [other] = await tx.select({ id: D.id }).from(D).where(and(eq(D.orgId, orgId), eq(D.contractId, contractId), ne(D.id, doc.id))).limit(1);
  if (contract && contract.source === "upload" && !other) {
    await tx.update(D).set({ contractId: null }).where(and(eq(D.orgId, orgId), eq(D.id, doc.id)));
    await tx.delete(schema.contracts).where(and(eq(schema.contracts.orgId, orgId), eq(schema.contracts.id, contractId)));
    return null;
  }
  return contractId;
}

async function load(db: AnyDb, orgId: string, id: string): Promise<Doc | undefined> {
  const [doc] = await db.select().from(D).where(and(eq(D.orgId, orgId), eq(D.id, id))).limit(1);
  return doc;
}

/** Retry: back to `uploaded` with every step's output cleared; the client then advances it again. */
export async function retryDocument(db: AnyDb, orgId: string, id: string): Promise<{ status: "uploaded" } | null> {
  const doc = await load(db, orgId, id);
  if (!doc) return null;
  await db.transaction(async (tx) => {
    const contractId = await undo(tx, orgId, doc);
    await tx.delete(C).where(and(eq(C.orgId, orgId), eq(C.documentId, doc.id)));
    await tx.delete(schema.pages).where(and(eq(schema.pages.orgId, orgId), eq(schema.pages.documentId, doc.id)));
    await tx
      .update(D)
      .set({
        status: "uploaded",
        statusReason: null,
        contractId: null,
        kind: null,
        pages: null,
        language: "unknown",
        prevailingLanguage: null,
        textSource: null,
        signedDate: null,
        effectiveDate: null,
        dateQuotes: null,
        updatedAt: new Date(),
      })
      .where(and(eq(D.orgId, orgId), eq(D.id, doc.id)));
    if (contractId) await recomputeContract(tx, orgId, contractId);
  });
  return { status: "uploaded" };
}

/** Delete: undo, remove the document (pages, clauses, fields cascade); returns its Storage key. */
export async function removeDocument(db: AnyDb, orgId: string, id: string): Promise<string | null> {
  const doc = await load(db, orgId, id);
  if (!doc) return null;
  await db.transaction(async (tx) => {
    const contractId = await undo(tx, orgId, doc);
    await tx.delete(D).where(and(eq(D.orgId, orgId), eq(D.id, doc.id)));
    if (contractId) await recomputeContract(tx, orgId, contractId);
  });
  return doc.filePath;
}
