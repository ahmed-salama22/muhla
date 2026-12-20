import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_DEMO_TODAY, getToday } from "../src/lib/dates/today";
import { FIELDS, FIELD_KEYS, getField, isFieldKey, valueColumn } from "../src/lib/fields";
import { formatDate, formatMoney } from "../src/lib/format";

describe("formatMoney", () => {
  it.each([
    [2_400_000, "SAR 2.4M"],
    [22_040_000, "SAR 22.04M"],
    [6_240_000, "SAR 6.24M"],
    [3_000_000, "SAR 3M"],
    [1_250_000, "SAR 1.25M"],
    [900_000, "SAR 900K"],
    [450_000, "SAR 450K"],
    ["2400000", "SAR 2.4M"], // numeric columns arrive as strings
    ["2400000.00", "SAR 2.4M"],
    [-1_500_000, "-SAR 1.5M"],
  ])("%s → %s", (value, expected) => {
    expect(formatMoney(value)).toBe(expected);
  });

  it.each([null, undefined, "", 0, "abc"])("%s → —", (value) => {
    expect(formatMoney(value)).toBe("—");
  });
});

describe("formatDate", () => {
  it.each([
    ["2026-12-31", "31 Dec 2026"],
    ["2027-03-01", "1 Mar 2027"],
    ["2026-09-02", "2 Sep 2026"],
    ["2027-01-15T00:00:00.000Z", "15 Jan 2027"],
  ])("%s → %s", (value, expected) => {
    expect(formatDate(value)).toBe(expected);
  });

  it("formats a Date by its UTC day", () => {
    expect(formatDate(new Date(Date.UTC(2026, 11, 31)))).toBe("31 Dec 2026");
  });

  it.each([null, undefined, "", "31/12/2026", "2026-13-01"])("%s → —", (value) => {
    expect(formatDate(value)).toBe("—");
  });
});

describe("getToday", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("returns DEMO_TODAY", () => {
    vi.stubEnv("DEMO_TODAY", "2027-01-05");
    expect(getToday()).toBe("2027-01-05");
  });

  it("defaults to 2026-12-20", () => {
    vi.stubEnv("DEMO_TODAY", "");
    expect(getToday()).toBe("2026-12-20");
    expect(DEFAULT_DEMO_TODAY).toBe("2026-12-20");
  });

  it("matches the default in .env.example", () => {
    const env = readFileSync(new URL("../.env.example", import.meta.url), "utf8");
    expect(env).toMatch(/^DEMO_TODAY=2026-12-20\b/m);
  });

  it("rejects a malformed DEMO_TODAY", () => {
    vi.stubEnv("DEMO_TODAY", "20 Dec 2026");
    expect(() => getToday()).toThrow(/DEMO_TODAY/);
  });
});

describe("field registry", () => {
  it("lists the 26 fields from 03-DATA-MODEL in order, once each", () => {
    expect(FIELD_KEYS).toHaveLength(26);
    expect(new Set(FIELD_KEYS).size).toBe(26);
    expect(FIELD_KEYS[0]).toBe("parties");
    expect(FIELD_KEYS.at(-1)).toBe("sla_summary");
  });

  it("covers every field the v_contract_terms view pivots", () => {
    const sql = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8");
    const viewKeys = [...sql.matchAll(/f\.field_key = '([a-z_]+)'/g)].map((m) => m[1]!);
    expect(viewKeys.length).toBeGreaterThan(20);
    for (const k of viewKeys) expect(isFieldKey(k), k).toBe(true);
  });

  it("every field in 03-DATA-MODEL's table is in the registry, with the same type and unit", () => {
    const doc = readFileSync(new URL("../docs/03-DATA-MODEL.md", import.meta.url), "utf8");
    const rows = [...doc.matchAll(/^\| `([a-z_]+)` \| [^|]+ \| (\w+)[^|]* \| (\w*%?) *\|/gm)];
    expect(rows).toHaveLength(26);
    for (const [, key, type, unit] of rows) {
      expect(isFieldKey(key!), key).toBe(true);
      const f = getField(key as (typeof FIELD_KEYS)[number]);
      expect(f.type, key).toBe(type);
      expect(f.unit ?? "", key).toBe(unit);
    }
  });

  it("maps types to extracted_fields columns", () => {
    expect(valueColumn("date")).toBe("value_date");
    expect(FIELDS.filter((f) => f.unit === "SAR").every((f) => f.type === "num")).toBe(true);
  });
});
