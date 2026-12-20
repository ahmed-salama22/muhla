import { existsSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditLine } from "@/lib/contracts/audit";
import { buildViewerGroups, type FieldRow } from "@/lib/contracts/viewer-fields";
import { schema } from "@/lib/db/client";
import { computeEvents, type EventField } from "@/lib/dates/engine";
import {
  editField,
  resolveConflict,
  userIdForRole,
  verifyField,
  type Actor,
} from "@/lib/fields/actions";
import { buildSeedPlan } from "@/lib/seed/build";
import { SAMPLES_OUT, readLocalBoxes, readLocalFile } from "@/lib/seed/local";
import { writeSeed, type AnyDb } from "@/lib/seed/run";
import { createRule, deleteRule } from "@/lib/renewals/rules";

// T9: verify / edit / resolve on the golden seed (PGlite), with audit rows and recomputed events.
const F = schema.extractedFields;
const E = schema.contractEvents;
const ev = (p: Partial<EventField> & Pick<EventField, "fieldKey">): EventField => ({
  id: crypto.randomUUID(),
  lang: null,
  valueNum: null,
  valueDate: null,
  valueBool: null,
  trust: "verified",
  trustReason: null,
  ...p,
});

describe("computeEvents (pure, field rules)", () => {
  const hayat = (notices: EventField[]) => [
    ev({ fieldKey: "end_date", valueDate: "2027-03-31" }),
    ev({ fieldKey: "auto_renew", valueBool: true }),
    ...notices,
  ];
  it("in conflict, the opt-out uses the larger notice (the earlier date)", () => {
    const out = computeEvents(
      hayat([
        ev({ fieldKey: "notice_days", lang: "ar", valueNum: "90", trust: "conflict" }),
        ev({ fieldKey: "notice_days", lang: "en", valueNum: "60", trust: "conflict" }),
      ]),
      [],
      "Facility management",
      "2026-12-20",
    );
    const oo = out.find((e) => e.type === "optout")!;
    expect(oo.date).toBe("2026-12-31");
    expect(oo.basis).toContain(
      "Arabic 90 vs English 60 — using the earlier deadline until resolved",
    );
    expect(out.find((e) => e.type === "renewal")?.date).toBe("2027-03-31");
  });
  it("English prevails → 60 days → 30 Jan 2027, with the reason in the basis", () => {
    const out = computeEvents(
      hayat([
        ev({
          fieldKey: "notice_days",
          lang: "en",
          valueNum: "60",
          trustReason: "Resolved: English prevails",
        }),
      ]),
      [],
      "Facility management",
      "2026-12-20",
    );
    const oo = out.find((e) => e.type === "optout")!;
    expect(oo.date).toBe("2027-01-30");
    expect(oo.basis).toBe("End 31 Mar 2027 − 60 days notice (English prevails)");
  });
  it("no auto-renewal: an end (or policy end) event, no opt-out; not-found values are ignored", () => {
    const out = computeEvents(
      [
        ev({ fieldKey: "end_date", valueDate: "2027-06-30" }),
        ev({ fieldKey: "auto_renew", valueBool: false }),
        ev({ fieldKey: "guarantee_expiry", valueDate: "2027-01-15", trust: "not_found" }),
      ],
      [],
      "Insurance policy",
      "2026-12-20",
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ type: "expiry", label: "Policy ends", date: "2027-06-30" });
  });
});

describe("auditLine", () => {
  it("reads date, person and note", () => {
    expect(
      auditLine({ action: "field.verify", at: "2026-12-20T09:00:00.000Z", note: null, user: null }),
    ).toEqual({ when: "20 Dec 2026", who: "Mohla", what: "Value verified" });
  });
});

describe.skipIf(!existsSync(SAMPLES_OUT))("field actions on the golden seed", () => {
  const pg = new PGlite({ extensions: { pgcrypto } });
  const db = drizzle(pg) as unknown as AnyDb;
  let actor: Actor;
  const ids: Record<string, string> = {};

  async function current(contract: string, key: string) {
    return db
      .select()
      .from(F)
      .where(and(eq(F.contractId, ids[contract]!), eq(F.fieldKey, key), eq(F.isCurrent, true)));
  }
  async function events(contract: string) {
    return db.select().from(E).where(eq(E.contractId, ids[contract]!));
  }
  async function lastAudit(contract: string) {
    const [a] = await db
      .select()
      .from(schema.auditLog)
      .where(eq(schema.auditLog.contractId, ids[contract]!))
      .orderBy(desc(schema.auditLog.createdAt))
      .limit(1);
    return a;
  }

  beforeAll(async () => {
    await migrate(drizzle(pg), { migrationsFolder: "drizzle" });
    const plan = await buildSeedPlan({
      orgSlug: "al-mada",
      mode: "sample",
      today: "2026-12-20",
      readFile: readLocalFile,
      readBoxes: readLocalBoxes,
    });
    await writeSeed(db, plan);
    const orgId = plan.org.id!;
    actor = { orgId, userId: await userIdForRole(db, orgId, "legal") };
    const rows = await db
      .select({ id: schema.contracts.id, title: schema.contracts.title })
      .from(schema.contracts);
    for (const r of rows) ids[r.title] = r.id;
    ids.hayat = ids["Facility management services"]!;
    ids.rihla = ids["Cloud hosting and managed services"]!;
    ids.burj = ids["Head office lease, floors 12–14"]!;
    ids.fleet = ids["Fleet and delivery services"]!;
  }, 120_000);

  afterAll(async () => {
    await pg.close();
  });

  it("the seed computes events for every contract (Hayat opt-out 31 Dec 2026, Fleet guarantee)", async () => {
    const hayat = await events("hayat");
    expect(hayat.find((e) => e.type === "optout")?.date).toBe("2026-12-31");
    const fleet = await events("fleet");
    expect(fleet.find((e) => e.type === "guarantee_expiry")?.date).toBe("2027-01-15");
    const all = await db.select({ c: E.contractId }).from(E);
    expect(new Set(all.map((r) => r.c)).size).toBe(11);
  });

  it("the seed plans simulated reminders from the prototype's rules (T10)", async () => {
    const rows = await db
      .select({
        status: schema.reminders.status,
        sendOn: schema.reminders.sendOn,
        type: E.type,
        c: E.contractId,
      })
      .from(schema.reminders)
      .innerJoin(E, eq(E.id, schema.reminders.eventId));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.status === "simulated")).toBe(true);
    // Hayat's opt-out (31 Dec 2026): 90 days before by Slack, 30 days before by Email.
    const hayat = rows
      .filter((r) => r.c === ids.hayat && r.type === "optout")
      .map((r) => r.sendOn)
      .sort();
    expect(hayat).toEqual(["2026-10-02", "2026-12-01"]);
    // Every event type the engine makes is stored, decision windows and open obligations included.
    const types = new Set((await db.select({ t: E.type }).from(E)).map((r) => r.t));
    for (const t of [
      "optout",
      "decision_window",
      "renewal",
      "expiry",
      "option_opens",
      "option_closes",
      "guarantee_expiry",
      "obligation",
    ])
      expect(types.has(t as never)).toBe(true);
  });

  it("a new reminder rule plans simulated reminders; deleting it removes them (other orgs refused)", async () => {
    const { rule, planned } = await createRule(db, actor.orgId, {
      days_before: 60,
      event_kind: "opt-out deadline",
      scope: "All contracts",
      notify: "Contract owner",
      channel: "Slack",
    });
    expect(planned).toBe(6); // one per opt-out deadline in the sample portfolio
    const mine = () =>
      db.select().from(schema.reminders).where(eq(schema.reminders.ruleId, rule.id));
    const hayatOptOut = (await events("hayat")).find((e) => e.type === "optout")!;
    expect((await mine()).find((r) => r.eventId === hayatOptOut.id)?.sendOn).toBe("2026-11-01");
    expect(await deleteRule(db, crypto.randomUUID(), rule.id)).toBe(false);
    expect(await deleteRule(db, actor.orgId, rule.id)).toBe(true);
    expect(await mine()).toHaveLength(0);
  });

  it("verify refuses a value in conflict and an unknown or other-org id", async () => {
    const [ar] = (await current("hayat", "notice_days")).filter((r) => r.lang === "ar");
    expect(await verifyField(db, actor, ar!.id)).toMatchObject({ error: "conflict" });
    expect(await verifyField(db, actor, crypto.randomUUID())).toMatchObject({
      error: "not_found",
    });
    const otherOrg = { ...actor, orgId: crypto.randomUUID() };
    const [rihla] = await current("rihla", "price_increase_pct");
    expect(await verifyField(db, otherOrg, rihla!.id)).toMatchObject({ error: "not_found" });
    expect((await current("rihla", "price_increase_pct"))[0]!.trust).toBe("needs_review");
  });

  it("Flow A: Arabic prevails → Verified 90 days, loser kept as history, opt-out stays 31 Dec 2026", async () => {
    const before = await current("hayat", "notice_days");
    expect(before.map((r) => r.trust)).toEqual(["conflict", "conflict"]);
    const group = before[0]!.conflictGroup!;
    const r = await resolveConflict(db, actor, group, "ar");
    expect(r).toMatchObject({ value: "90" });

    const after = await current("hayat", "notice_days");
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({
      lang: "ar",
      trust: "verified",
      verifiedBy: actor.userId,
      trustReason: "Resolved: Arabic prevails",
    });
    const loser = await db
      .select()
      .from(F)
      .where(and(eq(F.conflictGroup, group), eq(F.lang, "en")));
    expect(loser[0]?.isCurrent).toBe(false);

    const oo = (await events("hayat")).find((e) => e.type === "optout")!;
    expect(oo.date).toBe("2026-12-31");
    expect(oo.basis).toBe("End 31 Mar 2027 − 90 days notice (Arabic prevails)");

    const audit = await lastAudit("hayat");
    expect(audit).toMatchObject({
      action: "conflict.resolve",
      entity: "conflict",
      entityId: group,
      userId: actor.userId,
      note: "Notice period: Arabic text set as controlling, 90 days",
    });
    expect(audit!.before).toMatchObject({ ar: { value: "90" }, en: { value: "60" } });

    // The viewer now shows Notice period Verified and the opt-out Calculated.
    const rows = await db
      .select()
      .from(F)
      .where(and(eq(F.contractId, ids.hayat!), eq(F.isCurrent, true)));
    const groups = buildViewerGroups(rows as unknown as FieldRow[], {
      orgName: "Al-Mada",
      vendorName: "Hayat",
      contractType: "Facility management",
    });
    const renewal = groups.find((g) => g.title === "Renewal")!.fields;
    expect(renewal.find((f) => f.key === "notice_days")).toMatchObject({
      value: "90 days",
      trust: "verified",
    });
    expect(renewal.find((f) => f.key === "opt_out")).toMatchObject({
      value: "31 Dec 2026",
      trust: "calculated",
    });

    // Resolving again is refused.
    expect(await resolveConflict(db, actor, group, "en")).toMatchObject({ error: "conflict" });
  });

  it("Mark verified: trust → verified, audit field.verify", async () => {
    const [row] = await current("rihla", "price_increase_pct");
    const r = await verifyField(db, actor, row!.id);
    expect(r).toMatchObject({ trust: "verified" });
    const [after] = await current("rihla", "price_increase_pct");
    expect(after).toMatchObject({ id: row!.id, trust: "verified", verifiedBy: actor.userId });
    expect(await lastAudit("rihla")).toMatchObject({
      action: "field.verify",
      entityId: row!.id,
      note: "Price increase verified: 4",
    });
  });

  it("Edit value: a new person row, the AI row kept, events recomputed; bad input refused", async () => {
    const [row] = await current("burj", "break_option_to");
    expect(row!.trust).toBe("needs_review");
    expect(await editField(db, actor, row!.id, "30 April")).toMatchObject({
      error: "invalid_input",
    });
    expect(await editField(db, actor, row!.id, 12)).toMatchObject({ error: "invalid_input" });
    const [parties] = await current("burj", "parties");
    expect(await editField(db, actor, parties!.id, "x")).toMatchObject({
      error: "invalid_input",
    });

    const r = await editField(db, actor, row!.id, "2027-05-31");
    expect("id" in r).toBe(true);
    const [now] = await current("burj", "break_option_to");
    expect(now).toMatchObject({
      valueDate: "2027-05-31",
      trust: "verified",
      setBy: "person",
      clauseId: row!.clauseId,
      quote: row!.quote,
    });
    const [old] = await db.select().from(F).where(eq(F.id, row!.id));
    expect(old).toMatchObject({ isCurrent: false, valueDate: "2027-04-30", setBy: row!.setBy });
    expect((await events("burj")).find((e) => e.type === "option_closes")?.date).toBe("2027-05-31");
    expect(await lastAudit("burj")).toMatchObject({
      action: "field.edit",
      note: "Break option changed: 30 Apr 2027 → 31 May 2027",
      before: { id: row!.id, value: "2027-04-30" },
    });
    // The old row is no longer current, so it can't be edited again.
    expect(await editField(db, actor, row!.id, "2027-06-30")).toMatchObject({
      error: "not_found",
    });
  });

  it("numbers are stored as typed (num field edit)", async () => {
    const [row] = await current("rihla", "price_increase_pct");
    await editField(db, actor, row!.id, 5.5);
    const [now] = await current("rihla", "price_increase_pct");
    expect(now).toMatchObject({ valueNum: "5.5", setBy: "person", trust: "verified" });
    expect(await lastAudit("rihla")).toMatchObject({ note: "Price increase changed: 4 → 5.5" });
  });
});
