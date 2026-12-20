import { describe, expect, it } from "vitest";
import { checkRows, matchQuote, normalizeQuote, valuesFound, type CheckRow } from "@/lib/ingest/check";
import { checkContract, termsFromRows } from "@/lib/playbook/check";
import { PLAYBOOK_CHECKS } from "@/lib/seed/org";

// Check (05 §4) and the playbook check (05 §7): plain code, no AI.

describe("quote check", () => {
  it("normalizes Arabic letters, digits, diacritics, tatweel, quote marks and spaces", () => {
    expect(normalizeQuote("إشعار  كتابيّ   مدته ٩٠ يومـاً")).toBe(normalizeQuote("اشعار كتابي مدته 90 يوماً"));
    expect(normalizeQuote("days’ written notice")).toBe("days' written notice");
    expect(normalizeQuote("الفاتورة")).toBe(normalizeQuote("الفاتوره"));
  });
  const clause = "This Agreement renews automatically for successive twelve (12) month periods unless either party gives at least sixty (60) days’ written notice of non-renewal.";
  it("exact substring after normalization", () => {
    expect(matchQuote("at least sixty (60) days' written notice of non-renewal", clause)).toBe("exact");
    expect(matchQuote("RENEWS AUTOMATICALLY for successive twelve (12) month periods", clause)).toBe("exact");
  });
  it("approximate when ≥ 90% of the quote's words are in the clause", () => {
    expect(matchQuote("renews automatically for successive twelve (12) month periods unless either party gives notice", clause)).toBe("approx");
  });
  it("none when the words are not there", () => {
    expect(matchQuote("either party may terminate on ninety days notice", clause)).toBe("none");
    expect(matchQuote("", clause)).toBe("none");
  });
});

const clauses = new Map([
  ["k-en", { clauseNo: "3.2", text: "unless either party gives at least sixty (60) days’ written notice of non-renewal." }],
  ["k-ar", { clauseNo: "3.2", text: "ما لم يخطر أحد الطرفين الآخر كتابياً قبل تسعين (90) يوماً على الأقل." }],
  ["k-end", { clauseNo: "3.1", text: "This Agreement starts on 1 January 2027 and ends on 31 December 2028." }],
  ["k-law", { clauseNo: "27", text: "This Agreement is governed by the laws of the Kingdom of Saudi Arabia." }],
]);
const row = (p: Partial<CheckRow> & Pick<CheckRow, "id" | "fieldKey">): CheckRow => ({
  lang: "en", valueText: null, valueNum: null, valueDate: null, valueBool: null, quote: null, clauseId: null, confidence: 0.95, found: true, ...p,
});
const opts = { prevailing: null, hardPages: [], newGroup: () => "g1" };

describe("checkRows", () => {
  it("ai_read when the quote is in the cited clause and confidence ≥ 0.80", () => {
    const r = checkRows([row({ id: "a", fieldKey: "end_date", valueDate: "2028-12-31", clauseId: "k-end", quote: "ends on 31 December 2028" })], clauses, opts);
    expect(r.updates).toEqual([{ id: "a", trust: "ai_read", trustReason: null, conflictGroup: null }]);
    expect(r).toMatchObject({ status: "ready", reason: null });
  });
  it("rules 1–3: missing clause, quote not in clause, low confidence", () => {
    const r = checkRows(
      [
        row({ id: "a", fieldKey: "governing_law", valueText: "Saudi Arabia", clauseId: "nope", quote: "laws of Saudi Arabia" }),
        row({ id: "b", fieldKey: "governing_law", lang: "ar", valueText: "Saudi Arabia", clauseId: "k-law", quote: "the laws of England and Wales apply" }),
        row({ id: "c", fieldKey: "start_date", valueDate: "2027-01-01", clauseId: "k-end", quote: "starts on 1 January 2027", confidence: 0.7 }),
      ],
      clauses,
      opts,
    );
    expect(r.updates.map((u) => [u.trust, u.trustReason])).toEqual([
      ["needs_review", "Cited clause not found"],
      ["needs_review", "Quote not found in clause 27"],
      ["needs_review", "Low confidence"],
    ]);
    // None of these feeds dates, so the document is still ready.
    expect(r.status).toBe("ready");
  });
  it("rule 4: Arabic and English disagree → both conflict, same group, prevailing language in the reason", () => {
    const r = checkRows(
      [
        row({ id: "ar", fieldKey: "notice_days", lang: "ar", valueNum: 90, clauseId: "k-ar", quote: "قبل تسعين (٩٠) يوماً على الأقل" }),
        row({ id: "en", fieldKey: "notice_days", lang: "en", valueNum: 60, clauseId: "k-en", quote: "at least sixty (60) days' written notice" }),
      ],
      clauses,
      { ...opts, prevailing: "ar", prevailingClause: "22" },
    );
    expect(r.updates).toEqual([
      { id: "ar", trust: "conflict", trustReason: "Arabic says 90 days, English says 60 days (Arabic prevails per clause 22)", conflictGroup: "g1" },
      { id: "en", trust: "conflict", trustReason: "Arabic says 90 days, English says 60 days (Arabic prevails per clause 22)", conflictGroup: "g1" },
    ]);
    // Conflicts don't block ready.
    expect(r.status).toBe("ready");
  });
  it("equal Arabic and English values are not a conflict", () => {
    const r = checkRows(
      [
        row({ id: "ar", fieldKey: "notice_days", lang: "ar", valueNum: 60, clauseId: "k-ar", quote: "ما لم يخطر أحد الطرفين الآخر كتابياً" }),
        row({ id: "en", fieldKey: "notice_days", lang: "en", valueNum: 60, clauseId: "k-en", quote: "at least sixty (60) days' written notice" }),
      ],
      clauses,
      opts,
    );
    expect(r.updates.map((u) => u.trust)).toEqual(["ai_read", "ai_read"]);
  });
  it("rule 5 and status: not_found stays; a date field needing review or a hard page → needs_review", () => {
    const notFound = row({ id: "n", fieldKey: "liability_cap_amount", found: false, lang: null });
    const badEnd = row({ id: "e", fieldKey: "end_date", valueDate: "2028-12-31", clauseId: "k-end", quote: "ends on 30 November 2029" });
    const r = checkRows([notFound, badEnd], clauses, opts);
    expect(r.updates.map((u) => u.trust)).toEqual(["not_found", "needs_review"]);
    expect(r).toMatchObject({ status: "needs_review", reason: "End date: Quote not found in clause 3.1" });
    expect(checkRows([notFound], clauses, { ...opts, hardPages: [3] })).toMatchObject({ status: "needs_review", reason: "Page 3 is hard to read" });
    expect(valuesFound(r.updates, [notFound, badEnd])).toBe(1);
  });
  it("keeps Extract's note on a value that passes", () => {
    const r = checkRows([row({ id: "a", fieldKey: "end_date", valueDate: "2028-12-31", clauseId: "k-end", quote: "ends on 31 December 2028", note: "Hijri date converted" })], clauses, opts);
    expect(r.updates[0]!.trustReason).toBe("Hijri date converted");
  });
});

describe("playbook check", () => {
  const rules = Object.entries(PLAYBOOK_CHECKS).map(([clause, checks]) => ({ clause, checks }));
  const t = (key: string, v: Partial<{ valueNum: number; valueText: string; valueBool: boolean }>, trust = "ai_read", lang = "en") => ({
    fieldKey: key, lang, valueText: v.valueText ?? null, valueNum: v.valueNum ?? null, valueDate: null, valueBool: v.valueBool ?? null, trust,
  });
  it("Hayat: notice in conflict, no liability cap", () => {
    const terms = termsFromRows(
      [t("notice_days", { valueNum: 90 }, "conflict", "ar"), t("notice_days", { valueNum: 60 }, "conflict"), t("liability_cap_amount", {}, "not_found", "en")],
      "Master services agreement",
    );
    expect(checkContract(terms, rules).map((f) => f.message)).toEqual(["No cap found: liability may be unlimited", "Languages conflict"]);
  });
  it("Gulf Print: 3% capped, cap 1× fees, 60 days, 12 months → no flags", () => {
    const terms = termsFromRows(
      [
        t("price_increase_pct", { valueNum: 3 }),
        t("price_increase_cap_pct", { valueNum: 3 }),
        t("liability_cap_amount", { valueNum: 420000 }),
        t("annual_value", { valueNum: 420000 }),
        t("notice_days", { valueNum: 60 }),
        t("renewal_term_months", { valueNum: 12 }),
        t("termination_for_convenience", { valueBool: true }),
      ],
      "Services agreement",
    );
    expect(checkContract(terms, rules)).toEqual([]);
  });
  it("above, ratio, uncapped, long renewal, no exit, personal data without protection; insurance has no cap rule", () => {
    const terms = termsFromRows(
      [
        t("price_increase_pct", { valueNum: 7 }),
        t("liability_cap_amount", { valueNum: 100 }),
        t("annual_value", { valueNum: 1000 }),
        t("notice_days", { valueNum: 120 }),
        t("renewal_term_months", { valueNum: 36 }),
        t("termination_for_convenience", { valueBool: false }),
        t("data_protection", { valueText: "No" }),
        t("personal_data", { valueBool: true }),
      ],
      "Lease",
    );
    expect(checkContract(terms, rules).map((f) => f.rule).sort()).toEqual(
      ["above", "above", "above_without_cap", "at_least", "equals_when", "is_false_and_no_break", "ratio_below"].sort(),
    );
    expect(checkContract(termsFromRows([], "Insurance policy"), rules).filter((f) => f.rule === "missing")).toEqual([]);
    expect(checkContract(termsFromRows([], "Lease"), [{ clause: "x", checks: [{ rule: "nonsense" }] }])).toEqual([]);
  });
});

describe("upload progress (pure)", () => {
  it("step per status and result badges as in 01 §4.4", async () => {
    const { stepFor, resultBadge, refuse, fileMime } = await import("@/lib/ingest/progress");
    expect(["uploaded", "reading", "classifying", "extracting", "checking", "ready"].map(stepFor)).toEqual(["Reading", "Reading", "Classifying", "Extracting", "Checking", "Ready"]);
    expect(resultBadge({ status: "ready", valuesFound: 18 })).toEqual({ text: "Ready: 18 values found", cls: "b-pri" });
    expect(resultBadge({ status: "ready", valuesFound: 0, groupedWith: "Hayat Facilities Services" })).toEqual({ text: "Ready: grouped with Hayat Facilities Services", cls: "b-pri" });
    expect(resultBadge({ status: "needs_review", reason: "Page 3 is hard to read" })).toEqual({ text: "Needs review: Page 3 is hard to read", cls: "b-warn" });
    expect(resultBadge({ status: "failed", reason: "This file doesn't look like a contract" }).cls).toBe("b-err");
    expect(refuse({ name: "a.txt", type: "text/plain", size: 10 })).toBe("only PDF, Word and JPG/PNG scans");
    expect(refuse({ name: "a.pdf", type: "", size: 21 * 1024 * 1024 })).toBe("file is larger than 20 MB");
    expect(fileMime("Scan.JPG", "")).toBe("image/jpeg");
  });
});
