import { describe, expect, it } from "vitest";
import { sortRows, filterRows, type ContractRow } from "@/lib/contracts/list-filter";
import { keyDate, optOutDate, statusBadge, type StatusInput } from "@/lib/contracts/status";
import { buildViewerGroups, type FieldRow } from "@/lib/contracts/viewer-fields";
import { addDays, daysBetween } from "@/lib/dates/days";
import { parseBoxesFile } from "@/lib/pdf/boxes";
import { boxesFromWords, clauseBoxes } from "@/lib/pdf/highlight";

const TODAY = "2026-12-20";

describe("dates", () => {
  it("adds days and counts days across months and years, in UTC", () => {
    expect(addDays("2027-03-31", -90)).toBe("2026-12-31");
    expect(addDays("2027-03-31", -60)).toBe("2027-01-30");
    expect(daysBetween(TODAY, "2026-12-31")).toBe(11);
    expect(daysBetween(TODAY, "2026-12-15")).toBe(-5);
  });
});

const base: StatusInput = {
  type: "Services agreement",
  endDate: "2027-06-30",
  autoRenew: false,
  noticeDays: null,
  breakOptionTo: null,
  guaranteeExpiry: null,
  hasConflict: false,
  conflict: null,
  scanNeedsReview: false,
};

describe("key date (prototype keyDate)", () => {
  it("is the opt-out deadline (end − notice) for auto-renewing contracts", () => {
    const c = { ...base, autoRenew: true, noticeDays: 90, endDate: "2027-03-31" };
    expect(optOutDate(c)).toBe("2026-12-31");
    expect(keyDate(c)).toEqual({ date: "2026-12-31", label: "Opt-out deadline" });
  });
  it("then the break option, the guarantee expiry, the policy end, the end date", () => {
    expect(keyDate({ ...base, breakOptionTo: "2027-04-30" })?.label).toBe("Break option closes");
    expect(keyDate({ ...base, guaranteeExpiry: "2027-01-15" })?.label).toBe("Guarantee expires");
    expect(keyDate({ ...base, type: "Insurance policy" })?.label).toBe("Policy ends");
    expect(keyDate(base)).toEqual({ date: "2027-06-30", label: "Ends" });
    expect(keyDate({ ...base, endDate: null })).toBeNull();
  });
});

describe("status badge (prototype statusBadge)", () => {
  it("conflict comes first, with both notice periods in the tooltip", () => {
    const b = statusBadge(
      {
        ...base,
        autoRenew: true,
        noticeDays: 90,
        endDate: "2027-03-31",
        hasConflict: true,
        conflict: { ar: 90, en: 60 },
      },
      TODAY,
    );
    expect(b).toMatchObject({ cls: "b-err", label: "Conflict to review" });
    expect(b.title).toContain("(90 vs 60 days)");
    expect(b.title).toContain("so the opt-out deadline cannot be trusted yet");
  });
  it("a scan with an unconfirmed value needs review", () => {
    expect(statusBadge({ ...base, scanNeedsReview: true }, TODAY)).toMatchObject({
      cls: "b-warn",
      label: "Needs review",
    });
  });
  it("counts down: red within 30 days, orange within 90, else Active", () => {
    const red = statusBadge({ ...base, guaranteeExpiry: "2027-01-15" }, TODAY);
    expect(red).toMatchObject({ cls: "b-err", label: "Guarantee expires in 26 days" });
    expect(red.title).toBe(
      "Guarantee expires: 15 Jan 2027, 26 days left — the day the vendor’s bank guarantee stops covering you unless it is renewed. Red means less than 30 days to act.",
    );
    const amber = statusBadge({ ...base, type: "Insurance policy", endDate: "2027-01-31" }, TODAY);
    expect(amber).toMatchObject({ cls: "b-warn", label: "Policy ends in 42 days" });
    const ok = statusBadge(base, TODAY);
    expect(ok).toMatchObject({ cls: "b-ok", label: "Active" });
    expect(ok.title).toBe(
      "Active — nothing needs a decision in the next 90 days. Next date: ends on 30 Jun 2027.",
    );
  });
  it("a date already past is not counted down", () => {
    expect(statusBadge({ ...base, endDate: "2026-12-01" }, TODAY).label).toBe("Active");
  });
});

const row = (p: Partial<ContractRow>): ContractRow => ({
  id: "x",
  vendorName: "V",
  title: "T",
  type: "Lease",
  department: "IT",
  owner: "",
  contactName: "",
  contactEmail: "",
  value: "—",
  oneOff: false,
  end: "—",
  renewal: "",
  status: { cls: "b-ok", label: "Active", title: "" },
  keyDate: null,
  sortValue: 0,
  source: "Signit",
  docs: [],
  ...p,
});

describe("table order and filter", () => {
  it("sorts by the next date to act; same date → larger contract first; no date last", () => {
    const rows = sortRows([
      row({ id: "none" }),
      row({ id: "fajr", keyDate: "2027-04-01", sortValue: 900_000 }),
      row({ id: "rihla", keyDate: "2027-04-01", sortValue: 3_200_000 }),
      row({ id: "hayat", keyDate: "2026-12-31", sortValue: 2_400_000 }),
    ]);
    expect(rows.map((r) => r.id)).toEqual(["hayat", "rihla", "fajr", "none"]);
  });
  it("filters by type, department and text over vendor, title and type", () => {
    const rows = [
      row({
        id: "a",
        vendorName: "Rihla Cloud",
        type: "Master services agreement",
        department: "IT",
      }),
      row({
        id: "b",
        vendorName: "Burj Tower",
        title: "Head office lease",
        type: "Lease",
        department: "Real estate",
      }),
    ];
    expect(filterRows(rows, { type: "Lease" }).map((r) => r.id)).toEqual(["b"]);
    expect(filterRows(rows, { department: "IT" }).map((r) => r.id)).toEqual(["a"]);
    expect(filterRows(rows, { q: "office" }).map((r) => r.id)).toEqual(["b"]);
    expect(filterRows(rows, { q: "  RIHLA " }).map((r) => r.id)).toEqual(["a"]);
  });
});

const f = (p: Partial<FieldRow> & Pick<FieldRow, "fieldKey">): FieldRow => ({
  id: `${p.fieldKey}-${p.lang ?? "en"}`,
  lang: "en",
  valueText: null,
  valueNum: null,
  valueDate: null,
  valueBool: null,
  valueJson: null,
  clauseId: `cl-${p.fieldKey}`,
  documentId: "doc-msa",
  trust: "verified",
  trustReason: null,
  conflictGroup: null,
  ...p,
});

describe("viewer fields (prototype extracted)", () => {
  // Hayat as seeded: notice in conflict (90 ar / 60 en), no liability cap, 7% increase from the MSA.
  const hayat: FieldRow[] = [
    f({ fieldKey: "parties", valueJson: [] }),
    f({ fieldKey: "contract_type", valueText: "Master services agreement" }),
    f({ fieldKey: "end_date", valueDate: "2027-03-31" }),
    f({ fieldKey: "contract_language", valueText: "Arabic and English; Arabic prevails" }),
    f({ fieldKey: "auto_renew", valueBool: true, clauseId: "cl-3.2-en" }),
    f({ fieldKey: "renewal_term_months", valueNum: "12", clauseId: "cl-3.2-en" }),
    f({
      fieldKey: "notice_days",
      lang: "ar",
      valueNum: "90",
      clauseId: "cl-3.2-ar",
      trust: "conflict",
      trustReason: "Arabic says 90 days, English says 60 days",
      conflictGroup: "g",
    }),
    f({
      fieldKey: "notice_days",
      lang: "en",
      valueNum: "60",
      clauseId: "cl-3.2-en",
      trust: "conflict",
      trustReason: "Arabic says 90 days, English says 60 days",
      conflictGroup: "g",
    }),
    f({ fieldKey: "annual_value", valueNum: "2400000" }),
    f({ fieldKey: "price_increase_pct", valueNum: "7", trust: "ai_read" }),
    f({ fieldKey: "liability_cap_amount", trust: "not_found", clauseId: null, documentId: null }),
  ];
  const groups = buildViewerGroups(hayat, {
    orgName: "Al-Mada Group",
    vendorName: "Hayat Facilities Services",
    contractType: "Master services agreement",
  });
  const field = (key: string) => groups.flatMap((g) => g.fields).find((x) => x.key === key)!;

  it("has the prototype's groups and labels in order", () => {
    expect(groups.map((g) => g.title)).toEqual([
      "Terms",
      "Renewal",
      "Financials",
      "Risk and protections",
    ]);
    expect(groups[0]!.fields.map((x) => x.label)).toEqual([
      "Parties",
      "Type",
      "Start date",
      "End date",
      "Governing law",
      "Language",
    ]);
    expect(groups[1]!.fields.map((x) => x.label)).toEqual([
      "Auto-renewal",
      "Notice period",
      "Opt-out deadline",
    ]);
  });
  it("shows the notice conflict with both values, both clauses, the reason and the prevailing language", () => {
    const n = field("notice_days");
    expect(n.value).toBe("90 days (Arabic) · 60 days (English)");
    expect(n.trust).toBe("conflict");
    expect(n.clauseIds.sort()).toEqual(["cl-3.2-ar", "cl-3.2-en"]);
    expect(n.reason).toBe("Arabic says 90 days, English says 60 days");
    expect(n.prevailing).toBe("Language clause: Arabic prevails");
  });
  it("calculates the opt-out deadline from the larger notice while in conflict", () => {
    const o = field("opt_out");
    expect(o.value).toBe("31 Dec 2026");
    expect(o.note).toBe("calculated: end date − 90 days");
    expect(o.trust).toBe("conflict");
  });
  it("shows values, Not found, and keeps each value's clause", () => {
    expect(field("auto_renew").value).toBe("Yes, 12 months");
    expect(field("value").value).toBe("SAR 2.4M a year");
    expect(field("price_increase_pct").value).toBe("7%, no cap");
    const cap = field("liability_cap_amount");
    expect(cap).toMatchObject({ value: "Not found", trust: "not_found", clauseIds: [] });
    expect(field("end_date")).toMatchObject({
      value: "31 Mar 2027",
      clauseIds: ["cl-end_date"],
      documentId: "doc-msa",
    });
  });
  it("an opt-out deadline without auto-renewal is a calculated dash, a value without a row has no badge", () => {
    const g = buildViewerGroups([f({ fieldKey: "end_date", valueDate: "2027-06-30" })], {
      orgName: "O",
      vendorName: "V",
      contractType: "NDA",
    });
    const all = g.flatMap((x) => x.fields);
    expect(all.find((x) => x.key === "opt_out")).toMatchObject({ value: "—", trust: null });
    expect(all.find((x) => x.key === "governing_law")).toMatchObject({ value: "—", trust: null });
  });
});

describe("clause highlight", () => {
  const words = [
    { t: "3.2 Renewal", x: 51, y: 330, w: 60, h: 10 },
    { t: "This Agreement renews automatically for", x: 51, y: 345, w: 200, h: 10 },
    { t: "successive periods of twelve (12)", x: 51, y: 358, w: 180, h: 10 },
    { t: "months.", x: 51, y: 371, w: 40, h: 10 },
    { t: "6.1 Fees", x: 51, y: 400, w: 50, h: 10 },
  ];
  it("prefers the recorded boxes, in any language", () => {
    const boxes = [{ page: 1, x: 305, y: 329, w: 239, h: 68 }];
    expect(clauseBoxes({ text: "يتجدد هذا العقد", pageFrom: 1, boxes }, () => words)).toEqual({
      boxes,
      from: "boxes",
    });
  });
  it("falls back to word positions only when there are no boxes: one rectangle per line", () => {
    const out = clauseBoxes(
      {
        text: "This Agreement renews automatically for successive periods of twelve (12) months.",
        pageFrom: 1,
        boxes: null,
      },
      () => words,
    );
    expect(out.from).toBe("words");
    expect(out.boxes.map((b) => b.y)).toEqual([345, 358, 371]);
    expect(out.boxes.every((b) => b.page === 1)).toBe(true);
  });
  it("paints nothing when the text is not on the page", () => {
    expect(boxesFromWords(words, "A clause that is somewhere else entirely", 1)).toEqual([]);
    expect(clauseBoxes({ text: "x", pageFrom: null, boxes: [] }, () => words).from).toBe("none");
  });
  it("parses boxes files and rejects malformed ones", () => {
    const good = {
      docSlug: "d",
      unit: "pt",
      origin: "top-left",
      clauses: [{ ref: "3.2", lang: "ar", boxes: [{ page: 1, x: 1, y: 2, w: 3, h: 4 }] }],
    };
    expect(parseBoxesFile(JSON.stringify(good))?.clauses[0]?.ref).toBe("3.2");
    expect(parseBoxesFile(JSON.stringify({ ...good, unit: "px" }))).toBeNull();
    expect(parseBoxesFile("not json")).toBeNull();
    expect(parseBoxesFile(null)).toBeNull();
  });
});
