// One contract for the viewer (04: GET /api/contracts/:id): contract + vendor + documents + current
// fields grouped as the viewer shows them + obligations + events + the last 5 audit entries.
import { and, asc, desc, eq, like, sql } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { formatDate } from "../format";
import type { AuditEntry } from "./audit";
import { docKindLabel, sourceLabel, type Trust } from "./labels";
import { buildViewerGroups, type FieldRow, type ViewerGroup } from "./viewer-fields";

export interface ViewerDoc {
  id: string;
  name: string;
  kind: string;
  date: string;
  pages: number | null;
}

export interface ViewerObligation {
  id: string;
  direction: "ours" | "theirs";
  due: string;
  title: string;
  clauseId: string | null;
  documentId: string | null;
}

export interface ContractDetail {
  contract: {
    id: string;
    title: string;
    type: string;
    department: string | null;
    owner: string | null;
    source: string;
  };
  vendor: { id: string | null; name: string; nameAr: string | null };
  documents: ViewerDoc[];
  groups: ViewerGroup[];
  obligations: ViewerObligation[];
  events: { type: string; date: string; label: string }[];
  audit: AuditEntry[];
}

export async function getContractDetail(
  orgId: string,
  id: string,
  orgName: string,
): Promise<ContractDetail | null> {
  const db = getDb();
  const [c] = await db
    .select({
      id: schema.contracts.id,
      title: schema.contracts.title,
      type: schema.contracts.type,
      department: schema.contracts.department,
      owner: schema.contracts.ownerName,
      source: schema.contracts.source,
      vendorId: schema.vendors.id,
      vendorName: schema.vendors.name,
      vendorNameAr: schema.vendors.nameAr,
    })
    .from(schema.contracts)
    .leftJoin(schema.vendors, eq(schema.vendors.id, schema.contracts.vendorId))
    .where(and(eq(schema.contracts.orgId, orgId), eq(schema.contracts.id, id)))
    .limit(1);
  if (!c) return null;

  const [docs, fields, obligations, events, audit] = await Promise.all([
    db
      .select({
        id: schema.documents.id,
        name: schema.documents.name,
        kind: schema.documents.kind,
        date: schema.documents.signedDate,
        pages: schema.documents.pages,
      })
      .from(schema.documents)
      .where(and(eq(schema.documents.orgId, orgId), eq(schema.documents.contractId, id)))
      .orderBy(
        sql`${schema.documents.kind} <> 'master'`,
        asc(schema.documents.signedDate),
        asc(schema.documents.createdAt),
      ),
    db
      .select({
        id: schema.extractedFields.id,
        fieldKey: schema.extractedFields.fieldKey,
        lang: schema.extractedFields.lang,
        valueText: schema.extractedFields.valueText,
        valueNum: schema.extractedFields.valueNum,
        valueDate: schema.extractedFields.valueDate,
        valueBool: schema.extractedFields.valueBool,
        valueJson: schema.extractedFields.valueJson,
        quote: schema.extractedFields.quote,
        clauseId: schema.extractedFields.clauseId,
        documentId: schema.extractedFields.documentId,
        trust: schema.extractedFields.trust,
        trustReason: schema.extractedFields.trustReason,
        conflictGroup: schema.extractedFields.conflictGroup,
      })
      .from(schema.extractedFields)
      .where(
        and(
          eq(schema.extractedFields.orgId, orgId),
          eq(schema.extractedFields.contractId, id),
          eq(schema.extractedFields.isCurrent, true),
        ),
      ),
    db
      .select({
        id: schema.obligations.id,
        direction: schema.obligations.direction,
        due: schema.obligations.dueDate,
        title: schema.obligations.title,
        clauseId: schema.obligations.clauseId,
        documentId: schema.clauses.documentId,
      })
      .from(schema.obligations)
      .leftJoin(schema.clauses, eq(schema.clauses.id, schema.obligations.clauseId))
      .where(and(eq(schema.obligations.orgId, orgId), eq(schema.obligations.contractId, id)))
      .orderBy(asc(schema.obligations.dueDate)),
    db
      .select({
        type: schema.contractEvents.type,
        date: schema.contractEvents.date,
        label: schema.contractEvents.label,
      })
      .from(schema.contractEvents)
      .where(and(eq(schema.contractEvents.orgId, orgId), eq(schema.contractEvents.contractId, id)))
      .orderBy(asc(schema.contractEvents.date)),
    db
      .select({
        action: schema.auditLog.action,
        at: schema.auditLog.createdAt,
        note: schema.auditLog.note,
        user: schema.users.name,
      })
      .from(schema.auditLog)
      .leftJoin(schema.users, eq(schema.users.id, schema.auditLog.userId))
      .where(and(eq(schema.auditLog.orgId, orgId), eq(schema.auditLog.contractId, id)))
      .orderBy(desc(schema.auditLog.createdAt))
      .limit(5),
  ]);

  const vendorName = c.vendorName ?? "Unknown vendor";
  return {
    contract: {
      id: c.id,
      title: c.title,
      type: c.type,
      department: c.department,
      owner: c.owner,
      source: sourceLabel(c.source),
    },
    vendor: { id: c.vendorId, name: vendorName, nameAr: c.vendorNameAr },
    documents: docs.map((d) => ({
      id: d.id,
      name: d.name,
      kind: docKindLabel(d.kind),
      date: formatDate(d.date),
      pages: d.pages,
    })),
    groups: buildViewerGroups(
      fields.map((f) => ({ ...f, trust: f.trust as Trust })) as FieldRow[],
      { orgName, vendorName, contractType: c.type },
    ),
    obligations: obligations.map((o) => ({
      id: o.id,
      direction: o.direction,
      due: formatDate(o.due),
      title: o.title,
      clauseId: o.clauseId,
      documentId: o.documentId,
    })),
    events: events.map((e) => ({ type: e.type, date: formatDate(e.date), label: e.label })),
    audit: audit.map((a) => ({
      action: a.action,
      at: a.at.toISOString(),
      note: a.note,
      user: a.user,
    })),
  };
}

/** A contract that came from the golden seed: its files live under `<org>/seed/` in Storage. */
export async function isSeededContract(orgId: string, id: string): Promise<boolean> {
  const rows = await getDb()
    .select({ id: schema.documents.id })
    .from(schema.documents)
    .where(
      and(
        eq(schema.documents.orgId, orgId),
        eq(schema.documents.contractId, id),
        like(schema.documents.filePath, "%/seed/%"),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** Delete a contract and everything under it (documents, pages, clauses, fields cascade). */
export async function deleteContract(orgId: string, id: string): Promise<string[] | null> {
  const db = getDb();
  const files = await db
    .select({ path: schema.documents.filePath })
    .from(schema.documents)
    .where(and(eq(schema.documents.orgId, orgId), eq(schema.documents.contractId, id)));
  const deleted = await db
    .delete(schema.contracts)
    .where(and(eq(schema.contracts.orgId, orgId), eq(schema.contracts.id, id)))
    .returning({ id: schema.contracts.id });
  return deleted.length ? files.map((f) => f.path) : null;
}
