import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { ExpectedField, Party, SampleDoc, SampleFile } from "./types";

export const SAMPLES_DIR = join(import.meta.dirname, "../../samples");

export interface ExpectedJson {
  org: string;
  vendors: { id: string; name: string; cr: string; city: string }[];
  contracts: {
    slug: string;
    vendor: string;
    documents: { id: string; name: string; kind: string; date: string; pages: number }[];
    fields: Record<string, ExpectedField>;
  }[];
  obligations: { id: string; contract: string; clause: string; consequence?: string }[];
  pending: { name: string; issue: string; pages: number }[];
}

const CITY_AR: Record<string, string> = { Riyadh: "الرياض", Jeddah: "جدة", Dammam: "الدمام" };

export function loadExpected(): ExpectedJson {
  return JSON.parse(readFileSync(join(SAMPLES_DIR, "expected.json"), "utf8")) as ExpectedJson;
}

function read(path: string): SampleFile {
  return JSON.parse(readFileSync(path, "utf8")) as SampleFile;
}

export function loadContracts(): SampleFile[] {
  return readdirSync(SAMPLES_DIR)
    .filter((f) => /^c-[a-z]+\.json$/.test(f))
    .sort()
    .map((f) => read(join(SAMPLES_DIR, f)));
}

/** Extra files (pending review, upload demo); `from` documents are resolved against the contract files. */
export function loadExtras(contracts = loadContracts()): SampleFile[] {
  const dir = join(SAMPLES_DIR, "extra");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => {
      const file = read(join(dir, f));
      file.documents = file.documents.map((d) => resolveFrom(d, contracts));
      return file;
    });
}

function resolveFrom(doc: SampleDoc, contracts: SampleFile[]): SampleDoc {
  if (!doc.from) return doc;
  const [slug, docSlug] = doc.from.split("/");
  const src = contracts.find((c) => c.slug === slug)?.documents.find((d) => d.docSlug === docSlug);
  if (!src) throw new Error(`${doc.docSlug}: from ${doc.from} not found`);
  return {
    ...src,
    ...doc,
    clauses: doc.clauses.length ? doc.clauses : src.clauses,
    evidence: doc.evidence ?? src.evidence,
  };
}

/** The vendor party of a contract file: expected.json plus the Arabic name from the sample file. */
export function vendorOf(file: SampleFile, expected: ExpectedJson): Party {
  if (file.vendor) return file.vendor;
  const c = expected.contracts.find((x) => x.slug === file.slug);
  const v = expected.vendors.find((x) => x.id === c?.vendor);
  if (!v) throw new Error(`${file.slug}: vendor not found in expected.json`);
  return {
    name: v.name,
    name_ar: file.vendor_ar ?? v.name,
    cr: v.cr,
    city: v.city,
    city_ar: CITY_AR[v.city] ?? v.city,
  };
}
