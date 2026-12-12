# Demo guide

## Live demo

Open the workspace UI and choose **Explore live demo**. Signed-in users can also create a private demo workspace from **Demo Lab** and switch between it and their regular workspaces. Each demo receives its own simulated commerce application, seven services, runbooks, deployments, and observation history.

In **Demo Lab**, use **Trigger database timeout** to start the recruiter walkthrough, then expand **Guided incident walkthrough**. The highlighted step is the first one still waiting on a workspace record. Follow its links through the waterfall, topology, investigation and recovery. Reopen the guide after working elsewhere to continue the same fault. **Open replay** becomes available after resolution is recorded.

In the incident's **Investigation** tab, the summary shows the provider, configuration, execution time, source count and verification method. The report groups diagnostic hypotheses with their supporting and contradictory evidence. Open **Browse evidence** and filter by record type. Live reports with exact excerpts let you inspect the highlighted passage and open its source record.

For the full handover workflow, create an account, create a workspace, and register a regular application and service first. Connect the optional standalone sample to that service to confirm SDK ingestion. Then open the separate simulated workspace from **Demo Lab** and run the incident workflow below.

1. On **Overview**, confirm that requests appear and live updates are active. In **Applications**, open **Commerce Platform** and check the registered inventory service. In **Reliability**, open **Inventory request availability** to establish the starting budget.
2. In **Deployments**, record a deployment for `inventory-db · production` and call it `simulated-inventory-release`.
3. In **Demo Lab**, select **Trigger database timeout** and wait until the simulated observations are stored. Reopen the deployment to inspect its comparison and open the telemetry chart.
4. Reopen the inventory objective and inspect the observed requests, budget and burn windows. In **Traces**, select `inventory-db` and **Failed**. Open a recorded trace, inspect the span and correlated logs, and follow the related incident.
5. In **Incidents**, open **Database connectivity failure** for `inventory-db`. Open **Potential blast radius** to see direct and transitively dependent services. Return to the incident, acknowledge it and run an investigation.
6. Inspect **Tool activity**, open the cited observation and review the report. In **Demo remediation**, propose the fixed action, validate it, then approve it as the demo owner. Wait for **Healthy requests verified**.
7. Add a resolution note and resolve the incident. Open **Replay** and move between the failure, deployment, investigation, approval, recovery and resolution. Use **Inspect event** to open recorded details and sources.
8. Inspect the postmortem, Analytics resolution history and **Audit Logs**. The successful action audit records the same recovery visible in Replay. Open **AI Investigations** to compare the separate stored operational measurements and synthetic benchmarks.

The recovery action verifies 32 newly stored healthy requests. The rolling detector can remain degraded while earlier failures are still in its window. Wait for that window to clear before resolving if you want Replay to include **Signal recovered**. The standard database window is 120 seconds and scheduled re-evaluation runs every 30 seconds. Deterministic evidence analysis is labelled in the report and works without provider credentials.

To explore adaptive latency separately, choose **Settings → Monitoring rules → Latency** and select **Adaptive latency baseline**. A scoped service needs at least six complete, sufficiently sampled historical windows before it can produce an adaptive finding. A brand-new demo starts with limited history. Use the saved settings and baseline explanation to verify the feature, or run the controlled worker integration with recorded history. Open **AI Investigations** for provider and mode labels, complete and partial multi-fault counts, and the distinction between reviewed and fresh synthetic cases. [Reliability](RELIABILITY.md) · [Evaluation](AI_EVALUATION_RESULTS.md)

## Connect the standalone sample

Register an application, retain its one-time ingestion key, and register a service. Use its ID and key for the sample process.

```powershell
$env:SAMPLE_SERVICE_ID = '<service UUID>'
$env:SAMPLE_API_KEY = '<scoped ingestion key>'
node --import ./dist/apps/api/src/tracing.js dist/demo/sample-application/server.js
```

Send a request to `http://127.0.0.1:4100/demo/checkout-api`. With a second registered service assigned to `SAMPLE_DEPENDENCY_SERVICE_ID`, checkout calls inventory over loopback HTTP, propagates trace context and records both spans. The Compose sample profile accepts the same environment variables. [Trace walkthrough](TRACING.md) · [SDK](../packages/telemetry-sdk/index.ts)

The managed Windows launcher can start the sample alongside the platform. Set both credentials before running `scripts/start.ps1 -Sample`. Use `SAMPLE_PORT` to choose another port when running a separate sample process.
