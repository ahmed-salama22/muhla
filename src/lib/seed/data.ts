// The seed's inputs, bundled at build time so POST /api/demo/reset works on Vercel (no local files there).
// Sources of truth (07-SAMPLE-DATA): samples/expected.json for every value, samples/<slug>.json for the text.
import type { SampleFile } from "../../../scripts/make-samples/types";
import expectedJson from "../../../samples/expected.json";
import alwaha from "../../../samples/c-alwaha.json";
import asas from "../../../samples/c-asas.json";
import burj from "../../../samples/c-burj.json";
import fajr from "../../../samples/c-fajr.json";
import fleet from "../../../samples/c-fleet.json";
import hayat from "../../../samples/c-hayat.json";
import nour from "../../../samples/c-nour.json";
import rihla from "../../../samples/c-rihla.json";
import sehha from "../../../samples/c-sehha.json";
import tamkeen from "../../../samples/c-tamkeen.json";
import tharwa from "../../../samples/c-tharwa.json";
import fleetGuaranteeScan from "../../../samples/extra/fleet-guarantee-scan.json";
import gulfPrint from "../../../samples/extra/gulf-print.json";
import rihlaDraft from "../../../samples/extra/rihla-order-form-2027-draft.json";

export type { Clause, SampleDoc, SampleFile } from "../../../scripts/make-samples/types";
export { clauseRef } from "../../../scripts/make-samples/types";

export interface ExpectedField {
  value?: string | number | boolean | null;
  conflict?: { ar: number; en: number };
  found?: boolean;
  trust: string;
}

export interface Expected {
  org: string;
  users: Record<string, { name: string; initials: string; role: string }>;
  vendors: {
    id: string;
    name: string;
    category: string;
    cr: string;
    city: string;
    critical: boolean;
    contacts: { name: string; role: string; email: string; phone: string }[];
  }[];
  contracts: {
    slug: string;
    vendor: string;
    title: string;
    department: string;
    owner: string;
    ownerRole: string;
    source: string;
    documents: { id: string; name: string; kind: string; date: string; pages: number }[];
    fields: Record<string, ExpectedField>;
  }[];
  obligations: {
    id: string;
    title: string;
    type: string;
    dir: string;
    contract: string;
    owner: string;
    due: string;
    recur: string;
    status: string;
    amount?: number;
    clause: string;
    consequence: string;
  }[];
  pending: { name: string; source: string; issue: string; pages: number }[];
  playbook: { clause: string; preferred: string; fallback: string; no: string; applies: string }[];
  laws: { name: string; juris: string; area: string; used: boolean; added: string }[];
  companyDocs: { name: string; area: string; used: boolean; added: string }[];
  agents: {
    id: string;
    name: string;
    trigger: string;
    cond: string;
    task: string;
    action: string;
    on: boolean;
    last: string;
  }[];
  reports: { id: string; q: string; last: string }[];
  integrations: { name: string; on: boolean }[];
}

export const EXPECTED = expectedJson as unknown as Expected;

export const CONTRACT_FILES = [
  hayat,
  alwaha,
  rihla,
  burj,
  fleet,
  sehha,
  fajr,
  nour,
  tamkeen,
  asas,
  tharwa,
] as unknown as SampleFile[];

/** The pending-review files, in the order of expected.json `pending`. */
export const PENDING_FILES = [gulfPrint, fleetGuaranteeScan, rihlaDraft] as unknown as SampleFile[];
