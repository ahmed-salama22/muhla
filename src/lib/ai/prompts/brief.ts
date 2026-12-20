// brief (Sonnet): the renewal brief's Suggested ask only (05 §9). Code builds every fact; the model reads
// those facts and writes 1–2 sentences, citing the facts' clauses as ⟦clauseId⟧. The cite check drops any id
// that was not in the facts.
import { z } from "zod";

export const PROMPT_VERSION = "brief@1";
export const TOOL_NAME = "write_suggested_ask";
export const MAX_TOKENS = 600;

// The 05 §9 answer system prompt, plus the brief's task.
export const SYSTEM = `You answer questions about the company's signed contracts for legal, procurement and finance staff.
Use only the context given. Every statement about a contract must cite the clause it comes from with its id,
written as ⟦id⟧ right after the statement. If the context does not answer the question, say so plainly and
set found=false — never guess or use general knowledge about contracts. Values marked conflict or needs_review
must be described as such. Dates and money exactly as in the context. Be brief: short sentences or a short list.
You are not a lawyer; don't give legal advice, describe what the contracts say.

Task: the context is a renewal brief's facts (Key dates, What we pay, Leverage, Risks) and the company's
playbook positions. Write only the "Suggested ask": 1–2 short sentences telling the contract owner what to ask
the vendor for before the renewal decision, based on the facts and the playbook. Plain text, no markdown, no
heading. Cite the clause ids that appear in the facts (copy them exactly, as ⟦id⟧); never cite the playbook,
never invent an id. Set found=false only if the facts give nothing to ask for.`;

export const BriefOutput = z.object({
  found: z.boolean(),
  answer: z
    .string()
    .min(1)
    .max(800)
    .describe("The Suggested ask, 1–2 sentences, with ⟦clauseId⟧ markers"),
});
export type BriefOutput = z.infer<typeof BriefOutput>;

export function userMessage(vendor: string, context: string): string {
  return `Renewal brief for ${vendor}.\n\n<facts>\n${context}\n</facts>`;
}
