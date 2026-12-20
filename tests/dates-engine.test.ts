import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import {
  computeEvents,
  noticeToUse,
  obligationStatus,
  type DerivedEvent,
  type EventField,
} from "@/lib/dates/engine";
import { inScope, plannedReminders, ruleApplies, ruleSentence } from "@/lib/dates/reminders";
import { displayLabel, groupOf } from "@/lib/renewals/legend";
import { summarise, summarySentence } from "@/lib/renewals/summary";
import expected from "../samples/expected.json";

// T10: the dates engine (05 §8) on the golden sample values, checked against the prototype's own events().
const TODAY = "2026-12-20";

type Exp = typeof expected;
type ExpContract = Exp["contracts"][number];

/** The sample's expected values as the engine's field rows (one per language for a conflict). */
function fieldsOf(c: ExpContract): EventField[] {
  const out: EventField[] = [];
  for (const [key, raw] of Object.entries(c.fields)) {
    const f = raw as {
      value?: unknown;
      conflict?: { ar: number; en: number };
      trust: string;
    };
    const base = {
      fieldKey: key,
      lang: null as string | null,
      valueNum: null as string | null,
      valueDate: null as string | null,
      valueBool: null as boolean | null,
      trust: f.trust,
      trustReason: null,
    };
    if (f.conflict) {
      for (const lang of ["ar", "en"] as const)
        out.push({
          ...base,
          id: `${c.slug}:${key}:${lang}`,
          lang,
          valueNum: String(f.conflict[lang]),
        });
      continue;
    }
    const v = f.value;
    out.push({
      ...base,
      id: `${c.slug}:${key}`,
      valueNum: typeof v === "number" ? String(v) : null,
      valueDate: typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null,
      valueBool: typeof v === "boolean" ? v : null,
    });
  }
  return out;
}

function eventsOf(slug: string): DerivedEvent[] {
  const c = expected.contracts.find((x) => x.slug === slug)!;
  const obligations = expected.obligations
    .filter((o) => o.contract === slug)
    .map((o) => ({
      id: o.id,
      title: o.title,
      dueDate: o.due,
      doneAt: o.status === "done" ? "2026-12-10" : null,
    }));
  return computeEvents(fieldsOf(c), obligations, String(c.fields.contract_type?.value), TODAY);
}

describe("dates engine — Done-when dates (05 §8)", () => {
  it("Hayat: notice in conflict → opt-out 2026-12-31, decision window from 2026-09-02", () => {
    const ev = eventsOf("c-hayat");
    const oo = ev.find((e) => e.type === "optout")!;
    expect(oo.date).toBe("2026-12-31");
    expect(oo.basis).toBe(
      "End 31 Mar 2027 − 90 days notice (Arabic 90 vs English 60 — using the earlier deadline until resolved)",
    );
    const w = ev.find((e) => e.type === "decision_window")!;
    expect([w.date, w.endDate]).toEqual(["2026-09-02", "2026-12-31"]);
    expect(ev.find((e) => e.type === "renewal")).toMatchObject({
      date: "2027-03-31",
      label: "Renews for 12 months",
    });
  });
  it("Burj: break window 2027-02-01 to 2027-04-30", () => {
    const ev = eventsOf("c-burj");
    expect(ev.find((e) => e.type === "option_opens")).toMatchObject({
      date: "2027-02-01",
      endDate: "2027-04-30",
    });
    expect(ev.find((e) => e.type === "option_closes")?.date).toBe("2027-04-30");
    expect(ev.some((e) => e.type === "optout")).toBe(false);
  });
  it("Saudi Fleet: guarantee expiry 2027-01-15", () => {
    const ev = eventsOf("c-fleet");
    expect(ev.find((e) => e.type === "guarantee_expiry")).toMatchObject({
      date: "2027-01-15",
      label: "Bank guarantee expires",
    });
    expect(ev.find((e) => e.type === "renewal")).toMatchObject({
      date: "2027-12-31",
      label: "Contract ends",
    });
  });
  it("resolved notice uses the chosen value; a single value is used as is", () => {
    const f = (p: Partial<EventField>): EventField => ({
      id: crypto.randomUUID(),
      fieldKey: "notice_days",
      lang: null,
      valueNum: "60",
      valueDate: null,
      valueBool: null,
      trust: "verified",
      trustReason: null,
      ...p,
    });
    expect(
      noticeToUse([f({ lang: "ar", valueNum: "90", trustReason: "Resolved: Arabic prevails" })]),
    ).toMatchObject({ days: 90, why: "Arabic prevails" });
    expect(noticeToUse([f({})])).toMatchObject({ days: 60, why: "" });
    expect(noticeToUse([f({ trust: "not_found", valueNum: null })])).toBeNull();
  });
  it("obligation status: done, overdue, due within 14 days, upcoming", () => {
    expect(obligationStatus({ dueDate: "2026-12-10", doneAt: "2026-12-09" }, TODAY)).toBe("done");
    expect(obligationStatus({ dueDate: "2026-12-15", doneAt: null }, TODAY)).toBe("overdue");
    expect(obligationStatus({ dueDate: "2027-01-03", doneAt: null }, TODAY)).toBe("due");
    expect(obligationStatus({ dueDate: "2027-01-04", doneAt: null }, TODAY)).toBe("upcoming");
    // Done obligations get no event (o11, Al-Fajr's November invoice).
    expect(eventsOf("c-fajr").some((e) => e.type === "obligation")).toBe(false);
  });
});

// The prototype's events()/allEvents() (prototype/app.js), run on prototype/data.js: the reference.
interface ProtoEvent {
  slug: string;
  date: string;
  type: string;
  label: string;
}
function prototypeEvents(): ProtoEvent[] {
  const window: { MOHLA?: Record<string, unknown> } = {};
  runInNewContext(readFileSync(new URL("../prototype/data.js", import.meta.url), "utf8"), {
    window,
  });
  const M = window.MOHLA as {
    contracts: Record<string, unknown>[];
    obligations: { contract: string; status: string; due: string; title: string }[];
  };
  const add = (s: string, n: number) => {
    const [y, m, d] = s.split("-").map(Number) as [number, number, number];
    return new Date(Date.UTC(y, m - 1, d) + n * 864e5).toISOString().slice(0, 10);
  };
  const out: ProtoEvent[] = [];
  for (const c of M.contracts as {
    id: string;
    autoRenew: boolean;
    notice: number | null;
    end: string;
    renewalTerm: number;
    type: string;
    breakFrom?: string;
    breakTo?: string;
    guaranteeExpiry?: string;
  }[]) {
    const e = (date: string, type: string, label: string) =>
      out.push({ slug: c.id, date, type, label });
    if (c.autoRenew && c.notice)
      e(add(c.end, -c.notice), "optout", "Opt-out deadline (calculated)");
    if (c.autoRenew) e(c.end, "renewal", `Renews for ${c.renewalTerm} months`);
    else if (c.type === "Insurance policy") e(c.end, "expiry", "Policy ends");
    else if (!c.breakTo && c.type !== "NDA") e(c.end, "renewal", "Contract ends");
    if (c.guaranteeExpiry) e(c.guaranteeExpiry, "expiry", "Bank guarantee expires");
    if (c.breakFrom && c.breakTo) {
      e(c.breakFrom, "option", "Break option opens");
      e(c.breakTo, "option", "Break option closes");
    }
  }
  for (const o of M.obligations)
    if (o.status !== "done")
      out.push({ slug: o.contract, date: o.due, type: "obligation", label: o.title });
  return out;
}

describe("calendar and timeline match the prototype for 2026 and 2027", () => {
  const key = (e: ProtoEvent) => `${e.slug} ${e.date} ${e.type} ${e.label}`;
  const ours = expected.contracts.flatMap((c) =>
    eventsOf(c.slug)
      .filter((e) => groupOf(e.type))
      .map((e) => ({ slug: c.slug, date: e.date, type: groupOf(e.type)!, label: displayLabel(e) })),
  );
  for (const year of ["2026", "2027"]) {
    it(`same dated events in ${year}`, () => {
      const mine = ours
        .filter((e) => e.date.startsWith(year))
        .map(key)
        .sort();
      const proto = prototypeEvents()
        .filter((e) => e.date.startsWith(year))
        .map(key)
        .sort();
      expect(mine).toEqual(proto);
      expect(mine.length).toBeGreaterThan(year === "2026" ? 1 : 10);
    });
  }
  it("a decision-window bar for every opt-out, ending on it (timeline)", () => {
    for (const c of expected.contracts) {
      const ev = eventsOf(c.slug);
      const oo = ev.find((e) => e.type === "optout");
      const w = ev.find((e) => e.type === "decision_window");
      expect(!!w).toBe(!!oo);
      if (oo && w) expect(w.endDate).toBe(oo.date);
    }
  });
});

describe("reminder rules (simulated)", () => {
  const rule = { id: "r", daysBefore: 60, eventKind: "opt-out deadline", scope: "All contracts" };
  it("applies by event kind and scope", () => {
    const c = { department: "Facilities", value: 2_400_000 };
    expect(ruleApplies(rule, { type: "optout" }, c)).toBe(true);
    expect(ruleApplies(rule, { type: "renewal" }, c)).toBe(false);
    expect(
      ruleApplies(
        { ...rule, eventKind: "expiry (guarantees, insurance)" },
        { type: "guarantee_expiry" },
        c,
      ),
    ).toBe(true);
    expect(ruleApplies({ ...rule, active: false }, { type: "optout" }, c)).toBe(false);
    expect(inScope("Contracts above SAR 1M", { department: null, value: 900_000 })).toBe(false);
    expect(inScope("IT department", { department: "IT", value: null })).toBe(true);
    expect(inScope("Facilities department", { department: "IT", value: null })).toBe(false);
  });
  it("60 days before Hayat's opt-out → sent (simulated) on 1 Nov 2026", () => {
    const ev = eventsOf("c-hayat").map((e, i) => ({ ...e, id: `e${i}` }));
    const r = plannedReminders([rule], ev, { department: "Facilities", value: 2_400_000 });
    expect(r).toEqual([{ ruleId: "r", eventId: expect.any(String), sendOn: "2026-11-01" }]);
    expect(
      ruleSentence({
        daysBefore: 60,
        eventKind: "opt-out deadline",
        notify: "Contract owner",
        channel: "Slack",
      }),
    ).toBe("60 days before the opt-out deadline → Contract owner, by Slack");
  });
});

describe("Next 90 days summary (template filled by code)", () => {
  const terms: Record<string, { annual: number; term: number | null; increase: number | null }> =
    {};
  for (const c of expected.contracts) {
    const v = (k: string) =>
      (c.fields as unknown as Record<string, { value?: unknown } | undefined>)[k]?.value;
    terms[c.slug] = {
      annual: Number(v("annual_value") ?? 0),
      term: (v("renewal_term_months") as number) ?? null,
      increase: (v("price_increase_pct") as number) ?? null,
    };
  }
  const vendors: Record<string, string> = Object.fromEntries(
    expected.contracts.map((c) => [c.slug, expected.vendors.find((v) => v.id === c.vendor)!.name]),
  );
  const all = (conflictOn: boolean) =>
    expected.contracts.flatMap((c) =>
      eventsOf(c.slug).map((e) => ({
        ...e,
        contractId: c.slug,
        vendor: vendors[c.slug]!,
        annualValue: terms[c.slug]!.annual,
        renewalTermMonths: terms[c.slug]!.term,
        increasePct: terms[c.slug]!.increase,
        hasConflict: conflictOn && c.slug === "c-hayat",
      })),
    );
  it("matches the prototype's sentence and chips on 20 Dec 2026", () => {
    const s = summarise(all(true), TODAY, 90);
    expect(s.counts).toEqual({ optout: 2, expiry: 2, optionOpens: 1 });
    expect(s.valueAtStake).toBe(4_200_000);
    expect(s.mostUrgent).toMatchObject({ vendor: "Hayat Facilities Services", daysLeft: 11 });
    expect(summarySentence(s)).toBe(
      "2 contracts worth SAR 4.2M a year reach their opt-out deadline, 2 protections expire and 1 break option opens. Most urgent: Hayat Facilities Services, 11 days left to stop a 12-month renewal at +7%, and its notice period needs legal review.",
    );
    expect(s.chips.map((c) => `${c.vendor} · ${c.date}`)).toEqual([
      "Hayat Facilities Services · 2026-12-31",
      "Saudi Fleet Logistics · 2027-01-15",
      "Sehha Medical Insurance · 2027-01-31",
      "Burj Tower Real Estate · 2027-02-01",
      "Al-Waha Security · 2027-03-01",
    ]);
  });
  it("drops the conflict note once resolved; handles a quiet quarter", () => {
    expect(summarySentence(summarise(all(false), TODAY, 90))).not.toContain("legal review");
    const quiet = summarise(all(false), "2029-06-01", 90);
    expect(summarySentence(quiet)).toBe(
      "Nothing reaches an opt-out deadline, expires or opens in the next 90 days.",
    );
  });
});
