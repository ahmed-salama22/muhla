// npm run samples — writes every sample document to samples/out/ (git-ignored):
//   samples/out/<docSlug>.pdf                 the 11 contracts' documents (seeded by T4)
//   samples/out/pending/<file name>           files waiting in Needs review
//   samples/out/upload-demo/<file name>       files for the live upload demo
// Text documents get a real text layer (Chromium print). Scans are rasterised at 150 dpi with
// tilt, noise and blur, then wrapped as image-only PDFs, so they have no text layer.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { makeDocx } from "./docx";
import { documentHtml, footerTemplate, scanHtml } from "./html";
import { SAMPLES_DIR, loadContracts, loadExpected, loadExtras, vendorOf } from "./load";
import type { Party, SampleDoc } from "./types";

export const OUT_DIR = join(SAMPLES_DIR, "out");
const A4 = { w: 595.28, h: 841.89 }; // points
const DPI = 150;

async function textPdf(browser: Browser, doc: SampleDoc, vendor: Party): Promise<Buffer> {
  const page = await browser.newPage();
  await page.setContent(documentHtml(doc, vendor), { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  const pdf = await page.pdf({
    format: "A4",
    printBackground: true,
    margin: { top: "16mm", bottom: "18mm", left: "18mm", right: "18mm" },
    displayHeaderFooter: true,
    headerTemplate: "<span></span>",
    footerTemplate: footerTemplate(),
  });
  await page.close();
  return pdf;
}

async function scanPdf(browser: Browser, doc: SampleDoc, vendor: Party): Promise<Buffer> {
  const page = await browser.newPage({
    deviceScaleFactor: DPI / 96,
    viewport: { width: 900, height: 1200 },
  });
  await page.setContent(scanHtml(doc, vendor), { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  const pdf = await PDFDocument.create();
  pdf.setTitle(doc.name);
  pdf.setProducer("Mohla sample generator");
  for (const sheet of await page.locator(".sheet").all()) {
    const jpg = await sheet.screenshot({ type: "jpeg", quality: 72 });
    const img = await pdf.embedJpg(jpg);
    pdf.addPage([A4.w, A4.h]).drawImage(img, { x: 0, y: 0, width: A4.w, height: A4.h });
  }
  await page.close();
  return Buffer.from(await pdf.save());
}

async function render(browser: Browser, doc: SampleDoc, vendor: Party): Promise<Buffer> {
  if (doc.format === "docx") return makeDocx(doc, vendor);
  return doc.scan ? scanPdf(browser, doc, vendor) : textPdf(browser, doc, vendor);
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
        writeFileSync(join(OUT_DIR, `${doc.docSlug}.pdf`), await render(browser, doc, vendor));
        count++;
      }
    }
    for (const file of extras) {
      const vendor = vendorOf(file, expected);
      for (const doc of file.documents) {
        const bytes = await render(browser, doc, vendor);
        for (const dir of file.outDirs ?? []) {
          mkdirSync(join(OUT_DIR, dir), { recursive: true });
          writeFileSync(join(OUT_DIR, dir, doc.fileName ?? `${doc.docSlug}.pdf`), bytes);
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
