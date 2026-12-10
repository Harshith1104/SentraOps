import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.TEST_WEB_URL ?? "http://127.0.0.1:5173";
const desktop = {
  chromium: devices["Desktop Chrome"],
  firefox: devices["Desktop Firefox"],
  webkit: devices["Desktop Safari"],
};
const browser = process.env.TEST_BROWSER;
const alternate = browser === "firefox" || browser === "webkit" ? browser : undefined;
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 65000,
  expect: { timeout: 15000 },
  outputDir: alternate ? ".runtime/playwright-" + alternate : "test-results",
  reporter: [
    ["list"],
    [
      "html",
      {
        open: "never",
        outputFolder: alternate ? ".runtime/report-" + alternate : "playwright-report",
      },
    ],
  ],
  use: {
    ...desktop[alternate ?? "chromium"],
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
