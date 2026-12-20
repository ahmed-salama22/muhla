// The upload pipeline, one step per call (02 request flows). The status names the step still to run:
// uploaded|reading → Read + Segment; classifying → Classify; extracting → Extract; checking → Check (T7),
// then ready / needs_review / failed. Each step replaces
// its own outputs, so re-running one is safe. AI failures that more tries won't fix end in needs_review
// or failed; budget and API outages leave the status as is, so the step runs again later.
import { and, eq } from "drizzle-orm";
import { AiOutputError } from "@/lib/ai/gateway";
import { schema } from "@/lib/db/client";
import type { AnyDb } from "@/lib/seed/run";
import { runCheck } from "./check-step";
import { classifyText, contractRefs, matchOrCreateVendor, placement } from "./classify";
import { runExtract } from "./extract-step";
import { readDocument } from "./read";
import { segment } from "./segment";

const D = schema.documents;
type Status = (typeof D.status.enumValues)[number];

export interface AdvanceResult {
  status: Status;
  /** The step this call ran, or null when nothing ran. */
  step: "read" | "classify" | "extract" | "check" | null;
  reason?: string | null;
  contractId?: string | null;
  groupedWith?: string | null;
  vendorCreated?: boolean;
  /** After Check: fields with a value ("Ready: N values found"). */
  valuesFound?: number;
  /** After Check: playbook checks the contract breaks (05 §7). */
  playbookFlags?: string[];
}

export interface PipelineDeps {
  getFile: (key: string) => Promise<Uint8Array>;
}

const TERMINAL: Status[] = ["ready", "needs_review", "failed"];

async function setStatus(db: AnyDb, orgId: string, id: string, status: Status, statusReason?: string | null) {
  await db
    .update(D)
    .set({ status, ...(statusReason !== undefined ? { statusReason } : {}), updatedAt: new Date() })
    .where(and(eq(D.orgId, orgId), eq(D.id, id)));
}

export async function advance(db: AnyDb, orgId: string, id: string, deps: PipelineDeps): Promise<AdvanceResult | null> {
  const [doc] = await db.select().from(D).where(and(eq(D.orgId, orgId), eq(D.id, id))).limit(1);
  if (!doc) return null;
  if (TERMINAL.includes(doc.status)) return { status: doc.status, step: null, reason: doc.statusReason, contractId: doc.contractId };
  if (doc.status === "uploaded" || doc.status === "reading") return runRead(db, orgId, doc, deps);
  if (doc.status === "classifying") return runClassify(db, orgId, doc);
  if (doc.status === "extracting") return runExtract(db, orgId, doc);
  return runCheck(db, orgId, doc);
}

type Doc = typeof D.$inferSelect;

async function runRead(db: AnyDb, orgId: string, doc: Doc, deps: PipelineDeps): Promise<AdvanceResult> {
  await setStatus(db, orgId, doc.id, "reading");
  const bytes = await deps.getFile(doc.filePath);
  const read = await readDocument(orgId, bytes, doc.mime);
  if (!read.pages.some((p) => p.text.replace(/\[illegible\]/g, "").trim())) {
    const reason = "Mohla couldn't read any text in this file";
    await setStatus(db, orgId, doc.id, "failed", reason);
    return { status: "failed", step: "read", reason };
  }
  const seg = segment(read.pages);
  const reason = read.hardPages.length ? `Page ${read.hardPages.join(", ")} ${read.hardPages.length > 1 ? "are" : "is"} hard to read` : null;
  const ids = seg.clauses.map(() => crypto.randomUUID());
  const ocr = read.pages.some((p) => p.source === "claude_ocr");

  await db.transaction(async (tx) => {
    await tx.delete(schema.clauses).where(and(eq(schema.clauses.orgId, orgId), eq(schema.clauses.documentId, doc.id)));
    await tx.delete(schema.pages).where(and(eq(schema.pages.orgId, orgId), eq(schema.pages.documentId, doc.id)));
    await tx.insert(schema.pages).values(
      read.pages.map((p) => ({ orgId, documentId: doc.id, pageNo: p.pageNo, text: p.text, words: p.words, source: p.source, quality: p.quality as Record<string, number> })),
    );
    if (seg.clauses.length) {
      await tx.insert(schema.clauses).values(
        seg.clauses.map((c) => ({
          id: ids[c.ord]!,
          orgId,
          contractId: doc.contractId,
          documentId: doc.id,
          ord: c.ord,
          clauseNo: c.clauseNo,
          heading: c.heading,
          text: c.text,
          lang: c.lang,
          pairClauseId: c.pairOrd === null ? null : ids[c.pairOrd]!,
          pageFrom: c.pageFrom,
          pageTo: c.pageTo,
          charStart: c.charStart,
          charEnd: c.charEnd,
        })),
      );
    }
    await tx
      .update(D)
      .set({
        pages: read.pages.length,
        language: seg.language,
        textSource: ocr ? "claude_ocr" : read.pages[0]!.source,
        status: "classifying",
        statusReason: reason,
        updatedAt: new Date(),
      })
      .where(and(eq(D.orgId, orgId), eq(D.id, doc.id)));
  });
  return { status: "classifying", step: "read", reason };
}

async function runClassify(db: AnyDb, orgId: string, doc: Doc): Promise<AdvanceResult> {
  const pageRows = await db
    .select({ text: schema.pages.text })
    .from(schema.pages)
    .where(and(eq(schema.pages.orgId, orgId), eq(schema.pages.documentId, doc.id)))
    .orderBy(schema.pages.pageNo);
  const text = pageRows.map((p) => p.text).join("\n\n");
  const refs = await contractRefs(db, orgId);

  let out;
  try {
    out = await classifyText(orgId, text, refs);
  } catch (e) {
    if (!(e instanceof AiOutputError)) throw e;
    const reason = "Mohla couldn't tell what kind of document this is";
    await setStatus(db, orgId, doc.id, "needs_review", reason);
    return { status: "needs_review", step: "classify", reason };
  }

  const place = placement(out, refs);
  if (place.kind === "reject") {
    const reason = "This file doesn't look like a contract";
    await setStatus(db, orgId, doc.id, "failed", reason);
    return { status: "failed", step: "classify", reason };
  }

  return db.transaction(async (tx) => {
    let contractId: string;
    let groupedWith: string | null = null;
    let vendorCreated = false;
    if (place.kind === "join") {
      contractId = place.contractId;
      const ref = refs.find((r) => r.id === contractId)!;
      groupedWith = ref.vendor ?? ref.title;
    } else {
      const vendor = await matchOrCreateVendor(tx, orgId, out.vendor);
      vendorCreated = vendor.created;
      const [c] = await tx
        .insert(schema.contracts)
        .values({ orgId, vendorId: vendor.id, title: out.title, type: out.contractType, source: "upload" })
        .returning({ id: schema.contracts.id });
      contractId = c!.id;
    }
    await tx
      .update(D)
      .set({
        contractId,
        kind: out.kind === "not_a_contract" ? null : out.kind,
        signedDate: out.signedDate,
        effectiveDate: out.effectiveDate,
        ...(doc.language === "unknown" ? { language: out.language } : {}),
        status: "extracting",
        updatedAt: new Date(),
      })
      .where(and(eq(D.orgId, orgId), eq(D.id, doc.id)));
    await tx
      .update(schema.clauses)
      .set({ contractId })
      .where(and(eq(schema.clauses.orgId, orgId), eq(schema.clauses.documentId, doc.id)));
    return { status: "extracting" as const, step: "classify" as const, reason: doc.statusReason, contractId, groupedWith, vendorCreated };
  });
}
