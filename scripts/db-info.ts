// npm run db:info — what is in the public schema (tables, views, row counts of the main tables). Read-only.
import postgres from "postgres";
import { dbLabel, loadEnv } from "./env";

loadEnv();
const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1 });
try {
  const rels = await sql<{ relname: string; kind: string }[]>`
    select c.relname, case c.relkind when 'r' then 'table' when 'v' then 'view' end as kind
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','v') order by c.relkind, c.relname`;
  const migrations = await sql<{ n: number }[]>`
    select count(*)::int as n from information_schema.tables
    where table_schema = 'drizzle' and table_name = '__drizzle_migrations'`;
  console.log(`Database ${dbLabel()}`);
  console.log(
    `public: ${rels.filter((r) => r.kind === "table").length} tables, ${rels.filter((r) => r.kind === "view").length} views`,
  );
  console.log(rels.map((r) => `  ${r.kind.padEnd(5)} ${r.relname}`).join("\n") || "  (empty)");
  console.log(`drizzle migrations table: ${migrations[0]?.n ? "present" : "absent"}`);
  const scratch = await sql<{ n: number }[]>`
    select count(*)::int as n from pg_namespace where nspname = 'mohla_schema_check'`;
  console.log(`db:check scratch schema left behind: ${scratch[0]?.n ? "yes" : "no"}`);
} finally {
  await sql.end();
}
