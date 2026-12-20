import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeStored } from "@/lib/ingest/arabic";
import { parseHeading, segment } from "@/lib/ingest/segment";
import { readTextLayer } from "@/lib/pdf/text-layer";
import { SAMPLES_OUT } from "@/lib/seed/local";
import { fixture } from "./helpers/ai";
import { cleanPages, sampleDoc } from "./helpers/sample-text";

// T6 Segment (05 §1b): clauses at headings, language per clause, Arabic/English twins paired.

describe("parseHeading (pure)", () => {
  it("reads English and Arabic heading forms", () => {
    expect(parseHeading("3.2 Renewal", null)).toEqual({ no: "3.2", rest: "Renewal" });
    expect(parseHeading("Clause 12: Liability", "x")).toEqual({ no: "12", rest: "Liability" });
    expect(parseHeading("البند 3.2: التجديد", "x")).toEqual({ no: "3.2", rest: "التجديد" });
    expect(parseHeading("المادة ١٢ - المسؤولية", "x")).toEqual({ no: "12", rest: "المسؤولية" });
    expect(parseHeading("٥- يلتزم المورد بتسليم التقرير.", "انتهى.")).toEqual({ no: "5", rest: "يلتزم المورد بتسليم التقرير." });
  });
  it("does not take a wrapped line, a date or a year for a heading", () => {
    expect(parseHeading("30 Days after the invoice the Client pays the fees.", "within")).toBeNull();
    expect(parseHeading("31 March 2027, unless renewed.", "ends on")).toBeNull();
    expect(parseHeading("2024 and the Provider", "dated 1 April")).toBeNull();
  });
});

describe("segment: Hayat MSA (bilingual, side-by-side columns), clean read", () => {
  const doc = sampleDoc("c-hayat", "d-hayat-msa");
  const out = segment(cleanPages(doc));
  const numbered = out.clauses.filter((c) => c.clauseNo);

  it("finds every clause in both languages and calls the document bilingual", () => {
    expect(out.language).toBe("bilingual");
    expect(numbered.filter((c) => c.lang === "en").map((c) => c.clauseNo)).toEqual(doc.clauses.map((c) => c.no));
    expect(numbered.filter((c) => c.lang === "ar").map((c) => c.clauseNo)).toEqual(doc.clauses.map((c) => c.no));
  });
  it("pairs each English clause with its Arabic twin (same number, linked both ways)", () => {
    for (const c of numbered) {
      const twin = out.clauses[c.pairOrd!]!;
      expect(twin.clauseNo).toBe(c.clauseNo);
      expect(twin.lang).not.toBe(c.lang);
      expect(twin.pairOrd).toBe(c.ord);
    }
  });
  it("keeps headings and text: the notice twins say 60 days (English) and 90 days (Arabic)", () => {
    const en = numbered.find((c) => c.clauseNo === "3.2" && c.lang === "en")!;
    const ar = out.clauses[en.pairOrd!]!;
    expect(en.heading).toBe("Renewal");
    expect(en.text).toContain("sixty (60) days");
    expect(ar.heading).toBe("التجديد");
    expect(ar.text).toContain("تسعين (90) يوماً");
  });
  it("offsets point into the document text", () => {
    const en = numbered.find((c) => c.clauseNo === "6.1" && c.lang === "en")!;
    expect(out.text.slice(en.charStart, en.charEnd)).toContain("SAR 2,400,000");
  });
});

describe("segment: Al-Waha (Arabic scan, 4 pages), clean read", () => {
  const doc = sampleDoc("c-alwaha", "d-alwaha-sa");
  const out = segment(cleanPages(doc));
  const numbered = out.clauses.filter((c) => c.clauseNo);

  it("finds the 14 Arabic clauses with their pages, no twins", () => {
    expect(out.language).toBe("ar");
    expect(numbered.map((c) => c.clauseNo)).toEqual(doc.clauses.map((c) => c.no));
    expect(numbered.every((c) => c.lang === "ar" && c.pairOrd === null)).toBe(true);
    expect(numbered.map((c) => c.pageFrom)).toEqual(doc.clauses.map((c) => c.page));
  });
  it("the schedule heading stays with the clause before it, not as a clause of its own", () => {
    expect(out.clauses.filter((c) => !c.clauseNo).length).toBe(1); // the title block
  });
});

describe.skipIf(!existsSync(SAMPLES_OUT))("segment on English text layers", () => {
  const cases: [string, string][] = [
    ["c-rihla", "d-rihla-msa"],
    ["c-rihla", "d-rihla-dpa"],
    ["c-hayat", "d-hayat-a1"],
    ["c-hayat", "d-hayat-sow"],
  ];
  it.each(cases)("%s/%s: the clause numbers are the source's, wrapped lines stay in their clause", async (c, d) => {
    const { pages } = await readTextLayer(new Uint8Array(readFileSync(`${SAMPLES_OUT}/${d}.pdf`)));
    const out = segment(pages.map((p, i) => ({ pageNo: i + 1, text: normalizeStored(p.text) })));
    expect(out.clauses.filter((x) => x.clauseNo).map((x) => x.clauseNo)).toEqual(sampleDoc(c, d).clauses.map((x) => x.no));
    expect(out.language).toBe("en");
  });
});

describe("segment: Hayat Amendment 2 from its OCR read (recorded)", () => {
  const ocr = fixture("read.ocr-hayat-a2").content.find((b) => b.type === "tool_use")!;
  const text = normalizeStored((ocr as { input: { text: string } }).input.text);
  const out = segment([{ pageNo: 1, text }]);
  it("is English with 4 clauses; the Arabic party line stays in the title block", () => {
    expect(out.language).toBe("en");
    expect(out.clauses.filter((c) => c.clauseNo).map((c) => c.clauseNo)).toEqual(["1", "2", "3", "4"]);
    expect(out.clauses[0]!.clauseNo).toBeNull();
    expect(out.clauses[0]!.text).toMatch(/حياة/);
  });
});

describe("segment: no headings", () => {
  it("splits blank-line paragraphs with no clause numbers", () => {
    const out = segment([{ pageNo: 1, text: "First paragraph here.\n\nSecond paragraph here." }]);
    expect(out.clauses.map((c) => [c.clauseNo, c.text])).toEqual([
      [null, "First paragraph here."],
      [null, "Second paragraph here."],
    ]);
  });
});
