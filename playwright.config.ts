import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.TEST_WEB_URL ?? "http://127.0.0.1:5173";
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 65000,
  expect: { timeout: 15000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
    baseURL,
    trace: "retain-on-failure",
  },
  webServer:
    process.env.E2E_START_SERVICES === "true"
      ? {
          command: "node scripts/dev.mjs",
          url: baseURL + "/api/v1/demo/availability",
          timeout: 60000,
          reuseExistingServer: false,
        }
      : undefined,
});
