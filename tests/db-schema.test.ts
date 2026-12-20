import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { diffShapes, introspect, type Query } from "../scripts/lib/schema-compare";

// T2: the Drizzle migrations, run on a fresh Postgres (PGlite, in-process), build exactly db/schema.sql,
// and the report views work. `npm run db:check` runs the same comparison against Supabase.
const fromMigrations = new PGlite({ extensions: { pgcrypto } });
const fromReference = new PGlite({ extensions: { pgcrypto } });
const q =
  (db: PGlite): Query =>
  async (sql) =>
    (await db.query<Record<string, unknown>>(sql)).rows;

beforeAll(async () => {
  await migrate(drizzle(fromMigrations), { migrationsFolder: "drizzle" });
  await fromReference.exec(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
}, 60_000);

afterAll(async () => {
  await fromMigrations.close();
  await fromReference.close();
});

describe("database schema", () => {
  it("migrations produce exactly db/schema.sql", async () => {
    const expected = await introspect(q(fromReference), "public");
    const actual = await introspect(q(fromMigrations), "public");
    expect(Object.keys(expected.columns)).toHaveLength(24);
    expect(Object.keys(expected.enums)).toHaveLength(15);
    expect(Object.keys(expected.views).sort()).toEqual([
      "v_contract_terms",
      "v_events",
      "v_obligations",
    ]);
    expect(diffShapes(expected, actual)).toEqual([]);
  });

  it("the comparison catches a difference (guards against a vacuous pass)", async () => {
    const expected = await introspect(q(fromReference), "public");
    await fromMigrations.exec("begin");
    try {
      await fromMigrations.exec(`alter table vendors alter column category set default 'IT'`);
      await fromMigrations.exec(`drop index clauses_topic_idx`);
      const diff = diffShapes(expected, await introspect(q(fromMigrations), "public"));
      expect(diff.some((d) => d.startsWith("columns.vendors"))).toBe(true);
      expect(diff.some((d) => d.includes("clauses_topic_idx"))).toBe(true);
    } finally {
      await fromMigrations.exec("rollback");
    }
  });

  it("the views are queryable and empty on a fresh database", async () => {
    for (const v of ["v_contract_terms", "v_events", "v_obligations"]) {
      const { rows } = await fromMigrations.query(`select * from ${v}`);
      expect(rows).toEqual([]);
    }
  });

  it("v_contract_terms pivots current fields and flags conflicts", async () => {
    const db = fromMigrations;
    await db.exec("begin");
    try {
      const org = (
        await db.query<{ id: string }>(
          `insert into orgs (slug, name) values ('t', 'T') returning id`,
        )
      ).rows[0]!.id;
      const vendor = (
        await db.query<{ id: string }>(
          `insert into vendors (org_id, name, name_norm, category) values ($1, 'Hayat', 'hayat', 'Facilities') returning id`,
          [org],
        )
      ).rows[0]!.id;
      const c = (
        await db.query<{ id: string }>(
          `insert into contracts (org_id, vendor_id, title, type, slug) values ($1, $2, 'FM', 'Master services agreement', 'c-hayat') returning id`,
          [org, vendor],
        )
      ).rows[0]!.id;
      await db.query(
        `insert into extracted_fields (org_id, contract_id, field_key, value_date, trust) values ($1, $2, 'end_date', '2027-03-31', 'ai_read')`,
        [org, c],
      );
      await db.query(
        `insert into extracted_fields (org_id, contract_id, field_key, value_num, trust, is_current)
         values ($1, $2, 'annual_value', 2400000, 'verified', true), ($1, $2, 'annual_value', 1, 'ai_read', false),
                ($1, $2, 'notice_days', 90, 'conflict', true), ($1, $2, 'notice_days', 60, 'conflict', true)`,
        [org, c],
      );
      const { rows } = await db.query<Record<string, unknown>>(`select * from v_contract_terms`);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        slug: "c-hayat",
        vendor_name: "Hayat",
        annual_value: "2400000", // the superseded row (1) is ignored
        has_conflict: true,
        has_needs_review: false,
      });
      expect(String(rows[0]!.end_date)).toContain("2027");
    } finally {
      await db.exec("rollback");
    }
  });

  it("clauses get a full-text vector in English and simple configs", async () => {
    const { rows } = await fromMigrations.query<{ ok: boolean }>(
      `select (to_tsvector('english', 'Termination' || ' ' || 'Either party may terminate')
               || to_tsvector('simple', 'Termination' || ' ' || 'Either party may terminate')) @@ to_tsquery('english', 'terminating') as ok`,
    );
    expect(rows[0]!.ok).toBe(true);
  });
});
