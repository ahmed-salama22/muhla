// npm run samples — writes every sample document to samples/out/ (git-ignored):
//   samples/out/<docSlug>.pdf                 the 11 contracts' documents (seeded by T4)
//   samples/out/<docSlug>.boxes.json          every PDF's clause boxes per page (viewer highlight, T5)
//   samples/out/pending/<file name>           files waiting in Needs review
//   samples/out/upload-demo/<file name>       files for the live upload demo
// Text documents get a real text layer (Chromium print). Scans are rasterised at 150 dpi with
// tilt, noise and blur, then wrapped as image-only PDFs, so they have no text layer.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { boxesFileName, type BoxesFile } from "../../src/lib/pdf/boxes";
import { makeDocx } from "./docx";
import { documentHtml, footerTemplate, scanHtml } from "./html";
import { SAMPLES_DIR, loadContracts, loadExpected, loadExtras, vendorOf } from "./load";
import type { Party, SampleDoc } from "./types";

export const OUT_DIR = join(SAMPLES_DIR, "out");
const A4 = { w: 595.28, h: 841.89 }; // points
const DPI = 150;

const MM = 96 / 25.4; // CSS px per mm
const PT = 0.75; // PDF points per CSS px
const MARGIN = { top: 16, bottom: 18, left: 18, right: 18 }; // mm
const r1 = (n: number) => Math.round(n * 10) / 10;

/** tsx (esbuild keepNames) wraps named functions in __name(); code sent to page.evaluate needs it too. */
const NAME_SHIM = "window.__name = (f) => f;";

interface Rendered {
  bytes: Buffer;
  boxes: BoxesFile | null;
}

/**
 * Text PDFs. Pages are broken by us, not left to Chromium: every top-level block (title, clause,
 * schedule heading, signatures) that would cross the bottom of a page gets `break-before: page`.
 * So each clause's page and its offset on that page are known, and its box is recorded in PDF points.
 */
async function textPdf(browser: Browser, doc: SampleDoc, vendor: Party): Promise<Rendered> {
  const page = await browser.newPage();
  await page.emulateMedia({ media: "print" });
  await page.setContent(documentHtml(doc, vendor), { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(NAME_SHIM);
  const contentW = (210 - MARGIN.left - MARGIN.right) * MM;
  const pageH = (297 - MARGIN.top - MARGIN.bottom) * MM;
  const measured = await page.evaluate(
    ({ contentW, pageH, safety }) => {
      document.body.style.width = `${contentW}px`;
      const blocks = [...document.body.children] as HTMLElement[];
      const top = (el: Element) => el.getBoundingClientRect().top + window.scrollY;
      const starts: number[] = [top(blocks[0]!)];
      for (const el of blocks) {
        const r = el.getBoundingClientRect();
        const mt = parseFloat(getComputedStyle(el).marginTop) || 0;
        const start = starts.at(-1)!;
        const t = r.top + window.scrollY;
        if (r.bottom + window.scrollY - start > pageH - safety && t - mt > start) {
          el.style.breakBefore = "page";
          starts.push(t - mt); // a margin after a forced break is kept, so the margin box starts the page
        }
        el.dataset.page = String(starts.length);
      }
      const left = document.body.getBoundingClientRect().left;
      return [...document.querySelectorAll<HTMLElement>("[data-ref]")].map((el) => {
        const block = blocks.find((b) => b.contains(el))!;
        const n = Number(block.dataset.page);
        const r = el.getBoundingClientRect();
        return {
          ref: el.dataset.ref!,
          lang: el.dataset.lang as "en" | "ar",
          page: n,
          x: r.left - left,
          y: r.top + window.scrollY - starts[n - 1]!,
          w: r.width,
          h: r.height,
        };
      });
    },
    { contentW, pageH, safety: 4 },
  );
  const pdf = await page.pdf({
    format: "A4",
    printBackground: true,
    margin: {
      top: `${MARGIN.top}mm`,
      bottom: `${MARGIN.bottom}mm`,
      left: `${MARGIN.left}mm`,
      right: `${MARGIN.right}mm`,
    },
    displayHeaderFooter: true,
    headerTemplate: "<span></span>",
    footerTemplate: footerTemplate(),
  });
  await page.close();
  const boxes = measured.map((m) => ({
    ref: m.ref,
    lang: m.lang,
    boxes: [
      {
        page: m.page,
        x: r1(MARGIN.left * MM * PT + m.x * PT),
        y: r1(MARGIN.top * MM * PT + m.y * PT),
        w: r1(m.w * PT),
        h: r1(m.h * PT),
      },
    ],
  }));
  return {
    bytes: pdf,
    boxes: { docSlug: doc.docSlug, unit: "pt", origin: "top-left", clauses: boxes },
  };
}

/** Scans: each A4 sheet becomes one page image, so a clause's box is its place on its sheet. */
async function scanPdf(browser: Browser, doc: SampleDoc, vendor: Party): Promise<Rendered> {
  const page = await browser.newPage({
    deviceScaleFactor: DPI / 96,
    viewport: { width: 900, height: 1200 },
  });
  await page.setContent(scanHtml(doc, vendor), { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(NAME_SHIM);
  const measured = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".sheet")].flatMap((sheet) => {
      const s = sheet.getBoundingClientRect();
      return [...sheet.querySelectorAll<HTMLElement>("[data-ref]")].map((el) => {
        const r = el.getBoundingClientRect();
        return {
          ref: el.dataset.ref!,
          lang: el.dataset.lang as "en" | "ar",
          page: Number(sheet.dataset.page),
          x: r.left - s.left,
          y: r.top - s.top,
          w: r.width,
          h: r.height,
          sheetW: s.width,
        };
      });
    }),
  );
  const pdf = await PDFDocument.create();
  pdf.setTitle(doc.name);
  pdf.setProducer("Mohla sample generator");
  for (const sheet of await page.locator(".sheet").all()) {
    const jpg = await sheet.screenshot({ type: "jpeg", quality: 72 });
    const img = await pdf.embedJpg(jpg);
    pdf.addPage([A4.w, A4.h]).drawImage(img, { x: 0, y: 0, width: A4.w, height: A4.h });
  }
  await page.close();
  const boxes = measured.map((m) => {
    const k = A4.w / m.sheetW;
    return {
      ref: m.ref,
      lang: m.lang,
      boxes: [{ page: m.page, x: r1(m.x * k), y: r1(m.y * k), w: r1(m.w * k), h: r1(m.h * k) }],
    };
  });
  return {
    bytes: Buffer.from(await pdf.save()),
    boxes: { docSlug: doc.docSlug, unit: "pt", origin: "top-left", clauses: boxes },
  };
}

async function render(browser: Browser, doc: SampleDoc, vendor: Party): Promise<Rendered> {
  if (doc.format === "docx") return { bytes: makeDocx(doc, vendor), boxes: null };
  return doc.scan ? scanPdf(browser, doc, vendor) : textPdf(browser, doc, vendor);
}

/** samples/out/<docSlug>.boxes.json, for every PDF (contract documents and extra files). */
function writeBoxes(r: Rendered) {
  if (r.boxes)
    writeFileSync(join(OUT_DIR, boxesFileName(r.boxes.docSlug)), JSON.stringify(r.boxes));
}

async function main() {
  const expected = loadExpected();
  const contracts = loadContracts();
  const extras = loadExtras(contracts);
  rmSync(OUT_DIR, { recursive: true, force: true });
  mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  let count = 0;
  try {
    for (const file of contracts) {
      const vendor = vendorOf(file, expected);
      for (const doc of file.documents) {
        const r = await render(browser, doc, vendor);
        writeFileSync(join(OUT_DIR, `${doc.docSlug}.pdf`), r.bytes);
        writeBoxes(r);
        count++;
      }
    }
    for (const file of extras) {
      const vendor = vendorOf(file, expected);
      for (const doc of file.documents) {
        const r = await render(browser, doc, vendor);
        writeBoxes(r);
        for (const dir of file.outDirs ?? []) {
          mkdirSync(join(OUT_DIR, dir), { recursive: true });
          writeFileSync(join(OUT_DIR, dir, doc.fileName ?? `${doc.docSlug}.pdf`), r.bytes);
          count++;
        }
      }
    }
  } finally {
    await browser.close();
  }
  console.log(`Wrote ${count} files to samples/out/`);
}

await main();
