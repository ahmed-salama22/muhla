// Renewal brief facts (05 §9), plain code: Key dates, What we pay, Leverage and Risks, built from the
// contract's current fields, its events (dates engine), playbook flags and vendor shares exactly as the
// prototype's brief() (prototype/app.js). Each fact line carries its field's clause as a ⟦clauseId⟧ marker;
// the cite check turns those into numbered chips. Claude writes only the Suggested ask (brief.ts).
import { daysBetween } from "../dates/days";
import { formatDate as fd, formatMoney as money } from "../format";
import { checkContract, type PlaybookRule, type Terms } from "../playbook/check";
import { citeCheck, type Citation, type ContextClause } from "./cite-check";

export interface BriefValue {
  num: number | null;
  text: string | null;
  date: string | null;
  bool: boolean | null;
  /** The clause the value came from; null for values without one (e.g. "not found"). */
  ref: ContextClause | null;
}

export interface BriefInput {
  today: string;
  vendor: string;
  category: string | null;
  title: string;
  contractType: string;
  department: string | null;
  owner: string | null;
  /** One current value per field key (English first when both languages agree); not_found rows omitted. */
  values: Record<string, BriefValue | undefined>;
  /** Notice period per language when the Arabic and English texts disagree and nobody has resolved it. */
  noticeConflict: { ar: number; en: number } | null;
  /** The opt-out deadline from contract_events (the dates engine), if any. */
  optOut: string | null;
  playbook: PlaybookRule[];
  /** The playbook's positions in words, for the Suggested ask's context (they are not clauses: no citation). */
  positions: { clause: string; preferred: string; fallback: string | null }[];
  /** Other contracts in the same vendor category that state a price increase. */
  peers: { increasePct: number; capPct: number | null }[];
  /** The vendor's share of its category's yearly spend; multi = the category has more than one vendor. */
  share: { pct: number; multi: boolean } | null;
}

export interface BriefSection {
  heading: string;
  /** Text with [[n]] citation markers and **bold** spans. */
  lines: string[];
}

export interface BriefFacts {
  vendor: string;
  owner: string | null;
  /** "Facility management services · Facilities · owner Saad Al-Otaibi" */
  sub: string;
  sections: BriefSection[];
  citations: Citation[];
  /** The facts as plain lines with ⟦clauseId⟧ markers: the model's whole context for the Suggested ask. */
  context: string;
  /** Every clause the facts cite: the only ids the Suggested ask may cite. */
  clauses: ContextClause[];
}

const cite = (v: BriefValue | undefined) => (v?.ref ? ` ⟦${v.ref.clauseId}⟧` : "");
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** The playbook's preferred and fallback yearly increase (from check_json; 3% and 5% in the demo org). */
function increaseLimits(playbook: PlaybookRule[]): { preferred: number; fallback: number } {
  let preferred = 3;
  let fallback = 5;
  for (const r of playbook) {
    for (const c of Array.isArray(r.checks) ? r.checks : [r.checks]) {
      const x = c as { field?: string; rule?: string; value?: unknown };
      if (x?.field !== "price_increase_pct" || typeof x.value !== "number") continue;
      if (x.rule === "above_without_cap") preferred = x.value;
      if (x.rule === "above") fallback = x.value;
    }
  }
  return { preferred, fallback };
}

export function buildBriefFacts(b: BriefInput): BriefFacts {
  const v = b.values;
  const terms: Terms = {
    contractType: b.contractType,
    values: Object.fromEntries(
      Object.entries(v).map(([k, x]) => [
        k,
        x && { ...x, conflict: k === "notice_days" && !!b.noticeConflict },
      ]),
    ),
  };
  const flags = checkContract(terms, b.playbook);
  const flagged = (field: string, rule: string) =>
    flags.some((f) => f.field === field && f.rule === rule);

  // Key dates
  const keyDates: string[] = [];
  const end = v.end_date?.date ?? null;
  if (b.optOut) {
    const d = daysBetween(b.today, b.optOut);
    const left = d >= 0 ? `${d} days left` : `passed ${-d} days ago`;
    const months = v.renewal_term_months?.num;
    keyDates.push(
      `Renews on ${fd(end)}${months ? ` for ${months} months` : ""} unless notice reaches ${b.vendor} by **${fd(b.optOut)}** (${left})${cite(v.renewal_term_months ?? v.auto_renew)}.`,
    );
  } else if (v.break_option_from?.date) {
    keyDates.push(
      `One-time break option from ${fd(v.break_option_from.date)} to **${fd(v.break_option_to?.date)}**${cite(v.break_option_from)}.`,
    );
  } else {
    keyDates.push(`Ends on ${fd(end)} with no auto-renewal${cite(v.end_date)}.`);
  }
  if (b.noticeConflict) {
    const prevails = v.prevailing_language?.text;
    const who =
      prevails === "ar"
        ? "Arabic prevails"
        : prevails === "en"
          ? "English prevails"
          : "Neither language is set to prevail";
    keyDates.push(
      `The Arabic text says ${b.noticeConflict.ar} days’ notice, the English says ${b.noticeConflict.en}. ${who}${cite(v.prevailing_language)}, so the earlier date is used until legal confirms.`,
    );
  }

  // What we pay
  const pay: string[] = [];
  const payment = v.payment_terms?.text ? `; ${lower(v.payment_terms.text)}` : "";
  if (v.annual_value?.num)
    pay.push(`${money(v.annual_value.num)} a year${payment}${cite(v.annual_value)}.`);
  else if (v.total_value?.num)
    pay.push(`${money(v.total_value.num)} in total${payment}${cite(v.total_value)}.`);
  else pay.push("No fees found in the contract.");
  const inc = v.price_increase_pct?.num;
  if (inc != null) {
    const capped = v.price_increase_cap_pct?.num != null;
    pay.push(
      `${inc ? `+${inc}% on renewal${capped ? ", capped" : ", with no cap"}` : "Fees fixed on renewal"}${cite(v.price_increase_pct)}.`,
    );
  }

  // Leverage
  const lev: string[] = [];
  const { preferred, fallback } = increaseLimits(b.playbook);
  if (inc != null && inc > preferred)
    lev.push(`Your playbook prefers at most ${preferred}% a year, ${fallback}% as a fallback.`);
  const cat =
    b.category && b.category === b.category.toUpperCase()
      ? b.category
      : (b.category ?? "other").toLowerCase();
  if (b.peers.length) {
    const capped = b.peers.filter((p) => p.capPct != null && p.capPct <= fallback).length;
    lev.push(
      `${capped} of ${b.peers.length} other ${cat} contracts cap yearly increases at ${fallback}% or less.`,
    );
  }
  if (b.share?.multi)
    lev.push(
      `${b.vendor} holds ${b.share.pct}% of ${cat} spend${b.share.pct > 50 ? ", a concentration worth reducing" : ""}.`,
    );
  if (v.sla_summary?.text)
    lev.push(
      `Service levels to review before deciding: ${v.sla_summary.text}${cite(v.sla_summary)}.`,
    );

  // Risks
  const risks: string[] = [];
  if (flagged("liability_cap_amount", "missing"))
    risks.push(
      "No liability cap found in the contract or its amendments; liability may be unlimited.",
    );
  const months = v.renewal_term_months?.num;
  if (months != null && flagged("renewal_term_months", "at_least")) {
    const t = v.termination_summary?.text;
    risks.push(
      `Renewal locks in ${months} months${t ? `; ${lower(t)}` : ""}${cite(v.termination_summary)}.`,
    );
  }
  if (flagged("data_protection", "equals_when"))
    risks.push("The vendor handles personal data but there is no data protection clause.");
  if (!risks.length) risks.push("No playbook issues found.");

  // One numbering across all sections, in order of first use.
  const raw: { heading: string; lines: string[] }[] = [
    { heading: "Key dates", lines: keyDates },
    { heading: "What we pay", lines: pay },
    {
      heading: "Leverage",
      lines: lev.length ? lev : ["Nothing found in the portfolio to compare against."],
    },
    { heading: "Risks", lines: risks },
  ];
  const clauses = new Map<string, ContextClause>();
  for (const x of Object.values(v)) if (x?.ref) clauses.set(x.ref.clauseId, x.ref);
  let citations: Citation[] = [];
  const sections = raw.map((s) => ({
    heading: s.heading,
    lines: s.lines.map((line) => {
      const r = citeCheck(line, clauses.values(), citations);
      for (const c of r.citations)
        if (!citations.some((x) => x.clauseId === c.clauseId)) citations = [...citations, c];
      return r.text;
    }),
  }));
  const usedIds = new Set(citations.map((c) => c.clauseId));
  return {
    vendor: b.vendor,
    owner: b.owner,
    sub: [b.title, b.department, b.owner ? `owner ${b.owner}` : null].filter(Boolean).join(" · "),
    sections,
    citations,
    context: [
      ...raw.map(
        (s) => `${s.heading}:\n${s.lines.map((l) => `- ${l.replaceAll("**", "")}`).join("\n")}`,
      ),
      `Playbook positions (company policy, not contract clauses; do not cite them):\n${b.positions.map((p) => `- ${p.clause}: preferred ${p.preferred}; fallback ${p.fallback ?? "none"}`).join("\n")}`,
    ].join("\n"),
    clauses: [...clauses.values()].filter((c) => usedIds.has(c.clauseId)),
  };
}
