// Ask routing (05 §9), a code rule: "renewal brief" → brief (the contract in scope, or the vendor named in the
// question); a contract in scope → ask.contract; otherwise → ask.portfolio. Only the brief is built in this
// slice; the other two routes answer "Simulated in this slice".

export type Routed =
  | { route: "brief"; contractId: string }
  | { route: "contract"; contractId: string }
  | { route: "portfolio" };

export function routeQuestion(
  question: string,
  scopeContractId: string | null,
  contracts: { id: string; vendor: string }[],
): Routed {
  const t = question.toLowerCase();
  if (/renewal brief/.test(t)) {
    if (scopeContractId) return { route: "brief", contractId: scopeContractId };
    const m = /renewal brief(?: for| of)? (.+?)(?:\?|$)/.exec(t);
    const name = m?.[1]?.trim().replace(/[.?]/g, "");
    const hit = name ? contracts.find((c) => c.vendor.toLowerCase().includes(name)) : undefined;
    if (hit) return { route: "brief", contractId: hit.id };
  }
  return scopeContractId
    ? { route: "contract", contractId: scopeContractId }
    : { route: "portfolio" };
}

export const SIMULATED_ANSWER = "Simulated in this slice";
