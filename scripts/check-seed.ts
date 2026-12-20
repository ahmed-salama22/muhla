// npm run db:seed:check — read-only: check the seeded database against samples/expected.json (T4 Done when).
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type { AnyDb } from "../src/lib/seed/run";
import { verifySeed } from "../src/lib/seed/verify";
import { dbLabel, loadEnv } from "./env";

loadEnv();
const orgSlug = process.env.DEMO_ORG_SLUG || "al-mada";
const client = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1 });
try {
  const db = drizzle(client) as unknown as AnyDb;
  const { problems, summary } = await verifySeed(db, orgSlug);
  console.log(`${dbLabel()} · org ${orgSlug}:`, summary);
  const hayat = await client`
    select f.field_key, f.lang, f.value_num::text as value, f.trust
    from extracted_fields f join contracts c on c.id = f.contract_id
    where c.slug = 'c-hayat' and f.field_key in ('notice_days', 'liability_cap_amount') and f.is_current
    order by f.field_key, f.lang`;
  console.log(
    "Hayat notice and cap rows:",
    hayat.map((r) => `${r.field_key} ${r.lang ?? "-"} ${r.value ?? "null"} ${r.trust}`),
  );
  if (problems.length) {
    console.error(`FAILED (${problems.length}):\n  ${problems.join("\n  ")}`);
    process.exitCode = 1;
  } else console.log("All checks passed.");
} finally {
  await client.end();
}
