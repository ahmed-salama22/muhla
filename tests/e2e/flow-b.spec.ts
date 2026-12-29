import { expect, test, type APIRequestContext } from "@playwright/test";

// Flow B (01 §2) — Procurement: deadlines and reminders.
// Renewals → the 90-day summary names Hayat as most urgent → Timeline shows the decision window bar ending
// at the opt-out diamond → click → event drawer with dates, money, people, reminders → "Reminder rules" →
// add "60 days before opt-out deadline → contract owner → Slack" (saved; sending Simulated).
// Uses the seeded database; the rule it adds is deleted again afterwards.
test.use({ viewport: { width: 1440, height: 900 } });

interface Rule {
  id: string;
  daysBefore: number;
  eventKind: string;
  notify: string;
  channel: string;
  planned: number;
}

async function rules(request: APIRequestContext): Promise<Rule[]> {
  const res = await request.get("/api/reminder-rules");
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { items: Rule[] }).items;
}
const isFlowRule = (r: Rule) =>
  r.daysBefore === 60 &&
  r.eventKind === "opt-out deadline" &&
  r.notify === "Contract owner" &&
  r.channel === "Slack";

async function cleanup(request: APIRequestContext) {
  for (const r of (await rules(request)).filter(isFlowRule))
    await request.delete(`/api/reminder-rules/${r.id}`);
}
test.beforeAll(async ({ request }) => cleanup(request));
test.afterAll(async ({ request }) => cleanup(request));

test("Flow B: Hayat is most urgent, the timeline, the event drawer, a new reminder rule", async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await page.goto("/renewals");

  // The 90-day summary, a template filled by code: Hayat is most urgent.
  const summary = page.getByTestId("summary");
  await expect(summary).toContainText(
    "2 contracts worth SAR 4.2M a year reach their opt-out deadline, 2 protections expire and 1 break option opens.",
    { timeout: 30_000 },
  );
  await expect(summary).toContainText("Most urgent: Hayat Facilities Services, 11 days left");
  await expect(page.getByTestId("summary-chip").first()).toHaveText(
    "Hayat Facilities Services · 31 Dec 2026",
  );

  // Calendar (default 2027) shows the prototype's dates; December 2026 holds Hayat's opt-out.
  await expect(page.getByTestId("calendar")).toBeVisible();
  await page.getByLabel("Year").selectOption("2026");
  const dec = page.getByTestId("month").filter({ hasText: "December" });
  await expect(dec).toHaveClass(/now/);
  await expect(dec.getByTestId("cal-event")).toHaveText([
    /31Hayat Facilities ServicesOpt-out deadline \(calculated\)/,
  ]);

  // Timeline: Hayat's decision window bar ends at its opt-out diamond.
  await page.getByRole("button", { name: "Timeline" }).click();
  const row = page.getByTestId("tl-row").filter({ hasText: "Hayat Facilities Services" });
  await expect(row).toBeVisible();
  const cell = row.locator("xpath=following-sibling::div[1]");
  const bar = cell.getByTestId("bar-window");
  const diamond = cell.getByTestId("mk-optout");
  await expect(bar).toHaveText("Decision window");
  await expect(diamond).toHaveAttribute("title", "Opt-out deadline (calculated) · 31 Dec 2026");
  // One today line across the timeline, labelled with the demo date.
  await expect(page.getByTestId("tl-today")).toHaveCount(1);
  await expect(page.getByTestId("tl-today")).toContainText("Today · 20 Dec");
  const b = (await bar.boundingBox())!;
  const d = (await diamond.boundingBox())!;
  expect(Math.abs(b.x + b.width - (d.x + d.width / 2))).toBeLessThan(6);

  // Click → event drawer: dates, money, people, reminders.
  await bar.click();
  const drawer = page.getByTestId("event-drawer");
  await expect(drawer).toBeVisible();
  await expect(page.locator(".drawer .dh h2")).toHaveText("Hayat Facilities Services");
  await expect(drawer.getByTestId("drawer-optout")).toContainText("31 Dec 2026 · 11 days left");
  await expect(drawer.getByTestId("drawer-optout")).toContainText(
    "Calculated: End 31 Mar 2027 − 90 days notice (Arabic 90 vs English 60",
  );
  await expect(drawer).toContainText("English says 60");
  await expect(drawer).toContainText("SAR 2.4M a year");
  await expect(drawer).toContainText("7%, no cap");
  await expect(drawer).toContainText("Saad Al-Otaibi, Head of Facilities");
  await expect(drawer).toContainText("Majed Hassan");
  const reminders = drawer.getByTestId("drawer-reminders");
  await expect(reminders.locator("li")).toHaveText([
    "90 days before the opt-out deadline → Contract owner, by Slack",
    "30 days before the opt-out deadline → Contract owner and Procurement, by Email",
  ]);
  // The citation chip opens the clause in the viewer.
  await expect(drawer.locator("a.cite").first()).toHaveAttribute(
    "href",
    /^\/documents\/[0-9a-f-]+\?clause=[0-9a-f-]+$/,
  );

  // Reminder rules → add "60 days before opt-out deadline → Contract owner → Slack".
  await reminders.getByRole("button", { name: "Edit reminder rules" }).click();
  const modal = page.getByTestId("rules-modal");
  await expect(modal.getByTestId("rule-row")).toHaveCount(3);
  await modal.getByLabel("Days").fill("60");
  await modal.getByLabel("Before").selectOption("opt-out deadline");
  await modal.getByLabel("Applies to").selectOption("All contracts");
  await modal.getByLabel("Notify").selectOption("Contract owner");
  await modal.getByLabel("Channel").selectOption("Slack");
  await page.getByRole("button", { name: "Add rule" }).click();
  await expect(page.getByText("Rule applied to every matching contract")).toBeVisible();
  await expect(modal.getByTestId("rule-row")).toHaveCount(4);
  await expect(modal.getByTestId("rule-row").last()).toContainText(
    "60 days before opt-out deadline",
  );
  await expect(modal).toContainText("Sending is simulated");

  // Saved: the API has it, with simulated reminders planned for every opt-out deadline.
  const saved = (await rules(request)).find(isFlowRule);
  expect(saved).toBeTruthy();
  expect(saved!.planned).toBeGreaterThanOrEqual(6);

  // The drawer now lists the rule.
  await page.keyboard.press("Escape");
  await expect(page.getByText("Hayat Facilities Services").first()).toBeVisible();
  await page.getByTestId("summary-chip").first().click();
  await expect(page.getByTestId("drawer-reminders").locator("li")).toContainText([
    "60 days before the opt-out deadline → Contract owner, by Slack",
  ]);

  // T12: the drawer's "Renewal brief" opens the brief in the Assistant (recorded Suggested ask: no API call).
  await page.setExtraHTTPHeaders({ "x-mohla-ai-fixture": "brief-hayat" });
  await page.locator(".drawer .df").getByRole("button", { name: "Renewal brief" }).click();
  await expect(page.getByTestId("event-drawer")).toBeHidden();
  await expect(page.getByTestId("brief").locator("h4").first()).toHaveText(
    "Renewal brief: Hayat Facilities Services",
  );
  await expect(page.getByTestId("brief")).toContainText("Arabic prevails");
  await expect(page.getByTestId("suggested-ask").getByTestId("cite").first()).toBeVisible();
  // "Ask a follow-up" asks the prototype's portfolio question: Simulated in this slice.
  await page.getByRole("button", { name: "Ask a follow-up" }).click();
  await expect(page.getByTestId("answer-simulated")).toContainText("Simulated in this slice");
});
