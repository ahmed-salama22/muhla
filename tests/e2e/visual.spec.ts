import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";

// 08-DESIGN "Check visually": save prototype and app screenshots at 1440×900 for a person to compare.
// No pixel assertions. Pages built on real data (Contracts, the viewer: T5) are compared with the prototype's
// sample portfolio; the others still show the prototype's "First day (empty)" mode until their task.
const PROTO = new URL("../../prototype/index.html", import.meta.url).href;
const OUT = fileURLToPath(new URL("../screens/", import.meta.url));
// Pages on real data (T11 onward) are compared with the prototype's sample portfolio.
const PAGES: [name: string, protoKey: string, path: string][] = [
  ["home", "home", "/"],
  ["saved", "saved", "/saved"],
  ["obligations", "obligations", "/obligations"],
  ["vendors", "vendors", "/vendors"],
  ["reports", "reports", "/reports"],
  ["agents", "agents", "/agents"],
  ["knowledge", "kb", "/knowledge"],
  ["integrations", "integrations", "/integrations"],
];

test.use({ viewport: { width: 1440, height: 900 } });
test.beforeAll(() => mkdirSync(OUT, { recursive: true }));

async function protoEmpty(page: Page) {
  await page.goto(PROTO);
  await page.locator("#btnPc").click();
  await page.locator('[data-act="pcSet"][data-arg="data|empty"]').click();
  await page.locator('[data-act="pcHide"]').click();
}

for (const [name, key, path] of PAGES) {
  test(`screens: ${name}`, async ({ page }) => {
    await page.goto(PROTO);
    await page
      .locator(
        `#nav [data-act="nav"][data-arg="${key}"], #nav2 [data-act="nav"][data-arg="${key}"]`,
      )
      .click();
    await page.evaluate(() => document.fonts.ready);
    await page.locator("#frame").screenshot({ path: `${OUT}${name}-proto.png` });

    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${OUT}${name}-app.png` });
  });
}

test("screens: contracts (sample portfolio) and the viewer on Hayat's notice conflict", async ({
  page,
}) => {
  test.setTimeout(90_000); // the PDF comes from Storage; on a slow link it can take >30 s to be ready
  await page.goto(PROTO);
  await page.locator('.mainnav [data-act="nav"][data-arg="repository"]').click();
  await page.evaluate(() => document.fonts.ready);
  await page.locator("#frame").screenshot({ path: `${OUT}contracts-proto.png` });
  await page.locator('[data-act="doc"][data-arg="d-hayat-msa"]').first().click();
  await page.locator('#viewer [data-act="hl"][data-arg="renewal"]').nth(1).click();
  await page.locator("#frame").screenshot({ path: `${OUT}viewer-proto.png` });

  await page.goto("/contracts");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${OUT}contracts-app.png` });
  await page.getByTestId("doc-row").first().click();
  await expect(page.locator(".pdfcol[data-state='ready']")).toBeVisible({ timeout: 40_000 });
  await page.getByTestId("field-notice_days").locator(".el").click();
  await page.waitForTimeout(800); // smooth scroll to the highlight
  await page.screenshot({ path: `${OUT}viewer-app.png` });
});

test("screens: renewals calendar and timeline (sample portfolio), drawer and reminder rules", async ({
  page,
}) => {
  for (const year of ["2027", "2026"]) {
    for (const view of ["calendar", "timeline"] as const) {
      await page.goto(PROTO);
      await page.locator('.mainnav [data-act="nav"][data-arg="renewals"]').click();
      await page.locator("#year").selectOption(year);
      if (view === "timeline")
        await page.locator('[data-act="renView"][data-arg="timeline"]').click();
      await page.evaluate(() => document.fonts.ready);
      await page.locator("#frame").screenshot({ path: `${OUT}renewals-${view}-${year}-proto.png` });

      await page.goto("/renewals");
      await page.getByLabel("Year").selectOption(year);
      if (view === "timeline") await page.getByRole("button", { name: "Timeline" }).click();
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: `${OUT}renewals-${view}-${year}-app.png` });
    }
  }
  await page.getByTestId("summary-chip").first().click();
  await expect(page.getByTestId("event-drawer")).toBeVisible();
  await page.waitForTimeout(300); // drawer slide-in
  await page.screenshot({ path: `${OUT}renewals-drawer-app.png` });
  await page.getByRole("button", { name: "Edit reminder rules" }).click();
  await expect(page.getByTestId("rules-modal")).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}renewals-rules-app.png` });
});

test("screens: collapsed nav", async ({ page }) => {
  await protoEmpty(page);
  await page.locator("#brandBtn").click();
  await expect.poll(async () => (await page.locator(".mainnav").boundingBox())?.width).toBe(72);
  await page.locator("#frame").screenshot({ path: `${OUT}collapsed-proto.png` });

  await page.goto("/");
  await page.getByRole("button", { name: /Collapse menu|Expand menu/ }).click();
  await expect.poll(async () => (await page.locator(".mainnav").boundingBox())?.width).toBe(72);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${OUT}collapsed-app.png` });
});

test("screens: user menu (app only; replaces the prototype controls)", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("user-block").click();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${OUT}user-menu-app.png` });
});

test("screens: Quick Search results, compare and the AI report (simulated screens, sample portfolio)", async ({
  page,
}) => {
  await page.goto(PROTO);
  await page.locator('[data-act="homeAsk"]').first().click();
  await page.evaluate(() => document.fonts.ready);
  await page.locator("#frame").screenshot({ path: `${OUT}search-proto.png` });
  await page.goto("/search?q=termination+for+convenience");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${OUT}search-app.png` });

  await page.goto(PROTO);
  await page.locator('[data-act="homeMode"][data-arg="compare"]').click();
  await page.locator('[data-act="cmpGo"]').nth(3).click();
  await page.evaluate(() => document.fonts.ready);
  await page.locator("#frame").screenshot({ path: `${OUT}compare-proto.png` });
  await page.goto("/search?mode=compare&q=Liability+caps+across+vendors");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${OUT}compare-app.png` });

  await page.goto("/obligations");
  await page.getByTestId("obligation-row").first().click();
  await expect(page.getByTestId("obligation-drawer")).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}obligations-drawer-app.png` });
  await page.goto("/vendors");
  await page.getByTestId("vendor-row").first().click();
  await expect(page.getByTestId("vendor-drawer")).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}vendors-drawer-app.png` });
});
