// The text a clean read of a sample contract gives (what Claude OCR returns for its pages), built from the
// sample sources in samples/*.json: headings on their own lines, as the PDFs print them (make-samples/html.ts).
// Synthesized, not recorded: used where a live OCR run would only be for testing.
import { readFileSync } from "node:fs";

interface Clause {
  no: string;
  heading?: string;
  heading_ar?: string;
  en?: string;
  ar?: string;
  page?: number;
  schedule?: string;
}
export interface SampleDoc {
  docSlug: string;
  name: string;
  name_ar?: string;
  layout: "en" | "ar" | "bilingual-columns" | "bilingual-sequential";
  scan?: boolean;
  clauses: Clause[];
}

export function sampleDoc(contract: string, docSlug: string): SampleDoc {
  const j = JSON.parse(readFileSync(`samples/${contract}.json`, "utf8")) as { documents: SampleDoc[] };
  return j.documents.find((d) => d.docSlug === docSlug)!;
}

/** Pages of text in reading order: per clause the English, then the Arabic. */
export function cleanPages(doc: SampleDoc): { pageNo: number; text: string }[] {
  const pages = new Map<number, string[]>();
  const add = (p: number, s: string) => pages.set(p, [...(pages.get(p) ?? []), s]);
  add(1, `${doc.name}\n${doc.name_ar ?? ""}`.trim());
  let schedule: string | undefined;
  for (const c of doc.clauses) {
    const p = c.page ?? 1;
    if (c.schedule && c.schedule !== schedule) add(p, doc.layout === "ar" ? `الملحق رقم (${c.schedule})` : `Schedule ${c.schedule}`);
    schedule = c.schedule;
    if (c.en && doc.layout !== "ar") add(p, `${c.no} ${c.heading ?? ""}`.trim() + `\n${c.en}`);
    if (c.ar && doc.layout !== "en") add(p, `البند ${c.no}${c.heading_ar ? `: ${c.heading_ar}` : ""}\n${c.ar}`);
  }
  return [...pages.entries()].sort(([a], [b]) => a - b).map(([pageNo, parts]) => ({ pageNo, text: parts.join("\n") }));
}
