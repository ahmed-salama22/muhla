// npm run samples:check — checks the files `npm run samples` wrote (T3 "Done when"):
//   every PDF opens; text documents have a text layer holding their clause text (English verbatim,
//   Arabic letter by letter) and scans have none; page counts follow the short-document rule;
//   the .docx is a valid zip with its text; two Arabic pages and two scans are rendered with pdf.js
//   in Chromium to tests/screens/samples-*.png for a check by eye.
//   Clause boxes (T5): every clause of every PDF has a box per language; in text PDFs the words of
//   the text layer inside the box are that clause's words (English verbatim, Arabic by letters).
import { readFileSync, mkdirSync, existsSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { extractText, getDocumentProxy } from "unpdf";
import { loadContracts, loadExtras } from "./make-samples/load";
import { FOOTER, clauseRef, type SampleDoc } from "./make-samples/types";
import { boxesFileName, parseBoxesFile, type Box } from "../src/lib/pdf/boxes";
import { readTextLayer, type Word } from "../src/lib/pdf/text-layer";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, "samples/out");
const SCREENS = join(ROOT, "tests/screens");
const SMALL = new Set(["c-fajr", "c-asas", "c-tharwa", "c-sehha"]);

const failures: string[] = [];
const fail = (where: string, msg: string) => failures.push(`${where}: ${msg}`);

const squash = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/[‐-―-]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
const arabicLetters = (s: string) => [...s.normalize("NFKC")].filter((c) => /[ء-ي]/.test(c));

/** Share of the source's Arabic letters found in the extracted text (as a multiset; PDF text is in visual order). */
function arabicRecall(source: string, extracted: string): number {
  const want = arabicLetters(source);
  if (!want.length) return 1;
  const have = new Map<string, number>();
  for (const c of arabicLetters(extracted)) have.set(c, (have.get(c) ?? 0) + 1);
  let hit = 0;
  for (const c of want) {
    const n = have.get(c) ?? 0;
    if (n > 0) {
      hit++;
      have.set(c, n - 1);
    }
  }
  return hit / want.length;
}

interface Target {
  slug: string;
  doc: SampleDoc;
  path: string;
}

function targets(): Target[] {
  const contracts = loadContracts();
  const list: Target[] = [];
  for (const f of contracts)
    for (const doc of f.documents)
      list.push({ slug: f.slug, doc, path: join(OUT, `${doc.docSlug}.pdf`) });
  for (const f of loadExtras(contracts))
    for (const doc of f.documents)
      for (const dir of f.outDirs ?? [])
        list.push({
          slug: f.slug,
          doc,
          path: join(OUT, dir, doc.fileName ?? `${doc.docSlug}.pdf`),
        });
  return list;
}

async function checkPdf(t: Target): Promise<string> {
  const where = t.path.replace(`${OUT}/`, "");
  const bytes = new Uint8Array(readFileSync(t.path));
  await PDFDocument.load(bytes); // throws on a broken file
  const pdf = await getDocumentProxy(bytes);
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  const all = text.join("\n");

  if (t.doc.scan) {
    if (totalPages !== t.doc.pages)
      fail(where, `scan has ${totalPages} pages, sample says ${t.doc.pages}`);
    const chars = all.replace(/\s/g, "").length;
    if (chars > 0) fail(where, `scan has a text layer (${chars} chars)`);
    return `${where}: ${totalPages} p, scan, text chars ${chars}`;
  }

  const max = SMALL.has(t.slug) ? 1 : 3;
  if (totalPages < 1 || totalPages > max) fail(where, `${totalPages} pages, want 1–${max}`);
  text.forEach((p, i) => {
    if (!squash(p).includes(squash(`Page ${i + 1} of ${totalPages} · ${FOOTER}`)))
      fail(where, `page ${i + 1} footer missing`);
  });
  const flat = squash(all);
  const flatNoBreaks = flat.replace(/- /g, "-");
  for (const c of t.doc.clauses) {
    if (c.en && !flat.includes(squash(c.en)) && !flatNoBreaks.includes(squash(c.en)))
      fail(where, `clause ${c.no} English text not found in the text layer`);
  }
  const arSource = t.doc.clauses.map((c) => `${c.heading_ar ?? ""} ${c.ar ?? ""}`).join(" ");
  const recall = arabicRecall(arSource, all);
  if (recall < 0.995) fail(where, `Arabic letters recovered ${(recall * 100).toFixed(1)}%`);
  return `${where}: ${totalPages} p, text chars ${all.length}, Arabic letters ${arabicLetters(arSource).length ? `${(recall * 100).toFixed(1)}%` : "n/a"}`;
}

function checkDocx(t: Target): string {
  const where = t.path.replace(`${OUT}/`, "");
  const res = spawnSync("unzip", ["-p", t.path, "word/document.xml"], { encoding: "utf8" });
  if (res.status !== 0) {
    fail(where, `not a readable zip: ${res.stderr}`);
    return where;
  }
  const xmlText = res.stdout
    .replace(/<\/w:p>/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"');
  for (const c of t.doc.clauses)
    if (c.en && !squash(xmlText).includes(squash(c.en))) fail(where, `clause ${c.no} missing`);
  return `${where}: docx, ${xmlText.length} chars`;
}

/** Render one PDF page with pdf.js inside Chromium and save a PNG — what a PDF viewer shows. */
async function screenshots(shots: { file: string; page: number; name: string }[]) {
  mkdirSync(SCREENS, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 900, height: 1250 } });
  const pdfjs = join(ROOT, "node_modules/pdfjs-dist/build");
  await page.route("http://samples.local/**", (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    const file = path.startsWith("/pdfjs/") ? join(pdfjs, path.slice(7)) : join(OUT, path.slice(1));
    if (!existsSync(file)) return route.fulfill({ status: 404 });
    const type = file.endsWith(".mjs")
      ? "text/javascript"
      : file.endsWith(".pdf")
        ? "application/pdf"
        : "text/html";
    return route.fulfill({ body: readFileSync(file), contentType: type });
  });
  await page.route("http://samples.local/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><body style='margin:0;background:#666'><canvas></canvas></body>",
    }),
  );
  await page.goto("http://samples.local/");
  for (const s of shots) {
    await page.evaluate(
      async ({ url, n }) => {
        const lib = await import("http://samples.local/pdfjs/pdf.mjs" as string);
        lib.GlobalWorkerOptions.workerSrc = "http://samples.local/pdfjs/pdf.worker.mjs";
        const doc = await lib.getDocument({ url }).promise;
        const p = await doc.getPage(n);
        const vp = p.getViewport({ scale: 1.5 });
        const canvas = document.querySelector("canvas")!;
        canvas.width = vp.width;
        canvas.height = vp.height;
        await p.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport: vp }).promise;
      },
      { url: `http://samples.local/${encodeURIComponent(s.file).replace(/%2F/g, "/")}`, n: s.page },
    );
    const png = await page.locator("canvas").screenshot();
    writeFileSync(join(SCREENS, `samples-${s.name}.png`), png);
  }
  await browser.close();
  return shots.map((s) => `tests/screens/samples-${s.name}.png`);
}

const A4 = { w: 595.28, h: 841.89 };
const inside = (w: Word, b: Box) => {
  const cx = w.x + w.w / 2;
  const cy = w.y + w.h / 2;
  return cx >= b.x - 1 && cx <= b.x + b.w + 1 && cy >= b.y - 1 && cy <= b.y + b.h + 1;
};
const bare = (s: string) => squash(s).replace(/[\s-]/g, "");

async function checkBoxes(t: Target): Promise<string> {
  const where = boxesFileName(t.doc.docSlug);
  const file = parseBoxesFile(
    existsSync(join(OUT, where)) ? new Uint8Array(readFileSync(join(OUT, where))) : null,
  );
  if (!file) {
    fail(where, "missing or malformed");
    return where;
  }
  const layer = t.doc.scan ? null : await readTextLayer(new Uint8Array(readFileSync(t.path)));
  let n = 0;
  for (const c of t.doc.clauses) {
    for (const lang of ["en", "ar"] as const) {
      const text = c[lang];
      if (
        !text ||
        (lang === "en" && t.doc.layout === "ar") ||
        (lang === "ar" && t.doc.layout === "en")
      )
        continue;
      const ref = `${clauseRef(c)} ${lang}`;
      const boxes = file.clauses.find((x) => x.ref === clauseRef(c) && x.lang === lang)?.boxes;
      if (!boxes?.length) {
        fail(where, `${ref}: no box`);
        continue;
      }
      n++;
      for (const b of boxes) {
        if (b.x < 0 || b.y < 0 || b.x + b.w > A4.w + 1 || b.y + b.h > A4.h + 1)
          fail(where, `${ref}: box outside the page`);
        if (t.doc.scan && b.page !== (c.page ?? 1))
          fail(where, `${ref}: box on page ${b.page}, clause on ${c.page}`);
      }
      if (!layer) continue;
      const words = boxes.flatMap((b) =>
        (layer.pages[b.page - 1]?.words ?? []).filter((w) => inside(w, b)),
      );
      const got = words.map((w) => w.t).join(" ");
      if (lang === "en") {
        if (!bare(got).includes(bare(text)))
          fail(where, `${ref}: box does not hold the clause text`);
        // Precision: nothing but the heading and the clause (no neighbour clause inside the box).
        const extra = bare(got).length - bare(`${c.no}${c.heading ?? ""}${text}`).length;
        if (extra > 4) fail(where, `${ref}: box holds ${extra} characters of other text`);
      } else {
        const recall = arabicRecall(text, got);
        if (recall < 0.98)
          fail(where, `${ref}: box holds ${(recall * 100).toFixed(0)}% of the Arabic letters`);
        const extra =
          arabicLetters(got).length - arabicLetters(`البند ${c.heading_ar ?? ""}${text}`).length;
        if (extra > 4) fail(where, `${ref}: box holds ${extra} Arabic letters of other text`);
      }
    }
  }
  return `${where}: ${n} clause boxes${layer ? " match the text layer" : " (scan)"}`;
}

async function main() {
  if (!existsSync(OUT)) throw new Error("samples/out/ is missing: run npm run samples first");
  const lines: string[] = [];
  for (const t of targets()) {
    if (!existsSync(t.path)) {
      fail(t.path, "missing");
      continue;
    }
    lines.push(t.doc.format === "docx" ? checkDocx(t) : await checkPdf(t));
  }
  const seen = new Set<string>();
  for (const t of targets()) {
    if (t.doc.format === "docx" || seen.has(t.doc.docSlug) || !existsSync(t.path)) continue;
    seen.add(t.doc.docSlug);
    lines.push(await checkBoxes(t));
  }
  console.log(lines.join("\n"));
  const shots = await screenshots([
    { file: "d-burj-lease.pdf", page: 1, name: "burj-lease-p1-ar" },
    { file: "d-hayat-msa.pdf", page: 1, name: "hayat-msa-p1-bilingual" },
    { file: "d-alwaha-sa.pdf", page: 4, name: "alwaha-scan-p4" },
    {
      file: "pending/Saudi Fleet Logistics – Bank guarantee.pdf",
      page: 1,
      name: "fleet-guarantee-scan-p1",
    },
    {
      file: "upload-demo/Warehouse lease – Dammam (scan).pdf",
      page: 3,
      name: "dammam-scan-p3-unreadable",
    },
  ]);
  console.log(`\nScreens for a check by eye:\n  ${shots.join("\n  ")}`);
  if (failures.length) {
    console.error(`\n${failures.length} failure(s):\n  ${failures.join("\n  ")}`);
    process.exit(1);
  }
  console.log(`\nAll ${lines.length} sample files pass.`);
}

await main();
