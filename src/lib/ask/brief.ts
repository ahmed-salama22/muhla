// Renewal brief (05 §9): code builds the facts, Claude writes only the Suggested ask, the cite check keeps
// only citations to the facts' clauses. Yields the stream events of POST /api/brief/:id (04-API):
// route → brief (the facts, at once) → delta (the ask) → citations → done; or error for the ask part.
import { AiOutputError, AiUnavailable, BudgetExceeded, callStructured } from "../ai/gateway";
import * as P from "../ai/prompts/brief";
import { citeCheck, enforceFound, type Citation } from "./cite-check";
import { buildBriefFacts, type BriefFacts, type BriefInput } from "./brief-facts";

export type BriefView = Omit<BriefFacts, "context" | "clauses">;

/** What the browser gets: the facts without the model's context. */
export const toView = (f: BriefFacts): BriefView => ({
  vendor: f.vendor,
  owner: f.owner,
  sub: f.sub,
  sections: f.sections,
  citations: f.citations,
});

export type AskEvent =
  | {
      type: "route";
      route: "brief" | "contract" | "portfolio";
      contractId: string | null;
      vendor: string | null;
    }
  | { type: "brief"; brief: BriefView }
  | { type: "delta"; text: string }
  | { type: "citations"; citations: Citation[] }
  | { type: "done"; found: boolean; dropped: string[]; simulated?: boolean }
  | {
      type: "error";
      code: "ai_unavailable" | "budget_exceeded" | "not_found" | "internal";
      message: string;
    };

/** Writes the Suggested ask from the facts. Live: the gateway. Tests and the default e2e run: a recording. */
export type Suggest = (facts: BriefFacts, orgId: string) => Promise<P.BriefOutput>;

export const liveSuggest: Suggest = (facts, orgId) =>
  callStructured("brief", {
    orgId,
    promptVersion: P.PROMPT_VERSION,
    system: P.SYSTEM,
    messages: [{ role: "user", content: P.userMessage(facts.vendor, facts.context) }],
    schema: P.BriefOutput,
    toolName: P.TOOL_NAME,
    toolDescription: "Return the renewal brief's Suggested ask, with ⟦clauseId⟧ citations.",
    maxTokens: P.MAX_TOKENS,
    cacheSystem: true,
  });

export const AI_UNAVAILABLE =
  "AI unavailable: Mohla can’t reach its AI right now, so there is no suggested ask. The facts above come straight from the contract and still hold.";
export const ASK_FAILED =
  "Mohla couldn’t write a suggested ask from these facts this time. Try again in a moment.";

export interface BriefResult {
  facts: BriefFacts;
  ask: { text: string; citations: Citation[]; dropped: string[]; found: boolean } | null;
  error: Extract<AskEvent, { type: "error" }> | null;
}

/** Runs the brief and reports each event as it happens; returns the whole result for ask_logs. */
export async function runBrief(
  input: BriefInput,
  contractId: string,
  orgId: string,
  suggest: Suggest,
  emit: (e: AskEvent) => void,
): Promise<BriefResult> {
  const facts = buildBriefFacts(input);
  emit({ type: "route", route: "brief", contractId, vendor: input.vendor });
  emit({ type: "brief", brief: toView(facts) });

  let out: P.BriefOutput;
  try {
    out = await suggest(facts, orgId);
  } catch (e) {
    const error: BriefResult["error"] =
      e instanceof BudgetExceeded
        ? { type: "error", code: "budget_exceeded", message: e.message }
        : e instanceof AiUnavailable
          ? { type: "error", code: "ai_unavailable", message: AI_UNAVAILABLE }
          : e instanceof AiOutputError
            ? { type: "error", code: "not_found", message: ASK_FAILED }
            : { type: "error", code: "internal", message: ASK_FAILED };
    if (!(e instanceof BudgetExceeded || e instanceof AiUnavailable || e instanceof AiOutputError))
      console.error("brief: suggest failed", e);
    emit(error);
    emit({ type: "citations", citations: facts.citations });
    emit({ type: "done", found: false, dropped: [] });
    return { facts, ask: null, error };
  }

  // Only the facts' clauses may be cited; new numbers continue after the facts' own.
  const checked = enforceFound(out.found, citeCheck(out.answer, facts.clauses, facts.citations));
  const all = [
    ...facts.citations,
    ...checked.citations.filter((c) => !facts.citations.some((f) => f.clauseId === c.clauseId)),
  ];
  emit({ type: "delta", text: checked.text });
  emit({ type: "citations", citations: all });
  emit({ type: "done", found: checked.found, dropped: checked.dropped });
  return { facts, ask: { ...checked, citations: all }, error: null };
}
