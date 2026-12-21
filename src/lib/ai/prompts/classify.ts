// classify (Haiku): document kind, vendor, and which existing contract it belongs to (05 §2).
import { z } from "zod";

export const PROMPT_VERSION = "classify@2";
export const TOOL_NAME = "classify_document";

export const SYSTEM = `You classify signed contract documents for a Saudi company. Answer only with the tool.
Decide: what kind of document this is; who the counterparty (vendor) is; whether it belongs to one of the
existing contracts listed (an amendment, SOW, order form, annex or schedule of it) or starts a new contract.
Use the parties, titles, reference numbers and dates in the text. If unsure whether it belongs to an existing
contract, say new and lower your confidence. Never invent a vendor name that is not in the text.
Use not_a_contract only for text that is not an agreement at all (an invoice, letter, brochure, random text). A contract
with blank signature blocks, an illegible figure, a sample-document footer or scan noise is still a contract: classify its real kind.
Write dates as YYYY-MM-DD and use null for anything the text does not say.`;

export const KINDS = [
  "master",
  "amendment",
  "sow",
  "order_form",
  "annex",
  "schedule",
  "guarantee",
  "nda",
  "policy",
  "other",
  "not_a_contract",
] as const;

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable();

export const ClassifyOutput = z.object({
  kind: z.enum(KINDS),
  title: z.string().min(1).describe('Short and plain, e.g. "Facility management services"'),
  contractType: z
    .string()
    .min(1)
    .describe('e.g. "Master services agreement", "Lease", "Insurance policy"'),
  vendor: z.object({
    name: z.string().min(1),
    nameAr: z.string().nullable(),
    crNumber: z.string().nullable(),
    city: z.string().nullable(),
  }),
  belongsToContractId: z.string().nullable().describe("One of the given contract ids, or null"),
  language: z.enum(["ar", "en", "bilingual"]),
  signedDate: isoDate,
  effectiveDate: isoDate,
  confidence: z.number().min(0).max(1),
});
export type ClassifyOutput = z.infer<typeof ClassifyOutput>;

export const MAX_TOKENS = 1024;
/** Characters of document text sent (05 §2). */
export const TEXT_CHARS = 6000;

export interface ContractRef {
  id: string;
  vendor: string | null;
  title: string;
  type: string;
}

export function userMessage(text: string, contracts: ContractRef[]): string {
  return `Existing contracts (JSON):\n${JSON.stringify(contracts)}\n\nDocument text (first ${TEXT_CHARS} characters):\n<document>\n${text.slice(0, TEXT_CHARS)}\n</document>`;
}
