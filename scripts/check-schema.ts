// npm run db:check — prove the migrated database (public schema) matches db/schema.sql exactly, and that the
// views are queryable. Builds db/schema.sql in a scratch schema inside one transaction and rolls it back,
// so nothing is left behind. Read-only for public.
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { dbLabel, loadEnv } from "./env";
import { diffShapes, introspect, type Query } from "./lib/schema-compare";

loadEnv();
const REF = "mohla_schema_check";
const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1, onnotice: () => {} });
const reference = readFileSync("db/schema.sql", "utf8");

class Rollback extends Error {}
let diff: string[] = [];
const viewCounts: Record<string, number> = {};

try {
  console.log(`Checking ${dbLabel()} against db/schema.sql …`);
  await sql
    .begin(async (tx) => {
      const query: Query = async (text) =>
        [...(await tx.unsafe(text))] as Record<string, unknown>[];
      await tx.unsafe(`set local search_path to public`);
      const actual = await introspect(query, "public");
      for (const v of ["v_contract_terms", "v_events", "v_obligations"]) {
        const [row] = await tx.unsafe(`select count(*)::int as n from ${v}`);
        viewCounts[v] = Number(row?.n);
      }
      await tx.unsafe(`create schema ${REF}`);
      await tx.unsafe(`set local search_path to ${REF}`);
      await tx.unsafe(reference);
      const expected = await introspect(query, REF);
      diff = diffShapes(expected, actual);
      throw new Rollback();
    })
    .catch((e: unknown) => {
      if (!(e instanceof Rollback)) throw e;
    });
  for (const [v, n] of Object.entries(viewCounts))
    console.log(`  select * from ${v}: ok, ${n} rows`);
  if (diff.length) {
    console.error(
      `Schema differs from db/schema.sql (${diff.length}):\n` +
        diff.map((d) => "  " + d).join("\n"),
    );
    process.exitCode = 1;
  } else
    console.log(
      "Schema matches db/schema.sql exactly (enums, columns, constraints, indexes, views).",
    );
} catch (err) {
  console.error("Check failed:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await sql.end();
}
