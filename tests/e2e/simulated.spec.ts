import { expect, test, type Page } from "@playwright/test";

// T11 "Done when": report r1 shows HR SAR 6.24M as largest and SAR 22.04M committed (from the database); every
// simulated action shows the toast; no call to the Anthropic API (or to any AI route) from these screens.
// Needs the golden seed (npm run db:seed).
test.use({ viewport: { width: 1440, height: 900 } });

const TOAST = "Simulated — not part of this slice";

function watchAi(page: Page): string[] {
  const calls: string[] = [];
  page.on("request", (r) => {
    const u = r.url();
    if (/anthropic|\/api\/(ask|brief|uploads|documents\/[^/]+\/advance)/.test(u)) calls.push(u);
  });
  return calls;
}
const toast = (page: Page) => page.locator("#toast, .toast").filter({ hasText: TOAST }).first();

test("Quick Search: any query shows the closest example's results with a Simulated note", async ({
  page,
}) => {
  const ai = watchAi(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quick Search");
  await page.getByRole("button", { name: "Compare vendors" }).click();
  await expect(page.getByRole("button", { name: "Compare", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Search clauses" }).click();
  await page.getByRole("textbox").fill("how can we get out of a contract early with no fine");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/\/search\?mode=search&q=/);
  await expect(page.getByTestId("simulated-note")).toContainText("termination without penalty");
  await expect(page.locator(".understood")).toContainText("Termination and exit rights");
  expect(await page.locator("a.res").count()).toBeGreaterThan(3);
  await expect(page.locator(".badge", { hasText: "Meaning match" }).first()).toBeVisible();
  // a result opens its clause in the viewer
  await page.locator("a.res").first().click();
  await expect(page).toHaveURL(/\/documents\/[^?]+\?clause=/);

  await page.goto("/search?mode=compare&q=Liability+caps+across+vendors");
  await expect(page.getByTestId("simulated-note")).toBeVisible();
  const row = (v: string) => page.locator("tbody tr", { hasText: v });
  await expect(row("Hayat")).toContainText("Not found");
  await expect(row("Saudi Fleet")).toContainText("No cap found");
  await expect(row("Nour")).toContainText("SAR 500K");
  await expect(row("Nour")).toContainText("Below playbook");
  await expect(row("Sehha")).toContainText("Not applicable");
  await page.getByRole("button", { name: "Save search" }).click();
  await expect(toast(page)).toBeVisible();
  expect(ai).toEqual([]);
});

test("AI reports: r1 is computed from the database; Generate is scripted", async ({ page }) => {
  const ai = watchAi(page);
  await page.goto("/reports");
  const card = page.getByTestId("report-card");
  await expect(card).toContainText("Committed in 2027");
  await expect(card).toContainText("SAR 22.04M");
  const kpi = (l: string) => card.locator(".kpi", { hasText: l });
  await expect(kpi("Largest department")).toContainText("HR");
  await expect(kpi("Largest department")).toContainText("SAR 6.24M");
  await expect(card.locator(".panel").first()).toContainText("SAR 6.24M");

  for (const id of ["r2", "r3", "r4"]) {
    await page.getByTestId(`report-${id}`).click();
    await expect(card.locator(".kpis, .dgrid").first()).toBeVisible();
  }
  await expect(card).toContainText("Playbook issues");
  await page.getByTestId("report-r3").click();
  await expect(card).toContainText("Above 50% of their category");

  const box = page.getByLabel("What do you want to report?");
  await box.fill("average invoice delay by vendor");
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(page.getByTestId("report-simulated")).toContainText("Simulated in this slice");
  await box.fill("committed spend by department for 2027");
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(card).toContainText("SAR 22.04M");
  await page.getByRole("button", { name: "Run again" }).first().click();
  await expect(card).toContainText("SAR 22.04M");
  await page.getByRole("button", { name: "Export to PowerPoint" }).click();
  await expect(toast(page)).toBeVisible();
  expect(ai).toEqual([]);
});

test("Obligations: the 11 seeded obligations, KPIs, filters and the read-only drawer", async ({
  page,
}) => {
  const ai = watchAi(page);
  await page.goto("/obligations");
  await expect(page.getByTestId("obligation-row")).toHaveCount(11);
  await expect(page.locator(".kpi", { hasText: "Overdue" })).toContainText("1");
  await page.getByRole("button", { name: "Theirs", exact: true }).click();
  await expect(page.getByTestId("obligation-row")).toHaveCount(5);
  await page.getByRole("button", { name: "All", exact: true }).click();
  await page.getByLabel("Status").selectOption("overdue");
  await expect(page.getByTestId("obligation-row")).toHaveCount(1);
  await page.getByTestId("obligation-row").click();
  await expect(page.getByTestId("obligation-drawer")).toContainText("Sehha Medical Insurance");
  await expect(page.locator(".drawer")).toContainText(
    "Request renewal quotes for staff medical cover",
  );
  await page.getByRole("button", { name: "Mark done" }).click();
  await expect(toast(page)).toBeVisible();
  expect(ai).toEqual([]);
});

test("Vendors: 11 vendors with shares and flags; drawer; Export toasts", async ({ page }) => {
  const ai = watchAi(page);
  await page.goto("/vendors");
  await expect(page.getByTestId("vendor-row")).toHaveCount(11);
  const hayat = page.getByTestId("vendor-row").filter({ hasText: "Hayat" });
  await expect(hayat).toContainText("Facilities");
  await expect(hayat).toContainText("SAR 2.4M");
  await expect(hayat).toContainText("47%");
  await expect(page.getByTestId("vendor-row").filter({ hasText: "Rihla" })).toContainText(
    "Critical service",
  );
  await expect(page.getByTestId("vendor-row").filter({ hasText: "Rihla" })).toContainText(
    "Concentration",
  );
  await hayat.click();
  await expect(page.getByTestId("vendor-drawer")).toContainText("Majed Hassan");
  await page.locator(".drawer .df").getByText("Export", { exact: true }).click();
  await expect(toast(page)).toBeVisible();
  expect(ai).toEqual([]);
});

test("Agents, Knowledge base, Integrations and Saved searches show the seeded data; actions toast", async ({
  page,
}) => {
  const ai = watchAi(page);
  await page.goto("/agents");
  await expect(page.getByTestId("agent-card")).toHaveCount(4);
  await expect(page.getByTestId("agent-card").first()).toContainText("Renewal heads-up");
  await page.getByTestId("agent-card").first().getByText("On", { exact: true }).click();
  await expect(toast(page)).toBeVisible();
  await page.getByRole("button", { name: "New agent" }).click();
  await expect(page.getByTestId("agent-drawer")).toBeVisible();

  await page.goto("/knowledge");
  await expect(page.locator("tbody tr")).toHaveCount(6);
  await page.getByRole("link", { name: "Laws and regulations" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(5);
  await page.getByRole("link", { name: "Company documents" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(3);
  await page.getByRole("button", { name: "Upload document" }).click();
  await expect(toast(page)).toBeVisible();

  await page.goto("/integrations");
  await expect(page.getByTestId("integration-card")).toHaveCount(6);
  await expect(page.locator(".badge", { hasText: "Not connected" })).toHaveCount(1);
  await page.getByRole("button", { name: "Disconnect" }).first().click();
  await expect(toast(page)).toBeVisible();

  await page.goto("/saved");
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await page.getByRole("button", { name: "Delete saved search" }).first().click();
  await expect(toast(page)).toBeVisible();
  await page.getByRole("button", { name: "Run again" }).first().click();
  await expect(page).toHaveURL(/\/search\?mode=search&q=/);
  await expect(page.getByTestId("simulated-note")).toBeVisible();
  expect(ai).toEqual([]);
});
