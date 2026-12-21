// Quick Search constants shared by the server code and the client search box: modes, suggestion chips per role.
// No server imports here (the box is a client component). Prototype HOME_MODES, HOME_EX, HOME_CMP, SRCH_EX.
import type { Role } from "../roles";

export type SearchMode = "search" | "compare";

export const MODES: { key: SearchMode; title: string; sub: string; icon: string }[] = [
  {
    key: "search",
    title: "Search clauses",
    sub: "Find the wording itself, anywhere in the portfolio",
    icon: "fa-solid fa-magnifying-glass",
  },
  {
    key: "compare",
    title: "Compare vendors",
    sub: "Put one term side by side across vendors",
    icon: "fa-solid fa-table-columns",
  },
];

export const SEARCH_CHIPS: Record<Role, string[]> = {
  legal: [
    "termination for convenience",
    "liability cap",
    "personal data processing",
    "governing law and language",
  ],
  procurement: [
    "price increase on renewal",
    "notice period to stop renewal",
    "payment terms",
    "performance guarantee",
  ],
  executive: ["yearly fees", "automatic renewal", "service level credits", "late delivery penalty"],
};
export const COMPARE_CHIPS: Record<Role, string[]> = {
  legal: [
    "Liability caps and termination rights across vendors",
    "Data protection for vendors handling personal data",
    "Notice periods across auto-renewing contracts",
    "Governing law and language across vendors",
  ],
  procurement: [
    "Price increases and notice periods for IT contracts",
    "Renewal terms across facilities contracts",
    "Payment terms across vendors",
    "Liability caps across vendors",
  ],
  executive: [
    "Renewal terms and price increases across the portfolio",
    "Termination rights across vendors",
    "Payment terms across facilities contracts",
    "Liability caps across IT contracts",
  ],
};
/** The four chips under the box on the results page (prototype SRCH_EX). */
export const RESULT_CHIPS = [
  "termination without penalty",
  "liability cap",
  "price increase on renewal",
  "personal data processing",
];
