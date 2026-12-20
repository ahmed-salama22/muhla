// npm run ai:spend — total and per-step AI spend from llm_calls (all orgs, all time). Read-only.
// Note: `npm run db:reset` drops every table, llm_calls included; demo resets keep it.
import postgres from "postgres";
import { loadEnv } from "./env";

loadEnv();
const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1 });
try {
  const rows = await sql<{ step: string; calls: number; usd: string | null }[]>`
    select step, count(*)::int as calls, coalesce(sum(cost_usd), 0)::text as usd
    from llm_calls group by step order by step`;
  const total = rows.reduce((s, r) => s + Number(r.usd ?? 0), 0);
  for (const r of rows)
    console.log(
      `${r.step.padEnd(16)} ${String(r.calls).padStart(4)} calls  $${Number(r.usd).toFixed(4)}`,
    );
  console.log(`TOTAL ${rows.reduce((s, r) => s + r.calls, 0)} calls  $${total.toFixed(4)}`);
} finally {
  await sql.end();
}
