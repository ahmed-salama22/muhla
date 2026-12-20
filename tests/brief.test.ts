import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { AiUnavailable, BudgetExceeded, resetGatewayDeps, setGatewayDeps } from "@/lib/ai/gateway";
import * as P from "@/lib/ai/prompts/brief";
import { liveSuggest, runBrief, type AskEvent, type Suggest } from "@/lib/ask/brief";
import { buildBriefFacts, type BriefInput, type BriefValue } from "@/lib/ask/brief-facts";
import { briefText } from "@/lib/ask/brief-text";
import { citeCheck, enforceFound, NOT_FOUND, type ContextClause } from "@/lib/ask/cite-check";
import { replaySuggest } from "@/lib/ask/replay";
import { routeQuestion } from "@/lib/ask/route";
import { schema } from "@/lib/db/client";
import { PLAYBOOK_CHECKS } from "@/lib/seed/org";
import { EXPECTED } from "@/lib/seed/data";
import type { AnyDb } from "@/lib/seed/run";
import { fakeSend, toolMessage } from "./helpers/ai";

// T12: renewal brief (05 §9). Facts are code and must match prototype/app.js brief() for Hayat; the cite
// check drops any citation that was not in the context. No real API calls: fixtures and fakes only.

const doc = "d-msa";
const ref = (no: string): ContextClause => ({
  clauseId: `cl-${no}`,
  documentId: doc,
  label: `Master services agreement, clause ${no}`,
});
const val = (v: Partial<BriefValue>, no?: string): BriefValue => ({
  num: null,
  text: null,
  date: null,
  bool: null,
  ref: no ? ref(no) : null,
  ...v,
});

const playbook = EXPECTED.playbook.map((p) => ({
  clause: p.clause,
  checks: PLAYBOOK_CHECKS[p.clause],
}));
const positions = EXPECTED.playbook.map((p) => ({
  clause: p.clause,
  preferred: p.preferred,
  fallback: p.fallback,
}));

/** Hayat as seeded (samples/expected.json): notice conflict 90 (AR) / 60 (EN), Arabic prevails, no cap. */
function hayat(over: Partial<BriefInput> = {}): BriefInput {
  return {
    today: "2026-12-20",
    vendor: "Hayat Facilities Services",
    category: "Facilities",
    title: "Facility management services",
    contractType: "Master services agreement",
    department: "Facilities",
    owner: "Saad Al-Otaibi",
    values: {
      start_date: val({ date: "2024-04-01" }, "3.1"),
      end_date: val({ date: "2027-03-31" }, "3.1"),
      auto_renew: val({ bool: true }, "3.2"),
      renewal_term_months: val({ num: 12 }, "3.2"),
      notice_days: val({ num: 60 }, "3.2"),
      annual_value: val({ num: 2_400_000 }, "6.1"),
      payment_terms: val({ text: "Monthly, 45 days from invoice" }, "7.1"),
      price_increase_pct: val({ num: 7 }, "6.4"),
      prevailing_language: val({ text: "ar" }, "27.2"),
      termination_summary: val(
        { text: "For convenience, 60 days’ notice and a fee of one month’s fees" },
        "15.3",
      ),
      termination_for_convenience: val({ bool: true }, "15.3"),
      data_protection: val({ text: "Yes" }, "16.1"),
      personal_data: val({ bool: false }),
    },
    noticeConflict: { ar: 90, en: 60 },
    optOut: "2026-12-31",
    playbook,
    positions,
    peers: [
      { increasePct: 5, capPct: 5 },
      { increasePct: 5, capPct: 5 },
    ],
    share: { pct: 47, multi: true },
    ...over,
  };
}

describe("cite check (05 §9)", () => {
  const ctx = [ref("3.2"), ref("6.4")];
  it("drops a forced fake citation, renumbers the rest in order of first use", () => {
    const r = citeCheck(
      "Cap the increase ⟦cl-6.4⟧ and confirm notice ⟦cl-FAKE⟧ by the deadline ⟦cl-3.2⟧. Again ⟦cl-6.4⟧.",
      ctx,
    );
    expect(r.text).toBe(
      "Cap the increase [[1]] and confirm notice by the deadline [[2]]. Again [[1]].",
    );
    expect(r.citations.map((c) => [c.n, c.clauseId])).toEqual([
      [1, "cl-6.4"],
      [2, "cl-3.2"],
    ]);
    expect(r.dropped).toEqual(["cl-FAKE"]);
  });
  it("continues an earlier numbering", () => {
    const prior = [{ ...ref("3.2"), n: 1 }];
    const r = citeCheck("A ⟦cl-6.4⟧ B ⟦cl-3.2⟧.", ctx, prior);
    expect(r.text).toBe("A [[2]] B [[1]].");
  });
  it("found=true with no valid citation left → the not-found message", () => {
    const r = enforceFound(true, citeCheck("Ask for a discount ⟦made-up⟧.", ctx));
    expect(r).toMatchObject({ found: false, text: NOT_FOUND, citations: [], dropped: ["made-up"] });
    expect(enforceFound(true, citeCheck("Ok ⟦cl-3.2⟧.", ctx)).found).toBe(true);
  });
});

describe("brief facts (code, as prototype brief())", () => {
  it("Hayat before the conflict is resolved: the prototype's sections and facts", () => {
    const f = buildBriefFacts(hayat());
    expect(f.sub).toBe("Facility management services · Facilities · owner Saad Al-Otaibi");
    expect(f.sections).toEqual([
      {
        heading: "Key dates",
        lines: [
          "Renews on 31 Mar 2027 for 12 months unless notice reaches Hayat Facilities Services by **31 Dec 2026** (11 days left) [[1]].",
          "The Arabic text says 90 days’ notice, the English says 60. Arabic prevails [[2]], so the earlier date is used until legal confirms.",
        ],
      },
      {
        heading: "What we pay",
        lines: [
          "SAR 2.4M a year; monthly, 45 days from invoice [[3]].",
          "+7% on renewal, with no cap [[4]].",
        ],
      },
      {
        heading: "Leverage",
        lines: [
          "Your playbook prefers at most 3% a year, 5% as a fallback.",
          "2 of 2 other facilities contracts cap yearly increases at 5% or less.",
          "Hayat Facilities Services holds 47% of facilities spend.",
        ],
      },
      {
        heading: "Risks",
        lines: [
          "No liability cap found in the contract or its amendments; liability may be unlimited.",
        ],
      },
    ]);
    expect(f.citations.map((c) => [c.n, c.label])).toEqual([
      [1, "Master services agreement, clause 3.2"],
      [2, "Master services agreement, clause 27.2"],
      [3, "Master services agreement, clause 6.1"],
      [4, "Master services agreement, clause 6.4"],
    ]);
    // The model's context: the facts with ⟦clauseId⟧ markers and the playbook, nothing else.
    expect(f.context).toContain("31 Dec 2026 (11 days left) ⟦cl-3.2⟧.");
    expect(f.context).toContain("Price increase on renewal: preferred At most 3% a year");
    expect(f.clauses.map((c) => c.clauseId).sort()).toEqual([
      "cl-27.2",
      "cl-3.2",
      "cl-6.1",
      "cl-6.4",
    ]);
  });

  it("after Resolve: Arabic prevails, the conflict line goes; the opt-out stays 31 Dec 2026", () => {
    const f = buildBriefFacts(hayat({ noticeConflict: null }));
    expect(f.sections[0]!.lines).toEqual([
      "Renews on 31 Mar 2027 for 12 months unless notice reaches Hayat Facilities Services by **31 Dec 2026** (11 days left) [[1]].",
    ]);
    expect(f.citations.map((c) => c.n)).toEqual([1, 2, 3]);
  });

  it("a break option, a 36-month lock-in, a concentration and an SLA (Rihla/Burj shapes)", () => {
    const f = buildBriefFacts(
      hayat({
        vendor: "Rihla Cloud",
        category: "IT",
        noticeConflict: null,
        optOut: null,
        values: {
          ...hayat().values,
          break_option_from: val({ date: "2027-02-01" }, "5.3"),
          break_option_to: val({ date: "2027-04-30" }, "5.3"),
          renewal_term_months: val({ num: 36 }, "3.2"),
          termination_summary: val({ text: "No termination for convenience" }, "15.3"),
          sla_summary: val({ text: "99.5% monthly uptime" }, "9.1"),
          liability_cap_amount: val({ num: 4_500_000 }, "12.1"),
          price_increase_cap_pct: val({ num: 5 }, "6.4"),
          price_increase_pct: val({ num: 4 }, "6.4"),
        },
        peers: [{ increasePct: 6, capPct: null }],
        share: { pct: 65, multi: true },
      }),
    );
    const lines = f.sections.flatMap((s) => s.lines);
    expect(lines[0]).toBe("One-time break option from 1 Feb 2027 to **30 Apr 2027** [[1]].");
    expect(lines).toContain("+4% on renewal, capped [[3]].");
    expect(lines).toContain("0 of 1 other IT contracts cap yearly increases at 5% or less.");
    expect(lines).toContain("Rihla Cloud holds 65% of IT spend, a concentration worth reducing.");
    expect(lines).toContain(
      "Service levels to review before deciding: 99.5% monthly uptime [[4]].",
    );
    expect(lines).toContain("Renewal locks in 36 months; no termination for convenience [[5]].");
    expect(lines).not.toContain(
      "No liability cap found in the contract or its amendments; liability may be unlimited.",
    );
  });

  it("no auto-renewal, no fees, nothing flagged", () => {
    const f = buildBriefFacts(
      hayat({
        contractType: "NDA",
        optOut: null,
        noticeConflict: null,
        peers: [],
        share: null,
        values: { end_date: val({ date: "2028-01-15" }, "3.1") },
      }),
    );
    expect(f.sections.map((s) => s.lines)).toEqual([
      ["Ends on 15 Jan 2028 with no auto-renewal [[1]]."],
      ["No fees found in the contract."],
      ["Nothing found in the portfolio to compare against."],
      ["No playbook issues found."],
    ]);
  });
});

describe("routing (code rule)", () => {
  const contracts = [
    { id: "c1", vendor: "Hayat Facilities Services" },
    { id: "c2", vendor: "Rihla Cloud" },
  ];
  it("renewal brief → brief, by vendor name or by scope; else contract / portfolio", () => {
    expect(routeQuestion("Renewal brief for Hayat Facilities", null, contracts)).toEqual({
      route: "brief",
      contractId: "c1",
    });
    expect(routeQuestion("renewal brief of rihla cloud?", null, contracts)).toEqual({
      route: "brief",
      contractId: "c2",
    });
    expect(routeQuestion("Renewal brief for this contract", "c2", contracts)).toEqual({
      route: "brief",
      contractId: "c2",
    });
    expect(routeQuestion("Renewal brief for Nobody", null, contracts)).toEqual({
      route: "portfolio",
    });
    expect(routeQuestion("What are the termination rights?", "c1", contracts)).toEqual({
      route: "contract",
      contractId: "c1",
    });
    expect(routeQuestion("Which contracts have no liability cap?", null, contracts)).toEqual({
      route: "portfolio",
    });
  });
});

async function collect(suggest: Suggest, input = hayat()) {
  const events: AskEvent[] = [];
  const r = await runBrief(input, "c-hayat", "org", suggest, (e) => events.push(e));
  return { events, r, types: events.map((e) => e.type) };
}

describe("runBrief: events, the cite check on the Suggested ask, AI unavailable", () => {
  it("streams route → brief → delta → citations → done; a fake citation in the ask is dropped", async () => {
    const { events, types, r } = await collect(async () => ({
      found: true,
      answer:
        "Cap increases at 3–5% ⟦cl-6.4⟧ and add a liability cap ⟦cl-12.1⟧ before the deadline ⟦cl-3.2⟧.",
    }));
    expect(types).toEqual(["route", "brief", "delta", "citations", "done"]);
    // cl-12.1 exists in no fact (Hayat has no liability cap clause): dropped and recorded.
    expect(events[2]).toEqual({
      type: "delta",
      text: "Cap increases at 3–5% [[4]] and add a liability cap before the deadline [[1]].",
    });
    expect(events[4]).toEqual({ type: "done", found: true, dropped: ["cl-12.1"] });
    expect(r.ask?.citations.map((c) => c.n)).toEqual([1, 2, 3, 4]);
  });

  it("a clause that is in the contract but not in the facts cannot be cited either", async () => {
    const { events } = await collect(async () => ({
      found: true,
      answer: "Use the data protection clause ⟦cl-16.1⟧.",
    }));
    expect(events.find((e) => e.type === "delta")).toEqual({ type: "delta", text: NOT_FOUND });
    expect(events.at(-1)).toEqual({ type: "done", found: false, dropped: ["cl-16.1"] });
  });

  it("API key unset: the facts still arrive, the ask part says AI unavailable", async () => {
    const { events, types } = await collect(async () => {
      throw new AiUnavailable("ANTHROPIC_API_KEY is not set.");
    });
    expect(types).toEqual(["route", "brief", "error", "citations", "done"]);
    expect(events[2]).toMatchObject({ type: "error", code: "ai_unavailable" });
    expect((events[2] as { message: string }).message).toMatch(/^AI unavailable/);
  });

  it("daily budget reached: the friendly budget message", async () => {
    const { events } = await collect(async () => {
      throw new BudgetExceeded();
    });
    expect(events[2]).toMatchObject({
      type: "error",
      code: "budget_exceeded",
      message: expect.stringContaining("resting for today"),
    });
  });

  it("brief text for Copy", () => {
    const f = buildBriefFacts(hayat({ noticeConflict: null }));
    const t = briefText(f, "Cap it [[3]].");
    expect(t).toContain("Renewal brief: Hayat Facilities Services");
    expect(t).toContain(
      "- Renews on 31 Mar 2027 for 12 months unless notice reaches Hayat Facilities Services by 31 Dec 2026 (11 days left) [1].",
    );
    expect(t.endsWith("Suggested ask\nCap it [3].")).toBe(true);
  });
});

describe("the recorded live response (tests/fixtures/ai/brief-hayat.json)", () => {
  it("replays with clause ids mapped by label; every citation survives the cite check", async () => {
    const { events } = await collect(replaySuggest("brief-hayat"));
    const delta = events.find((e) => e.type === "delta") as { text: string };
    expect(delta.text).toMatch(/\[\[4\]\].*\[\[2\]\].*\[\[1\]\]/s);
    expect(events.at(-1)).toEqual({ type: "done", found: true, dropped: [] });
  });

  describe("through the gateway (fake transport, PGlite)", () => {
    const pg = new PGlite({ extensions: { pgcrypto } });
    const db = drizzle(pg) as unknown as AnyDb;
    const orgId = crypto.randomUUID();
    beforeAll(async () => {
      await migrate(drizzle(pg), { migrationsFolder: "drizzle" });
      await db.insert(schema.orgs).values({ id: orgId, name: "Test", slug: "test" });
    }, 60_000);
    afterEach(() => resetGatewayDeps());
    afterAll(() => pg.close());

    it("sends the facts as context with capped max_tokens, logs one llm_calls row, drops a forced fake id", async () => {
      const recorded = JSON.parse(readFileSync("tests/fixtures/ai/brief-hayat.json", "utf8")) as {
        response: { content: { input: { answer: string } }[] };
      };
      const answer = recorded.response.content[0]!.input.answer.replace(
        "{{clause:Master services agreement, clause 6.4}}",
        "cl-6.4",
      )
        .replace("{{clause:Master services agreement, clause 27.2}}", "cl-27.2")
        .replace(
          "{{clause:Master services agreement, clause 3.2}}",
          "00000000-0000-4000-8000-000000000000",
        ); // forced fake
      const fake = fakeSend(() =>
        toolMessage(P.TOOL_NAME, { found: true, answer }, { input: 1546, output: 283 }),
      );
      setGatewayDeps({ send: fake.send, db: () => db });
      const input = hayat();
      const { events } = await collect((facts) => liveSuggest(facts, orgId), input);

      expect(fake.calls).toHaveLength(1);
      const req = fake.calls[0]!;
      expect(req.max_tokens).toBe(P.MAX_TOKENS);
      expect(JSON.stringify(req.messages)).toContain("⟦cl-6.4⟧");
      expect(events.at(-1)).toEqual({
        type: "done",
        found: true,
        dropped: ["00000000-0000-4000-8000-000000000000"],
      });
      const delta = events.find((e) => e.type === "delta") as { text: string };
      expect(delta.text).not.toContain("⟦");
      expect(delta.text).toContain("[[4]]");
      const calls = await db.select().from(schema.llmCalls);
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({ step: "brief", promptVersion: P.PROMPT_VERSION, ok: true });
    });
  });
});
