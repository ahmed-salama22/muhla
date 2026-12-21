import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PortfolioContract } from "../src/lib/screens/portfolio";
import {
  categoryShare,
  committedSpend,
  lastRunLabel,
  playbookIssues,
  upcomingDates,
} from "../src/lib/screens/reports";
import { closestExample, examplesFor, planCompare } from "../src/lib/screens/search";

// T11: Simulated screens. Pure logic only; nothing here calls the database or the AI.
function contract(over: Partial<PortfolioContract> & { id: string }): PortfolioContract {
  return {
    vendorId: over.id,
    vendor: `Vendor ${over.id}`,
    category: "IT",
    critical: false,
    title: "Contract",
    type: "Services agreement",
    department: "IT",
    value: 1_000_000,
    oneOff: false,
    endDate: "2027-06-30",
    autoRenew: false,
    renewalTermMonths: null,
    noticeDays: null,
    conflict: null,
    key: null,
    masterDocId: null,
    fields: {},
    flags: [],
    ...over,
  };
}

describe("closestExample", () => {
  it("returns an exact example unchanged, ignoring case and punctuation", () => {
    expect(closestExample("Liability caps across vendors", "compare")).toBe(
      "Liability caps across vendors",
    );
    expect(closestExample("Liability Cap!", "search")).toBe("liability cap");
  });
  it("maps free text to the nearest example by words and concepts", () => {
    expect(closestExample("how can we get out of a contract early with no fine", "search")).toBe(
      "termination without penalty",
    );
    expect(closestExample("who handles our staff personal data", "search")).toBe(
      "personal data processing",
    );
  });
  it("falls back to the first example when nothing is shared", () => {
    expect(closestExample("zzz qqq", "search")).toBe(examplesFor("search")[0]);
    expect(closestExample("", "compare")).toBe(examplesFor("compare")[0]);
  });
});

describe("planCompare", () => {
  it("picks columns by what the question mentions, as the prototype", () => {
    expect(planCompare("Liability caps and termination rights across vendors").columns).toEqual([
      "cap",
      "termination",
    ]);
    expect(planCompare("Price increases and notice periods for IT contracts")).toEqual({
      columns: ["increase", "notice", "term"],
      category: "IT",
    });
    expect(planCompare("anything else").columns).toEqual(["cap", "increase", "termination"]);
    expect(planCompare("Payment terms across facilities contracts").category).toBe("Facilities");
  });
});

describe("report dashboards", () => {
  const list = [
    contract({ id: "a", department: "HR", value: 5_600_000, endDate: "2027-01-31" }),
    contract({ id: "b", department: "HR", value: 640_000, autoRenew: true }),
    contract({ id: "c", department: "Facilities", value: 2_400_000, autoRenew: true }),
    contract({ id: "d", department: "Facilities", value: null, endDate: "2028-01-01" }),
    contract({ id: "e", department: "Old", value: 9_000_000, endDate: "2026-12-31" }),
  ];
  it("r1 sums contracts with a value that run into 2027 and names the largest department", () => {
    const d = committedSpend(list);
    expect(d.kpis[0]).toMatchObject({ value: "SAR 8.64M", hint: "3 contracts" });
    expect(d.kpis[1]).toMatchObject({ value: "HR", hint: "SAR 6.24M" });
    expect(d.kpis[2]?.value).toBe("SAR 3.04M");
    expect(d.panels[0]?.bars?.map((b) => b.label)).toEqual(["HR", "Facilities"]);
  });
  it("r3 reports share only for categories with more than one vendor, one-off works not counted", () => {
    const l = [
      contract({ id: "x", vendor: "X", category: "IT", value: 750 }),
      contract({ id: "y", vendor: "Y", category: "IT", value: 250, critical: true }),
      contract({ id: "z", vendor: "Z", category: "IT", value: 5000, oneOff: true }),
      contract({ id: "w", vendor: "W", category: "Law", value: 100 }),
    ];
    const d = categoryShare(l, { IT: 2, Law: 1 });
    expect(d.panels[0]?.bars?.map((b) => [b.label, b.text])).toEqual([
      ["X", "75%"],
      ["Y", "25%"],
      ["Z", "0%"], // a vendor whose only contract is one-off works holds no yearly spend, as in the prototype
    ]);
    expect(d.panels[1]?.lines?.[0]).toBe("X holds 75% of IT spend (SAR 1K a year).");
  });
  it("r4 lists the playbook flags per contract, skips NDAs and names the most common clause", () => {
    const flag = {
      clause: "Liability cap",
      field: "liability_cap_amount",
      rule: "missing" as const,
    };
    const l = [
      contract({ id: "a", flags: [{ ...flag, message: "No cap found" }] }),
      contract({ id: "b", flags: [{ ...flag, message: "No cap found" }] }),
      contract({ id: "n", type: "NDA", flags: [{ ...flag, message: "No cap found" }] }),
    ];
    const d = playbookIssues(l);
    expect(d.kpis.map((k) => k.value)).toEqual(["2", "2", "Liability cap"]);
    expect(d.table?.rows).toHaveLength(2);
  });
  it("r2 counts opt-outs and the value of the contracts involved once", () => {
    const l = [contract({ id: "a", value: 100_000 }), contract({ id: "b", value: 200_000 })];
    const ev = [
      { contractId: "a", type: "optout" as const, date: "2027-01-01", label: "Opt-out deadline" },
      { contractId: "a", type: "renewal" as const, date: "2027-03-01", label: "Renews" },
      { contractId: "b", type: "expiry" as const, date: "2027-02-01", label: "Expiry" },
    ];
    const d = upcomingDates(l, ev);
    expect(d.kpis.map((k) => k.value)).toEqual(["3", "1", "SAR 300K"]);
    expect(d.table?.rows).toHaveLength(3);
  });
});

describe("lastRunLabel", () => {
  it("formats Riyadh time as the prototype's labels", () => {
    expect(lastRunLabel(new Date("2026-12-19T06:40:00Z"), "2026-12-20")).toBe("19 Dec, 09:40");
    expect(lastRunLabel(new Date("2026-12-20T05:00:00Z"), "2026-12-20")).toBe("Today, 08:00");
    expect(lastRunLabel(null, "2026-12-20")).toBe("Never run");
  });
});

describe("no AI on the Simulated screens", () => {
  it("none of their code imports the gateway, the SDK or the ask pipeline", () => {
    const roots = ["src/lib/screens", "src/components/screens", "src/components/search"];
    const files: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(f)) files.push(p);
      }
    };
    roots.forEach(walk);
    expect(files.length).toBeGreaterThan(10);
    for (const f of files)
      expect(readFileSync(f, "utf8"), f).not.toMatch(/lib\/ai\/|@anthropic-ai|lib\/ask\/|fetch\(/);
  });
});
