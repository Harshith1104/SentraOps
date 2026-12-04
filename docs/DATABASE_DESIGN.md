# Database design

Identifiers are UUID strings. A tenant-owned record carries `orgId`. Telemetry is a polymorphic collection with indexed `kind` rather than separate dedicated logs, metrics, and trace stores. Incidents keep bounded context, while comments and timeline entries are separate records.

```mermaid
erDiagram
    USER ||--o{ MEMBERSHIP : joins
    USER ||--o{ SESSION : holds
    ORGANIZATION ||--o{ MEMBERSHIP : has
    ORGANIZATION ||--o{ APPLICATION : owns
    APPLICATION ||--o{ INGESTION_KEY : authorizes
    APPLICATION ||--o{ SERVICE : groups
    SERVICE ||--o{ TELEMETRY : emits
    SERVICE ||--o{ INCIDENT : affects
    APPLICATION ||--o{ DEPLOYMENT : changes
    INCIDENT ||--o{ INCIDENT_TIMELINE : records
    INCIDENT ||--o{ INVESTIGATION : has
    ORGANIZATION ||--o{ KNOWLEDGE_DOCUMENT : owns
    KNOWLEDGE_DOCUMENT ||--o{ KNOWLEDGE_VERSION : retains
    KNOWLEDGE_DOCUMENT ||--o{ KNOWLEDGE_CHUNK : indexes
    ORGANIZATION ||--o{ AUDIT : records
    ORGANIZATION ||--o{ ASSISTANT_MESSAGE : scopes
    USER ||--o{ NOTIFICATION : receives
```

| Collection                      | Access and index strategy                                                                                                                                               |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Users, memberships, sessions    | Unique email and optional GitHub ID. Unique tenant/user membership. Indexed session hash and user ID. Absolute TTL for sessions, reset tokens, and invitations.         |
| Applications and services       | Unique tenant/name applications, tenant/app/environment/name services. Credential hashes are globally unique and listed only through tenant/application scope.          |
| Telemetry                       | Unique tenant/app/event ID. Tenant/kind/time, tenant/service/kind/time, tenant/trace/time, tenant/app/time. Absolute TTL from observation time and workspace retention. |
| Rules and incidents             | Unique tenant/rule. Partial uniqueness for active tenant/service/rule. Tenant/status/detection time for incident listing.                                               |
| Timeline, investigations, audit | Tenant/incident/time for timeline and reports, tenant/time for audit, partial unique index for queued or running investigations.                                        |
| Documents, versions, chunks     | Unique version and ordinal; tenant-prefixed weighted text index. Current-version check after retrieval.                                                                 |
| Deployments                     | Tenant/time for lists. Partial unique delivery ID and signed payload fingerprint per tenant and application.                                                            |
| Notifications and assistant     | Tenant/user/time or tenant/user/thread/time. Recipient-scoped notification deduplication.                                                                               |

TTL cleanup follows MongoDB’s monitor cadence. The dashboard applies time bounds independently. Configurable retention rewrites expiry times for existing telemetry. A deletion removes the document and its versions and chunks, and workers discard superseded versions. Background execution metadata is retained in Redis jobs. [MongoDB TTL indexes](https://www.mongodb.com/docs/manual/core/index-ttl/)

The verification database listed the compound telemetry deduplication index, telemetry and session TTL indexes with `expireAfterSeconds: 0`, the active incident and queued/running investigation partial unique indexes, and the tenant-prefixed chunk text index. The full demo matched a scoped persisted request count to the dashboard response.
