# System design

## Ingestion through incident detection

```mermaid
sequenceDiagram
  participant Service
  participant API
  participant Redis
  participant Worker
  participant Mongo
  participant Browser
  Service->>API: POST telemetry batch with scoped key
  API->>Mongo: Resolve key and verify service ownership
  API->>Redis: Add deduplicated job
  API-->>Service: 202 accepted
  Redis->>Worker: Process telemetry
  Worker->>Mongo: Upsert events and advance heartbeats
  Worker->>Redis: Queue detection and publish topic
  Worker->>Mongo: Evaluate rules and open or recover incident
  Redis-->>API: Workspace invalidation
  API-->>Browser: Scoped Socket.IO topic
  Browser->>API: Refetch query
```

The batch hash includes application and organization identifiers and sorted event IDs. MongoDB independently deduplicates identical events by tenant, application, and event ID. Heartbeats advance through an atomic maximum, using timestamps accepted for the same stored event. Workers re-read retention and service ownership at processing time.

A unique partial index gives each organization, service, and rule one active incident. Both scheduled and ingestion-triggered evaluations use a rolling window. The availability rule uses the latest twelve or configured minimum request samples within that window. A missing-heartbeat alarm evaluates elapsed time after the first heartbeat. Recovery records the recovered signal and leaves incident resolution to an engineer.

## Limits and scaling

The API caps ingestion at 500 events and 600 KB per batch. It bounds logs pagination and dashboard sampling. Scheduled detection currently visits each active workspace. It is practical at demo and modest team volumes. At higher cardinality, shard work by tenant and service, pre-aggregate interval counters and latency sketches, monitor queue delay, and enforce per-tenant quotas at the gateway.

The overview groups active incidents by severity under the selected application, environment and service conditions. Recent investigation reads use a tenant-prefixed time index and join only incident metadata from the same workspace. Investigation reports and evidence are loaded on demand.

Optimistic incident status updates use the last observed update timestamp. Incidents, audit events, and notifications span collections. Individual records are atomic and duplicate worker operations are idempotent. An outbox and replica-set transactions would tighten delivery guarantees for audit and notifications when workers or databases fail between operations.

## Runtime recovery

BullMQ retries bounded failures with backoff. Completed and failed jobs have expiration limits. Use `npm run jobs -- inspect` for a redacted failed-job list. Requeue eligible transient failures with `npm run jobs -- retry <job-id>`. Re-run an investigation from the incident and add a new version to retry terminal document indexing. [BullMQ documentation](https://docs.bullmq.io/)
