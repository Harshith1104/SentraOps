import { chromium } from "playwright";

const origin = new URL(process.env.TEST_WEB_URL ?? "http://127.0.0.1:5173");
if (!["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname))
  throw new Error("Browser performance checks require the local verification stack.");

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await page.addInitScript(() => {
    window.perfSample = { lcp: 0, cls: 0 };
    new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) window.perfSample.lcp = entry.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries())
        if (!entry.hadRecentInput) window.perfSample.cls += entry.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  async function capture(route, ready) {
    await page.goto(new URL(route, origin).href);
    await ready();
    await page.waitForLoadState("networkidle");
    return page.evaluate(() => {
      const resources = performance.getEntriesByType("resource");
      const scripts = resources.filter((entry) => new URL(entry.name).pathname.endsWith(".js"));
      return {
        lcpMs: Math.round(window.perfSample.lcp),
        cls: Number(window.perfSample.cls.toFixed(3)),
        jsTransferredBytes: scripts.reduce((sum, entry) => sum + entry.encodedBodySize, 0),
        jsRequests: scripts.length,
        dashboardReads: resources.filter((entry) =>
          new URL(entry.name).pathname.endsWith("/dashboard"),
        ).length,
      };
    });
  }
  const landing = await capture("/", () => page.getByRole("heading", { level: 1 }).waitFor());
  await page.getByRole("button", { name: "Explore live demo" }).click();
  await page.getByRole("heading", { name: "Overview", exact: true }).waitFor();
  const overview = await capture("/overview", () => page.locator(".recharts-area-curve").waitFor());
  const logs = await capture("/logs", () =>
    page.getByRole("heading", { name: "Logs Explorer" }).waitFor(),
  );
  console.log(
    JSON.stringify({ viewport: "1440x900", cache: "disabled", landing, overview, logs }, null, 2),
  );
} finally {
  await browser.close();
}
