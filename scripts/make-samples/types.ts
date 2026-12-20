// Shape of samples/<slug>.json and samples/extra/*.json (07-SAMPLE-DATA §samples/<slug>.json format).

export type Layout = "en" | "ar" | "bilingual-columns" | "bilingual-sequential";
export type DocKind =
  | "master"
  | "amendment"
  | "sow"
  | "order_form"
  | "annex"
  | "schedule"
  | "guarantee"
  | "nda"
  | "policy"
  | "other";
export type Topic =
  | "parties"
  | "scope"
  | "term"
  | "renewal"
  | "termination"
  | "break_option"
  | "fees"
  | "price_increase"
  | "payment"
  | "liability"
  | "indemnity"
  | "sla"
  | "guarantee"
  | "insurance"
  | "data_protection"
  | "confidentiality"
  | "governing_law"
  | "language"
  | "obligation"
  | "other";

export interface Clause {
  no: string;
  /** Clauses inside a schedule are cited "Schedule 2, 3.4". */
  schedule?: string;
  heading?: string;
  heading_ar?: string;
  topic: Topic;
  en?: string;
  ar?: string;
  /** Scans only: the page the clause is printed on (the scan has no text layer to find it). */
  page?: number;
}

/** How a clause is cited and stored as clause_no: "12.2", or "Schedule 2, 3.4". */
export const clauseRef = (c: Pick<Clause, "no" | "schedule">) =>
  c.schedule ? `Schedule ${c.schedule}, ${c.no}` : c.no;

export interface Party {
  name: string;
  name_ar: string;
  cr: string;
  city: string;
  city_ar: string;
}

export interface SampleDoc {
  docSlug: string;
  kind: DocKind;
  name: string;
  name_ar?: string;
  /** Output file name for extra files (pending / upload demo); contract documents are written as <docSlug>.pdf. */
  fileName?: string;
  format?: "pdf" | "docx";
  date: string;
  effectiveDate?: string;
  layout: Layout;
  scan: boolean;
  /** Scans only: number of pages. Every clause sets `page`; pages without clauses get a one-line filler. */
  pages?: number;
  /** How clauses of this document are cited, e.g. "Annex DPA" → "Annex DPA 6.2". Default "Clause". */
  citeAs?: string;
  /** Scan defects: pages rendered unreadable. */
  unreadablePages?: number[];
  /** Scan defects: these exact strings are blotted out (e.g. an amount nobody can read). */
  smudge?: string[];
  /** Watermark for unsigned drafts. */
  draft?: boolean;
  /** Copy clauses from another document: "<contract slug>/<docSlug>". */
  from?: string;
  clauses: Clause[];
  /** field_key → clause id ("12.2", or "Schedule 2, 3.4") holding the value. */
  evidence?: Record<string, string>;
}

export interface ExpectedField {
  value?: unknown;
  conflict?: { ar: number; en: number };
  found?: boolean;
  trust: string;
}

export interface SampleFile {
  slug: string;
  /** Contract files: Arabic vendor name (the rest comes from expected.json). Extra files: the full vendor party. */
  vendor_ar?: string;
  vendor?: Party;
  /** Extra files only: their own expected values (contract files use samples/expected.json). */
  expected?: Record<string, ExpectedField>;
  /** Where extra files are written: samples/out/<outDir>/<fileName>. */
  outDirs?: string[];
  documents: SampleDoc[];
}

export const ORG: Party = {
  name: "Al-Mada Group",
  name_ar: "مجموعة المدى",
  cr: "1010100200",
  city: "Riyadh",
  city_ar: "الرياض",
};

export const FOOTER = "Sample document — fictional parties";
