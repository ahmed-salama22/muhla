import { expect, test } from "@playwright/test";

test("home page is served", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Mohla" })).toBeVisible();
});
