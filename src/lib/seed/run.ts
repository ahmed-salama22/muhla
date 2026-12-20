// Writes a SeedPlan: removes the demo org (every table cascades from orgs) and inserts the plan in
// one transaction, so a failed reset leaves the previous data in place.
import { eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { schema } from "../db/client";
import { recomputeContract } from "../dates/recompute";
import type { SeedPlan } from "./build";

// Works with postgres-js (app, CLI) and PGlite (tests).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyDb = PgDatabase<PgQueryResultHKT, any>;

const CHUNK = 200;

async function insertAll<T extends Parameters<AnyDb["insert"]>[0]>(
  tx: AnyDb,
  table: T,
  rows: T["$inferInsert"][],
) {
  for (let i = 0; i < rows.length; i += CHUNK) {
    await tx.insert(table).values(rows.slice(i, i + CHUNK));
  }
}

export async function writeSeed(db: AnyDb, plan: SeedPlan): Promise<void> {
  await db.transaction(async (tx) => {
    // Keep AI call history across resets: it is the spend record and feeds the daily budget.
    const [old] = await tx
      .select({ id: schema.orgs.id })
      .from(schema.orgs)
      .where(eq(schema.orgs.slug, plan.org.slug));
    if (old)
      await tx
        .update(schema.llmCalls)
        .set({ orgId: null })
        .where(eq(schema.llmCalls.orgId, old.id));
    await tx.delete(schema.orgs).where(eq(schema.orgs.slug, plan.org.slug));
    await tx.insert(schema.orgs).values(plan.org);
    await insertAll(tx, schema.users, plan.users);
    await insertAll(tx, schema.vendors, plan.vendors);
    await insertAll(tx, schema.vendorContacts, plan.vendorContacts);
    await insertAll(tx, schema.contracts, plan.contracts);
    await insertAll(tx, schema.documents, plan.documents);
    await insertAll(tx, schema.pages, plan.pages);
    // Twins reference each other: insert clauses without the link, then set it.
    await insertAll(
      tx,
      schema.clauses,
      plan.clauses.map((c) => ({ ...c, pairClauseId: null })),
    );
    const pairs = plan.clauses.filter((c) => c.id && c.pairClauseId);
    for (let i = 0; i < pairs.length; i += CHUNK) {
      const values = sql.join(
        pairs.slice(i, i + CHUNK).map((c) => sql`(${c.id}::uuid, ${c.pairClauseId}::uuid)`),
        sql`, `,
      );
      await tx.execute(
        sql`update clauses set pair_clause_id = v.pair from (values ${values}) as v(id, pair) where clauses.id = v.id`,
      );
    }
    await insertAll(tx, schema.extractedFields, plan.extractedFields);
    await insertAll(tx, schema.obligations, plan.obligations);
    await insertAll(tx, schema.playbookRules, plan.playbookRules);
    await insertAll(tx, schema.kbDocuments, plan.kbDocuments);
    await insertAll(tx, schema.agents, plan.agents);
    await insertAll(tx, schema.reports, plan.reports);
    await insertAll(tx, schema.integrations, plan.integrations);
    await insertAll(tx, schema.reminderRules, plan.reminderRules);
    // Calculated events, the same code that runs after every change to a value (T9).
    for (const c of plan.contracts) await recomputeContract(tx, plan.org.id!, c.id!);
  });
}
