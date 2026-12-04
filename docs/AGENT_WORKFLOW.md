# Investigation workflow

```mermaid
stateDiagram-v2
  [*] --> Queued
  Queued --> Running
  Running --> Collect
  Collect --> Analyze
  Analyze --> Verify
  Verify --> Completed
  Queued --> Cancelled
  Collect --> Cancelled
  Analyze --> Cancelled
  Verify --> Failed
  Analyze --> Failed
  Completed --> Reviewed
```

A workspace engineer queues an investigation from an incident. The worker loads the scoped run and confirms that the requester still has an eligible role. It executes a fixed plan of up to eight read-only tools. Each tool inherits organization, application, and incident context from the server. The worker verifies cancellation and current membership between tools and while waiting for model output.

| Tool                       | Evidence                                                   |
| -------------------------- | ---------------------------------------------------------- |
| `get_incident_details`     | Incident context and trigger summary                       |
| `search_application_logs`  | Recent warning and error observations                      |
| `get_service_metrics`      | Bounded request counts, errors, and latency near detection |
| `get_recent_deployments`   | Recorded releases before the signal                        |
| `get_service_health`       | Last heartbeat, current registered service state           |
| `search_runbooks`          | Tenant-aware document chunks with version links            |
| `search_similar_incidents` | Resolved incidents with the same rule in the application   |
| `get_trace_details`        | Spans correlated to the retained log observations          |

The model synthesizes the bounded evidence set. It cannot dispatch tools. The worker records tool, duration and result count as observable execution activity. Report validation requires direct operational evidence for an investigated outcome and rejects source IDs that were outside the model input. Express validates the storage and serving scope again. A reviewer can approve or reject the report. The application records that decision and leaves operational execution to humans.

The investigation system currently bounds evidence collection by step count, result limits and a time guard. The provider call has a separate timeout. Workers retry transient failures with bounded backoff and record terminal failed state. [Provider details](AI_ENGINEERING.md)
