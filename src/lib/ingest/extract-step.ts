// The Extract step of the upload pipeline: ask Sonnet for the terms, store them as unchecked rows
// (trust ai_read / not_found), clause topics and obligations; the Check step then decides the trust.
import { and, eq, inArray } from "drizzle-orm";
import { AiOutputError, modelFor } from "@/lib/ai/gateway";
import { PROMPT_VERSION } from "@/lib/ai/prompts/extract";
import { schema } from "@/lib/db/client";
import type { AnyDb } from "@/lib/seed/run";
import { extractDocument, extractionRows, familyValues, loadClauses } from "./extract";
import type { AdvanceResult } from "./pipeline";

const D = schema.documents;
type Doc = typeof D.$inferSelect;

/** Delete what an earlier Extract of this document wrote (fields, obligations, topics). */
export async function clearExtraction(tx: AnyDb, orgId: string, documentId: string, clauseIds: string[]): Promise<void> {
  await tx.delete(schema.extractedFields).where(and(eq(schema.extractedFields.orgId, orgId), eq(schema.extractedFields.documentId, documentId)));
  if (clauseIds.length) {
    await tx.delete(schema.obligations).where(and(eq(schema.obligations.orgId, orgId), inArray(schema.obligations.clauseId, clauseIds)));
    await tx.update(schema.clauses).set({ topic: null }).where(and(eq(schema.clauses.orgId, orgId), inArray(schema.clauses.id, clauseIds)));
  }
}

export async function runExtract(db: AnyDb, orgId: string, doc: Doc): Promise<AdvanceResult> {
  const contractId = doc.contractId;
  const clauses = await loadClauses(db, orgId, doc.id);
  const review = async (reason: string): Promise<AdvanceResult> => {
    await db.update(D).set({ status: "needs_review", statusReason: reason, updatedAt: new Date() }).where(and(eq(D.orgId, orgId), eq(D.id, doc.id)));
    return { status: "needs_review", step: "extract", reason, contractId };
  };
  if (!contractId || !clauses.length) return review("Mohla found no clauses to read in this document");

  const family = await familyValues(db, orgId, contractId, doc.id);
  let out;
  try {
    out = await extractDocument(orgId, { kind: doc.kind, clauses, family });
  } catch (e) {
    if (!(e instanceof AiOutputError)) throw e;
    return review("Mohla couldn't read the terms of this document");
  }
  const ex = extractionRows(out, clauses, doc.kind);
  const model = modelFor("extract");

  await db.transaction(async (tx) => {
    await clearExtraction(tx, orgId, doc.id, clauses.map((c) => c.id));
    if (ex.fields.length) {
      await tx.insert(schema.extractedFields).values(
        ex.fields.map((f) => ({
          orgId,
          contractId,
          documentId: doc.id,
          fieldKey: f.fieldKey,
          lang: f.lang,
          valueText: f.valueText,
          valueNum: f.valueNum,
          valueDate: f.valueDate,
          valueBool: f.valueBool,
          valueJson: f.valueJson,
          unit: f.unit,
          quote: f.quote,
          clauseId: f.clauseId,
          page: f.page,
          confidence: f.confidence,
          // Unchecked until the Check step; the note waits in trust_reason.
          trust: f.found ? ("ai_read" as const) : ("not_found" as const),
          trustReason: f.note,
          setBy: "ai",
          model,
          promptVersion: PROMPT_VERSION,
        })),
      );
    }
    for (const t of ex.topics) {
      await tx.update(schema.clauses).set({ topic: t.topic }).where(and(eq(schema.clauses.orgId, orgId), eq(schema.clauses.id, t.clauseId)));
    }
    if (ex.obligations.length) {
      await tx.insert(schema.obligations).values(ex.obligations.map((o) => ({ ...o, orgId, contractId, trust: "ai_read" as const })));
    }
    await tx
      .update(D)
      .set({
        prevailingLanguage: ex.prevailingLanguage,
        dateQuotes: ex.dateQuotes,
        // Dates with a checked quote replace Classify's first reading.
        ...(ex.dateQuotes.signed ? { signedDate: ex.dateQuotes.signed.date } : {}),
        ...(ex.dateQuotes.effective ? { effectiveDate: ex.dateQuotes.effective.date } : {}),
        status: "checking",
        updatedAt: new Date(),
      })
      .where(and(eq(D.orgId, orgId), eq(D.id, doc.id)));
  });
  return { status: "checking", step: "extract", reason: doc.statusReason, contractId };
}
