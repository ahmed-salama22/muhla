// Read-only: what the pipeline stored for uploaded documents (status, dates with quotes, values with trust
// and quotes, obligations) and the llm_calls since the oldest of them. Used to check T7's live runs.
//   npx tsx scripts/uploads-info.ts
import postgres from "postgres";
import { loadEnv } from "./env";

loadEnv();
const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1 });
try {
  const docs = await sql`
    select d.id, d.file_name, d.status, d.status_reason, d.kind, d.signed_date::text, d.effective_date::text,
           d.date_quotes, d.prevailing_language, d.created_at, c.title, v.name as vendor, c.source
    from documents d left join contracts c on c.id = d.contract_id left join vendors v on v.id = c.vendor_id
    where d.file_path like '%/uploads/%' order by d.created_at`;
  for (const d of docs) {
    console.log(`\n=== ${d.file_name} — ${d.status}${d.status_reason ? `: ${d.status_reason}` : ""}`);
    console.log(`kind ${d.kind}; contract "${d.title}" (${d.source}); vendor ${d.vendor}; signed ${d.signed_date}; effective ${d.effective_date}; prevailing ${d.prevailing_language}`);
    if (d.date_quotes) console.log("date quotes:", JSON.stringify(d.date_quotes));
    const fields = await sql`
      select f.field_key, f.lang, coalesce(f.value_text, f.value_num::text, f.value_date::text, f.value_bool::text) as v,
             f.trust, f.trust_reason, f.confidence::text, f.is_current, c.clause_no, f.quote
      from extracted_fields f left join clauses c on c.id = f.clause_id
      where f.document_id = ${d.id} order by f.field_key, f.lang`;
    for (const f of fields)
      console.log(`  ${f.is_current ? " " : "x"} ${f.field_key.padEnd(28)} ${String(f.lang ?? "-").padEnd(3)} ${String(f.v ?? "").slice(0, 40).padEnd(40)} ${f.trust.padEnd(12)} ${f.confidence ?? ""} [${f.clause_no ?? "-"}] ${f.trust_reason ?? ""}${f.quote ? ` “${String(f.quote).slice(0, 90)}”` : ""}`);
    const obl = await sql`select o.title, o.type, o.direction, o.due_date::text, o.recurrence from obligations o join clauses c on c.id = o.clause_id where c.document_id = ${d.id}`;
    for (const o of obl) console.log(`  obligation: ${o.title} (${o.type}, ${o.direction}, ${o.due_date ?? o.recurrence ?? ""})`);
  }
  if (docs.length) {
    const calls = await sql`
      select step, model, input_tokens, output_tokens, cost_usd::text, latency_ms, ok, error from llm_calls
      where created_at >= ${docs[0]!.created_at} order by created_at`;
    console.log("\nllm_calls since the first upload:");
    for (const c of calls) console.log(`  ${c.step.padEnd(9)} ${c.model.padEnd(18)} in ${c.input_tokens} out ${c.output_tokens} $${c.cost_usd} ${c.latency_ms}ms ${c.ok ? "ok" : `ERROR ${c.error}`}`);
    console.log(`  total $${calls.reduce((s, c) => s + Number(c.cost_usd ?? 0), 0).toFixed(4)} (${calls.length} calls)`);
  }
} finally {
  await sql.end();
}
