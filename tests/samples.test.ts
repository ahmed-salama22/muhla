import { describe, expect, it } from "vitest";
import { checkFamily, datePatterns, toHijri } from "../scripts/make-samples/evidence";
import { loadContracts, loadExpected, loadExtras } from "../scripts/make-samples/load";

// T3 "Done when": every expected value appears in the cited clause text of the sample JSON.
const expected = loadExpected();
const contracts = loadContracts();

describe("sample contracts", () => {
  it("there is one sample file per contract in expected.json", () => {
    expect(contracts.map((c) => c.slug).sort()).toEqual(
      expected.contracts.map((c) => c.slug).sort(),
    );
  });

  it.each(expected.contracts.map((c) => [c.slug, c] as const))(
    "%s: documents match expected.json",
    (slug, c) => {
      const file = contracts.find((f) => f.slug === slug)!;
      expect(file.documents.map((d) => [d.docSlug, d.name, d.date])).toEqual(
        c.documents.map((d) => [d.id, d.name, d.date]),
      );
    },
  );

  it.each(expected.contracts.map((c) => [c.slug, c] as const))(
    "%s: every expected value is in its cited clause",
    (slug, c) => {
      const file = contracts.find((f) => f.slug === slug)!;
      const obligations = expected.obligations.filter((o) => o.contract === slug);
      expect(checkFamily(file, c.fields, obligations)).toEqual([]);
    },
  );
});

describe("extra files (pending review, upload demo)", () => {
  const extras = loadExtras(contracts);
  it.each(extras.map((f) => [f.slug, f] as const))(
    "%s: values are in their cited clauses",
    (_slug, f) => {
      expect(checkFamily(f, f.expected ?? {})).toEqual([]);
    },
  );

  it("include the three pending files and the three upload-demo files", () => {
    const names = (dir: string) =>
      extras
        .filter((f) => f.outDirs?.includes(dir))
        .flatMap((f) => f.documents.map((d) => d.fileName));
    expect(names("pending").sort()).toEqual(expected.pending.map((p) => p.name).sort());
    expect(names("upload-demo").sort()).toEqual([
      "Gulf Print Co. – Printing services.pdf",
      "Hayat Facilities – Amendment 2.pdf",
      "Warehouse lease – Dammam (scan).pdf",
    ]);
  });
});

describe("date matching", () => {
  it("converts to Umm al-Qura Hijri", () => {
    expect(toHijri("2022-04-01")).toEqual({ d: 29, m: 8, y: 1443 });
    expect(toHijri("2029-03-31")).toEqual({ d: 16, m: 11, y: 1450 });
  });

  it("accepts English, Arabic and Hijri forms and rejects others", () => {
    const ok = (s: string) => datePatterns("2029-03-31").some((p) => p.test(s));
    expect(ok("ends on 31 March 2029")).toBe(true);
    expect(ok("ينتهي في 31 مارس 2029م")).toBe(true);
    expect(ok("ينتهي في 16/11/1450هـ")).toBe(true);
    expect(ok("ends on 30 March 2029")).toBe(false);
    expect(ok("ينتهي في 15/11/1450هـ")).toBe(false);
  });
});

describe("the checker catches wrong samples (guards against a vacuous pass)", () => {
  const clone = (slug: string) => structuredClone(contracts.find((c) => c.slug === slug)!);
  const exp = (slug: string) => expected.contracts.find((c) => c.slug === slug)!.fields;
  const obl = (slug: string) => expected.obligations.filter((o) => o.contract === slug);
  const clause = (f: ReturnType<typeof clone>, no: string) =>
    f.documents.flatMap((d) => d.clauses).find((c) => c.no === no && !c.schedule)!;

  it.each([
    [
      "Arabic notice changed to 60",
      "c-hayat",
      (f: ReturnType<typeof clone>) => {
        clause(f, "3.2").ar = clause(f, "3.2").ar!.replace("(90)", "(60)");
      },
    ],
    [
      "a liability clause added where none is expected",
      "c-hayat",
      (f: ReturnType<typeof clone>) => {
        f.documents[0]!.clauses.push({
          no: "12.1",
          topic: "liability",
          en: "Liability is limited to SAR 1,000,000.",
          ar: "تحدد المسؤولية.",
        });
      },
    ],
    [
      "a data protection clause added where none is expected",
      "c-tamkeen",
      (f: ReturnType<typeof clone>) => {
        f.documents[0]!.clauses.push({
          no: "16.1",
          topic: "data_protection",
          en: "The Provider protects personal data.",
        });
      },
    ],
    [
      "Hijri end date one day off",
      "c-burj",
      (f: ReturnType<typeof clone>) => {
        clause(f, "3.1").ar = clause(f, "3.1").ar!.replace("16/11/1450", "15/11/1450");
      },
    ],
    [
      "termination for convenience allowed where expected false",
      "c-rihla",
      (f: ReturnType<typeof clone>) => {
        clause(f, "15.3").en =
          "Either party may terminate this Agreement for convenience on 90 days’ notice.";
      },
    ],
    [
      "yearly value changed",
      "c-fajr",
      (f: ReturnType<typeof clone>) => {
        clause(f, "6.1").ar = clause(f, "6.1").ar!.replace("900,000", "950,000");
      },
    ],
    [
      "obligation consequence changed",
      "c-hayat",
      (f: ReturnType<typeof clone>) => {
        clause(f, "9.3").en = clause(f, "9.3").en!.replace("2%", "3%");
        clause(f, "9.3").ar = clause(f, "9.3").ar!.replace("2%", "3%");
      },
    ],
  ] as const)("%s", (_name, slug, mutate) => {
    const f = clone(slug);
    expect(checkFamily(f, exp(slug), obl(slug))).toEqual([]);
    mutate(f);
    expect(checkFamily(f, exp(slug), obl(slug)).length).toBeGreaterThan(0);
  });
});
