// Documents for the viewer and the Pending review tab (04: GET /api/documents, /api/documents/:id).
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Box } from "../pdf/boxes";
import type { Word } from "../pdf/text-layer";
import { getDb, schema } from "../db/client";
import { docKindLabel } from "../contracts/labels";
import { formatDate } from "../format";

export interface DocumentClause {
  id: string;
  clauseNo: string | null;
  heading: string | null;
  text: string;
  lang: "ar" | "en";
  pairClauseId: string | null;
  pageFrom: number | null;
  boxes: Box[] | null;
}

export interface DocumentDetail {
  document: {
    id: string;
    name: string;
    kind: string;
    date: string;
    pages: number | null;
    mime: string;
    fileName: string;
    textSource: string | null;
    language: string;
    status: string;
    statusReason: string | null;
    contractId: string | null;
    isScan: boolean;
  };
  pages: { pageNo: number; text: string; words: Word[] | null }[];
  clauses: DocumentClause[];
  /** Short-lived signed URL of the original file (null when Storage is not reachable). */
  fileUrl: string | null;
}

export async function getDocumentDetail(
  orgId: string,
  id: string,
  signUrl: (path: string) => Promise<string | null>,
): Promise<DocumentDetail | null> {
  const db = getDb();
  const [d] = await db
    .select()
    .from(schema.documents)
    .where(and(eq(schema.documents.orgId, orgId), eq(schema.documents.id, id)))
    .limit(1);
  if (!d) return null;
  const [pages, clauses, fileUrl] = await Promise.all([
    db
      .select({
        pageNo: schema.pages.pageNo,
        text: schema.pages.text,
        words: schema.pages.words,
      })
      .from(schema.pages)
      .where(and(eq(schema.pages.orgId, orgId), eq(schema.pages.documentId, id)))
      .orderBy(asc(schema.pages.pageNo)),
    db
      .select({
        id: schema.clauses.id,
        clauseNo: schema.clauses.clauseNo,
        heading: schema.clauses.heading,
        text: schema.clauses.text,
        lang: schema.clauses.lang,
        pairClauseId: schema.clauses.pairClauseId,
        pageFrom: schema.clauses.pageFrom,
        boxes: schema.clauses.boxes,
      })
      .from(schema.clauses)
      .where(and(eq(schema.clauses.orgId, orgId), eq(schema.clauses.documentId, id)))
      .orderBy(asc(schema.clauses.ord)),
    signUrl(d.filePath).catch(() => null),
  ]);
  return {
    document: {
      id: d.id,
      name: d.name,
      kind: docKindLabel(d.kind),
      date: formatDate(d.signedDate ?? d.createdAt.toISOString()),
      pages: d.pages,
      mime: d.mime,
      fileName: d.fileName,
      textSource: d.textSource,
      language: d.language,
      status: d.status,
      statusReason: d.statusReason,
      contractId: d.contractId,
      // No positions to highlight on: a scan (read by OCR) or a .docx (no fixed pages).
      isScan: d.textSource === "claude_ocr",
    },
    pages: pages.map((p) => ({ ...p, words: (p.words as Word[] | null) ?? null })),
    clauses: clauses.map((c) => ({ ...c, lang: c.lang === "ar" ? "ar" : "en" })),
    fileUrl,
  };
}

export interface PendingDoc {
  id: string;
  name: string;
  status: "needs_review" | "failed";
  reason: string | null;
  pages: number | null;
  uploaded: string;
}

/** Pending review: documents whose status is needs_review or failed, newest first. */
export async function listPending(orgId: string): Promise<PendingDoc[]> {
  const rows = await getDb()
    .select({
      id: schema.documents.id,
      name: schema.documents.fileName,
      status: schema.documents.status,
      reason: schema.documents.statusReason,
      pages: schema.documents.pages,
      createdAt: schema.documents.createdAt,
    })
    .from(schema.documents)
    .where(
      and(
        eq(schema.documents.orgId, orgId),
        inArray(schema.documents.status, ["needs_review", "failed"]),
      ),
    )
    .orderBy(desc(schema.documents.createdAt), asc(schema.documents.fileName));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    status: r.status === "failed" ? "failed" : "needs_review",
    reason: r.reason,
    pages: r.pages,
    uploaded: formatDate(r.createdAt.toISOString()),
  }));
}

/** Delete one document; returns its Storage key, or null when it does not exist in this org. */
export async function deleteDocument(orgId: string, id: string): Promise<string | null> {
  const [row] = await getDb()
    .delete(schema.documents)
    .where(and(eq(schema.documents.orgId, orgId), eq(schema.documents.id, id)))
    .returning({ path: schema.documents.filePath });
  return row?.path ?? null;
}
