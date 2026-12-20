import { existsSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetGatewayDeps, setGatewayDeps } from "@/lib/ai/gateway";
import { schema } from "@/lib/db/client";
import { placement } from "@/lib/ingest/classify";
import { advance } from "@/lib/ingest/pipeline";
import { MIME } from "@/lib/ingest/read";
import { UploadRequest, displayName, uploadKey } from "@/lib/ingest/uploads";
import { buildSeedPlan } from "@/lib/seed/build";
import { SAMPLES_OUT, readLocalBoxes, readLocalFile } from "@/lib/seed/local";
import { writeSeed, type AnyDb } from "@/lib/seed/run";
import { fakeSend, fixture, toolMessage, toolOf } from "./helpers/ai";

// T6 Done-when, offline: uploading Hayat Amendment 2 reads (OCR of its one flagged page), segments,
// classifies as an amendment and joins the Hayat contract; one llm_calls row per call. Gateway faked with
// the responses recorded in the live run (tests/fixtures/ai).
const A2 = "upload-demo/Hayat Facilities – Amendment 2.pdf";

describe("upload input (pure)", () => {
  it("enforces type, size and count limits", () => {
    const ok = { name: "a.pdf", mime: MIME.pdf, size: 1000 };
    expect(UploadRequest.safeParse({ files: [ok] }).success).toBe(true);
    expect(UploadRequest.safeParse({ files: [] }).success).toBe(false);
    expect(UploadRequest.safeParse({ files: Array(11).fill(ok) }).success).toBe(false);
    expect(UploadRequest.safeParse({ files: [{ ...ok, size: 21 * 1024 * 1024 }] }).success).toBe(false);
    expect(UploadRequest.safeParse({ files: [{ ...ok, mime: "text/plain" }] }).success).toBe(false);
  });
  it("names and storage keys", () => {
    expect(displayName("Hayat Facilities – Amendment 2.pdf")).toBe("Hayat Facilities – Amendment 2");
    expect(uploadKey("o", "d", MIME.docx)).toBe("o/uploads/d.docx");
  });
});

describe("placement (pure)", () => {
  const out = fixture("classify-hayat-a2", { HAYAT: "c1" }).content.find((b) => b.type === "tool_use")!;
  const base = (out as { input: Parameters<typeof placement>[0] }).input;
  const refs = [{ id: "c1", vendor: "Hayat", title: "t", type: "MSA" }];
  it("joins only an offered contract at confidence ≥ 0.7", () => {
    expect(placement(base, refs)).toEqual({ kind: "join", contractId: "c1" });
    expect(placement({ ...base, confidence: 0.6 }, refs)).toEqual({ kind: "new" });
    expect(placement({ ...base, belongsToContractId: "made-up" }, refs)).toEqual({ kind: "new" });
    expect(placement({ ...base, kind: "not_a_contract" }, refs)).toEqual({ kind: "reject" });
  });
});

describe.skipIf(!existsSync(SAMPLES_OUT))("advance on the golden seed", () => {
  const pg = new PGlite({ extensions: { pgcrypto } });
  const db = drizzle(pg) as unknown as AnyDb;
  let orgId: string;
  let hayat: string;
  const deps = { getFile: async (key: string) => new Uint8Array(readFileSync(`${SAMPLES_OUT}/${key}`)) };

  async function upload(file: string, mime: string = MIME.pdf) {
    const [d] = await db
      .insert(schema.documents)
      .values({ orgId, name: displayName(file), fileName: file, filePath: file, mime, sizeBytes: 1, status: "uploaded" })
      .returning();
    return d!.id;
  }
  const doc = async (id: string) => (await db.select().from(schema.documents).where(eq(schema.documents.id, id)))[0]!;
  const llmRows = () => db.select().from(schema.llmCalls).orderBy(schema.llmCalls.createdAt);

  beforeAll(async () => {
    await migrate(drizzle(pg), { migrationsFolder: "drizzle" });
    const plan = await buildSeedPlan({ orgSlug: "al-mada", mode: "sample", today: "2026-12-20", readFile: readLocalFile, readBoxes: readLocalBoxes });
    await writeSeed(db, plan);
    orgId = plan.org.id!;
    const [c] = await db.select().from(schema.contracts).where(and(eq(schema.contracts.orgId, orgId), eq(schema.contracts.slug, "c-hayat")));
    hayat = c!.id;
  }, 120_000);
  beforeEach(async () => {
    await db.delete(schema.llmCalls);
  });
  afterEach(() => resetGatewayDeps());
  afterAll(async () => pg.close());

  it("Hayat Amendment 2: read → classifying, classify → amendment joined to Hayat; one llm_calls row per call", async () => {
    const fake = fakeSend((p) => (toolOf(p) === "page_text" ? fixture("read.ocr-hayat-a2") : fixture("classify-hayat-a2", { HAYAT: hayat })));
    setGatewayDeps({ send: fake.send, db: () => db });
    const id = await upload(A2);

    const r1 = await advance(db, orgId, id, deps);
    expect(r1).toMatchObject({ status: "classifying", step: "read", reason: null });
    const afterRead = await doc(id);
    expect(afterRead).toMatchObject({ pages: 1, language: "en", textSource: "claude_ocr", contractId: null });
    const clauses = await db.select().from(schema.clauses).where(eq(schema.clauses.documentId, id)).orderBy(schema.clauses.ord);
    expect(clauses.filter((c) => c.clauseNo).map((c) => [c.clauseNo, c.heading])).toEqual([
      ["1", "Purpose"],
      ["2", "Added site"],
      ["3", "Fees"],
      ["4", "Effect"],
    ]);

    const r2 = await advance(db, orgId, id, deps);
    expect(r2).toMatchObject({ status: "extracting", step: "classify", contractId: hayat, groupedWith: "Hayat Facilities Services" });
    const d = await doc(id);
    expect(d).toMatchObject({ kind: "amendment", contractId: hayat, status: "extracting" });
    const joined = await db.select().from(schema.clauses).where(eq(schema.clauses.documentId, id));
    expect(joined.every((c) => c.contractId === hayat)).toBe(true);

    // The classify request listed the org's contracts, Hayat included, and sent at most 6,000 characters.
    const classifyReq = fake.calls.find((c) => toolOf(c) === "classify_document")!;
    const user = classifyReq.messages[0]!.content as string;
    expect(user).toContain(hayat);
    expect(user.length).toBeLessThan(6000 + 4000);

    const rows = await llmRows();
    expect(fake.calls).toHaveLength(2);
    expect(rows.map((r) => [r.step, r.model, r.ok])).toEqual([
      ["read.ocr", "claude-sonnet-5-5", true],
      ["classify", "claude-haiku-5-5", true],
    ]);
    expect(rows.every((r) => Number(r.costUsd) > 0)).toBe(true);

    // Idempotent: nothing more to do in T6, and nothing changes.
    expect(await advance(db, orgId, id, deps)).toMatchObject({ status: "extracting", step: null });
    expect(fake.calls).toHaveLength(2);
  });

  it("re-running Read replaces its pages and clauses", async () => {
    const fake = fakeSend(() => fixture("read.ocr-hayat-a2"));
    setGatewayDeps({ send: fake.send, db: () => db });
    const id = await upload(A2);
    await advance(db, orgId, id, deps);
    await db.update(schema.documents).set({ status: "reading" }).where(eq(schema.documents.id, id));
    await advance(db, orgId, id, deps);
    expect(await db.select().from(schema.pages).where(eq(schema.pages.documentId, id))).toHaveLength(1);
    expect(await db.select().from(schema.clauses).where(eq(schema.clauses.documentId, id))).toHaveLength(5);
  });

  it("a new vendor's document starts a new contract and creates the vendor", async () => {
    const fake = fakeSend((p) =>
      toolOf(p) === "page_text"
        ? fixture("read.ocr-hayat-a2")
        : toolMessage("classify_document", {
            kind: "master",
            title: "Printing services",
            contractType: "Services agreement",
            vendor: { name: "Gulf Print Co.", nameAr: null, crNumber: "1010777888", city: "Riyadh" },
            belongsToContractId: null,
            language: "en",
            signedDate: "2026-10-01",
            effectiveDate: null,
            confidence: 0.9,
          }),
    );
    setGatewayDeps({ send: fake.send, db: () => db });
    const id = await upload(A2);
    await advance(db, orgId, id, deps);
    const r = await advance(db, orgId, id, deps);
    expect(r).toMatchObject({ status: "extracting", vendorCreated: true, groupedWith: null });
    const [c] = await db.select().from(schema.contracts).where(eq(schema.contracts.id, r!.contractId!));
    expect(c).toMatchObject({ title: "Printing services", type: "Services agreement", source: "upload" });
    const [v] = await db.select().from(schema.vendors).where(eq(schema.vendors.id, c!.vendorId!));
    expect(v).toMatchObject({ name: "Gulf Print Co.", nameNorm: "gulf print", crNumber: "1010777888" });
  });

  it("not a contract → failed; unusable classify output → needs_review", async () => {
    const notContract = fakeSend((p) =>
      toolOf(p) === "page_text"
        ? fixture("read.ocr-hayat-a2")
        : toolMessage("classify_document", { kind: "not_a_contract", title: "Menu", contractType: "Other", vendor: { name: "Cafe", nameAr: null, crNumber: null, city: null }, belongsToContractId: null, language: "en", signedDate: null, effectiveDate: null, confidence: 0.9 }),
    );
    setGatewayDeps({ send: notContract.send, db: () => db });
    const a = await upload(A2);
    await advance(db, orgId, a, deps);
    expect(await advance(db, orgId, a, deps)).toMatchObject({ status: "failed", reason: "This file doesn't look like a contract" });

    const garbage = fakeSend((p) => (toolOf(p) === "page_text" ? fixture("read.ocr-hayat-a2") : toolMessage("classify_document", { kind: "letter" })));
    setGatewayDeps({ send: garbage.send, db: () => db });
    const b = await upload(A2);
    await advance(db, orgId, b, deps);
    expect(await advance(db, orgId, b, deps)).toMatchObject({ status: "needs_review", step: "classify" });
    expect((await doc(b)).contractId).toBeNull();
  });

  it("a document of another org is not found", async () => {
    expect(await advance(db, crypto.randomUUID(), await upload(A2), deps)).toBeNull();
  });
});
