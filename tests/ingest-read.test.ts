import { existsSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { resetGatewayDeps, setGatewayDeps } from "@/lib/ai/gateway";
import { schema } from "@/lib/db/client";
import { arabicStats, looksReversed, normalizeForMatch, normalizeStored } from "@/lib/ingest/arabic";
import { checkPage, needsOcr } from "@/lib/ingest/quality";
import { docxPages, MIME, readDocument } from "@/lib/ingest/read";
import { readTextLayer } from "@/lib/pdf/text-layer";
import { SAMPLES_OUT } from "@/lib/seed/local";
import type { AnyDb } from "@/lib/seed/run";
import { fakeSend, fixture, toolMessage } from "./helpers/ai";

// T6 Read: per-page quality checks (05 §1) and Claude OCR only for flagged pages (gateway faked).
const haveSamples = existsSync(SAMPLES_OUT);
const file = (p: string) => new Uint8Array(readFileSync(`${SAMPLES_OUT}/${p}`));

describe("Arabic quality signals (pure)", () => {
  // "شركة" in reading order: initial sheen, final reh, initial kaf, final teh marbuta.
  const readingOrder = "ﺷﺮﻛﺔ";
  const visualOrder = [...readingOrder].reverse().join("");

  it("a word ending in an initial form or starting with a final form looks reversed", () => {
    expect(looksReversed(visualOrder)).toBe(true);
    expect(looksReversed(readingOrder)).toBe(false);
    expect(looksReversed("شركة")).toBe(false); // base letters say nothing
  });
  it("counts presentation forms and reversed words", () => {
    const s = arabicStats(`${visualOrder} ${visualOrder} abc`);
    expect(s.letters).toBe(8);
    expect(s.presentationRatio).toBe(1);
    expect(s.reversedRatio).toBe(1);
    expect(arabicStats("مجموعة المدى").presentationRatio).toBe(0);
  });
  it("normalizes: NFKC folds presentation forms, tatweel goes; the matching copy drops diacritics and Arabic digits", () => {
    expect(normalizeStored(readingOrder)).toBe("شركة");
    expect(normalizeStored("مـــدة")).toBe("مدة");
    expect(normalizeStored("أُبرمت")).toBe("أُبرمت");
    expect(normalizeForMatch("أُبرمت في ١٥ يناير")).toBe("أبرمت في 15 يناير");
  });
});

describe("checkPage (pure)", () => {
  it("passes clean English and clean Arabic", () => {
    expect(needsOcr(checkPage("This Agreement starts on 1 April 2024 and ends on 31 March 2027, unless renewed."))).toBe(false);
    expect(needsOcr(checkPage("تبدأ مدة هذه الاتفاقية في 1 أبريل 2024م وتنتهي في 31 مارس 2027م ما لم تجدد."))).toBe(false);
  });
  it("flags a page with almost no text as a scan", () => {
    expect(checkPage("Page 1").problems).toEqual(["scan"]);
  });
  it("flags presentation forms over 5% and reversed words over 30%", () => {
    const q = checkPage(`This Amendment No. 2 is made on 1 November 2026 between the parties. ${"ﺔﻛﺮﺷ"}`);
    expect(q.problems).toContain("arabic_presentation_forms");
    expect(q.problems).toContain("arabic_reversed");
  });
});

describe.skipIf(!haveSamples)("checkPage on the sample PDFs", () => {
  it("Hayat MSA (bilingual columns): every page's Arabic is in visual order with presentation forms → OCR", async () => {
    const { pages } = await readTextLayer(file("d-hayat-msa.pdf"));
    expect(pages).toHaveLength(2);
    for (const p of pages) {
      const q = checkPage(p.text);
      expect(q.problems).toEqual(["arabic_presentation_forms", "arabic_reversed"]);
      expect(q.arabicLetters).toBeGreaterThan(500);
      expect(q.arabicPresentationForms).toBeGreaterThan(0.5);
      expect(q.reversedRatio).toBeGreaterThan(0.5);
    }
  });
  it("Al-Waha (scan): all 4 pages have no text layer → OCR as scans", async () => {
    const { pages } = await readTextLayer(file("d-alwaha-sa.pdf"));
    expect(pages.map((p) => checkPage(p.text).problems)).toEqual([["scan"], ["scan"], ["scan"], ["scan"]]);
  });
  it("Hayat Amendment 2: the English text passes, the Arabic party line alone sends the page to OCR", async () => {
    const { pages } = await readTextLayer(file("upload-demo/Hayat Facilities – Amendment 2.pdf"));
    const q = checkPage(pages[0]!.text);
    expect(q.chars).toBeGreaterThan(900);
    expect(q.problems).toContain("arabic_presentation_forms");
    const englishOnly = pages[0]!.text.split("\n").filter((l) => !/[؀-ۿﭐ-﷿ﹰ-﻿]/.test(l)).join("\n");
    expect(needsOcr(checkPage(englishOnly))).toBe(false);
  });
});

describe("docxPages (pure)", () => {
  it("splits at paragraph breaks into ~3,000-character pages", () => {
    const para = "x".repeat(1000);
    const pages = docxPages([para, para, para, para].join("\n\n"));
    expect(pages).toHaveLength(2);
    expect(pages[0]!.length).toBeLessThanOrEqual(3000);
  });
});

describe.skipIf(!haveSamples)("readDocument with a faked gateway", () => {
  const pg = new PGlite({ extensions: { pgcrypto } });
  const db = drizzle(pg) as unknown as AnyDb;
  const orgId = crypto.randomUUID();

  beforeAll(async () => {
    await migrate(drizzle(pg), { migrationsFolder: "drizzle" });
    await db.insert(schema.orgs).values({ id: orgId, name: "Test", slug: "test" });
  }, 60_000);
  afterEach(() => resetGatewayDeps());
  afterAll(async () => pg.close());

  it("Hayat Amendment 2: one OCR call with that page rendered to a 150 dpi PNG; text from OCR, no word boxes", async () => {
    const fake = fakeSend(() => fixture("read.ocr-hayat-a2"));
    setGatewayDeps({ send: fake.send, db: () => db });
    const out = await readDocument(orgId, file("upload-demo/Hayat Facilities – Amendment 2.pdf"), MIME.pdf);
    expect(fake.calls).toHaveLength(1);
    const content = fake.calls[0]!.messages[0]!.content as { type: string; source?: { media_type: string; data: string } }[];
    expect(content[0]).toMatchObject({ type: "image", source: { media_type: "image/png" } });
    const png = Buffer.from(content[0]!.source!.data, "base64");
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.readUInt32BE(16)).toBe(Math.ceil((595.28 * 150) / 72)); // A4 width (595.28 pt) at 150 dpi
    expect(content.some((b) => b.type === "document")).toBe(false); // never the PDF and its broken text layer
    expect(fake.calls[0]!.max_tokens).toBe(4096);
    expect(out.pages).toHaveLength(1);
    expect(out.pages[0]).toMatchObject({ source: "claude_ocr", words: null });
    expect(out.pages[0]!.text).toContain("1 Purpose");
    expect(out.pages[0]!.text).toContain("حياة لخدمات المرافق");
    expect(out.hardPages).toEqual([]);
  });

  it("Al-Waha: one OCR call per page; a page over 20% illegible is reported", async () => {
    const fake = fakeSend((_p, n) =>
      toolMessage("page_text", { text: `صفحة ${n}\nالبند ${n}: نص`, language: "ar", illegibleRatio: n === 3 ? 0.6 : 0 }),
    );
    setGatewayDeps({ send: fake.send, db: () => db });
    const out = await readDocument(orgId, file("d-alwaha-sa.pdf"), MIME.pdf);
    expect(fake.calls).toHaveLength(4);
    expect(out.pages.map((p) => p.source)).toEqual(["claude_ocr", "claude_ocr", "claude_ocr", "claude_ocr"]);
    expect(out.hardPages).toEqual([3]);
  });

  it("an OCR answer that fails validation twice becomes an unreadable page, not a crash", async () => {
    const fake = fakeSend(() => toolMessage("page_text", { text: 42 }));
    setGatewayDeps({ send: fake.send, db: () => db });
    const out = await readDocument(orgId, file("upload-demo/Hayat Facilities – Amendment 2.pdf"), MIME.pdf);
    expect(fake.calls).toHaveLength(2);
    expect(out.pages[0]!.text).toBe("[illegible]");
    expect(out.hardPages).toEqual([1]);
  });

  it("a .docx is read in code with no AI call", async () => {
    const fake = fakeSend(() => new Error("must not be called"));
    setGatewayDeps({ send: fake.send, db: () => db });
    const out = await readDocument(orgId, file("pending/Rihla Cloud – Order form 2027 (draft).docx"), MIME.docx);
    expect(fake.calls).toHaveLength(0);
    expect(out.pages[0]!.source).toBe("docx");
    expect(out.pages[0]!.text.length).toBeGreaterThan(100);
  });
});
