// One HTML template for every sample document (07 §Generating the PDFs): A4, Figtree for English,
// IBM Plex Sans Arabic for Arabic (dir="rtl"), bilingual-columns = English left, Arabic right.
// Text documents are paginated by Chromium; scans are laid out as fixed A4 sheets, one per page.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { FOOTER, ORG, clauseRef, type Clause, type Party, type SampleDoc } from "./types";

const require = createRequire(import.meta.url);
const ROOT = join(import.meta.dirname, "../..");
const b64 = (path: string) => readFileSync(path).toString("base64");

let fontCss: string | null = null;
function fonts(): string {
  if (fontCss) return fontCss;
  const fig = (w: string) => join(ROOT, "prototype/ds/fonts", `Figtree-${w}.ttf`);
  // IBM Plex Sans Arabic (the app's Arabic font): one glyph per letter, so the PDF text layer reads
  // back cleanly. Noto Naskh builds letters from dotless shapes and loses the dots on extraction.
  const plex = (w: number) =>
    require.resolve(
      `@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-${w}-normal.woff2`,
    );
  fontCss = `
@font-face{font-family:"Figtree";font-weight:400;src:url(data:font/ttf;base64,${b64(fig("Regular"))}) format("truetype")}
@font-face{font-family:"Figtree";font-weight:700;src:url(data:font/ttf;base64,${b64(fig("Bold"))}) format("truetype")}
@font-face{font-family:"IBM Plex Sans Arabic";font-weight:400;src:url(data:font/woff2;base64,${b64(plex(400))}) format("woff2")}
@font-face{font-family:"IBM Plex Sans Arabic";font-weight:700;src:url(data:font/woff2;base64,${b64(plex(700))}) format("woff2")}`;
  return fontCss;
}

const EN_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const AR_MONTHS = [
  "يناير",
  "فبراير",
  "مارس",
  "أبريل",
  "مايو",
  "يونيو",
  "يوليو",
  "أغسطس",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
];
function dateEn(iso: string) {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return `${d} ${EN_MONTHS[m - 1]} ${y}`;
}
function dateAr(iso: string) {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return `${d} ${AR_MONTHS[m - 1]} ${y}م`;
}

export const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function body(text: string, smudge: string[] = []): string {
  let out = esc(text);
  for (const s of smudge) out = out.split(esc(s)).join(`<span class="smudge">${esc(s)}</span>`);
  return out;
}

const hasEn = (d: SampleDoc) => d.layout !== "ar";
const hasAr = (d: SampleDoc) => d.layout !== "en";

function enHead(c: Clause) {
  return `<h3>${esc(c.no)}${c.heading ? ` ${esc(c.heading)}` : ""}</h3>`;
}
function arHead(c: Clause) {
  return `<h3>البند ${esc(c.no)}${c.heading_ar ? `: ${esc(c.heading_ar)}` : ""}</h3>`;
}

function clauseHtml(doc: SampleDoc, c: Clause): string {
  const s = doc.smudge;
  // data-ref/data-lang let the generator measure each clause's box on the page (boxes.ts).
  const tag = (lang: string) => `data-ref="${esc(clauseRef(c))}" data-lang="${lang}"`;
  const en = c.en
    ? `<div class="en" lang="en" ${tag("en")}>${enHead(c)}<p>${body(c.en, s)}</p></div>`
    : "";
  const ar = c.ar
    ? `<div class="ar" lang="ar" dir="rtl" ${tag("ar")}>${arHead(c)}<p>${body(c.ar, s)}</p></div>`
    : "";
  if (doc.layout === "bilingual-columns") return `<div class="cl cols">${en}${ar}</div>`;
  return `<div class="cl">${doc.layout === "ar" ? ar : en}${doc.layout === "bilingual-sequential" ? ar : ""}</div>`;
}

function scheduleHeading(doc: SampleDoc, schedule: string): string {
  const en = hasEn(doc) ? `<div class="en">Schedule ${esc(schedule)}</div>` : "";
  const ar = hasAr(doc)
    ? `<div class="ar" dir="rtl" lang="ar">الملحق رقم (${esc(schedule)})</div>`
    : "";
  return `<div class="sched ${doc.layout === "bilingual-columns" ? "cols" : ""}">${doc.layout === "ar" ? ar : en + ar}</div>`;
}

function clausesHtml(doc: SampleDoc, clauses: Clause[], prevSchedule?: string): string {
  let sched = prevSchedule;
  return clauses
    .map((c) => {
      const head = c.schedule && c.schedule !== sched ? scheduleHeading(doc, c.schedule) : "";
      sched = c.schedule;
      return head + clauseHtml(doc, c);
    })
    .join("");
}

function titleBlock(doc: SampleDoc, vendor: Party): string {
  const issuer = doc.kind === "guarantee" ? "Gulf National Bank" : null;
  const en = hasEn(doc)
    ? `<div class="en"><h1>${esc(doc.name.replace(/\s*\(scan(ned)?\)$/i, ""))}</h1>
       <div class="meta">${issuer ? `Issued by ${issuer} for ${esc(vendor.name)} in favour of ${esc(ORG.name)}` : `${esc(ORG.name)} and ${esc(vendor.name)}`} · ${dateEn(doc.date)}</div></div>`
    : "";
  const ar = hasAr(doc)
    ? `<div class="ar" dir="rtl" lang="ar"><h1>${esc(doc.name_ar ?? doc.name)}</h1>
       <div class="meta">بين ${esc(ORG.name_ar)} و${esc(vendor.name_ar)} · ${dateAr(doc.date)}</div></div>`
    : "";
  const names =
    doc.layout === "en"
      ? `<div class="names" dir="rtl" lang="ar">${esc(ORG.name_ar)} · ${esc(vendor.name_ar)}</div>`
      : "";
  const ref = `<div class="ref">Ref. AMG-${esc(doc.docSlug.replace(/^[dx]-/, "").toUpperCase())}</div>`;
  return `<header class="title">${ref}<div class="${doc.layout === "bilingual-columns" ? "cols" : ""}">${doc.layout === "ar" ? ar : en + ar}</div>${names}</header>`;
}

function signatures(doc: SampleDoc, vendor: Party): string {
  if (doc.draft) return `<div class="draftnote">Not signed.</div>`;
  if (doc.kind === "guarantee") {
    return `<div class="sig one"><div><b>For and on behalf of Gulf National Bank</b><span>Authorised signatory: ______________________</span><span>Authorised signatory: ______________________</span><span>Bank seal</span></div></div>`;
  }
  const en = { sign: "Signature", date: "Date", name: "Name", title: "Title" };
  const ar = { sign: "التوقيع", date: "التاريخ", name: "الاسم", title: "الصفة" };
  const blank = "____________________";
  const label = (k: keyof typeof en) =>
    doc.layout === "en"
      ? en[k]
      : doc.layout === "ar"
        ? ar[k]
        : `${en[k]} / <span lang="ar">${ar[k]}</span>`;
  const forWho = (p: Party) =>
    doc.layout === "en"
      ? `For ${esc(p.name)}`
      : doc.layout === "ar"
        ? `عن ${esc(p.name_ar)}`
        : `For ${esc(p.name)} / <span lang="ar">عن ${esc(p.name_ar)}</span>`;
  const box = (p: Party, who: string, role: string) =>
    `<div><b>${forWho(p)}</b><span>${label("name")}: ${who}</span><span>${label("title")}: ${role}</span><span>${label("sign")}: ${blank}</span><span>${label("date")}: ${blank}</span></div>`;
  const orgName = doc.layout === "ar" ? "خالد آل سعود" : "Khalid Al-Saud";
  const orgRole = doc.layout === "ar" ? "الرئيس التنفيذي للمالية" : "Chief Financial Officer";
  return `<div class="sig"${doc.layout === "ar" ? ' dir="rtl" lang="ar"' : ""}>${box(ORG, orgName, orgRole)}${box(vendor, blank, blank)}</div>`;
}

const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:"Figtree",sans-serif;font-size:9.5pt;line-height:1.42;color:#1a1a1a}
[lang="ar"],.ar{font-family:"IBM Plex Sans Arabic",sans-serif;font-size:9.5pt;line-height:1.55}
.ar{text-align:right}
.title{border-bottom:1.5px solid #1a1a1a;padding-bottom:8px;margin-bottom:12px}
.title h1{font-size:14pt;line-height:1.3;margin:4px 0 2px}
.title .meta{color:#444;font-size:9pt}
.title .names{color:#444;margin-top:2px;text-align:left;font-size:9pt}
.ref{font-size:8pt;color:#666;letter-spacing:.04em}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:20px}
.cl{margin-bottom:8px;break-inside:avoid}
.cl h3{font-size:9.5pt;font-weight:700;margin-bottom:1px}
.sched{margin:12px 0 6px;font-weight:700;font-size:10pt;border-top:1px solid #999;padding-top:6px}
.sig{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:16px;break-inside:avoid}
.sig.one{grid-template-columns:1fr}
.sig div{display:flex;flex-direction:column;gap:3px}
.sig span{color:#333}
.draftnote{margin-top:16px;font-weight:700;color:#a00}
.smudge{filter:blur(3.4px);background:rgba(40,40,40,.55);border-radius:6px;box-shadow:0 0 6px 4px rgba(40,40,40,.45)}
`;

const SCAN_CSS = `
html,body{background:#888}
.sheet{width:210mm;height:297mm;position:relative;overflow:hidden;background:#f6f4ee;margin:0 0 10px}
.sheet .ink{position:absolute;inset:0;padding:18mm 18mm 20mm;filter:grayscale(1) contrast(1.18) blur(.38px)}
.sheet .noise{position:absolute;inset:-20px;pointer-events:none;opacity:.22;mix-blend-mode:multiply;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='300' height='300' filter='url(%23n)'/%3E%3C/svg%3E")}
.sheet .edge{position:absolute;inset:0;box-shadow:inset 0 0 40px rgba(0,0,0,.22);pointer-events:none}
.sheet.unreadable .ink{filter:grayscale(1) contrast(.42) brightness(1.18) blur(2.8px)}
.sheet.unreadable .stain{position:absolute;left:18%;top:30%;width:62%;height:34%;border-radius:50%;
  background:radial-gradient(ellipse at center,rgba(120,90,50,.38),rgba(120,90,50,.12) 60%,transparent 72%)}
.sheet .foot{position:absolute;left:0;right:0;bottom:9mm;text-align:center;font-family:"Figtree",sans-serif;font-size:8pt;color:#444}
.filler{color:#555;text-align:center;margin-top:40mm}
`;

/** Seeded ±0.6° rotation per page so scans look hand-fed but stay reproducible. */
function tilt(seed: string): number {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return Math.round(((h >>> 0) % 1201) - 600) / 1000;
}

export function documentHtml(doc: SampleDoc, vendor: Party): string {
  const content = titleBlock(doc, vendor) + clausesHtml(doc, doc.clauses) + signatures(doc, vendor);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${fonts()}${CSS}</style></head><body>${content}</body></html>`;
}

export function footerTemplate(): string {
  return `<div style="width:100%;font-size:8px;color:#555;text-align:center;font-family:Helvetica,Arial,sans-serif">Page <span class="pageNumber"></span> of <span class="totalPages"></span> · ${FOOTER}</div>`;
}

/** Scans: one fixed A4 sheet per page, with the clauses whose `page` is that page. */
export function scanHtml(doc: SampleDoc, vendor: Party): string {
  const pages = doc.pages ?? 1;
  const sheets: string[] = [];
  let sched: string | undefined;
  for (let n = 1; n <= pages; n++) {
    const cls = doc.clauses.filter((c) => (c.page ?? 1) === n);
    let inner = n === 1 ? titleBlock(doc, vendor) : "";
    inner += cls.length
      ? clausesHtml(doc, cls, sched)
      : `<p class="filler">${doc.layout === "ar" ? "(صفحة متروكة فارغة عمداً)" : "(This page is intentionally left blank.)"}</p>`;
    sched = cls.at(-1)?.schedule ?? sched;
    if (n === pages) inner += signatures(doc, vendor);
    const bad = doc.unreadablePages?.includes(n) ?? false;
    sheets.push(
      `<section class="sheet${bad ? " unreadable" : ""}" data-page="${n}"><div class="ink" style="transform:rotate(${tilt(doc.docSlug + n)}deg)">${inner}</div>${bad ? '<div class="stain"></div>' : ""}<div class="noise"></div><div class="edge"></div><div class="foot">Page ${n} of ${pages} · ${FOOTER}</div></section>`,
    );
  }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${fonts()}${CSS}${SCAN_CSS}</style></head><body>${sheets.join("")}</body></html>`;
}
