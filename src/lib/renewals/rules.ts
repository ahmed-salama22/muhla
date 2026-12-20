// Reminder rules: create and delete (01 §4.7). A new rule plans its simulated reminders at once; deleting
// a rule removes its reminders (cascade). Nothing is ever sent in this slice.
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { schema } from "../db/client";
import { remindersForRule } from "../dates/recompute";
import { CHANNELS, EVENT_KINDS, NOTIFY, SCOPES } from "../dates/reminders";
import type { AnyDb } from "../seed/run";

export const RuleInput = z.object({
  days_before: z.coerce.number().int().min(1).max(730),
  event_kind: z.enum(Object.keys(EVENT_KINDS) as [string, ...string[]]),
  scope: z.enum(SCOPES),
  notify: z.enum(NOTIFY),
  channel: z.enum(CHANNELS),
});
export type RuleInput = z.infer<typeof RuleInput>;

export async function createRule(db: AnyDb, orgId: string, input: RuleInput) {
  return db.transaction(async (tx) => {
    const [rule] = await tx
      .insert(schema.reminderRules)
      .values({
        orgId,
        daysBefore: input.days_before,
        eventKind: input.event_kind,
        scope: input.scope,
        notify: input.notify,
        channel: input.channel,
      })
      .returning();
    const planned = await remindersForRule(tx, orgId, rule!);
    return { rule: rule!, planned };
  });
}

/** True when the rule existed in this org and was deleted. */
export async function deleteRule(db: AnyDb, orgId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(schema.reminderRules)
    .where(and(eq(schema.reminderRules.orgId, orgId), eq(schema.reminderRules.id, id)))
    .returning({ id: schema.reminderRules.id });
  return rows.length > 0;
}
