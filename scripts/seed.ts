// npm run db:seed        — upload the sample files to Storage and write the golden seed (no AI calls).
// npm run db:seed -- --empty   — org, users, playbook, laws, agents and reports only.
// npm run db:reset       — drop every table, view and enum in `public`, re-run the migrations, then seed.
// Needs samples/out/ (`npm run samples`) and DATABASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { getToday } from "../src/lib/dates/today";
import { buildSeedPlan, seedFiles } from "../src/lib/seed/build";
import { readLocalBoxes, readLocalFile } from "../src/lib/seed/local";
import { writeSeed, type AnyDb } from "../src/lib/seed/run";
import { verifySeed } from "../src/lib/seed/verify";
import { bucketName, ensureBucket, putFile } from "../src/lib/storage";
import { dbLabel, loadEnv } from "./env";

loadEnv();
const args = process.argv.slice(2);
const reset = args.includes("--reset");
const mode = args.includes("--empty") ? "empty" : "sample";
const orgSlug = process.env.DEMO_ORG_SLUG || "al-mada";

const client = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1, onnotice: () => {} });
const db = drizzle(client) as unknown as AnyDb;

async function dropAll() {
  // Only what the migrations create: tables, views and enums in `public`, and drizzle's journal.
  const views = await client<
    { name: string }[]
  >`select viewname as name from pg_views where schemaname = 'public'`;
  const tables = await client<
    { name: string }[]
  >`select tablename as name from pg_tables where schemaname = 'public'`;
  const enums = await client<{ name: string }[]>`
    select t.typname as name from pg_type t join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typtype = 'e'`;
  for (const v of views) await client.unsafe(`drop view if exists public."${v.name}" cascade`);
  for (const t of tables) await client.unsafe(`drop table if exists public."${t.name}" cascade`);
  for (const e of enums) await client.unsafe(`drop type if exists public."${e.name}" cascade`);
  await client.unsafe(`drop schema if exists drizzle cascade`);
  console.log(`Dropped ${tables.length} tables, ${views.length} views, ${enums.length} enums.`);
}

try {
  const started = Date.now();
  console.log(`Database ${dbLabel()} · org ${orgSlug} · mode ${mode}${reset ? " · reset" : ""}`);
  if (reset) {
    await dropAll();
    await migrate(drizzle(client), { migrationsFolder: "drizzle" });
    console.log("Migrations applied.");
  }
  if (mode === "sample") {
    await ensureBucket();
    const files = seedFiles(orgSlug);
    const all = [...files.contracts, ...files.pending];
    for (const f of all) await putFile(f.key, await readLocalFile(f), f.mime);
    let boxes = 0;
    for (const f of files.boxes) {
      const bytes = await readLocalBoxes(f);
      if (bytes) {
        await putFile(f.key, bytes, f.mime);
        boxes++;
      }
    }
    console.log(`Uploaded ${boxes} clause box files.`);
    console.log(
      `Uploaded ${all.length} files to Storage bucket "${bucketName()}" under ${orgSlug}/seed/.`,
    );
  }
  const plan = await buildSeedPlan({
    orgSlug,
    mode,
    today: getToday(),
    readFile: readLocalFile,
    readBoxes: readLocalBoxes,
  });
  await writeSeed(db, plan);
  const { problems, summary } = await verifySeed(db, orgSlug);
  console.log(
    `Seeded: ${summary.contracts} contracts, ${summary.documents} documents, ${summary.pages} pages, ` +
      `${summary.clauses} clauses, ${summary.fields} field values, ${summary.obligations} obligations, ` +
      `${summary.pending} pending · ${((Date.now() - started) / 1000).toFixed(1)} s`,
  );
  if (mode === "sample") {
    if (problems.length) {
      console.error(`Check FAILED (${problems.length}):\n  ${problems.join("\n  ")}`);
      process.exitCode = 1;
    } else console.log("Check passed: values equal samples/expected.json.");
  }
} catch (err) {
  const cause = err instanceof Error && err.cause instanceof Error ? ` — ${err.cause.message}` : "";
  console.error("Seed failed:", (err instanceof Error ? err.message : String(err)) + cause);
  process.exitCode = 1;
} finally {
  await client.end();
}
