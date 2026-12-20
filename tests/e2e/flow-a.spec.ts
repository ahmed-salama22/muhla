import { expect, test, type APIRequestContext } from "@playwright/test";

// Flow A (01 §2), up to the brief (T12 extends this file with "Renewal brief"):
// Contracts → Hayat → master agreement in the viewer → Notice period shows the conflict → click it, the
// clause highlights in both languages → "Resolve: Arabic prevails" → trust becomes Verified, the audit
// log records it, the opt-out date stays 31 Dec 2026 (Calculated).
// Changes data, so it re-seeds before and after (uses the real database; leaves it seeded).
test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ mode: "serial" });

async function reset(request: APIRequestContext) {
  const res = await request.post("/api/demo/reset", { data: { mode: "sample" }, timeout: 90_000 });
  expect(res.ok()).toBe(true);
}

// A reset takes ~15–30 s on Supabase.
test.beforeAll(async ({ request }) => {
  test.setTimeout(120_000);
  await reset(request);
});
test.afterAll(async ({ request }) => {
  test.setTimeout(120_000);
  await reset(request);
});

test("Flow A: resolve the Hayat notice conflict, Arabic prevails", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/contracts");
  await page
    .getByTestId("doc-row")
    .filter({ hasText: "Master services agreement" })
    .first()
    .click();
  // The first visit compiles the viewer route in dev.
  await expect(page.getByTestId("viewer")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".pdfcol[data-state='ready']")).toBeVisible({ timeout: 20_000 });
  const contractRes = await page.request.get("/api/contracts");
  const hayat = (
    (await contractRes.json()) as { items: { id: string; vendorName: string }[] }
  ).items.find((c) => /Hayat/.test(c.vendorName))!;

  // The conflict, and both clauses highlighted.
  const notice = page.getByTestId("field-notice_days");
  await expect(notice).toContainText("90 days (Arabic) · 60 days (English)");
  await expect(notice.locator(".badge")).toHaveText("Conflict");
  const optOut = page.getByTestId("field-opt_out");
  await expect(optOut).toContainText("31 Dec 2026");
  await notice.locator(".el").click(); // the label: the centre of the row is now the Resolve link
  await expect(page.locator("[data-testid='hl-box'][data-lang='en']")).toHaveCount(1);
  await expect(page.locator("[data-testid='hl-box'][data-lang='ar']")).toHaveCount(1);

  // Resolve: Arabic prevails.
  const resolved = page.waitForResponse((r) => /\/api\/conflicts\/[^/]+\/resolve$/.test(r.url()));
  await notice.getByRole("button", { name: "Resolve: Arabic prevails" }).click();
  expect((await resolved).status()).toBe(200);
  await expect(
    page.getByText("Arabic text set as controlling: 90 days. Deadline confirmed for 31 Dec 2026"),
  ).toBeVisible();

  // Trust becomes Verified; the opt-out stays 31 Dec 2026, marked Calculated.
  await expect(notice).toContainText("90 days");
  await expect(notice).not.toContainText("60 days");
  await expect(notice.locator(".badge")).toHaveText("Verified");
  await expect(notice).not.toContainText("Resolve:");
  await expect(optOut).toContainText("31 Dec 2026");
  await expect(optOut).toContainText("calculated: end date − 90 days");
  await expect(optOut.locator(".badge")).toHaveText("Calculated");

  // The audit log records it (History in the viewer and the API's last 5 entries).
  await expect(page.getByTestId("audit-list")).toContainText(
    "Notice period: Arabic text set as controlling, 90 days",
  );
  await expect(page.getByTestId("audit-list")).toContainText("Reem Al-Harbi");
  const detail = (await (await page.request.get(`/api/contracts/${hayat.id}`)).json()) as {
    audit: { action: string; note: string; user: string }[];
    events: { type: string; date: string }[];
  };
  expect(detail.audit[0]).toMatchObject({
    action: "conflict.resolve",
    user: "Reem Al-Harbi",
    note: "Notice period: Arabic text set as controlling, 90 days",
  });
  expect(detail.events.find((e) => e.type === "optout")?.date).toBe("31 Dec 2026");

  await page.screenshot({ path: "tests/screens/flow-a-resolved.png" });

  // It survives a reload.
  await page.reload();
  await expect(page.getByTestId("field-notice_days").locator(".badge")).toHaveText("Verified");
});

test("Mark verified and Edit value on a Needs review field (Burj break option)", async ({
  page,
}) => {
  const list = (await (await page.request.get("/api/contracts")).json()) as {
    items: { id: string; vendorName: string }[];
  };
  const burj = list.items.find((c) => /Burj/.test(c.vendorName))!;
  const detail = (await (await page.request.get(`/api/contracts/${burj.id}`)).json()) as {
    documents: { id: string }[];
  };
  test.setTimeout(60_000);
  await page.goto(`/documents/${detail.documents[0]!.id}`);
  const brk = page.getByTestId("field-break_option");
  await expect(brk.locator(".badge")).toHaveText("Needs review");

  await brk.getByRole("button", { name: "Edit value" }).click();
  const form = page.getByTestId("edit-break_option");
  await form.getByLabel("To").fill("2027-05-31");
  await page.screenshot({ path: "tests/screens/flow-a-edit-form.png" });
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Value saved and marked verified")).toBeVisible({ timeout: 15_000 });
  await expect(brk).toContainText("Break option 1 Feb 2027 to 31 May 2027");
  await expect(brk.locator(".badge")).toHaveText("Verified");
  await expect(page.getByTestId("audit-list")).toContainText(
    "Break option changed: 30 Apr 2027 → 31 May 2027",
  );

  // Mark verified (Rihla price increase).
  const rihla = list.items.find((c) => /Rihla/.test(c.vendorName))!;
  const rd = (await (await page.request.get(`/api/contracts/${rihla.id}`)).json()) as {
    documents: { id: string }[];
  };
  await page.goto(`/documents/${rd.documents[0]!.id}`);
  const incr = page.getByTestId("field-price_increase_pct");
  await expect(incr.locator(".badge")).toHaveText("Needs review");
  await incr.getByRole("button", { name: "Mark verified" }).click();
  await expect(page.getByText("Value verified")).toBeVisible();
  await expect(incr.locator(".badge")).toHaveText("Verified");
  await expect(incr).not.toContainText("Mark verified");
  await expect(page.getByTestId("audit-list")).toContainText("Price increase verified: 4");

  // Bad input is refused by the API with the 04 envelope.
  const bad = await page.request.post(`/api/fields/not-a-uuid/verify`);
  expect(bad.status()).toBe(400);
  const res = await page.request.post(`/api/conflicts/${crypto.randomUUID()}/resolve`, {
    data: { prevails: "fr" },
  });
  expect(res.status()).toBe(400);
  expect(((await res.json()) as { error: { code: string } }).error.code).toBe("invalid_input");
});
