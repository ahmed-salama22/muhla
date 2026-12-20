import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";

// 08-DESIGN "Check visually": save prototype and app screenshots at 1440×900 for a person to compare.
// No pixel assertions. The prototype is shown in its "First day (empty)" data mode, which is what the app has until T4.
const PROTO = new URL("../../prototype/index.html", import.meta.url).href;
const OUT = fileURLToPath(new URL("../screens/", import.meta.url));
const PAGES: [name: string, protoKey: string, path: string][] = [
  ["home", "home", "/"],
  ["contracts", "repository", "/contracts"],
  ["renewals", "renewals", "/renewals"],
  ["saved", "saved", "/saved"],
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
    await protoEmpty(page);
    await page.locator(`.mainnav [data-act="nav"][data-arg="${key}"]`).click();
    await page.evaluate(() => document.fonts.ready);
    await page.locator("#frame").screenshot({ path: `${OUT}${name}-proto.png` });

    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${OUT}${name}-app.png` });
  });
}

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
