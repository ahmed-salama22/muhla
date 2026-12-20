import { existsSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildSeedPlan, locate, type SeedPlan } from "@/lib/seed/build";
import { SAMPLES_OUT, readLocalBoxes, readLocalFile } from "@/lib/seed/local";
import { writeSeed, type AnyDb } from "@/lib/seed/run";
import { verifySeed } from "@/lib/seed/verify";

// T4: the golden seed on a fresh Postgres (PGlite). Needs samples/out/ (`npm run samples`).
const haveSamples = existsSync(SAMPLES_OUT);
const TODAY = "2026-12-20";

describe("locate (clause → page and offsets in the text layer)", () => {
  it("finds text across line breaks and reports offsets into the joined pages", () => {
    const pages = [
      "Title\nfirst page",
      "3.2 Renewal This Agreement renews\nautomatically for twelve months.",
    ];
    const at = locate(pages, "This Agreement renews automatically for twelve months.");
    expect(at?.page).toBe(2);
    const joined = pages.join("\n\n");
    expect(joined.slice(at!.start, at!.end)).toBe(
      "This Agreement renews\nautomatically for twelve months.",
    );
  });
  it("returns null when the text is not there", () => {
    expect(locate(["nothing here at all"], "A clause that is missing from the page")).toBeNull();
  });
});

describe.skipIf(!haveSamples)("golden seed", () => {
  const pg = new PGlite({ extensions: { pgcrypto } });
  const db = drizzle(pg) as unknown as AnyDb;
  let plan: SeedPlan;

  beforeAll(async () => {
    await migrate(drizzle(pg), { migrationsFolder: "drizzle" });
    plan = await buildSeedPlan({
      orgSlug: "al-mada",
      mode: "sample",
      today: TODAY,
      readFile: readLocalFile,
      readBoxes: readLocalBoxes,
    });
    await writeSeed(db, plan);
  }, 120_000);

  afterAll(async () => {
    await pg.close();
  });

  it("matches every Done-when check (expected.json, Hayat conflict and not_found, pending, obligations)", async () => {
    const { problems, summary } = await verifySeed(db, "al-mada");
    expect(problems).toEqual([]);
    expect(summary.contracts).toBe(11);
    expect(summary.obligations).toBe(11);
    expect(summary.pending).toBe(3);
  });

  it("uses the real page counts of the generated files, not expected.json's", () => {
    const hayat = plan.documents.find((d) => d.fileName === "d-hayat-msa.pdf");
    expect(hayat?.pages).toBeGreaterThan(0);
    expect(hayat?.pages).toBeLessThan(18); // expected.json says 18 (the prototype's long version)
    const alwaha = plan.documents.find((d) => d.fileName === "d-alwaha-sa.pdf");
    expect(alwaha?.pages).toBe(4);
    for (const d of plan.documents) {
      const n = plan.pages.filter((p) => p.documentId === d.id).length;
      if (d.pages !== null) expect(n).toBe(d.pages);
    }
  });

  it("text PDFs get text and word boxes from the text layer; scans get the source text and no words", () => {
    const byName = (n: string) => plan.documents.find((d) => d.fileName === n)!;
    const pagesOf = (n: string) => plan.pages.filter((p) => p.documentId === byName(n).id);
    expect(byName("d-hayat-msa.pdf").textSource).toBe("text_layer");
    expect(pagesOf("d-hayat-msa.pdf")[0]?.words?.length).toBeGreaterThan(20);
    expect(byName("d-alwaha-sa.pdf").textSource).toBe("claude_ocr");
    expect(pagesOf("d-alwaha-sa.pdf").every((p) => p.words === null)).toBe(true);
    expect(pagesOf("d-alwaha-sa.pdf").some((p) => /[؀-ۿ]/.test(p.text))).toBe(true);
  });

  it("links Arabic and English twins and places every clause on a page", () => {
    const twins = plan.clauses.filter((c) => c.pairClauseId);
    expect(twins.length).toBeGreaterThan(10);
    for (const c of twins) {
      const other = plan.clauses.find((x) => x.id === c.pairClauseId);
      expect(other?.pairClauseId).toBe(c.id);
      expect(other?.lang).not.toBe(c.lang);
    }
    const contractClauses = plan.clauses.filter((c) => c.contractId);
    expect(contractClauses.filter((c) => c.pageFrom == null)).toEqual([]);
    // Most English clauses are found in the text layer with offsets.
    const en = contractClauses.filter((c) => c.lang === "en");
    const placed = en.filter((c) => c.charStart != null);
    expect(placed.length / en.length).toBeGreaterThan(0.9);
  });

  it("resetting twice gives the same data, and the empty mode keeps only the org basics", async () => {
    const again = await buildSeedPlan({
      orgSlug: "al-mada",
      mode: "sample",
      today: TODAY,
      readFile: readLocalFile,
      readBoxes: readLocalBoxes,
    });
    await writeSeed(db, again);
    const { problems, summary } = await verifySeed(db, "al-mada");
    expect(problems).toEqual([]);
    expect(summary.fields).toBe(again.extractedFields.length);

    const empty = await buildSeedPlan({
      orgSlug: "al-mada",
      mode: "empty",
      today: TODAY,
      readFile: readLocalFile,
      readBoxes: readLocalBoxes,
    });
    await writeSeed(db, empty);
    const after = await verifySeed(db, "al-mada");
    expect(after.summary.contracts).toBe(0);
    expect(after.summary.documents).toBe(0);
    expect(empty.users).toHaveLength(3);
    expect(empty.playbookRules).toHaveLength(6);
    expect(empty.agents).toHaveLength(4);
    expect(empty.reports).toHaveLength(4);
    expect(empty.kbDocuments.every((k) => k.kind === "law")).toBe(true);
  });
});
