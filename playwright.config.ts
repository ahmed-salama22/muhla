import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
// E2E_BASE_URL runs the specs against a deployed app (e.g. the live upload check on Vercel); no dev server.
const REMOTE = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  // One worker: the Reset demo data test re-seeds the shared database, which would change ids under other tests.
  workers: 1,
  retries: 0,
  reporter: "list",
  use: { baseURL: REMOTE ?? `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: REMOTE
    ? undefined
    : {
        command: `npm run dev -- --port ${PORT}`,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: true,
        timeout: 120_000,
      },
});
