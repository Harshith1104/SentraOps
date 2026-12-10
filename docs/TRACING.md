# Sentra Trace

## Direct OTLP/HTTP JSON

Configure an OpenTelemetry JSON exporter to send spans to `POST /api/v1/ingest/otlp/v1/traces` and pass the application ingestion key as a bearer credential. Keep the key in the instrumented service's secret store.

The OTel `service.name` resource must match a registered service in the key's application. Use `deployment.environment.name` to disambiguate names across environments. The adapter preserves trace and span IDs, parent links, timing, kind and status. Unmapped or invalid spans return partial-success counts. The existing queue and unique event IDs deduplicate retries. The dedicated public demo accepts internal simulations only.

The integration test used the OpenTelemetry Node SDK and its HTTP JSON exporter in a separate client. It persisted linked parent and child spans and returned partial success for an unregistered service. Binary protobuf, gRPC, OTLP logs and OTLP metrics remain outside this adapter's supported surface. [OTLP HTTP specification](https://opentelemetry.io/docs/specs/otlp/#otlphttp)

The SDK records start and end times, W3C trace and span IDs, optional parent IDs, service identity, outcome and redacted metadata through the existing authenticated telemetry endpoint. Traces can be opened from the Traces workspace or a correlated log. Older trace records remain readable even when they have no span IDs.

The waterfall orders spans by start and stable ID, then builds an adjacency list and traverses the hierarchy. Missing parents stay visible, cycle edges are cut, and timings outside a recorded parent are labelled. A span's time outside its direct children subtracts their clipped interval union, so parallel work is counted once. The trace reports wall-clock elapsed time. It does not infer a causal critical path from start and end timestamps alone. Related incidents are matched by service, environment and time. This relationship neither establishes cause nor changes incident state.

Trace details are bounded to 250 records and use the tenant, trace ID and time index. The list displays at most 40 grouped traces from the newest 1,200 matching observations. Trace-ID lookup goes directly to the detail. Correlated logs and incident links are scoped and bounded separately.

## Dependency impact

The Services topology can follow declared edges in both directions inside one environment. Breadth-first traversal finds the closest paths, and a topological walk detects cycles in the loaded graph. Traversal takes O(V + E) for services and edges, plus the size of the bounded paths in the response. A separate row records observed caller-to-callee span relationships and links to their source trace. Service health and active incidents are shown alongside potential impact.

For a simulated example, trigger an inventory database timeout in Demo Lab, open the incident and choose **Potential blast radius**. Checkout, catalog and fulfillment show direct paths, and the gateway appears transitively. The AI service-health tool uses the same tenant-scoped graph to prioritize bounded related health evidence. Graph paths cannot establish an observed failure mechanism.

## Simulated sample

Register two services in the same application and use its ingestion key. The optional sample's checkout listener calls a separate inventory HTTP listener on a private loopback port. It propagates a W3C `traceparent` header and records both spans plus a correlated inventory log. Demo Lab's pre-generated observations are simulated fixture data. Its spans do not represent requests to the standalone sample.

```powershell
$env:SAMPLE_SERVICE_ID = '<registered checkout service ID>'
$env:SAMPLE_DEPENDENCY_SERVICE_ID = '<registered inventory service ID>'
$env:SAMPLE_API_KEY = '<application ingestion key>'
$env:SAMPLE_FAULT = 'true'
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/start.ps1 -Sample
$response = Invoke-WebRequest -UseBasicParsing http://127.0.0.1:4100/demo/checkout-api
$response.Headers['x-trace-id']
```

Search for that trace in the same workspace. Add `?fault=database_timeout` to simulate a failed inventory response. The existing optional OTLP HTTP exporter can send the platform trace to a configured collector. SentraOps stores the sample's application spans through its scoped SDK contract.
