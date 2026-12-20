import { expect, test, type Route } from "@playwright/test";

// The upload modal (01 §4.4) with the API stubbed in the browser: no AI calls and no database writes.
// Each file walks Uploading → Reading → Classifying → Extracting → Checking, then shows its result badge;
// "Go to contracts" enables when all are done. The live run against the real pipeline is upload-live.spec.ts.
test.use({ viewport: { width: 1440, height: 900 } });

const FILES = [
  { name: "Gulf Print Co. – Printing services.pdf", final: { status: "ready", valuesFound: 18, groupedWith: null } },
  { name: "Hayat Facilities – Amendment 2.pdf", final: { status: "ready", valuesFound: 0, groupedWith: "Hayat Facilities Services" } },
  { name: "Warehouse lease – Dammam (scan).pdf", final: { status: "needs_review", reason: "Page 3 is hard to read" } },
];
const NEXT: Record<string, string> = { uploaded: "classifying", classifying: "extracting", extracting: "checking" };

test("upload modal: per-step progress, then a result badge per file", async ({ page }) => {
  test.setTimeout(60_000);
  const state = new Map<string, string>();
  const seen: string[] = [];
  await page.route("**/api/uploads", async (route: Route) => {
    const body = route.request().postDataJSON() as { files: { name: string; mime: string; size: number }[] };
    expect(body.files.map((f) => f.mime)).toEqual(["application/pdf", "application/pdf", "application/pdf"]);
    await route.fulfill({ json: body.files.map((_, i) => ({ documentId: `d${i}`, uploadUrl: `http://localhost/fake-storage/d${i}` })) });
  });
  await page.route("http://localhost/fake-storage/*", (route) => route.fulfill({ status: 200, json: { Key: "ok" } }));
  await page.route("**/api/documents/*/advance", async (route) => {
    const id = /documents\/(d\d)\//.exec(route.request().url())![1]!;
    const i = Number(id.slice(1));
    const cur = state.get(id) ?? "uploaded";
    seen.push(`${id}:${cur}`);
    await new Promise((r) => setTimeout(r, 150));
    const next = NEXT[cur];
    if (next) {
      state.set(id, next);
      return route.fulfill({ json: { status: next, step: "x" } });
    }
    return route.fulfill({ json: { ...FILES[i]!.final, step: "check" } });
  });

  await page.goto("/contracts");
  await page.getByRole("button", { name: "Upload contracts" }).first().click();
  const modal = page.locator(".modal.on");
  await expect(modal.getByText("Drop PDF, Word or scanned files here")).toBeVisible();
  await expect(modal.getByText("Up to 10 files at once, 20 MB each.")).toBeVisible();
  await modal.getByRole("button", { name: "Google Drive" }).click();
  await expect(page.getByText("Connect in Integrations (simulated in this demo)")).toBeVisible();

  await page.getByTestId("upload-input").setInputFiles(FILES.map((f) => ({ name: f.name, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 test") })));
  await expect(modal.getByText("From your computer · 3 files")).toBeVisible();
  const go = modal.getByRole("button", { name: "Go to contracts" });
  await expect(go).toBeDisabled();
  await expect(page.getByTestId("upload-step").first()).toHaveText(/Reading|Classifying|Extracting|Checking/);

  const results = page.getByTestId("upload-result");
  await expect(results).toHaveCount(3, { timeout: 20_000 });
  await expect(results).toHaveText(["Ready: 18 values found", "Ready: grouped with Hayat Facilities Services", "Needs review: Page 3 is hard to read"]);
  await expect(results.nth(2)).toHaveClass(/b-warn/);
  await expect(go).toBeEnabled();
  // One call per step, in order, for every file.
  expect(seen.filter((s) => s.startsWith("d0"))).toEqual(["d0:uploaded", "d0:classifying", "d0:extracting", "d0:checking"]);

  await go.click();
  await expect(page).toHaveURL(/\/contracts$/);
  await expect(modal).toHaveCount(0);
});

test("upload modal: refuses a file type it can't read, without calling the API", async ({ page }) => {
  let called = false;
  await page.route("**/api/uploads", (route) => {
    called = true;
    return route.abort();
  });
  await page.goto("/contracts");
  await page.getByRole("button", { name: "Upload contracts" }).first().click();
  await page.getByTestId("upload-input").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(page.getByTestId("upload-result")).toHaveText("Failed: only PDF, Word and JPG/PNG scans");
  await expect(page.locator(".modal.on").getByRole("button", { name: "Go to contracts" })).toBeEnabled();
  expect(called).toBe(false);
});
