// Segment (05 §1b, code only): split a document's text into clauses at headings, tag each clause's language,
// and pair Arabic and English twins by clause number in bilingual documents.
import { isArabicLetter } from "./arabic";

export type Lang = "ar" | "en";
export type DocLang = "ar" | "en" | "bilingual";

export interface Segment {
  ord: number;
  clauseNo: string | null;
  heading: string | null;
  text: string;
  lang: Lang;
  pageFrom: number;
  pageTo: number;
  /** Offsets into the document text (pages joined with a blank line). */
  charStart: number;
  charEnd: number;
  /** `ord` of the twin in the other language, bilingual documents only. */
  pairOrd: number | null;
}

export interface Segmented {
  text: string;
  language: DocLang;
  clauses: Segment[];
}

const AR_DIGITS = /[٠-٩]/g;
const toAscii = (s: string) => s.replace(AR_DIGITS, (d) => String(d.charCodeAt(0) - 0x0660));

const NUM = String.raw`[\d٠-٩]{1,2}(?:\.[\d٠-٩]{1,2}){0,3}`;
const EN_NUMBERED = new RegExp(String.raw`^\s*(${NUM})[.)]?\s+(\S.*)$`);
const EN_WORD = new RegExp(String.raw`^\s*(?:Clause|Article|Section)\s+(${NUM})[.:)]?\s*(.*)$`, "i");
const AR_WORD = new RegExp(String.raw`^\s*(?:المادة|البند|الفقرة)\s+(?:رقم\s+)?\(?(${NUM})\)?\s*[:\-–.)]?\s*(.*)$`);
const AR_NUMBERED = new RegExp(String.raw`^\s*(${NUM})\s*[-–.)]\s*(\S.*)$`);
const MONTH = /^(January|February|March|April|May|June|July|August|September|October|November|December)\b/i;
const FOOTER = /^(Page\s+\d+\s+of\s+\d+|صفحة\s+[\d٠-٩]+\s+من\s+[\d٠-٩]+)/i;

export function langOf(text: string): Lang {
  let ar = 0;
  let latin = 0;
  for (const ch of text) {
    if (isArabicLetter(ch)) ar++;
    else if (/[A-Za-z]/.test(ch)) latin++;
  }
  return ar + latin > 0 && ar / (ar + latin) > 0.5 ? "ar" : "en";
}

interface Heading {
  no: string;
  rest: string;
}

/** A heading line, or null. `prev` is the previous non-empty line (a wrapped "…on 31\nMarch" is not a heading). */
export function parseHeading(line: string, prev: string | null): Heading | null {
  const word = EN_WORD.exec(line) ?? AR_WORD.exec(line);
  if (word) return { no: toAscii(word[1]!), rest: word[2]!.trim() };
  // A numbered line with a short title ("1 Purpose") is a heading; one that runs on into a sentence
  // ("1.1 The Provider shall…") only after a finished sentence, so a wrapped "…for\n30 Days" is not.
  const afterSentence = prev === null || /[.:;)”"’'»]\s*$/.test(prev) || parseHeadingStrict(prev);
  const accept = (rest: string) => !!splitRest(rest).heading || afterSentence;
  const en = EN_NUMBERED.exec(line);
  if (en && /^[A-Z(“"]/.test(en[2]!) && !MONTH.test(en[2]!) && accept(en[2]!.trim()))
    return { no: toAscii(en[1]!), rest: en[2]!.trim() };
  const ar = AR_NUMBERED.exec(line);
  if (ar && langOf(ar[2]!) === "ar" && accept(ar[2]!.trim())) return { no: toAscii(ar[1]!), rest: ar[2]!.trim() };
  return null;
}

/** Only the unambiguous forms ("Clause 3", "البند 3"), used to judge the line before a numbered one. */
function parseHeadingStrict(line: string): boolean {
  return EN_WORD.test(line) || AR_WORD.test(line);
}

/** A short rest of the heading line is the heading; a long one (or a full sentence) starts the body. */
function splitRest(rest: string): { heading: string | null; body: string } {
  if (rest && rest.length <= 80 && !/[.؛]$/.test(rest)) return { heading: rest.replace(/[:：]$/, ""), body: "" };
  return { heading: null, body: rest };
}

interface Line {
  text: string;
  start: number;
  end: number;
  page: number;
}

function documentLines(pages: { pageNo: number; text: string }[]): { text: string; lines: Line[] } {
  let text = "";
  const lines: Line[] = [];
  for (const [i, p] of pages.entries()) {
    if (i > 0) text += "\n\n";
    let offset = text.length;
    for (const raw of p.text.split("\n")) {
      lines.push({ text: raw, start: offset, end: offset + raw.length, page: p.pageNo });
      offset += raw.length + 1;
    }
    text += p.text;
  }
  return { text, lines };
}

export function segment(pages: { pageNo: number; text: string }[]): Segmented {
  const { text, lines } = documentLines(pages);
  type Draft = { no: string | null; heading: string | null; body: string[]; first: Line; last: Line };
  const drafts: Draft[] = [];
  let cur: Draft | null = null;
  let prev: string | null = null;
  let headings = 0;

  for (const line of lines) {
    const t = line.text.trim();
    if (!t || FOOTER.test(t)) continue;
    const h = parseHeading(t, prev);
    prev = t;
    if (h) {
      headings++;
      const { heading, body } = splitRest(h.rest);
      cur = { no: h.no, heading, body: body ? [body] : [], first: line, last: line };
      drafts.push(cur);
      continue;
    }
    if (!cur) {
      cur = { no: null, heading: null, body: [], first: line, last: line };
      drafts.push(cur);
    }
    cur.body.push(t);
    cur.last = line;
  }

  // No headings at all: blank-line paragraphs, no clause numbers.
  if (headings === 0) {
    drafts.length = 0;
    let start = 0;
    for (const para of text.split(/\n\s*\n/)) {
      const at = text.indexOf(para, start);
      start = at + para.length;
      const body = para.split("\n").map((l) => l.trim()).filter((l) => l && !FOOTER.test(l));
      if (!body.length) continue;
      const first = lines.find((l) => l.start >= at && l.text.trim())!;
      const last = [...lines].reverse().find((l) => l.end <= start && l.text.trim())!;
      drafts.push({ no: null, heading: null, body, first, last });
    }
  }

  const clauses: Segment[] = drafts
    .map((d) => ({ ...d, joined: d.body.join("\n") }))
    .filter((d) => d.joined || d.heading)
    .map((d, ord) => ({
      ord,
      clauseNo: d.no,
      heading: d.heading,
      text: d.joined || d.heading!,
      lang: langOf(`${d.heading ?? ""} ${d.joined}`),
      pageFrom: d.first.page,
      pageTo: d.last.page,
      charStart: d.first.start,
      charEnd: d.last.end,
      pairOrd: null,
    }));

  const numbered = clauses.filter((c) => c.clauseNo !== null);
  const pool = numbered.length ? numbered : clauses;
  const ar = pool.filter((c) => c.lang === "ar").length;
  const en = pool.length - ar;
  const language: DocLang =
    ar && en && Math.min(ar, en) / pool.length >= 0.2 ? "bilingual" : ar > en ? "ar" : "en";

  if (language === "bilingual") {
    const open = new Map<string, Segment[]>();
    for (const c of numbered.filter((c) => c.lang === "ar")) open.set(c.clauseNo!, [...(open.get(c.clauseNo!) ?? []), c]);
    for (const c of numbered.filter((c) => c.lang === "en")) {
      const twin = open.get(c.clauseNo!)?.shift();
      if (!twin) continue;
      c.pairOrd = twin.ord;
      twin.pairOrd = c.ord;
    }
  }
  return { text, language, clauses };
}
