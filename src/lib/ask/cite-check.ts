// Cite check (05 §9), plain code: every ⟦clauseId⟧ marker in a model's (or code's) text must name a clause
// that was in the context. Unknown ids are dropped and recorded; the rest become [[n]], numbered in order of
// first use (continuing an earlier numbering when given, so the brief's facts and its ask share one list).

export interface ContextClause {
  clauseId: string;
  documentId: string;
  /** e.g. "Master services agreement, clause 3.2" */
  label: string;
}

export interface Citation extends ContextClause {
  n: number;
}

export interface CiteResult {
  text: string;
  citations: Citation[];
  dropped: string[];
}

const MARKER = /\s*⟦([^⟧]*)⟧/g;

/**
 * Replace ⟦id⟧ markers with [[n]]. `context` is every clause the text was allowed to cite; `prior` is an
 * existing numbering to continue. Returns only the citations this text uses, plus the dropped ids.
 */
export function citeCheck(
  text: string,
  context: Iterable<ContextClause>,
  prior: Citation[] = [],
): CiteResult {
  const allowed = new Map<string, ContextClause>();
  for (const c of context) allowed.set(c.clauseId, c);
  const numbered = new Map(prior.map((c) => [c.clauseId, c]));
  let next = prior.reduce((m, c) => Math.max(m, c.n), 0) + 1;
  const used = new Map<string, Citation>();
  const dropped: string[] = [];

  const out = text.replace(MARKER, (_m, raw: string) => {
    const id = raw.trim();
    const ctx = allowed.get(id);
    if (!ctx) {
      dropped.push(id);
      return "";
    }
    let cite = numbered.get(id);
    if (!cite) {
      cite = { ...ctx, n: next++ };
      numbered.set(id, cite);
    }
    used.set(id, cite);
    return ` [[${cite.n}]]`;
  });

  return {
    text: out.replace(/[ \t]+([.,;:])/g, "$1").trim(),
    citations: [...used.values()].sort((a, b) => a.n - b.n),
    dropped,
  };
}

export const NOT_FOUND =
  "I couldn’t find this in your contracts. I searched the contract and its documents and found no clause that answers it. I won’t guess.";

/** 05 §9: found=true but no valid citation left → the not-found message. */
export function enforceFound(found: boolean, r: CiteResult): CiteResult & { found: boolean } {
  if (found && r.citations.length) return { ...r, found: true };
  return { text: NOT_FOUND, citations: [], dropped: r.dropped, found: false };
}
