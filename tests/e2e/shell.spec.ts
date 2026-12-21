import { expect, test } from "@playwright/test";

// T1 Done-when: every nav item routes; collapsing works; View as switches the user block (cookie).
const ROUTES: [label: string, path: string, heading: RegExp][] = [
  ["Quick Search", "/", /^Quick Search$/],
  ["Contracts", "/contracts", /^Contracts$/],
  ["Renewals", "/renewals", /^Renewals$/],
  ["Obligations", "/obligations", /^Obligations$/],
  ["Vendors", "/vendors", /^Vendors$/],
  ["AI reports", "/reports", /^AI reports$/],
  ["Agents", "/agents", /^Agents$/],
  ["Knowledge base", "/knowledge", /^Knowledge base$/],
  ["Saved searches", "/saved", /^Saved searches$/],
  ["Integrations", "/integrations", /^Integrations$/],
];

test("every nav item routes to its page and is marked active", async ({ page }) => {
  await page.goto("/contracts");
  const nav = page.getByRole("navigation", { name: "Main" });
  for (const [label, path, heading] of ROUTES) {
    await nav.getByRole("link", { name: label }).click();
    await expect(page).toHaveURL(new RegExp(path === "/" ? "/$" : `${path}$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(nav.getByRole("link", { name: label })).toHaveClass(/active/);
  }
});

test("the brand button collapses and expands the nav, and it stays collapsed across pages", async ({
  page,
}) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  const brand = nav.getByRole("button", { name: /Collapse menu|Expand menu/ });
  await expect(nav).not.toHaveClass(/mini/);
  await brand.click();
  await expect(nav).toHaveClass(/mini/);
  await expect(brand).toHaveAttribute("aria-expanded", "false");
  await expect(nav.getByText("Contracts", { exact: true })).toBeHidden();
  await expect.poll(async () => (await nav.boundingBox())?.width).toBe(72);
  await nav.getByRole("link", { name: "Renewals" }).click();
  await expect(page).toHaveURL(/\/renewals$/);
  await expect(nav).toHaveClass(/mini/);
  await brand.click();
  await expect(nav).not.toHaveClass(/mini/);
  await expect.poll(async () => (await nav.boundingBox())?.width).toBe(224);
});

test("View as switches the name and role in the user block and keeps it in a cookie", async ({
  page,
  context,
}) => {
  await page.goto("/contracts");
  const user = page.getByTestId("user-block");
  await expect(user).toContainText("Reem Al-Harbi");
  await expect(user).toContainText("Legal counsel · Al-Mada Group");

  await user.click();
  await page.getByRole("menuitemradio", { name: /CFO · Khalid Al-Saud/ }).click();
  await expect(user).toContainText("Khalid Al-Saud");
  await expect(user).toContainText("CFO · Al-Mada Group");
  await expect(user.locator(".av")).toHaveText("KS");
  await expect(page).toHaveURL(/\/$/); // every role lands on Quick Search
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quick Search");
  await expect(page.getByRole("button", { name: "yearly fees" })).toBeVisible(); // the CFO's chips

  const cookies = await context.cookies();
  expect(cookies.find((c) => c.name === "mohla_role")?.value).toBe("executive");

  await page.reload();
  await expect(user).toContainText("Khalid Al-Saud");

  await user.click();
  await page.getByRole("menuitemradio", { name: /Procurement manager · Fahad Al-Qahtani/ }).click();
  await expect(user).toContainText("Procurement manager · Al-Mada Group");
});

test("Reset demo data asks to confirm first", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("user-block").click();
  await page.getByRole("menuitem", { name: "Reset demo data" }).click();
  const modal = page.locator(".modal.on");
  await expect(modal.getByRole("heading", { name: "Reset demo data" })).toBeVisible();
  await expect(page.locator(".scrim.on")).toBeVisible();
  await modal.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".modal.on")).toHaveCount(0);
});

// T4: the confirm modal re-seeds through POST /api/demo/reset (uses the real database; leaves it seeded).
test("Reset to sample portfolio re-seeds the demo data", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await page.getByTestId("user-block").click();
  await page.getByRole("menuitem", { name: "Reset demo data" }).click();
  const done = page.waitForResponse((r) => r.url().endsWith("/api/demo/reset"), {
    timeout: 80_000,
  });
  await page
    .locator(".modal.on")
    .getByRole("button", { name: /Reset to sample/ })
    .click();
  expect((await done).status()).toBe(200);
  await expect(page.getByText("Demo data reset to the sample portfolio")).toBeVisible();
});

test("Assistant toggles its panel; Upload opens the upload modal", async ({ page }) => {
  await page.goto("/contracts");
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("button", { name: "Assistant" }).click();
  await expect(page.locator("aside.asst")).toHaveClass(/on/);
  await expect(nav.getByRole("button", { name: "Assistant" })).toHaveClass(/active/);
  await page.locator("aside.asst").getByRole("button", { name: "Close" }).click();
  await expect(page.locator("aside.asst")).not.toHaveClass(/on/);

  await page.getByRole("button", { name: "Upload contracts" }).first().click();
  await expect(page.locator(".modal.on")).toContainText("Drop PDF, Word or scanned files here");
});

test("Font Awesome and Figtree load from the app bundle", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const iconFont = await page
    .locator(".brand .bm i")
    .evaluate((el) => getComputedStyle(el, "::before").fontFamily);
  expect(iconFont).toContain("Font Awesome 6 Free");
  const figtreeLoaded = await page.evaluate(() =>
    [...document.fonts].some((f) => /figtree/i.test(f.family) && f.status === "loaded"),
  );
  expect(figtreeLoaded).toBe(true);
});
