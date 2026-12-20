// Checks the seeded database against samples/expected.json — T4's "Done when" list:
//   v_contract_terms has 11 rows whose values equal expected.json; Hayat has two conflicting notice rows
//   (90 ar, 60 en); Hayat's liability cap is not_found; 3 pending documents; obligations o1–o11.
// Used by tests (PGlite) and `npm run db:seed:check` (Supabase). Returns problems; empty = pass.
import { sql, type SQL } from "drizzle-orm";
import { getField, isFieldKey } from "../fields";
import { EXPECTED } from "./data";
import type { AnyDb } from "./run";

async function json<T>(db: AnyDb, query: SQL): Promise<T[]> {
  const res = (await db.execute(
    sql`select coalesce(json_agg(t), '[]'::json) as rows from (${query}) t`,
  )) as unknown;
  const rows = Array.isArray(res) ? res : (res as { rows: unknown[] }).rows;
  const first = rows[0] as { rows: T[] | string } | undefined;
  const out = first?.rows ?? [];
  return typeof out === "string" ? (JSON.parse(out) as T[]) : out;
}

type Row = Record<string, unknown>;

function same(def: ReturnType<typeof getField>, actual: unknown, expected: unknown): boolean {
  if (expected === null || expected === undefined) return actual === null || actual === undefined;
  if (def.type === "num") return actual !== null && Number(actual) === Number(expected);
  return actual === expected;
}

export interface SeedSummary {
  contracts: number;
  documents: number;
  pages: number;
  clauses: number;
  fields: number;
  obligations: number;
  pending: number;
}

export async function verifySeed(
  db: AnyDb,
  orgSlug: string,
): Promise<{ problems: string[]; summary: SeedSummary }> {
  const problems: string[] = [];
  const [org] = await json<{ id: string }>(db, sql`select id from orgs where slug = ${orgSlug}`);
  if (!org) return { problems: [`org ${orgSlug} not found`], summary: emptySummary() };
  const orgId = org.id;

  // 1. v_contract_terms: 11 rows equal to expected.json.
  const terms = await json<Row>(db, sql`select * from v_contract_terms where org_id = ${orgId}`);
  if (terms.length !== EXPECTED.contracts.length) {
    problems.push(
      `v_contract_terms has ${terms.length} rows, expected ${EXPECTED.contracts.length}`,
    );
  }
  for (const c of EXPECTED.contracts) {
    const row = terms.find((t) => t.slug === c.slug);
    if (!row) {
      problems.push(`${c.slug}: missing from v_contract_terms`);
      continue;
    }
    if (row.title !== c.title) problems.push(`${c.slug}: title ${String(row.title)}`);
    if (row.department !== c.department)
      problems.push(`${c.slug}: department ${String(row.department)}`);
    const vendor = EXPECTED.vendors.find((v) => v.id === c.vendor);
    if (row.vendor_name !== vendor?.name)
      problems.push(`${c.slug}: vendor ${String(row.vendor_name)}`);
    if (row.type !== c.fields.contract_type?.value)
      problems.push(`${c.slug}: type ${String(row.type)}`);
    for (const [key, exp] of Object.entries(c.fields)) {
      if (!isFieldKey(key) || !(key in row)) continue; // contract_type is checked above via contracts.type
      const def = getField(key);
      const want = exp.conflict
        ? Math.max(exp.conflict.ar, exp.conflict.en) // the view's max() over the two current values
        : exp.found === false
          ? null
          : exp.value;
      if (!same(def, row[key], want)) {
        problems.push(
          `${c.slug}.${key}: view has ${JSON.stringify(row[key])}, expected ${JSON.stringify(want)}`,
        );
      }
    }
    const conflict = Object.values(c.fields).some((f) => f.trust === "conflict");
    const review = Object.values(c.fields).some((f) => f.trust === "needs_review");
    if (Boolean(row.has_conflict) !== conflict)
      problems.push(`${c.slug}: has_conflict ${String(row.has_conflict)}`);
    if (Boolean(row.has_needs_review) !== review)
      problems.push(`${c.slug}: has_needs_review ${String(row.has_needs_review)}`);
  }

  // Every current field row: trust as expected.json says; sourced values carry quote + clause.
  const fields = await json<Row>(
    db,
    sql`select c.slug, f.field_key, f.trust, f.lang, f.value_num, f.quote, f.clause_id, f.conflict_group,
               f.value_text, f.value_date, f.value_bool, cl.text as clause_text
        from extracted_fields f join contracts c on c.id = f.contract_id
        left join clauses cl on cl.id = f.clause_id
        where f.org_id = ${orgId} and f.is_current`,
  );
  for (const c of EXPECTED.contracts) {
    for (const [key, exp] of Object.entries(c.fields)) {
      const rows = fields.filter((f) => f.slug === c.slug && f.field_key === key);
      if (!rows.length) problems.push(`${c.slug}.${key}: no extracted_fields row`);
      for (const r of rows)
        if (r.trust !== exp.trust)
          problems.push(`${c.slug}.${key}: trust ${String(r.trust)}, expected ${exp.trust}`);
    }
  }
  for (const f of fields) {
    if (f.clause_id && f.quote !== f.clause_text)
      problems.push(`${String(f.slug)}.${String(f.field_key)}: quote is not the clause text`);
  }

  // 2. Hayat: two conflicting notice rows, 90 (ar) and 60 (en), one conflict group.
  const notice = fields.filter((f) => f.slug === "c-hayat" && f.field_key === "notice_days");
  const ar = notice.find((f) => f.lang === "ar");
  const en = notice.find((f) => f.lang === "en");
  if (
    notice.length !== 2 ||
    !notice.every((f) => f.trust === "conflict" && f.clause_id) ||
    Number(ar?.value_num) !== 90 ||
    Number(en?.value_num) !== 60 ||
    !ar?.conflict_group ||
    ar.conflict_group !== en?.conflict_group
  ) {
    problems.push(
      `c-hayat.notice_days: expected two conflict rows (90 ar, 60 en), got ${JSON.stringify(notice)}`,
    );
  }

  // 3. Hayat: liability cap not found (a row, no value, no clause).
  const cap = fields.filter((f) => f.slug === "c-hayat" && f.field_key === "liability_cap_amount");
  if (
    cap.length !== 1 ||
    cap[0]?.trust !== "not_found" ||
    cap[0].value_num !== null ||
    cap[0].clause_id !== null
  ) {
    problems.push(
      `c-hayat.liability_cap_amount: expected one not_found row, got ${JSON.stringify(cap)}`,
    );
  }

  // 4. Three pending documents with their reasons.
  const pending = await json<Row>(
    db,
    sql`select file_name, status_reason, pages from documents
        where org_id = ${orgId} and status in ('needs_review', 'failed') order by created_at`,
  );
  if (pending.length !== EXPECTED.pending.length)
    problems.push(`${pending.length} pending documents, expected ${EXPECTED.pending.length}`);
  for (const p of EXPECTED.pending) {
    const d = pending.find((x) => x.file_name === p.name);
    if (!d) problems.push(`pending "${p.name}" missing`);
    else if (d.status_reason !== p.issue)
      problems.push(`pending "${p.name}": reason ${String(d.status_reason)}`);
  }

  // 5. Obligations o1–o11, each on its contract with a clause.
  const obligations = await json<Row>(
    db,
    sql`select c.slug, o.title, o.due_date, o.clause_id, o.done_at from obligations o
        join contracts c on c.id = o.contract_id where o.org_id = ${orgId}`,
  );
  if (obligations.length !== EXPECTED.obligations.length)
    problems.push(`${obligations.length} obligations, expected ${EXPECTED.obligations.length}`);
  for (const o of EXPECTED.obligations) {
    const r = obligations.find((x) => x.title === o.title && x.slug === o.contract);
    if (!r) problems.push(`obligation ${o.id} "${o.title}" missing`);
    else {
      if (r.due_date !== o.due) problems.push(`obligation ${o.id}: due ${String(r.due_date)}`);
      if (!r.clause_id) problems.push(`obligation ${o.id}: no clause`);
      if ((o.status === "done") !== (r.done_at !== null))
        problems.push(`obligation ${o.id}: done state`);
    }
  }

  // 6. Clause boxes (T5): every clause of a PDF has its boxes; Hayat's notice clause has an English and
  //    an Arabic box on the same page (the viewer highlights both when the field is in conflict).
  const noBoxes = await json<Row>(
    db,
    sql`select d.file_name, cl.clause_no, cl.lang from clauses cl join documents d on d.id = cl.document_id
        where cl.org_id = ${orgId} and d.mime = 'application/pdf'
          and (cl.boxes is null or jsonb_array_length(cl.boxes) = 0)`,
  );
  if (noBoxes.length)
    problems.push(
      `${noBoxes.length} PDF clauses have no boxes (run npm run samples), e.g. ${JSON.stringify(noBoxes[0])}`,
    );
  const noticeBoxes = await json<{ lang: string; boxes: { page: number }[] | null }>(
    db,
    sql`select cl.lang, cl.boxes from extracted_fields f join clauses cl on cl.id = f.clause_id
        join contracts c on c.id = f.contract_id
        where f.org_id = ${orgId} and c.slug = 'c-hayat' and f.field_key = 'notice_days' and f.is_current`,
  );
  const pagesOf = (l: string) => noticeBoxes.find((b) => b.lang === l)?.boxes?.map((b) => b.page);
  if (!pagesOf("en")?.length || !pagesOf("ar")?.length || pagesOf("en")?.[0] !== pagesOf("ar")?.[0])
    problems.push(
      `c-hayat.notice_days: expected EN and AR clause boxes on one page, got ${JSON.stringify(noticeBoxes)}`,
    );

  const [counts] = await json<SeedSummary>(
    db,
    sql`select
      (select count(*) from contracts where org_id = ${orgId})::int as contracts,
      (select count(*) from documents where org_id = ${orgId})::int as documents,
      (select count(*) from pages where org_id = ${orgId})::int as pages,
      (select count(*) from clauses where org_id = ${orgId})::int as clauses,
      (select count(*) from extracted_fields where org_id = ${orgId})::int as fields,
      (select count(*) from obligations where org_id = ${orgId})::int as obligations,
      (select count(*) from documents where org_id = ${orgId} and status = 'needs_review')::int as pending`,
  );
  return { problems, summary: counts ?? emptySummary() };
}

function emptySummary(): SeedSummary {
  return {
    contracts: 0,
    documents: 0,
    pages: 0,
    clauses: 0,
    fields: 0,
    obligations: 0,
    pending: 0,
  };
}
