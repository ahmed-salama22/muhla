import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { INTEGRATIONS_NAV, NAV, activeNavKey } from "../src/lib/nav";
import { DEMO_USERS, ROLES, firstName, isRole, parseRole } from "../src/lib/roles";

const pageFile = (href: string) =>
  new URL(`../src/app/(app)${href === "/" ? "" : href}/page.tsx`, import.meta.url);

describe("nav", () => {
  it("has the prototype's nine items in order", () => {
    expect(NAV.map((n) => n.label)).toEqual([
      "Quick Search",
      "Contracts",
      "Renewals",
      "Obligations",
      "Vendors",
      "AI reports",
      "Agents",
      "Knowledge base",
      "Saved searches",
    ]);
  });

  it.each([...NAV, INTEGRATIONS_NAV])("$label has a page at $href", ({ href }) => {
    expect(existsSync(pageFile(href))).toBe(true);
  });

  it("marks the right item active", () => {
    expect(activeNavKey("/")).toBe("home");
    expect(activeNavKey("/search")).toBe("home");
    expect(activeNavKey("/contracts")).toBe("repository");
    expect(activeNavKey("/knowledge")).toBe("kb");
    expect(activeNavKey("/integrations")).toBe("integrations");
    expect(activeNavKey("/documents/abc")).toBeNull();
  });
});

describe("roles", () => {
  it("parses the cookie and falls back to legal", () => {
    expect(parseRole("procurement")).toBe("procurement");
    expect(parseRole("executive")).toBe("executive");
    expect(parseRole(undefined)).toBe("legal");
    expect(parseRole("admin")).toBe("legal");
    expect(isRole("cfo")).toBe(false);
  });

  it("has the three demo users from the spec", () => {
    expect(ROLES.map((r) => `${DEMO_USERS[r].name} · ${DEMO_USERS[r].title}`)).toEqual([
      "Reem Al-Harbi · Legal counsel",
      "Fahad Al-Qahtani · Procurement manager",
      "Khalid Al-Saud · CFO",
    ]);
    expect(firstName(DEMO_USERS.executive)).toBe("Khalid");
  });
});

describe("design port", () => {
  it("globals.css contains the prototype <style> block unchanged", () => {
    const html = readFileSync(new URL("../prototype/index.html", import.meta.url), "utf8");
    const style = html
      .slice(html.indexOf("<style>") + "<style>".length, html.indexOf("</style>"))
      .trim();
    const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
    expect(css).toContain(style);
  });
});
