import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const screenshots = process.env.CAPTURE_SCREENSHOTS_DIR ?? "docs/screenshots";
const capture = process.env.CAPTURE_SCREENSHOTS === "true";
async function screenshot(page: Page, name: string) {
  if (capture) {
    await mkdir(screenshots, { recursive: true });
    await page.mouse.move(2, 2);
    await page.screenshot({ path: screenshots + "/" + name + ".png", animations: "disabled" });
  }
}

test("registers, creates workspaces, connects a service, and rejects cross-workspace access", async ({
  page,
  request,
}) => {
  const email = "browser-" + randomUUID() + "@example.test";
  const password = "Browser fixture password 321!";
  await page.goto("/signup");
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  const brandPanel = await page.locator(".auth-aside").boundingBox();
  const signupForm = await page.locator(".auth-panel").boundingBox();
  expect(brandPanel && signupForm && brandPanel.x < signupForm.x).toBe(true);
  await screenshot(page, "signup-1440");
  await page.getByLabel("Full name").fill("Browser Operator");
  await page.getByLabel("Email").fill(email);
  const passwordInput = page.getByLabel("Password", { exact: true });
  await passwordInput.fill(password);
  await page.getByRole("button", { name: "Show password", exact: true }).click();
  await expect(passwordInput).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password", exact: true }).click();
  await expect(passwordInput).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Set up your workspace" })).toBeVisible();
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.getByLabel("Workspace name").fill("Operations Alpha");
  await page.getByRole("dialog").getByRole("button", { name: "Create workspace" }).click();
  await expect(page.getByRole("heading", { name: "Overview", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Applications", exact: true }).click();
  await page.getByRole("button", { name: "Register application", exact: true }).click();
  await page.getByLabel("Application name").fill("Browser Checkout");
  await page.getByRole("dialog").getByRole("button", { name: "Register application" }).click();
  await expect(page.getByRole("dialog", { name: "Copy ingestion key" })).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(page.getByRole("heading", { name: "Browser Checkout" })).toBeVisible();
  await page.getByRole("link", { name: "Browser Checkout", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Registered services" })).toBeVisible();
  await page.getByRole("link", { name: "View metrics" }).click();
  await expect(
    page.getByRole("combobox", { name: "Application filter" }).locator("option:checked"),
  ).toHaveText("Browser Checkout");
  await expect(page.getByText("No request observations in this window")).toBeVisible();
  await page.getByRole("link", { name: "Services", exact: true }).first().click();
  await page.getByRole("button", { name: "Register service" }).click();
  await page.getByLabel("Service name").fill("checkout-test");
  await page.getByRole("dialog").getByRole("button", { name: "Register service" }).click();
  await expect(
    page.getByRole("table").getByRole("button", { name: "checkout-test", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Register service", exact: true }).click();
  await page.getByLabel("Service name").fill("inventory-browser");
  await page.getByRole("dialog").getByRole("button", { name: "Register service" }).click();
  await expect(
    page.getByRole("table").getByRole("button", { name: "inventory-browser", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Edit checkout-test", exact: true }).click();
  await page
    .getByLabel("Declared dependencies", { exact: false })
    .selectOption({ label: "inventory-browser · Production" });
  await page.getByRole("button", { name: "Save service" }).click();
  await page
    .getByRole("navigation", { name: "Topology services" })
    .getByRole("button", { name: "checkout-test Production" })
    .click();
  await expect(
    page.locator(".topology-graph").getByRole("button", { name: /inventory-browser/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Switch workspace" }).click();
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.getByLabel("Workspace name").fill("Operations Beta");
  await page.getByRole("dialog").getByRole("button", { name: "Create workspace" }).click();
  await expect(page.getByRole("button", { name: "Switch workspace" })).toContainText(
    "Operations Beta",
  );
  await page.getByRole("link", { name: "Applications", exact: true }).click();
  await expect(page.getByText("No applications registered")).toBeVisible();
  await page.getByRole("button", { name: "Switch workspace" }).click();
  await page.getByRole("button", { name: "Operations Alpha", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Overview", exact: true })).toBeVisible();
  const login = await request.post("/api/v1/auth/login", { data: { email, password } });
  const { accessToken } = await login.json();
  const orgs = await request.get("/api/v1/orgs", {
    headers: { Authorization: "Bearer " + accessToken },
  });
  const memberships = (await orgs.json()) as { _id: string; name: string }[];
  const outsider = await request.post("/api/v1/auth/register", {
    data: { name: "Outside Browser", email: randomUUID() + "@example.test", password },
  });
  const outside = await outsider.json();
  const restricted = await request.get(
    "/api/v1/orgs/" +
      memberships.find((item) => item.name === "Operations Alpha")?._id +
      "/applications",
    { headers: { Authorization: "Bearer " + outside.accessToken } },
  );
  expect(restricted.status()).toBe(404);
});
test("runs a simulated incident from generated signal to reviewed evidence and resolution", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Incident response with evidence." }),
  ).toBeVisible();
  await screenshot(page, "landing-1440");
  await page.getByRole("button", { name: "Explore live demo" }).click();
  await expect(page.getByRole("heading", { name: "Overview", exact: true })).toBeVisible();
  await expect(page.locator(".chart-frame .recharts-area-curve")).toBeVisible();
  await expect(page.getByText("Live updates", { exact: true })).toBeVisible();
  await screenshot(page, "overview-1440");
  const primaryNav = page.getByRole("navigation", { name: "Main navigation" });
  await primaryNav.getByRole("link", { name: "Applications", exact: true }).click();
  await page.getByRole("link", { name: "Commerce Platform", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Registered services" })).toBeVisible();
  await expect(page.getByRole("link", { name: /inventory-db.*Healthy/ })).toBeVisible();
  await primaryNav.getByRole("link", { name: "Reliability", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Inventory request availability" })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Error budget used" })).toBeVisible();
  await primaryNav.getByRole("link", { name: "Deployments", exact: true }).click();
  await page.getByRole("button", { name: "Record deployment" }).click();
  const releaseForm = page.getByRole("dialog", { name: "Record deployment" });
  await releaseForm
    .getByRole("combobox", { name: "Service (optional)" })
    .selectOption({ label: "inventory-db · production" });
  await releaseForm.getByLabel("Version", { exact: true }).fill("simulated-inventory-release");
  await releaseForm.getByRole("button", { name: "Record deployment" }).click();
  await expect(
    page.getByRole("link", { name: "simulated-inventory-release", exact: true }),
  ).toBeVisible();
  await primaryNav.getByRole("link", { name: "Demo Lab", exact: true }).click();
  await page.getByRole("button", { name: "Trigger database timeout" }).click();
  await expect(page.getByText("Simulated telemetry queued")).toBeVisible();
  await expect(page.getByText(/Simulated observations stored/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Open detected incident" })).toBeVisible();
  await page.getByText("Guided incident walkthrough", { exact: true }).click();
  const walkthrough = page.locator("details.demo-walkthrough");
  await expect(walkthrough.getByRole("link", { name: "Open waterfall" })).toBeVisible();
  await expect(walkthrough.getByRole("link", { name: "Open topology" })).toBeVisible();
  await expect(walkthrough.locator('[aria-current="step"]')).toContainText("Investigate");
  await expect(walkthrough.getByRole("link", { name: "Open replay" })).toHaveCount(0);
  await screenshot(page, "demo-lab-1440");
  await primaryNav.getByRole("link", { name: "Deployments", exact: true }).click();
  await page.getByRole("link", { name: "simulated-inventory-release", exact: true }).click();
  await expect(page.getByText("Possible regression", { exact: true })).toBeVisible();
  await screenshot(page, "deployment-impact-1440");
  await page.getByRole("link", { name: "Open telemetry chart" }).click();
  await expect(
    page
      .getByRole("navigation", { name: "Deployment markers" })
      .getByRole("link", { name: "Deployment simulated-inventory-release" }),
  ).toBeVisible();
  await primaryNav.getByRole("link", { name: "Reliability", exact: true }).click();
  await expect
    .poll(async () =>
      Number(
        await page.getByRole("progressbar", { name: "Error budget used" }).getAttribute("value"),
      ),
    )
    .toBeGreaterThan(0);
  await primaryNav.getByRole("link", { name: "Traces", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Trace service" })
    .selectOption({ label: "inventory-db" });
  await page.getByRole("combobox", { name: "Trace status" }).selectOption("error");
  await page
    .getByRole("navigation", { name: "Recorded traces" })
    .getByRole("button")
    .first()
    .click();
  await expect(page.getByRole("region", { name: "Request waterfall" })).toContainText("Failed");
  const traceIncident = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Related incidents" }) })
    .getByRole("link", { name: "Database connectivity failure" });
  await traceIncident.click();
  await expect(page).toHaveURL(/\/incidents\/[a-f0-9-]+$/);
  await primaryNav.getByRole("link", { name: "Incidents", exact: true }).click();
  await page
    .getByRole("region", { name: "Incident records" })
    .getByRole("link", { name: "Database connectivity failure inventory-db" })
    .click();
  await page.getByRole("link", { name: "Potential blast radius" }).click();
  const impacted = page.getByRole("region", { name: "Potentially affected dependents" });
  await expect(impacted).toContainText("api-gateway");
  await expect(impacted).toContainText("checkout-api → inventory-db");
  await screenshot(page, "impact-1440");
  await page.goBack();
  await page.getByRole("button", { name: "Acknowledge" }).click();
  await expect(page.getByText("Incident acknowledged", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Run investigation", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Database connection pool timeout", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Deterministic evidence analysis", { exact: true })).toBeVisible();
  await expect(page.locator(".investigation-summary")).toContainText("Hypotheses");
  const evidenceIndex = page.locator(".evidence-index");
  await evidenceIndex.getByText("Browse evidence", { exact: true }).click();
  await evidenceIndex.getByRole("combobox", { name: "Evidence type" }).selectOption("log");
  const firstLog = evidenceIndex.getByRole("button").first();
  await expect(firstLog).toBeVisible();
  await firstLog.click();
  await expect(
    page.getByRole("dialog").getByRole("link", { name: "Open source record" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(firstLog).toBeFocused();
  await evidenceIndex.getByText("Browse evidence", { exact: true }).click();
  await screenshot(page, "investigation-1440");
  await expect(page.getByRole("heading", { name: "Recommended actions" })).toBeVisible();
  const runbook = page.getByRole("link", { name: /Database connection pool exhaustion/ });
  await expect(runbook).toBeVisible();
  await expect(runbook).toHaveAttribute("href", /\/knowledge\?record=.+&version=1/);
  const incidentUrl = page.url();
  await runbook.click();
  await expect(
    page.getByRole("heading", { name: "Database connection pool exhaustion" }),
  ).toBeVisible();
  await page.goto(incidentUrl);
  await page.getByRole("button", { name: "Investigation", exact: true }).click();
  await page.getByRole("button", { name: "Evidence", exact: true }).click();
  await expect(page.getByRole("link", { name: /Request sample near detection/ })).toBeVisible();
  await page.getByRole("heading", { name: "Evidence investigation" }).scrollIntoViewIfNeeded();
  await screenshot(page, "investigation-evidence-1440");
  await page.getByRole("button", { name: "Tool activity" }).click();
  await expect(page.getByText("get_trace_details", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Report", exact: true }).click();
  await page.getByRole("button", { name: "Approve report" }).click();
  await expect(page.getByText("Review recorded")).toBeVisible();
  await page.getByRole("button", { name: "Propose recovery" }).click();
  await page.getByRole("button", { name: "Validate proposal" }).click();
  await page.getByRole("button", { name: "Review recovery" }).click();
  await page
    .getByRole("dialog", { name: "Approve simulated recovery" })
    .getByRole("button", { name: "Approve and execute recovery" })
    .click();
  await expect(page.getByText("Healthy requests verified", { exact: true })).toBeVisible();
  await expect(page.getByText("Stored healthy requests", { exact: true })).toBeVisible();
  await screenshot(page, "remediation-1440");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Demo Lab", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Demo service" })
    .selectOption({ label: "inventory-db" });
  await page.getByRole("button", { name: "Send healthy samples" }).click();
  await expect(page.getByText("Simulated telemetry queued")).toBeVisible();
  await page.goto(incidentUrl);
  await page.getByRole("button", { name: "Activity", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Incident timeline" })).toBeVisible();
  await page.getByLabel("Add a comment").fill("Confirmed timeouts in the simulated environment.");
  await page.getByRole("button", { name: "Post comment" }).click();
  await expect(page.getByText("Confirmed timeouts in the simulated environment.")).toBeVisible();
  await page.getByRole("button", { name: "Resolve incident" }).click();
  await page
    .getByLabel("Resolution notes")
    .fill("Reviewed pool headroom and restored healthy demo traffic.");
  await page.getByRole("button", { name: "Confirm resolution" }).click();
  await expect(page.getByText("Incident resolved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Replay", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Incident replay" })).toBeVisible();
  const reconstructed = page.locator('dl[aria-label="Reconstructed incident state"]');
  await expect(reconstructed).toContainText("Resolved");
  const cursor = page.getByRole("slider", { name: "Replay position" });
  await cursor.press("Home");
  await expect(reconstructed).not.toContainText("Resolved");
  await cursor.press("End");
  await expect(reconstructed).toContainText("Resolved");
  await page.getByRole("button", { name: "Inspect event" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(
    page.getByLabel("Recorded event").locator("option", { hasText: "Recovery succeeded" }),
  ).toHaveCount(1);
  await expect(
    page.getByLabel("Recorded event").locator("option", { hasText: "Investigation completed" }),
  ).toHaveCount(1);
  await screenshot(page, "replay-1440");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await expect(reconstructed).toContainText("Resolved");
  await cursor.scrollIntoViewIfNeeded();
  await expect(cursor).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await screenshot(page, "replay-light-390");
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await primaryNav.getByRole("link", { name: "Demo Lab", exact: true }).click();
  await page.getByText("Guided incident walkthrough", { exact: true }).click();
  await expect(walkthrough).toContainText("32 healthy requests verified");
  await expect(walkthrough).toContainText("Resolution recorded");
  await screenshot(page, "guided-demo-1440");
  await walkthrough.getByRole("link", { name: "Open replay" }).click();
  await expect(page.getByRole("slider", { name: "Replay position" })).toBeVisible();
  await page.getByRole("link", { name: "Analytics", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Resolution history" })).toBeVisible();
  await expect(
    page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Resolution history" }) })
      .getByRole("link", { name: "Database connectivity failure inventory-db" }),
  ).toBeVisible();
  await expect(
    page.locator(".stat-card").filter({ hasText: "Mean time to resolve" }),
  ).toContainText(/\d\.\d s/);
  await screenshot(page, "analytics-1440");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("link", { name: "Audit Logs" }).click();
  await expect(page.getByText("Investigation approve", { exact: true })).toBeVisible();
  await expect(page.getByText("Remediation succeeded", { exact: true })).toBeVisible();
  await expect(page.getByText(/acknowledged → resolved/)).toBeVisible();
  await screenshot(page, "audit-1440");
  await nav.getByRole("link", { name: "Overview" }).click();
  await expect(page.getByRole("list", { name: "Active incidents by severity" })).toBeVisible();
  const recent = page.getByRole("link", {
    name: /Database connectivity failure inventory-db Completed/,
  });
  await expect(recent).toBeVisible();
  await recent.click();
  await expect(page.getByRole("heading", { name: "Evidence investigation" })).toBeVisible();
  await nav.getByRole("link", { name: "AI Investigations", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Investigation evaluation", exact: true }),
  ).toBeVisible();
  const operations = page.getByRole("region", { name: "Investigation evaluation results" });
  await expect(
    operations.getByRole("columnheader", { name: "Mean queue wait / duration" }),
  ).toBeVisible();
  const deterministic = operations.getByRole("row").filter({ hasText: "deterministic" });
  await expect(deterministic.getByRole("cell").nth(6)).toHaveText(/^\d+ ms \/ \d+ ms$/);
  await expect(deterministic.getByRole("cell").last()).toHaveText("— / —");
  await operations.scrollIntoViewIfNeeded();
  await screenshot(page, "ai-operations-1440");
  const benchmarks = page.getByRole("region", { name: "Synthetic evaluation benchmarks" });
  const servicePartition = benchmarks
    .getByRole("row")
    .filter({ hasText: "Fresh synthetic service-partition holdout" });
  await expect(servicePartition).toContainText("10/10 complete multi-fault");
  await expect(servicePartition).toContainText("25/25 mechanisms");
  await expect(servicePartition).toContainText("0 incorrect");
  const heldOut = benchmarks.getByRole("row").filter({ hasText: "release sample (8 cases)" });
  await expect(heldOut).toContainText("qwen2.5-coder:7b");
  await expect(heldOut).toContainText("8/8 attempts");
  await expect(heldOut.getByRole("cell").nth(3)).toHaveText("7/8");
  if (capture) {
    await servicePartition.evaluate((row) => row.scrollIntoView({ block: "center" }));
  }
  await screenshot(page, "ai-evaluation-1440");
});
test("opens scoped service search and inspects an unhealthy service's logs by keyboard", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.getByRole("button", { name: "Explore live demo" }).click();
  await expect(page.getByRole("region", { name: "Operational status" })).toContainText(
    "2 impaired",
  );
  await page.keyboard.press("Control+k");
  const palette = page.getByRole("dialog", { name: "Search workspace" });
  const input = palette.getByRole("textbox");
  await page.route("**/search?*", (route) => route.abort(), { times: 1 });
  await input.fill("payments-service");
  await palette.getByRole("button", { name: "Retry search" }).click();
  await expect(
    palette.getByRole("link", { name: "payments-service Service · Production" }),
  ).toBeVisible();
  await screenshot(page, "command-palette-1440");
  await input.press("Enter");
  const service = page.getByRole("dialog", { name: "payments-service", exact: true });
  await expect(service).toBeVisible();
  await service.getByRole("link", { name: "View logs" }).click();
  await expect(page.getByRole("heading", { name: "Logs Explorer" })).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Log service" }).locator("option:checked"),
  ).toHaveText("payments-service");
  const record = page.getByRole("button", { name: "Inspect log details" }).first();
  await record.click();
  await expect(page.getByRole("dialog", { name: "Observation details" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy observation" })).toBeVisible();
  await screenshot(page, "log-inspector-1440");
  await page.keyboard.press("Escape");
  await expect(record).toBeFocused();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Overview", exact: true })
    .click();
  await page
    .locator(".service-health-row")
    .filter({ hasText: "payments-service" })
    .getByRole("link", { name: "Logs", exact: true })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Log service" }).locator("option:checked"),
  ).toHaveText("payments-service");
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(errors).toEqual([]);
});
test("opens a measured reliability budget and configures a latency objective", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore live demo" }).click();
  await expect(page.locator(".chart-frame .recharts-area-curve")).toBeVisible();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Reliability" })
    .click();
  await expect(page.getByRole("heading", { name: "Inventory request availability" })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Error budget used" })).toBeVisible();
  await screenshot(page, "reliability-1440");
  await page.getByRole("button", { name: "Create objective" }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("combobox", { name: "Service", exact: true })
    .selectOption({ label: "inventory-db · production" });
  await dialog.getByLabel("Objective name").fill("Simulated latency target");
  await dialog.getByRole("combobox", { name: "Indicator" }).selectOption("latency");
  await dialog.getByLabel("Latency threshold (ms)").fill("250");
  await dialog.getByRole("button", { name: "Create objective" }).click();
  await expect(page.getByRole("heading", { name: "Simulated latency target" })).toBeVisible();
  await expect(page.getByText("Insufficient data", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit objective" }).click();
  await page.getByRole("dialog").getByLabel("Target (%)").fill("99.9");
  await page.getByRole("button", { name: "Save revision" }).click();
  await expect(page.getByText("inventory-db · 24h rolling · Revision 2")).toBeVisible();
  await page.goto("/settings?tab=rules");
  await page.getByRole("button", { name: "Latency", exact: true }).click();
  const rule = page.getByRole("dialog", { name: "Latency" });
  await rule.getByLabel("Detection method").selectOption("adaptive");
  await rule.getByLabel("Sensitivity").fill("4");
  await rule.getByRole("button", { name: "Save rule" }).click();
  await expect(page.getByRole("cell", { name: "Adaptive · 4", exact: true })).toBeVisible();
  await screenshot(page, "adaptive-rule-1440");
});
test("filters recorded spans and opens the scoped waterfall and its inspector", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore live demo" }).click();
  await expect(page.locator(".chart-frame .recharts-area-curve")).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("link", { name: "Traces", exact: true }).click();
  await page.getByRole("combobox", { name: "Trace status" }).selectOption("error");
  const recent = page.getByRole("navigation", { name: "Recorded traces" }).getByRole("button");
  await expect(recent.first()).toBeVisible();
  await recent.first().click();
  const waterfall = page.getByRole("region", { name: "Request waterfall" });
  await expect(waterfall).toContainText("Failed");
  await screenshot(page, "trace-1440");
  await waterfall.getByRole("button", { name: "GET /demo/", exact: false }).click();
  const panel = page.getByRole("dialog");
  await expect(panel).toContainText("Span ID");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await page.getByRole("link", { name: "Correlated logs", exact: true }).click();
  await expect(page).toHaveURL(/\/logs\?traceId=[a-f0-9]{32}/);
});
test("checks dashboard charts, theme, navigation and overflow at five viewport sizes", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore live demo" }).click();
  await expect(page.locator(".chart-frame .recharts-area-curve")).toBeVisible();
  const viewports = [
    { width: 1920, height: 1080 },
    { width: 1440, height: 900 },
    { width: 1280, height: 800 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
  ];
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await expect(page.locator(".chart-frame .recharts-area-curve")).toBeVisible();
    const fits = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(fits, "Dashboard width at " + viewport.width).toBe(true);
    await screenshot(page, "overview-" + viewport.width);
  }
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  await page.getByRole("link", { name: "Logs Explorer", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Logs Explorer" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeHidden();
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  const pages = [
    "Overview",
    "Applications",
    "Services",
    "Observability",
    "Reliability",
    "Traces",
    "Incidents",
    "AI Investigations",
    "AI Assistant",
    "Knowledge Base",
    "Deployments",
    "Analytics",
    "Notifications",
    "Team",
    "Audit Logs",
    "Settings",
    "Demo Lab",
  ];
  for (const title of pages) {
    await page.getByRole("button", { name: "Open navigation" }).click();
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: title, exact: true })
      .click();
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      "Page width for " + title,
    ).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Overview", exact: true })
    .click();
  await expect(page.locator(".chart-frame .recharts-area-curve")).toBeVisible();
  await screenshot(page, "overview-light-1440");
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog", { name: "Search workspace" })).toBeVisible();
  await page
    .getByRole("textbox", { name: "Search pages, applications, and incidents" })
    .fill("knowledge");
  await page
    .getByRole("navigation", { name: "Search results" })
    .getByRole("link", { name: "Knowledge Base" })
    .click();
  await expect(page.getByRole("heading", { name: "Knowledge Base" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Search workspace" })).toBeHidden();

  for (const viewport of viewports.filter(({ width }) => width > 390)) {
    await page.setViewportSize(viewport);
    for (const title of [...pages, "Logs Explorer"]) {
      const navigation = page.getByRole("navigation", { name: "Main navigation" });
      const mobileMenu = page.getByRole("button", { name: "Open navigation" });
      if (await mobileMenu.isVisible()) {
        await expect(mobileMenu).toHaveAttribute("aria-expanded", "false");
        await mobileMenu.click();
      }
      await navigation.getByRole("link", { name: title, exact: true }).click();
      await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        title + " at " + viewport.width,
      ).toBe(true);
    }
  }
});

test("public entry routes, password reset feedback, workspace menus, and not-found navigation", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Sign in to SentraOps" })).toBeVisible();
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await page.getByLabel("Email").fill("operator@example.test");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("alert")).toContainText(/unavailable|could not/i);
  await page.goto("/reset-password");
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  await page.getByRole("link", { name: "Back to sign in" }).click();
  await page.getByRole("link", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await page.getByRole("link", { name: "SentraOps home" }).click();
  await page.getByRole("button", { name: "Explore live demo" }).click();
  await expect(page.getByRole("heading", { name: "Overview", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
  await page.getByRole("button", { name: "Expand sidebar" }).click();
  await page.getByRole("button", { name: "Refresh dashboard" }).click();
  for (const metric of ["Error rate", "Latency", "Availability", "Requests"]) {
    const control = page.getByRole("button", { name: metric, exact: true });
    await control.click();
    await expect(control).toHaveAttribute("aria-pressed", "true");
  }
  await page.getByRole("combobox", { name: "Time range" }).selectOption({ label: "Last hour" });
  await page
    .getByRole("combobox", { name: "Application filter" })
    .selectOption({ label: "Commerce Platform" });
  await page
    .getByRole("combobox", { name: "Service filter" })
    .selectOption({ label: "inventory-db" });
  await expect(page).toHaveURL(/appId=.+&serviceId=/);
  await page.goto("/no-such-page");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Return to overview" }).click();
  await expect(page.getByRole("heading", { name: "Overview", exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("indexes a runbook and renders a streamed, cited assistant response", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore live demo" }).click();
  await expect(page.locator(".chart-frame .recharts-area-curve")).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("link", { name: "Knowledge Base" }).click();
  await page.getByRole("button", { name: "Add document" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Checkout receipt verification");
  await page
    .getByLabel("Document text")
    .fill("Use the receipt reconciliation query to inspect stale receipts.");
  await page.getByRole("button", { name: "Save and index" }).click();
  await expect(page.getByRole("heading", { name: "Checkout receipt verification" })).toBeVisible();
  await expect(page.getByText("Ready", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "All documents" }).click();
  await page.getByRole("textbox", { name: "Search knowledge base" }).fill("reconciliation query");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText("Retrieval mode · Lexical")).toBeVisible();
  await expect(page.getByRole("button", { name: /Checkout receipt verification/ })).toBeVisible();
  await nav.getByRole("link", { name: "AI Assistant" }).click();
  await page.getByRole("button", { name: "Which service has the highest error rate?" }).click();
  await expect(page.getByText("Deterministic evidence analysis", { exact: true })).toBeVisible();
  await expect(page.locator(".source-card").first()).toBeVisible();
  await page.getByRole("button", { name: "New conversation", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Ask about your workspace" })).toBeVisible();
  await page
    .getByRole("combobox", { name: "Conversation history" })
    .selectOption({ label: "Which service has the highest error rate?" });
  await expect(page.locator(".source-card").first()).toBeVisible();
});
