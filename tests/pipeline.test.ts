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
import { removeDocument, retryDocument } from "@/lib/ingest/undo";
import { FIELD_KEYS } from "@/lib/fields";
import { PROMPT_VERSION as EXTRACT_VERSION } from "@/lib/ai/prompts/extract";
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

  // ---------- T7: Extract and Check ----------

  type V = { lang: "ar" | "en"; clauseId: string; quote: string; confidence?: number; valueText?: string; valueNum?: number; valueDate?: string; valueBool?: boolean };
  const val = (v: V) => ({ valueText: null, valueNum: null, valueDate: null, valueBool: null, unit: null, note: null, confidence: 0.95, ...v });
  const DATES = {
    signedDate: { date: "2026-11-01", clauseId: "c2", quote: "This Amendment No. 2 is made on 1 November 2026" },
    effectiveDate: { date: "2026-12-01", clauseId: "c3", quote: "From 1 December 2026 the Al-Sulay storage site, Riyadh, is added" },
  };
  const extractReply = (found: Record<string, V[]>, dates: object = DATES) =>
    toolMessage("record_terms", {
      fields: FIELD_KEYS.map((key) => (found[key] ? { key, found: true, values: found[key].map(val) } : { key, found: false, values: [] })),
      clauseTopics: [
        { clauseId: "c2", topic: "parties" },
        { clauseId: "c3", topic: "scope" },
        { clauseId: "c4", topic: "fees" },
        { clauseId: "c99", topic: "other" },
      ],
      obligations: [],
      prevailingLanguage: null,
      documentDates: dates,
    });
  const joinA2 = (found: Record<string, V[]>, dates?: object) =>
    fakeSend((p) =>
      toolOf(p) === "page_text" ? fixture("read.ocr-hayat-a2") : toolOf(p) === "classify_document" ? fixture("classify-hayat-a2", { HAYAT: hayat }) : extractReply(found, dates),
    );
  const fieldsOf = (contractId: string) => db.select().from(schema.extractedFields).where(eq(schema.extractedFields.contractId, contractId));
  async function runAll(id: string) {
    const out = [];
    for (let i = 0; i < 6; i++) {
      const r = (await advance(db, orgId, id, deps))!;
      out.push(r);
      if (["ready", "needs_review", "failed"].includes(r.status)) break;
    }
    return out;
  }

  it("Hayat Amendment 2 → Ready, grouped with Hayat; dates from Extract with quotes; master values untouched", async () => {
    const before = (await fieldsOf(hayat)).filter((f) => f.isCurrent).length;
    const fake = joinA2({});
    setGatewayDeps({ send: fake.send, db: () => db });
    const id = await upload(A2);
    const steps = await runAll(id);
    expect(steps.map((s) => s.step)).toEqual(["read", "classify", "extract", "check"]);
    expect(steps.at(-1)).toMatchObject({ status: "ready", reason: null, contractId: hayat, groupedWith: "Hayat Facilities Services", valuesFound: 0 });
    const d = await doc(id);
    expect(d).toMatchObject({ status: "ready", signedDate: "2026-11-01", effectiveDate: "2026-12-01" });
    expect(d.dateQuotes?.effective).toMatchObject({ date: "2026-12-01", clauseNo: "2", quote: DATES.effectiveDate.quote });
    expect(d.dateQuotes?.signed).toMatchObject({ date: "2026-11-01", clauseNo: "1" });
    // An amendment records only what it changes: no not_found rows, and the family keeps its values.
    expect((await fieldsOf(hayat)).filter((f) => f.documentId === id)).toEqual([]);
    expect((await fieldsOf(hayat)).filter((f) => f.isCurrent).length).toBe(before);
    const topics = await db.select({ no: schema.clauses.clauseNo, topic: schema.clauses.topic }).from(schema.clauses).where(eq(schema.clauses.documentId, id)).orderBy(schema.clauses.ord);
    expect(topics.filter((t) => t.topic)).toEqual([
      { no: "1", topic: "parties" },
      { no: "2", topic: "scope" },
      { no: "3", topic: "fees" },
    ]);
    // Extract went to Sonnet with the clauses as ⟦c1⟧… lines and the family's current values.
    const req = fake.calls.find((c) => toolOf(c) === "record_terms")!;
    const user = req.messages[0]!.content as string;
    expect(user).toContain("⟦c3⟧ [2] Added site");
    expect(user).toContain("notice_days (ar): 90 days");
    expect(req.model).toBe("claude-sonnet-5-5");
    expect((await llmRows()).map((r) => r.step)).toEqual(["read.ocr", "classify", "extract"]);
  });

  it("a date quote that is not in its clause is ignored (Classify's date stays)", async () => {
    setGatewayDeps({ send: joinA2({}, { signedDate: null, effectiveDate: { date: "2027-01-01", clauseId: "c3", quote: "From 1 January 2027 the site is added" } }).send, db: () => db });
    const id = await upload(A2);
    await runAll(id);
    const d = await doc(id);
    expect(d.effectiveDate).toBe("2026-11-01"); // the classify fixture's (wrong) reading, not the unquoted one
    expect(d.dateQuotes).toEqual({});
  });

  it("an amendment that changes a field supersedes the earlier value; deleting it brings the value back", async () => {
    const endRow = async () => (await fieldsOf(hayat)).filter((f) => f.fieldKey === "end_date" && f.isCurrent);
    const [masterEnd] = await endRow();
    const fake = joinA2({ end_date: [{ lang: "en", clauseId: "c3", quote: "From 1 December 2026 the Al-Sulay storage site", valueDate: "2029-03-31" }] });
    setGatewayDeps({ send: fake.send, db: () => db });
    const id = await upload(A2);
    const last = (await runAll(id)).at(-1)!;
    expect(last).toMatchObject({ status: "ready", valuesFound: 1, groupedWith: "Hayat Facilities Services" });
    const now = await endRow();
    expect(now.map((r) => [r.documentId, r.valueDate, r.trust])).toEqual([[id, "2029-03-31", "ai_read"]]);
    const [old] = await db.select().from(schema.extractedFields).where(eq(schema.extractedFields.id, masterEnd!.id));
    expect(old!.isCurrent).toBe(false);
    const [oldClause] = await db.select().from(schema.clauses).where(eq(schema.clauses.id, masterEnd!.clauseId!));
    expect(oldClause!.supersededBy).toBe(now[0]!.clauseId);
    const events = await db.select().from(schema.contractEvents).where(eq(schema.contractEvents.contractId, hayat));
    expect(events.find((e) => e.type === "optout")?.date).toBe("2028-12-31"); // 31 Mar 2029 − 90 days

    expect(await removeDocument(db, orgId, id)).toBe(A2);
    expect((await endRow()).map((r) => r.id)).toEqual([masterEnd!.id]);
    const [restored] = await db.select().from(schema.clauses).where(eq(schema.clauses.id, masterEnd!.clauseId!));
    expect(restored!.supersededBy).toBeNull();
    const after = await db.select().from(schema.contractEvents).where(eq(schema.contractEvents.contractId, hayat));
    expect(after.find((e) => e.type === "optout")?.date).toBe("2026-12-31");
  });

  it("a new contract: values checked, not_found rows, a date field with a bad quote → Needs review; Retry clears it all", async () => {
    const fake = fakeSend((p) =>
      toolOf(p) === "page_text"
        ? fixture("read.ocr-hayat-a2")
        : toolOf(p) === "classify_document"
          ? toolMessage("classify_document", { kind: "master", title: "Storage services", contractType: "Services agreement", vendor: { name: "Sulay Storage Co.", nameAr: null, crNumber: null, city: null }, belongsToContractId: null, language: "en", signedDate: null, effectiveDate: null, confidence: 0.9 })
          : extractReply({
              governing_law: [{ lang: "en", clauseId: "c5", quote: "the Agreement continues in full force and effect", valueText: "Saudi Arabia", confidence: 0.6 }],
              end_date: [{ lang: "en", clauseId: "c3", quote: "ends on 30 November 2029", valueDate: "2029-11-30" }],
              annual_value: [{ lang: "en", clauseId: "c4", quote: "included in the yearly fees in Clause 6.1", valueText: "1,200,000" }],
              parties: [{ lang: "en", clauseId: "c2", quote: "between Al-Mada Group, commercial registration 1010100200, and Hayat Facilities Services", valueText: "Al-Mada Group; Hayat Facilities Services" }],
            }),
    );
    setGatewayDeps({ send: fake.send, db: () => db });
    const id = await upload(A2);
    const last = (await runAll(id)).at(-1)!;
    expect(last).toMatchObject({ status: "needs_review", step: "check", reason: "End date: Quote not found in clause 2", valuesFound: 4, groupedWith: null });
    const rows = await fieldsOf(last.contractId!);
    const by = (k: string) => rows.find((r) => r.fieldKey === k)!;
    expect([by("governing_law").trust, by("governing_law").trustReason]).toEqual(["needs_review", "Low confidence"]);
    expect([by("annual_value").trust, by("annual_value").valueNum]).toEqual(["ai_read", "1200000"]);
    expect(by("parties").valueJson).toEqual([{ name: "Al-Mada Group" }, { name: "Hayat Facilities Services" }]);
    expect(by("liability_cap_amount")).toMatchObject({ trust: "not_found", clauseId: null });
    expect(rows).toHaveLength(FIELD_KEYS.length);
    expect(rows.every((r) => r.model === "claude-sonnet-5-5" && r.promptVersion === EXTRACT_VERSION)).toBe(true);
    expect(last.playbookFlags).toContain("No cap found: liability may be unlimited");

    expect(await retryDocument(db, orgId, id)).toEqual({ status: "uploaded" });
    const d = await doc(id);
    expect(d).toMatchObject({ status: "uploaded", contractId: null, kind: null, pages: null });
    expect(await db.select().from(schema.contracts).where(eq(schema.contracts.id, last.contractId!))).toEqual([]);
    expect(await db.select().from(schema.clauses).where(eq(schema.clauses.documentId, id))).toEqual([]);
    // And it runs again from the top.
    expect((await runAll(id)).at(-1)).toMatchObject({ status: "needs_review", step: "check" });
  });

  it("Extract output unusable twice → Needs review, no values", async () => {
    const fake = fakeSend((p) =>
      toolOf(p) === "page_text" ? fixture("read.ocr-hayat-a2") : toolOf(p) === "classify_document" ? fixture("classify-hayat-a2", { HAYAT: hayat }) : toolMessage("record_terms", { fields: "none" }),
    );
    setGatewayDeps({ send: fake.send, db: () => db });
    const id = await upload(A2);
    expect((await runAll(id)).at(-1)).toMatchObject({ status: "needs_review", step: "extract", reason: "Mohla couldn't read the terms of this document" });
    expect(fake.calls.filter((c) => toolOf(c) === "record_terms")).toHaveLength(2);
  });

  // ---------- T7 with the responses recorded in the first live run (tests/fixtures/ai, extract@1) ----------

  it("recorded: Gulf Print → Ready: 20 values found, new vendor, quotes pass Check", async () => {
    const fake = fakeSend((p) =>
      toolOf(p) === "page_text" ? fixture("read.ocr-gulf-print-p1") : toolOf(p) === "classify_document" ? fixture("classify-gulf-print") : fixture("extract-gulf-print"),
    );
    setGatewayDeps({ send: fake.send, db: () => db });
    const id = await upload("upload-demo/Gulf Print Co. – Printing services.pdf");
    const steps = await runAll(id);
    // (The vendor itself may exist already: an earlier test in this file creates "Gulf Print Co.".)
    expect(steps[1]).toMatchObject({ step: "classify", groupedWith: null });
    expect(steps.at(-1)).toMatchObject({ status: "ready", valuesFound: 20, groupedWith: null, playbookFlags: [] });
    const rows = await fieldsOf(steps.at(-1)!.contractId!);
    const by = (k: string) => rows.find((r) => r.fieldKey === k)!;
    expect([by("end_date").valueDate, by("end_date").trust, by("end_date").quote]).toEqual(["2028-12-31", "ai_read", "This Agreement starts on 1 January 2027 and ends on 31 December 2028."]);
    expect([by("notice_days").valueNum, by("annual_value").valueNum, by("auto_renew").valueBool]).toEqual(["60", "420000", true]);
    expect([by("personal_data").trust, by("personal_data").trustReason]).toEqual(["needs_review", "Low confidence"]);
    // Every found value's quote is in its clause (no "Quote not found").
    expect(rows.filter((r) => /Quote not found|Cited clause/.test(r.trustReason ?? ""))).toEqual([]);
    const events = await db.select().from(schema.contractEvents).where(eq(schema.contractEvents.contractId, steps.at(-1)!.contractId!));
    expect(events.find((e) => e.type === "optout")?.date).toBe("2028-11-01");
    expect(fake.calls.filter((c) => toolOf(c) === "page_text")).toHaveLength(1);
  });

  it("recorded: Dammam scan → Needs review: Page 3 is hard to read; Arabic quotes pass Check", async () => {
    const fake = fakeSend((p, n) =>
      toolOf(p) === "page_text" ? fixture(`read.ocr-dammam-p${n}`) : toolOf(p) === "classify_document" ? fixture("classify-dammam") : fixture("extract-dammam"),
    );
    setGatewayDeps({ send: fake.send, db: () => db });
    const id = await upload("upload-demo/Warehouse lease – Dammam (scan).pdf");
    const last = (await runAll(id)).at(-1)!;
    expect(last).toMatchObject({ status: "needs_review", step: "check", reason: "Page 3 is hard to read" });
    const d = await doc(id);
    expect(d).toMatchObject({ signedDate: "2026-11-20", effectiveDate: "2026-12-01", textSource: "claude_ocr" });
    const rows = await fieldsOf(last.contractId!);
    const by = (k: string) => rows.find((r) => r.fieldKey === k)!;
    expect([by("end_date").valueDate, by("end_date").lang, by("end_date").trust]).toEqual(["2029-11-30", "ar", "ai_read"]);
    expect([by("annual_value").valueNum, by("auto_renew").valueBool]).toEqual(["750000", false]);
    expect(by("liability_cap_amount").trust).toBe("not_found"); // the amount is [illegible] on page 3
    expect(rows.filter((r) => /Quote not found|Cited clause/.test(r.trustReason ?? ""))).toEqual([]);
  });

  it("recorded: Hayat A2 (extract@1 over-reported) — values that failed Check don't replace the master's", async () => {
    const masterStart = (await fieldsOf(hayat)).find((f) => f.fieldKey === "start_date" && f.isCurrent)!;
    const fake = fakeSend((p) =>
      toolOf(p) === "page_text" ? fixture("read.ocr-hayat-a2") : toolOf(p) === "classify_document" ? fixture("classify-hayat-a2", { HAYAT: hayat }) : fixture("extract-hayat-a2"),
    );
    setGatewayDeps({ send: fake.send, db: () => db });
    const id = await upload(A2);
    expect((await runAll(id)).at(-1)).toMatchObject({ status: "ready", groupedWith: "Hayat Facilities Services" });
    const rows = await fieldsOf(hayat);
    const a2 = rows.filter((r) => r.documentId === id);
    expect(a2.find((r) => r.fieldKey === "start_date")).toMatchObject({ trust: "needs_review", isCurrent: false });
    expect(rows.find((r) => r.id === masterStart.id)!.isCurrent).toBe(true);
    await removeDocument(db, orgId, id);
  });

  it("a document of another org is not found", async () => {
    expect(await advance(db, crypto.randomUUID(), await upload(A2), deps)).toBeNull();
  });
});
