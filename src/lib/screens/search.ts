// Quick Search (01 §4.1, Simulated). Any query is mapped, in plain code, to the closest prototype example
// query, and the result set for that example is read from the seeded database: clauses for "Search clauses",
// terms with playbook flags for "Compare vendors". No AI is called. Ranking is the prototype's runSearch().
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { formatMoney as money } from "../format";
import { COMPARE_CHIPS, RESULT_CHIPS, SEARCH_CHIPS, type SearchMode } from "./search-config";
import { loadPortfolio, type PortfolioContract, type TermRef } from "./portfolio";

type Topic = (typeof schema.clauses.$inferSelect)["topic"];
interface Concept {
  label: string;
  words: string[];
  topics: NonNullable<Topic>[];
}
// Prototype SRCH_CONCEPTS: `k` (clause keys) becomes the clause topics Extract assigns.
const CONCEPTS: Concept[] = [
  {
    label: "Termination and exit rights",
    words: [
      "terminat",
      "exit",
      "cancel",
      "walk away",
      "convenience",
      "breach",
      "leave early",
      "end early",
      "get out",
    ],
    topics: ["termination", "break_option"],
  },
  {
    label: "Liability and indemnity",
    words: ["liab", "cap", "indemn", "damages", "exposure"],
    topics: ["liability", "indemnity"],
  },
  {
    label: "Renewal and notice",
    words: ["renew", "notice", "opt out", "auto", "extend", "roll over"],
    topics: ["renewal", "term"],
  },
  {
    label: "Price increases and fees",
    words: ["price", "increase", "fee", "cost", "escalat", "uplift", "charge", "expensive"],
    topics: ["fees", "price_increase"],
  },
  {
    label: "Payment terms",
    words: ["payment", "pay", "invoice", "advance", "instal", "milestone", "retention"],
    topics: ["payment"],
  },
  {
    label: "Data protection",
    words: ["data", "privacy", "pdpl", "personal"],
    topics: ["data_protection"],
  },
  {
    label: "Service levels and credits",
    words: ["sla", "service level", "uptime", "credit", "availab", "coverage", "performance"],
    topics: ["sla"],
  },
  {
    label: "Guarantees and security",
    words: ["guarantee", "bond", "deposit", "warrant"],
    topics: ["guarantee"],
  },
  {
    label: "Penalties",
    words: ["penalt", "fine", "late", "delay", "liquidated"],
    topics: ["sla", "guarantee", "termination"],
  },
  {
    label: "Governing law and language",
    words: ["law", "jurisdiction", "court", "language", "arabic", "english", "dispute", "differ"],
    topics: ["governing_law", "language"],
  },
  {
    label: "Term and dates",
    words: ["term", "start", "end date", "duration", "expiry", "how long"],
    topics: ["term"],
  },
  {
    label: "Parties and scope",
    words: ["who is", "parties", "scope", "site"],
    topics: ["parties", "scope"],
  },
];
const STOP = new Set([
  "the",
  "and",
  "for",
  "with",
  "what",
  "which",
  "where",
  "that",
  "our",
  "are",
  "does",
  "can",
  "was",
  "have",
  "has",
  "any",
  "all",
  "contract",
  "contracts",
  "across",
  "about",
  "from",
  "this",
  "their",
  "there",
  "when",
  "how",
  "much",
  "many",
  "than",
  "they",
  "them",
  "not",
  "without",
  "under",
  "into",
]);

const tokens = (q: string) =>
  [
    ...new Set((q.toLowerCase().match(/[a-z]{3,}/g) ?? []).map((w) => w.replace(/(ies|s)$/, ""))),
  ].filter((w) => w.length > 2 && !STOP.has(w));
const conceptsOf = (q: string) =>
  CONCEPTS.filter((c) => c.words.some((w) => q.toLowerCase().includes(w)));

/** Every example query the prototype offers, for one mode. */
export function examplesFor(mode: SearchMode): string[] {
  const chips = mode === "search" ? SEARCH_CHIPS : COMPARE_CHIPS;
  const extra = mode === "search" ? RESULT_CHIPS : [];
  return [...new Set([...extra, ...Object.values(chips).flat()])];
}

const norm = (q: string) =>
  q
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * The example query closest to what was typed: an exact match first, then shared words and shared concepts,
 * with a small penalty for words the example has that the query lacks; the first example if nothing is shared.
 */
export function closestExample(q: string, mode: SearchMode): string {
  const examples = examplesFor(mode);
  const exact = examples.find((ex) => norm(ex) === norm(q));
  if (exact) return exact;
  const mine = new Set(tokens(q));
  const myConcepts = new Set(conceptsOf(q).map((c) => c.label));
  let best = examples[0]!;
  let bestScore = 0;
  for (const ex of examples) {
    const exWords = tokens(ex);
    const shared = exWords.filter((w) => mine.has(w)).length;
    const score =
      3 * shared +
      conceptsOf(ex).filter((c) => myConcepts.has(c.label)).length -
      0.1 * (exWords.length - shared);
    if (score > bestScore) {
      best = ex;
      bestScore = score;
    }
  }
  return best;
}

export interface SearchHit {
  clauseId: string;
  documentId: string;
  vendor: string;
  contractTitle: string;
  clauseNo: string | null;
  heading: string | null;
  docName: string;
  text: string;
  lang: string;
  /** Arabic twin of an English clause, shown under it. */
  ar: string | null;
  hits: string[];
  meaning: boolean;
}
export interface SearchResult {
  example: string;
  concepts: string[];
  contractCount: number;
  documentCount: number;
  total: number;
  contractsHit: number;
  items: SearchHit[];
}

export async function runSearch(orgId: string, q: string): Promise<SearchResult> {
  const db = getDb();
  const example = closestExample(q, "search");
  const cons = conceptsOf(example);
  const topics = new Set(cons.flatMap((c) => c.topics));
  const words = tokens(example);
  const K = schema.clauses;
  const [rows, portfolio, docs] = await Promise.all([
    db
      .select({
        id: K.id,
        documentId: K.documentId,
        contractId: K.contractId,
        clauseNo: K.clauseNo,
        heading: K.heading,
        text: K.text,
        lang: K.lang,
        topic: K.topic,
        pair: K.pairClauseId,
        docName: schema.documents.name,
        kind: schema.documents.kind,
      })
      .from(K)
      .innerJoin(schema.documents, eq(schema.documents.id, K.documentId))
      .where(and(eq(K.orgId, orgId), isNull(K.supersededBy))),
    loadPortfolio(orgId),
    db
      .select({ id: schema.documents.id })
      .from(schema.documents)
      .where(eq(schema.documents.orgId, orgId)),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const contract = new Map(portfolio.map((c) => [c.id, c]));
  const items: (SearchHit & { score: number; value: number })[] = [];
  for (const r of rows) {
    const c = r.contractId ? contract.get(r.contractId) : undefined;
    if (!c) continue;
    // A bilingual pair is one result: the English clause, with its Arabic twin under it.
    const twin = r.pair ? byId.get(r.pair) : undefined;
    if (r.lang === "ar" && twin) continue;
    const hay = `${r.heading ?? ""} ${r.text}`.toLowerCase();
    const hits = words.filter((w) => hay.includes(w));
    const byTopic = !!r.topic && topics.has(r.topic);
    if (!hits.length && !byTopic) continue;
    const meta = `${c.vendor} ${c.type} ${c.department ?? ""} ${c.category ?? ""}`.toLowerCase();
    const score =
      hits.length * 3 +
      (byTopic ? 4 : 0) +
      (words.some((w) => meta.includes(w)) ? 1 : 0) -
      (r.kind === "master" ? 0 : 1);
    items.push({
      clauseId: r.id,
      documentId: r.documentId,
      vendor: c.vendor,
      contractTitle: c.title,
      clauseNo: r.clauseNo,
      heading: r.heading,
      docName: r.docName,
      text: r.text,
      lang: r.lang,
      ar: twin && twin.lang === "ar" ? twin.text : null,
      hits,
      meaning: !hits.length,
      score,
      value: c.value ?? 0,
    });
  }
  items.sort((a, b) => b.score - a.score || b.value - a.value);
  return {
    example,
    concepts: cons.map((c) => c.label),
    contractCount: portfolio.length,
    documentCount: docs.length,
    total: items.length,
    contractsHit: new Set(items.map((i) => i.contractTitle + i.vendor)).size,
    items: items.slice(0, 40).map(({ score, value, ...rest }) => (void score, void value, rest)),
  };
}

export { COMPARE_CHIPS, SEARCH_CHIPS, type SearchMode };

// ---------- Compare ----------
export type ColumnKey =
  "cap" | "increase" | "notice" | "term" | "termination" | "dp" | "payment" | "law";
export const COLUMN_LABEL: Record<ColumnKey, string> = {
  cap: "Liability cap",
  increase: "Price increase",
  notice: "Notice to stop renewal",
  term: "Renewal term",
  termination: "Termination",
  dp: "Data protection",
  payment: "Payment terms",
  law: "Governing law and language",
};
// The field each column shows (flags and the cited clause come from it).
const COLUMN_FIELD: Record<ColumnKey, string> = {
  cap: "liability_cap_amount",
  increase: "price_increase_pct",
  notice: "notice_days",
  term: "renewal_term_months",
  termination: "termination_for_convenience",
  dp: "data_protection",
  payment: "payment_terms",
  law: "governing_law",
};
const CITE_FIELD: Partial<Record<ColumnKey, string>> = { termination: "termination_summary" };

export interface CompareCell {
  text: string;
  /** "× fees" note after the amount. */
  note?: string;
  ref: TermRef | null;
  bad: string | null;
}
export interface CompareRow {
  contractId: string;
  vendor: string;
  title: string;
  value: string;
  cells: CompareCell[];
}
export interface CompareResult {
  example: string;
  columns: ColumnKey[];
  contractCount: number;
  documentCount: number;
  flags: number;
  rows: CompareRow[];
}

/** Prototype runCompare: columns by what the question mentions, rows by category; NDAs are left out. */
export function planCompare(q: string): {
  columns: ColumnKey[];
  category: "IT" | "Facilities" | null;
} {
  const t = q.toLowerCase();
  const cols: ColumnKey[] = [];
  if (/liab|cap|indemn/.test(t)) cols.push("cap");
  if (/increase|price|escalat|uplift/.test(t)) cols.push("increase");
  if (/notice|opt|renew/.test(t)) cols.push("notice", "term");
  if (/terminat|exit|convenience/.test(t)) cols.push("termination");
  if (/data|pdpl|privacy|personal/.test(t)) cols.push("dp");
  if (/pay/.test(t)) cols.push("payment");
  if (/law|language|jurisdiction/.test(t)) cols.push("law");
  if (!cols.length) cols.push("cap", "increase", "termination");
  const category = /\bit\b|software|saas|cloud|tech/.test(t)
    ? "IT"
    : /facilit|security|catering|clean/.test(t)
      ? "Facilities"
      : null;
  return { columns: [...new Set(cols)], category };
}

function cell(c: PortfolioContract, key: ColumnKey): CompareCell {
  const f = c.fields;
  const flag = [...c.flags]
    .sort((a, b) => Number(b.rule === "conflict") - Number(a.rule === "conflict"))
    .find((x) => x.field === COLUMN_FIELD[key]);
  const ref = f[CITE_FIELD[key] ?? COLUMN_FIELD[key]]?.ref ?? null;
  const bad = flag?.message ?? null;
  switch (key) {
    case "cap": {
      if (c.type === "Insurance policy") return { text: "Not applicable", ref, bad };
      const cap = f.liability_cap_amount?.num;
      if (!cap) return { text: "Not found", ref, bad };
      const ratio = c.value ? `${(cap / c.value).toFixed(2).replace(/0$/, "")}× fees` : null;
      return { text: money(cap), note: ratio ? `(${ratio})` : undefined, ref, bad };
    }
    case "increase": {
      const n = f.price_increase_pct?.num;
      if (n == null) return { text: "Not found", ref, bad };
      const cap = f.price_increase_cap_pct?.num;
      return { text: `${n}%${cap ? `, capped at ${cap}%` : n ? ", no cap" : ""}`, ref, bad };
    }
    case "notice":
      if (!c.autoRenew) return { text: "No auto-renewal", ref, bad };
      return {
        text: c.conflict
          ? `${c.conflict.ar} days (Arabic) vs ${c.conflict.en} (English)`
          : `${c.noticeDays ?? "—"} days`,
        ref,
        bad,
      };
    case "term":
      return {
        text: c.autoRenew && c.renewalTermMonths ? `${c.renewalTermMonths} months` : "—",
        ref,
        bad,
      };
    case "termination":
      return { text: f.termination_summary?.text ?? "Not found", ref, bad };
    case "dp":
      return { text: f.data_protection?.text ?? "Not found", ref, bad };
    case "payment":
      return { text: f.payment_terms?.text ?? "Not found", ref, bad };
    case "law":
      return {
        text:
          [f.governing_law?.text, f.contract_language?.text].filter(Boolean).join("; ") ||
          "Not found",
        ref,
        bad,
      };
  }
}

export async function runCompare(orgId: string, q: string): Promise<CompareResult> {
  const example = closestExample(q, "compare");
  const { columns, category } = planCompare(example);
  const [portfolio, docs] = await Promise.all([
    loadPortfolio(orgId),
    getDb()
      .select({ id: schema.documents.id })
      .from(schema.documents)
      .where(eq(schema.documents.orgId, orgId)),
  ]);
  const rows = portfolio
    .filter((c) => c.type !== "NDA" && (!category || c.category === category))
    .map((c) => ({
      contractId: c.id,
      vendor: c.vendor,
      title: c.title,
      value: money(c.value),
      cells: columns.map((k) => cell(c, k)),
    }));
  return {
    example,
    columns,
    contractCount: portfolio.length,
    documentCount: docs.length,
    flags: rows.reduce((n, r) => n + r.cells.filter((x) => x.bad).length, 0),
    rows,
  };
}
