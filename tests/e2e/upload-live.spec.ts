import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";

// T7 Done-when, live: the 3 upload-demo files through the real pipeline (Read with OCR, Classify, Extract,
// Check) — this calls Claude and costs money (~$0.2 a run), so it only runs with LIVE_AI=1, once per check:
//   LIVE_AI=1 npx playwright test upload-live                                   (local dev server)
//   LIVE_AI=1 E2E_BASE_URL=https://mohla-three.vercel.app npx playwright test upload-live   (deployed)
// Re-seeds first (llm_calls kept) so Gulf Print's vendor is new; leaves the uploads in place for inspection.
test.skip(!process.env.LIVE_AI, "live AI run: set LIVE_AI=1");
test.use({ viewport: { width: 1440, height: 900 } });

const DIR = "samples/out/upload-demo";
const FILES = ["Gulf Print Co. – Printing services.pdf", "Hayat Facilities – Amendment 2.pdf", "Warehouse lease – Dammam (scan).pdf"];

test("upload the 3 demo files: Gulf Print ready (new vendor), Hayat A2 grouped, Dammam needs review", async ({ page, request }) => {
  test.setTimeout(600_000);
  const reset = await request.post("/api/demo/reset", { data: { mode: "sample" }, timeout: 120_000 });
  expect(reset.ok()).toBe(true);
  const before = (await (await request.get("/api/contracts")).json()) as { items: { id: string; vendorName: string }[] };
  expect(before.items.some((c) => /Gulf Print/.test(c.vendorName))).toBe(false);

  await page.goto("/contracts");
  await page.getByRole("button", { name: "Upload contracts" }).first().click();
  await page.getByTestId("upload-input").setInputFiles(FILES.map((name) => ({ name, mimeType: "application/pdf", buffer: readFileSync(`${DIR}/${name}`) })));
  const results = page.getByTestId("upload-result");
  await expect(results).toHaveCount(3, { timeout: 540_000 });
  const texts = await results.allTextContents();
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/upload-live.json", JSON.stringify({ baseURL: test.info().project.use.baseURL, texts }, null, 2));
  expect(texts[0]).toMatch(/^Ready: \d+ values found$/);
  expect(texts[1]).toBe("Ready: grouped with Hayat Facilities Services");
  expect(texts[2]).toMatch(/^Needs review: Page 3\b/);

  // The new vendor and its contract; values in the viewer with trust badges and their quotes.
  const after = (await (await request.get("/api/contracts")).json()) as { items: { id: string; vendorName: string }[] };
  const gulf = after.items.find((c) => /Gulf Print/.test(c.vendorName));
  expect(gulf).toBeTruthy();
  const detail = (await (await request.get(`/api/contracts/${gulf!.id}`)).json()) as { documents: { id: string }[] };
  await page.goto(`/documents/${detail.documents[0]!.id}`);
  await expect(page.getByTestId("viewer")).toBeVisible({ timeout: 60_000 });
  const end = page.getByTestId("field-end_date");
  await expect(end).toContainText("31 Dec 2028");
  await expect(end.locator(".badge")).toHaveText(/AI read|Needs review|Verified/);
  expect(await end.getAttribute("title")).toMatch(/2028/);
  await expect(page.getByTestId("field-notice_days")).toContainText("60 days");
  await page.screenshot({ path: "test-results/upload-live-gulf-viewer.png" });
});
