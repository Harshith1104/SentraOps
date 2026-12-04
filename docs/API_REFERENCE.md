# API reference

Swagger UI is at `/api/docs/`. The OpenAPI document is at `/api/v1/openapi.json`. REST clients use `Authorization: Bearer <access-token>` for workspace routes. The refresh cookie is HTTP-only and scoped to `/api/v1/auth`. An ingestion key uses the same header format and is accepted only on the ingest endpoint.

| Route family                          | Operations                                                                                    |
| ------------------------------------- | --------------------------------------------------------------------------------------------- |
| `/api/v1/auth`                        | Register, log in, rotate refresh token, log out, edit profile, reset password, optional OAuth |
| `/api/v1/orgs`                        | List and create workspaces, accept invitations                                                |
| `/api/v1/orgs/{orgId}/settings`       | Members, role changes, invitations, settings, paged audit records                             |
| `/api/v1/orgs/{orgId}/applications`   | Register or edit applications, issue/revoke keys, configure GitHub                            |
| `/api/v1/orgs/{orgId}/services`       | Register and edit services, filter by application and environment                             |
| `/api/v1/ingest/telemetry`            | Accept a validated batch and return its job ID                                                |
| `/api/v1/orgs/{orgId}/dashboard`      | Request and resource metrics, service health, recent incidents and deployments                |
| `/api/v1/orgs/{orgId}/logs`           | Search, pagination, exact trace or source record, engineer CSV export                         |
| `/api/v1/orgs/{orgId}/incidents`      | Lifecycle, assignments, comments, reports, investigation requests                             |
| `/api/v1/orgs/{orgId}/investigations` | Results, cancellation, report approval or rejection                                           |
| `/api/v1/orgs/{orgId}/knowledge`      | Documents, full-text search, versions, PDF extraction and indexing                            |
| `/api/v1/orgs/{orgId}/assistant`      | Private conversation history and validated answers via JSON or SSE                            |
| `/api/v1/orgs/{orgId}/deployments`    | List and record deployments                                                                   |
| `/api/v1/webhooks/github/{appId}`     | Signed push and deployment status events                                                      |
| `/api/v1/orgs/{orgId}/analytics`      | Incident metrics and CSV export                                                               |
| `/api/v1/orgs/{orgId}/notifications`  | List recipient notifications and mark read                                                    |

A successful enqueue returns HTTP 202. Errors return `error` with a request identifier where generated. Tenant membership failures and unknown tenant resources return 404 to keep record existence private. Mutation permissions inside an accessible tenant return 403.

The dashboard accepts `hours`, `appId`, `serviceId` and `environment`. It returns `incidentSeverity` for active incidents and up to four recent `investigations` with only feed metadata. Use the investigation route to query a report and its evidence. The shared `DashboardData` contract defines the fields used by the frontend.

Credential, session and general API rate limits use separate policies. A 429 response includes rate-limit metadata. Refresh clients should distinguish a temporary limit or service error from a 401 expired or revoked session.

Send an ingestion batch using UUID event and service IDs, an ISO timestamp, and a signal-specific field set. Request events need `statusCode` and `durationMs`. Log events need `level` and `message`. See the `TelemetryBatch` OpenAPI schema and the SDK source for complete inputs. Any client can render the correlation ID from the `X-Request-ID` header.
