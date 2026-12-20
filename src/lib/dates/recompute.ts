// Rebuilds a contract's calculated events (contract_events) and its simulated reminders from its current
// extracted fields and obligations. Runs after every change to a value (verify, edit, resolve), after an
// upload's Check step and at the end of the seed, so events never drift from the values (05 §8).
// The rules live in engine.ts (pure) and reminders.ts (pure); this file only reads and writes rows.
import { and, eq, sql } from "drizzle-orm";
import { schema } from "../db/client";
import type { AnyDb } from "../seed/run";
import { getToday } from "./today";
import { computeEvents, type DerivedEvent } from "./engine";
import { plannedReminders, type RuleLike, type ScopeContract } from "./reminders";

export type { DerivedEvent, EventField, EventType } from "./engine";

/** Department and value of a contract, for a rule's "Applies to". */
async function scopeOf(tx: AnyDb, orgId: string, contractIds: string[]) {
  if (!contractIds.length) return new Map<string, ScopeContract>();
  const rows = (await tx.execute(sql`
    select contract_id, department, coalesce(annual_value, total_value) as value
      from v_contract_terms
     where org_id = ${orgId} and contract_id in (${sql.join(
       contractIds.map((id) => sql`${id}::uuid`),
       sql`, `,
     )})`)) as unknown as {
    contract_id: string;
    department: string | null;
    value: string | null;
  }[];
  const list = Array.isArray(rows) ? rows : ((rows as { rows: typeof rows }).rows ?? []);
  return new Map(
    list.map((r) => [
      r.contract_id,
      { department: r.department, value: r.value == null ? null : Number(r.value) },
    ]),
  );
}

async function activeRules(tx: AnyDb, orgId: string): Promise<RuleLike[]> {
  return tx
    .select({
      id: schema.reminderRules.id,
      daysBefore: schema.reminderRules.daysBefore,
      eventKind: schema.reminderRules.eventKind,
      scope: schema.reminderRules.scope,
      active: schema.reminderRules.active,
    })
    .from(schema.reminderRules)
    .where(and(eq(schema.reminderRules.orgId, orgId), eq(schema.reminderRules.active, true)));
}

/** Delete and rebuild the contract's events (deleting them also removes their reminders), then its reminders. */
export async function recomputeContract(
  tx: AnyDb,
  orgId: string,
  contractId: string,
  today: string = getToday(),
): Promise<DerivedEvent[]> {
  const [contract] = await tx
    .select({ type: schema.contracts.type })
    .from(schema.contracts)
    .where(and(eq(schema.contracts.orgId, orgId), eq(schema.contracts.id, contractId)))
    .limit(1);
  if (!contract) return [];
  const F = schema.extractedFields;
  const O = schema.obligations;
  const [fields, obligations] = await Promise.all([
    tx
      .select({
        id: F.id,
        fieldKey: F.fieldKey,
        lang: F.lang,
        valueNum: F.valueNum,
        valueDate: F.valueDate,
        valueBool: F.valueBool,
        trust: F.trust,
        trustReason: F.trustReason,
      })
      .from(F)
      .where(and(eq(F.orgId, orgId), eq(F.contractId, contractId), eq(F.isCurrent, true))),
    tx
      .select({ id: O.id, title: O.title, dueDate: O.dueDate, doneAt: O.doneAt })
      .from(O)
      .where(and(eq(O.orgId, orgId), eq(O.contractId, contractId))),
  ]);
  const events = computeEvents(fields, obligations, contract.type, today);

  const E = schema.contractEvents;
  await tx.delete(E).where(and(eq(E.orgId, orgId), eq(E.contractId, contractId)));
  if (!events.length) return events;
  const inserted = await tx
    .insert(E)
    .values(events.map((e) => ({ ...e, orgId, contractId })))
    .returning({ id: E.id, type: E.type, date: E.date });

  const [rules, scopes] = await Promise.all([
    activeRules(tx, orgId),
    scopeOf(tx, orgId, [contractId]),
  ]);
  const planned = plannedReminders(
    rules,
    inserted,
    scopes.get(contractId) ?? { department: null, value: null },
  );
  if (planned.length)
    await tx
      .insert(schema.reminders)
      .values(planned.map((r) => ({ ...r, orgId, status: "simulated" })));
  return events;
}

/** Simulated reminders for one (new) rule across every event in the org. Returns how many were planned. */
export async function remindersForRule(tx: AnyDb, orgId: string, rule: RuleLike): Promise<number> {
  const E = schema.contractEvents;
  const events = await tx
    .select({ id: E.id, type: E.type, date: E.date, contractId: E.contractId })
    .from(E)
    .where(eq(E.orgId, orgId));
  const scopes = await scopeOf(tx, orgId, [...new Set(events.map((e) => e.contractId))]);
  const planned = events.flatMap((e) =>
    plannedReminders([rule], [e], scopes.get(e.contractId) ?? { department: null, value: null }),
  );
  if (planned.length)
    await tx
      .insert(schema.reminders)
      .values(planned.map((r) => ({ ...r, orgId, status: "simulated" })));
  return planned.length;
}
