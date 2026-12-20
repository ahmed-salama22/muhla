// npm run db:migrate — apply drizzle/*.sql to DATABASE_URL. Safe to re-run: applied migrations are skipped.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { dbLabel, loadEnv } from "./env";

loadEnv();
const client = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1, onnotice: () => {} });
try {
  console.log(`Migrating ${dbLabel()} …`);
  await migrate(drizzle(client), { migrationsFolder: "drizzle" });
  const [row] = await client<
    { n: number }[]
  >`select count(*)::int as n from drizzle.__drizzle_migrations`;
  console.log(`Done. ${row?.n ?? 0} migrations applied in total.`);
} catch (err) {
  const cause = err instanceof Error && err.cause instanceof Error ? ` — ${err.cause.message}` : "";
  console.error(
    "Migration failed:",
    (err instanceof Error ? err.message.split("\n")[0] : String(err)) + cause,
  );
  process.exitCode = 1;
} finally {
  await client.end();
}
