import { chromium } from "playwright";

const axeScript = process.env.AXE_SCRIPT;
if (!axeScript) throw new Error("Set AXE_SCRIPT to the installed axe-core/axe.min.js file.");
const origin = new URL(process.env.TEST_WEB_URL ?? "http://127.0.0.1:5173");
if (!["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname))
  throw new Error("Accessibility checks require a local fixture.");

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const checks = {};
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  async function audit(label) {
    if (!(await page.evaluate(() => Boolean(window.axe))))
      await page.addScriptTag({ path: axeScript });
    checks[label] = await page.evaluate(async () => {
      const result = await window.axe.run({
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
      });
      return result.violations.map(({ id, nodes }) => ({
        id,
        elements: nodes.map(({ target }) => target),
      }));
    });
  }
  await page.goto(origin.href);
  await page.getByRole("heading", { level: 1 }).waitFor();
  await audit("Desktop landing");
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("navigation", { name: "Footer" })
    .getByRole("link", { name: "GitHub" })
    .waitFor();
  const landingFits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await audit("390px landing");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(new URL("/signup", origin).href);
  await page.getByRole("heading", { name: "Create your account" }).waitFor();
  await audit("Desktop signup");
  await page.goto(new URL("/", origin).href);
  await page.getByRole("button", { name: "Explore live demo" }).click();
  await page.locator(".recharts-area-curve").waitFor();
  await audit("Dark overview");
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await audit("Light overview");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("link", { name: "Services", exact: true }).click();
  await page.getByRole("heading", { name: "Service topology" }).waitFor();
  await audit("Light service topology");
  await nav.getByRole("link", { name: "Logs Explorer", exact: true }).click();
  await page.getByRole("button", { name: "Inspect log details" }).first().click();
  await page.getByRole("dialog", { name: "Observation details" }).waitFor();
  await audit("Light log inspector");
  await page.keyboard.press("Escape");
  await nav.getByRole("link", { name: "Overview", exact: true }).click();
  await nav.getByRole("link", { name: "Reliability", exact: true }).click();
  await page.getByRole("heading", { name: "Inventory request availability" }).waitFor();
  await audit("Light reliability objective");
  await nav.getByRole("link", { name: "Traces", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Recorded traces" })
    .getByRole("button")
    .first()
    .click();
  await page.getByRole("region", { name: "Request waterfall" }).waitFor();
  await audit("Light trace waterfall");
  await nav.getByRole("link", { name: "Demo Lab", exact: true }).click();
  await page.getByRole("button", { name: "Trigger database timeout" }).click();
  await page.getByText("Guided incident walkthrough", { exact: true }).click();
  await page.getByRole("link", { name: "Open waterfall", exact: true }).waitFor();
  await audit("Light guided incident walkthrough");
  await page.getByRole("link", { name: "Open detected incident" }).click();
  await page.getByRole("button", { name: "Replay", exact: true }).click();
  await page.getByRole("slider", { name: "Replay position" }).waitFor();
  await audit("Light incident replay");
  await page.getByRole("button", { name: "Inspect event" }).click();
  await page.getByRole("dialog").waitFor();
  await audit("Light replay inspector");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Run investigation", exact: true }).click();
  await page.getByText("Deterministic evidence analysis", { exact: true }).waitFor();
  await audit("Light investigation report");
  const evidence = page.locator(".evidence-index");
  await evidence.getByText("Browse evidence", { exact: true }).click();
  await evidence.getByRole("button").first().click();
  await page.getByRole("dialog").getByRole("link", { name: "Open source record" }).waitFor();
  await audit("Light investigation evidence inspector");
  await page.keyboard.press("Escape");
  await nav.getByRole("link", { name: "AI Investigations", exact: true }).click();
  await page.getByRole("region", { name: "Investigation evaluation results" }).waitFor();
  await audit("Light investigation evaluation");
  await nav.getByRole("link", { name: "Overview", exact: true }).click();
  await page.setViewportSize({ width: 320, height: 720 });
  await page.getByRole("heading", { name: "Overview", exact: true }).waitFor();
  const mobileFits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("link", { name: "Overview", exact: true }).waitFor();
  await audit("320px mobile navigation");
  console.log(JSON.stringify({ checks, landingFits, mobileFits, pageErrors }, null, 2));
  if (
    !landingFits ||
    !mobileFits ||
    pageErrors.length ||
    Object.values(checks).some((items) => items.length)
  )
    process.exitCode = 1;
} finally {
  await browser.close();
}
