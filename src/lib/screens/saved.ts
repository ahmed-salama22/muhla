// Saved searches (01 §4.2, Simulated): the prototype's two saved searches, static. `saved_searches` stays empty in
// this slice (T4 does not seed it); running one opens Quick Search on the example query it maps to.
import type { SearchMode } from "./search";

export interface SavedSearch {
  id: string;
  kind: SearchMode;
  q: string;
  concepts: string;
  hits: number;
  saved: string;
  last: string;
}

export const SAVED_SEARCHES: SavedSearch[] = [
  {
    id: "s1",
    kind: "search",
    q: "Where can we exit early without a penalty?",
    concepts: "Termination and exit rights · Penalties",
    hits: 14,
    saved: "2026-12-12",
    last: "12 Dec 2026",
  },
  {
    id: "s2",
    kind: "search",
    q: "Vendors that handle personal data",
    concepts: "Data protection",
    hits: 9,
    saved: "2026-11-28",
    last: "28 Nov 2026",
  },
];
