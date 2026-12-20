import { expect, test, type APIRequestContext } from "@playwright/test";

// Flow A (01 §2): Contracts → Hayat → master agreement in the viewer → Notice period shows the conflict →
// click it, the clause highlights in both languages → "Resolve: Arabic prevails" → trust becomes Verified,
// the audit log records it, the opt-out date stays 31 Dec 2026 (Calculated) → "Renewal brief" opens in the
// Assistant with numbered citations, each opening its clause.
// Changes data, so it re-seeds before and after (uses the real database; leaves it seeded).
//
// The brief's Suggested ask is the only AI call. By default it replays a recorded live response
// (tests/fixtures/ai/brief-hayat-resolved.json, via a header the server honours only outside production),
// so this spec costs nothing. LIVE_AI=1 calls Claude once (~$0.01):
//   LIVE_AI=1 npx playwright test flow-a
const LIVE = !!process.env.LIVE_AI;
test.use({
  viewport: { width: 1440, height: 900 },
  permissions: ["clipboard-read", "clipboard-write"],
  extraHTTPHeaders: LIVE ? {} : { "x-mohla-ai-fixture": "brief-hayat-resolved" },
});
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

  // "Renewal brief": the viewer closes and the Assistant streams the brief for Hayat.
  const briefRes = page.waitForResponse((r) => r.url().endsWith(`/api/brief/${hayat.id}`));
  await page.getByTestId("viewer").getByRole("button", { name: "Renewal brief" }).click();
  expect((await briefRes).status()).toBe(200);
  await expect(page.getByTestId("viewer")).toBeHidden();
  const asst = page.getByTestId("assistant");
  await expect(asst).toBeVisible();
  await expect(page.getByTestId("assistant-scope")).toContainText(
    "Asking about Hayat Facilities Services",
  );
  await expect(asst.locator(".msg-u")).toHaveText("Renewal brief for Hayat Facilities Services");
  const brief = page.getByTestId("brief");
  await expect(brief.locator("h4").first()).toHaveText("Renewal brief: Hayat Facilities Services");
  await expect(brief).toContainText(
    "Facility management services · Facilities · owner Saad Al-Otaibi",
  );
  await expect(brief.locator("h4")).toHaveText([
    "Renewal brief: Hayat Facilities Services",
    "Key dates",
    "What we pay",
    "Leverage",
    "Risks",
    "Suggested ask",
  ]);
  // Facts are code (prototype brief()); after Resolve the conflict line is gone.
  await expect(brief).toContainText(
    "Renews on 31 Mar 2027 for 12 months unless notice reaches Hayat Facilities Services by 31 Dec 2026 (11 days left)",
  );
  await expect(brief).not.toContainText("the English says 60");
  await expect(brief).toContainText("SAR 2.4M a year; monthly, 45 days from invoice");
  await expect(brief).toContainText("+7% on renewal, with no cap");
  await expect(brief).toContainText("Your playbook prefers at most 3% a year, 5% as a fallback.");
  await expect(brief).toContainText(
    "2 of 2 other facilities contracts cap yearly increases at 5% or less.",
  );
  await expect(brief).toContainText("Hayat Facilities Services holds 47% of facilities spend.");
  await expect(brief).toContainText(
    "No liability cap found in the contract or its amendments; liability may be unlimited.",
  );
  // The Suggested ask (Claude, or the recording) with at least one surviving citation.
  const ask = page.getByTestId("suggested-ask");
  await expect(ask.locator("p")).toBeVisible({ timeout: 45_000 });
  await expect(ask.getByTestId("answer-error")).toHaveCount(0);
  await expect(ask.getByTestId("cite").first()).toBeVisible();
  await page.screenshot({ path: "tests/screens/brief-app.png" });

  // Numbered chips 1..n, each opening its clause in the viewer.
  const chips = brief.getByTestId("cite");
  const numbers = await chips.allTextContents();
  const distinct = [...new Set(numbers)];
  expect(distinct).toEqual(distinct.map((_, i) => String(i + 1)));
  expect(distinct.length).toBeGreaterThanOrEqual(3);
  for (const n of distinct) {
    const chip = brief
      .getByTestId("cite")
      .filter({ hasText: new RegExp(`^${n}$`) })
      .first();
    const href = (await chip.getAttribute("href"))!;
    const clause = new URL(href, "http://x").searchParams.get("clause")!;
    expect(href).toMatch(/^\/documents\/[0-9a-f-]{36}\?clause=[0-9a-f-]{36}$/);
    await chip.click();
    await expect(page.getByTestId("viewer")).toBeVisible({ timeout: 30_000 });
    await expect(page).toHaveURL(new RegExp(`clause=${clause}`));
    await expect(page.locator(".pdfcol[data-state='ready']")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("[data-testid='hl-box']").first()).toBeVisible();
    await page.getByTestId("viewer").getByRole("button", { name: "Back" }).click();
    await expect(page.getByTestId("viewer")).toBeHidden();
    await expect(page.getByTestId("brief")).toBeVisible(); // the Assistant keeps the brief
  }

  // Send (Simulated) and Copy (real clipboard).
  await brief.getByRole("button", { name: "Send to Saad" }).click();
  await expect(page.getByText("Brief sent to Saad Al-Otaibi in Slack")).toBeVisible();
  await brief.getByRole("button", { name: "Copy" }).click();
  await expect(page.getByText("Brief copied")).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("Renewal brief: Hayat Facilities Services");
  expect(copied).toContain("Suggested ask");

  // Free chat is Simulated in this slice; a typed "Renewal brief for …" is routed to the brief.
  await asst.getByLabel("Ask about your contracts").fill("Which contracts have no liability cap?");
  await asst.getByLabel("Ask about your contracts").press("Enter");
  await expect(asst.getByTestId("answer-simulated").last()).toContainText(
    "Simulated in this slice",
  );
});

test("Ask routing: a typed “Renewal brief for Hayat Facilities” streams the brief", async ({
  request,
}) => {
  // Always the recording here, so a LIVE_AI run makes exactly one live call (the brief in Flow A).
  const res = await request.post("/api/ask", {
    data: { question: "Renewal brief for Hayat Facilities" },
    headers: { "x-mohla-ai-fixture": "brief-hayat-resolved" },
  });
  expect(res.status()).toBe(200);
  const events = (await res.text())
    .trim()
    .split("\n")
    .map(
      (l) =>
        JSON.parse(l) as {
          type: string;
          route?: string;
          vendor?: string;
          brief?: { sections: { heading: string }[] };
        },
    );
  expect(events[0]).toMatchObject({
    type: "route",
    route: "brief",
    vendor: "Hayat Facilities Services",
  });
  expect(events[1]!.brief!.sections.map((s) => s.heading)).toEqual([
    "Key dates",
    "What we pay",
    "Leverage",
    "Risks",
  ]);
  expect(events.map((e) => e.type)).toEqual(["route", "brief", "delta", "citations", "done"]);
  expect(events.at(-1)).toMatchObject({ type: "done", found: true, dropped: [] });
  const bad = await request.post("/api/ask", { data: { question: "" } });
  expect(bad.status()).toBe(400);
  const sim = await request.post("/api/ask", {
    data: { question: "Where can we terminate for convenience?" },
  });
  expect(await sim.text()).toContain('"simulated":true');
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
