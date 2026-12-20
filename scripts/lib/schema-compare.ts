// Compare two Postgres schemas structurally: enums, columns (order, type, null, default, generated),
// constraints, indexes and views. Used by tests/db-schema.test.ts (PGlite) and scripts/check-schema.ts (Supabase)
// to prove the Drizzle migrations build exactly what db/schema.sql describes.
//
// Introspect with search_path set to the schema being read, so type and table names come back unqualified.

export type Query = (sql: string) => Promise<Record<string, unknown>[]>;

export interface SchemaShape {
  enums: Record<string, string[]>;
  columns: Record<string, string[]>; // table -> ["name type [not null] [default …] [generated …]", …] in order
  constraints: Record<string, string[]>; // table -> sorted constraint lines
  indexes: Record<string, string[]>; // table -> sorted index definitions
  views: Record<string, string>; // view -> normalized definition
}

const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

function normalize(s: string, schema: string): string {
  return s.replaceAll(`"${schema}".`, "").replaceAll(`${schema}.`, "").replace(/\s+/g, " ").trim();
}

function group(
  rows: Record<string, unknown>[],
  key: string,
  value: (r: Record<string, unknown>) => string,
) {
  const out: Record<string, string[]> = {};
  for (const r of rows) (out[String(r[key])] ??= []).push(value(r));
  return out;
}

export async function introspect(query: Query, schema: string): Promise<SchemaShape> {
  const ns = lit(schema);
  const enumRows = await query(`
    select t.typname as name, e.enumlabel as label
    from pg_type t join pg_enum e on e.enumtypid = t.oid join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = ${ns} order by t.typname, e.enumsortorder`);
  const columnRows = await query(`
    select c.relname as tbl, a.attname as col, format_type(a.atttypid, a.atttypmod) as type, a.attnotnull as notnull,
           pg_get_expr(d.adbin, d.adrelid) as def, a.attgenerated as gen
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
    left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where n.nspname = ${ns} and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
    order by c.relname, a.attnum`);
  // Foreign keys are compared by definition only: Drizzle and Postgres name them differently. 'n' = PG18 not-null rows.
  const constraintRows = await query(`
    select c.relname as tbl, k.contype as kind, k.conname as name, pg_get_constraintdef(k.oid) as def
    from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = k.connamespace
    where n.nspname = ${ns} and k.contype in ('p', 'u', 'f', 'c')`);
  const indexRows = await query(`
    select tablename as tbl, indexdef as def from pg_indexes where schemaname = ${ns}`);
  const viewRows = await query(`
    select c.relname as name, pg_get_viewdef(c.oid, true) as def
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = ${ns} and c.relkind = 'v'`);

  const enums: Record<string, string[]> = {};
  for (const r of enumRows) (enums[String(r.name)] ??= []).push(String(r.label));

  const columns = group(columnRows, "tbl", (r) => {
    const gen = r.gen === "s";
    const parts = [String(r.col), normalize(String(r.type), schema)];
    if (r.notnull) parts.push("not null");
    if (r.def != null)
      parts.push(`${gen ? "generated" : "default"} ${normalize(String(r.def), schema)}`);
    return parts.join(" ");
  });
  const constraints = group(constraintRows, "tbl", (r) =>
    r.kind === "f"
      ? `fk ${normalize(String(r.def), schema)}`
      : `${String(r.kind)} ${String(r.name)} ${normalize(String(r.def), schema)}`,
  );
  const indexes = group(indexRows, "tbl", (r) => normalize(String(r.def), schema));
  for (const m of [constraints, indexes]) for (const k of Object.keys(m)) m[k]!.sort();

  const views: Record<string, string> = {};
  for (const r of viewRows) views[String(r.name)] = normalize(String(r.def), schema);

  return { enums, columns, constraints, indexes, views };
}

/** Human-readable differences; empty when the shapes are equal. */
export function diffShapes(expected: SchemaShape, actual: SchemaShape): string[] {
  const out: string[] = [];
  const sections = ["enums", "columns", "constraints", "indexes", "views"] as const;
  for (const sec of sections) {
    const e = expected[sec] as Record<string, unknown>;
    const a = actual[sec] as Record<string, unknown>;
    for (const k of new Set([...Object.keys(e), ...Object.keys(a)])) {
      const ev = JSON.stringify(e[k]);
      const av = JSON.stringify(a[k]);
      if (ev === av) continue;
      if (e[k] === undefined) out.push(`${sec}.${k}: only in migration`);
      else if (a[k] === undefined) out.push(`${sec}.${k}: missing from migration`);
      else if (Array.isArray(e[k]) && Array.isArray(a[k])) {
        const ea = e[k] as string[];
        const aa = a[k] as string[];
        const missing = ea.filter((x) => !aa.includes(x));
        const extra = aa.filter((x) => !ea.includes(x));
        if (!missing.length && !extra.length) out.push(`${sec}.${k}: same items, different order`);
        for (const m of missing) out.push(`${sec}.${k}: expected  ${m}`);
        for (const x of extra) out.push(`${sec}.${k}: migration ${x}`);
      } else out.push(`${sec}.${k}:\n  expected  ${ev}\n  migration ${av}`);
    }
  }
  return out;
}
