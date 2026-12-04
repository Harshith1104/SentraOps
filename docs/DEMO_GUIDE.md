# Demo guide

## Live demo

Open the workspace UI and choose **Explore live demo**. Signed-in users can also create a private demo workspace from **Demo Lab** and switch between it and their regular workspaces. Each demo receives its own simulated commerce application, seven services, runbooks, deployments, and observation history.

For the full handover workflow, create an account, create a workspace, and register a regular application and service first. Connect the optional standalone sample to that service to confirm SDK ingestion. Then open the separate simulated workspace from **Demo Lab** and run the incident workflow below.

1. On **Overview**, confirm that requests appear and the live-update indicator is active. Use the time, environment, application and service filters to inspect the telemetry.
2. In **Demo Lab**, select **Trigger database timeout**. The scenario sends synthetic request, log, trace and resource events through the same validated queue as other telemetry.
3. In **Incidents**, open **Database connectivity failure** for `inventory-db`. Acknowledge it and run an investigation.
4. Inspect **Tool activity**, then review the hypothesis and open its source links. Check the runbook and decide whether to approve the report.
5. Return to **Demo Lab**, select `inventory-db`, and choose **Send healthy samples**. The rolling detector records recovery after the threshold clears. Add a resolution note and resolve the incident.
6. Inspect the postmortem, Analytics resolution history, and **Audit Logs**.

A demo scenario sends a finite burst. The scheduler generates healthy background requests for demo workspaces during their first hour. For database errors, wait for the observation window to clear if you want to see the **Signal recovered** event before resolving. The standard database window is 120 seconds and scheduled re-evaluation runs every 30 seconds. Deterministic evidence analysis is labelled in the report and works without provider credentials.

## Connect the standalone sample

Register an application, retain its one-time ingestion key, and register a service. Use its ID and key for the sample process.

```powershell
$env:SAMPLE_SERVICE_ID = '<service UUID>'
$env:SAMPLE_API_KEY = '<scoped ingestion key>'
node --import ./dist/apps/api/src/tracing.js dist/demo/sample-application/server.js
```

Send a request to `http://127.0.0.1:4100/demo/checkout-api`. The SDK records its measured elapsed time and an active OpenTelemetry trace ID when tracing is configured. A standalone sample profile is available in Compose using the same environment variables. See [the SDK](../packages/telemetry-sdk/index.ts) for batching, retry policy, and `record`/`flush` usage.

The managed Windows launcher can start the sample alongside the platform. Set both credentials before running `scripts/start.ps1 -Sample`. Use `SAMPLE_PORT` to choose another port when running a separate sample process.
