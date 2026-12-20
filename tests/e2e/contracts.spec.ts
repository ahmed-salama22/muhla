import { expect, test, type Page } from "@playwright/test";

// T5 "Done when": the Contracts table matches the prototype for the seed (order, values, badges);
// opening Hayat shows the conflict field; clicking a field highlights its clause on the page; Hayat's
// notice field highlights both the English 60-day and the Arabic 90-day clause; Al-Waha (scan) shows
// the text panel. Needs the golden seed (npm run db:seed).
const PROTO = new URL("../../prototype/index.html", import.meta.url).href;

test.use({ viewport: { width: 1440, height: 900 } });

interface TableRow {
  cells: string[];
  badge: string;
  title: string;
}

/** Top-level rows of the Contracts table: every cell's text, the status badge and its tooltip. */
async function tableRows(page: Page): Promise<TableRow[]> {
  return page.locator("table.wide tbody tr.clk:not(.sub)").evaluateAll((trs) =>
    trs.map((tr) => {
      const tds = [...tr.querySelectorAll("td")].slice(0, 6);
      const badge = tr.querySelector(".badge");
      return {
        cells: tds
          .slice(0, 5)
          .map((td) => (td as HTMLElement).innerText.replace(/\s+/g, " ").trim()),
        badge: badge?.textContent?.trim() ?? "",
        title: badge?.getAttribute("title") ?? "",
      };
    }),
  );
}

async function openHayat(page: Page) {
  await page.goto("/contracts");
  await page
    .getByTestId("doc-row")
    .filter({ hasText: "Master services agreement" })
    .first()
    .click();
  // Navigation + the contract query over the pooler can pass 5 s on a busy dev server.
  await expect(page.getByTestId("viewer")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".pdfcol[data-state='ready']")).toBeVisible({ timeout: 30_000 });
}

test("Contracts table matches the prototype: order, values, badges and tooltips", async ({
  page,
}) => {
  await page.goto(PROTO); // sample portfolio is the prototype's default data
  await page.locator('.mainnav [data-act="nav"][data-arg="repository"]').click();
  const proto = await tableRows(page);
  const protoSub = await page.locator(".ph .sub").innerText();

  await page.goto("/contracts");
  const app = await tableRows(page);
  expect(app).toHaveLength(11);
  expect(app).toEqual(proto);
  await expect(page.locator(".ph .sub")).toHaveText(protoSub); // "11 contracts · 18 documents"
});

test("the first family is expanded with its documents, and the filters narrow the table", async ({
  page,
}) => {
  await page.goto("/contracts");
  const subs = page.getByTestId("doc-row");
  await expect(subs).toHaveCount(3);
  await expect(subs.nth(1)).toContainText("Amendment 1: adds 2 sites");
  await expect(subs.nth(1)).toContainText("Amendment · 15 Jan 2025");
  await expect(subs.nth(0)).toContainText("Source: Signit");

  await page.getByLabel("Type").selectOption("Lease");
  await expect(page.getByTestId("contract-row")).toHaveCount(1);
  await page.getByLabel("Type").selectOption("");
  await page.getByPlaceholder("Search vendor, contract or type").fill("hosting");
  await expect(page.getByTestId("contract-row")).toHaveCount(1);
  await expect(page.getByTestId("contract-row")).toContainText("Rihla Cloud");
});

test("row menu offers Open, Upload amendment, Download original, Delete (with a confirm)", async ({
  page,
}) => {
  await page.goto("/contracts");
  await page.getByTestId("contract-row").first().getByLabel("More actions").click();
  const menu = page.getByRole("menu", { name: "Contract actions" });
  await expect(menu.getByRole("menuitem")).toHaveText([
    "Open contract",
    "Upload amendment",
    "Download original",
    "Delete",
  ]);
  await menu.getByRole("menuitem", { name: "Delete" }).click();
  await expect(page.locator(".modal.on")).toContainText("Delete contract");
  await page.locator(".modal.on").getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("contract-row")).toHaveCount(11);
});

test("Pending review lists the three documents with their reasons", async ({ page }) => {
  await page.goto("/contracts");
  await page.getByRole("tab", { name: /Pending review/ }).click();
  const rows = page.getByTestId("pending-row");
  await expect(rows).toHaveCount(3);
  await expect(page.locator("table")).toContainText("Needs review: Amount unreadable on page 1");
  await expect(page.locator("table")).toContainText("Needs review: Not signed: keep as draft?");
  await expect(page.locator("table")).toContainText("Needs review: Ready for review");
});

test("opening Hayat shows the notice conflict field", async ({ page }) => {
  await openHayat(page);
  const notice = page.getByTestId("field-notice_days");
  await expect(notice).toContainText("90 days (Arabic) · 60 days (English)");
  await expect(notice.locator(".badge")).toHaveText("Conflict");
  await expect(notice).toContainText("Resolve: Arabic prevails");
  await expect(notice).toContainText("Arabic says 90 days, English says 60 days");
  await expect(page.getByTestId("field-liability_cap_amount")).toContainText("Not found");
});

test("clicking a field highlights its clause on the page", async ({ page }) => {
  await openHayat(page);
  await page.getByTestId("field-end_date").click();
  const boxes = page.getByTestId("hl-box");
  await expect(boxes.first()).toBeVisible();
  await expect(boxes.first()).toHaveAttribute("data-from", "boxes");
  await expect(boxes.first()).toBeInViewport();
});

test("Hayat's notice field highlights both the English 60-day and the Arabic 90-day clause", async ({
  page,
}) => {
  await openHayat(page);
  await page.getByTestId("field-notice_days").locator(".el").click();
  const en = page.locator("[data-testid='hl-box'][data-lang='en']");
  const ar = page.locator("[data-testid='hl-box'][data-lang='ar']");
  await expect(en).toHaveCount(1);
  await expect(ar).toHaveCount(1);
  await expect(en).toHaveAttribute("data-from", "boxes");
  await expect(ar).toHaveAttribute("data-from", "boxes");
  // Same page, English column on the left, Arabic on the right, side by side.
  const pageOf = (l: typeof en) =>
    l.evaluate((el) => el.closest("[data-testid='pdf-page']")!.getAttribute("data-page"));
  expect(await pageOf(en)).toBe(await pageOf(ar));
  // Both boxes measured in one frame: the viewer smooth-scrolls to the highlight, so two separate
  // boundingBox() calls can land at different scroll positions.
  const [a, b] = await page.evaluate(() =>
    ["en", "ar"].map((l) => {
      const r = document
        .querySelector(`[data-testid='hl-box'][data-lang='${l}']`)!
        .getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width };
    }),
  );
  expect(a!.x + a!.width).toBeLessThanOrEqual(b!.x + 2);
  expect(Math.abs(a!.y - b!.y)).toBeLessThan(4);
  // They are the two wordings of the renewal clause: 60 days in English, 90 (تسعين) in Arabic.
  const docId = new URL(page.url()).pathname.split("/").pop();
  const doc = (await (await page.request.get(`/api/documents/${docId}`)).json()) as {
    clauses: { id: string; text: string; lang: string; pairClauseId: string | null }[];
  };
  const enId = await en.getAttribute("data-clause");
  const arId = await ar.getAttribute("data-clause");
  const enClause = doc.clauses.find((c) => c.id === enId)!;
  const arClause = doc.clauses.find((c) => c.id === arId)!;
  expect(enClause.text).toContain("sixty (60) days");
  expect(arClause.text).toContain("تسعين (90) يوماً");
  expect(enClause.pairClauseId).toBe(arClause.id);
});

test("Al-Waha (scan) shows the page image and the text panel, with the clause highlighted there", async ({
  page,
}) => {
  await page.goto("/contracts");
  await page.getByTestId("contract-row").filter({ hasText: "Al-Waha" }).click();
  await page.getByTestId("doc-row").filter({ hasText: "scanned" }).click();
  await expect(page.getByTestId("text-panel")).toBeVisible();
  await expect(page.locator(".pdfcol[data-state='ready']")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("field-notice_days").locator(".el").click();
  await expect(page.locator("[data-testid='text-panel'] .cl.hl")).toHaveCount(1);
  await expect(page.locator("[data-testid='text-panel'] .cl.hl")).toContainText("60");
  await expect(page.getByTestId("hl-box").first()).toBeVisible();
});
