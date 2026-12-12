# Security model

The December 12 persisted evaluation rejected a foreign-workspace request for an investigation record and abstained on an instruction-bearing log. A conflicting observation still produced an extra hypothesis in one case, so engineers review diagnostic support before acting. [Evaluation](AI_EVALUATION_RESULTS.md)

Dedicated guest sessions and workspace records share an explicit expiry. The worker drains expired demo records in bounded batches scoped by workspace and record ID. Regular workspaces and legacy unmarked demos stay outside the selection. The zero-cost profile uses a database-scoped MongoDB application user and authenticated Redis on the private Compose network. [Deployment](DEPLOYMENT.md)

Hosted sessions use Secure, HttpOnly, SameSite cookies. Compiled HTTP loopback sessions keep HttpOnly and SameSite and can refresh in WebKit. That exception requires a loopback bind, proxy trust disabled and exact HTTP loopback origins. [Production configuration tests](../tests/unit/production-config.test.ts)

| Boundary  | Control                                                                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Account   | Bcrypt with work factor 12, 15-minute HS256 access token, server-side session lookup                                                        |
| Refresh   | Random token stored as a hash, atomic rotation, HTTP-only SameSite=Lax cookie, Secure in production                                         |
| Workspace | Membership lookup on every tenant route and during live delivery, role checks for mutations                                                 |
| Telemetry | Scoped hashed credentials, revocation, input and timestamp limits, IP and key quotas, redaction before queueing                             |
| Browser   | Same-origin mutation check, Helmet and reverse-proxy CSP, React text rendering, fixed download types, CSV formula handling                  |
| GitHub    | OAuth state, PKCE, verified email for new GitHub accounts, encrypted webhook signing secrets, HMAC verification and replay fingerprint      |
| AI        | Fixed read-only plan, explicit tenant scope, bounded untrusted content, internal secret, citation validation, output and concurrency limits |
| Uploads   | Explicit supported format, restricted PDF size/page count, plain extracted text, body limits and async indexing                             |

Owners and admins manage workspace settings and invitations. Only owners can appoint administrators or modify administrator membership. Engineers create applications, issue ingestion credentials, handle incidents, and manage knowledge sources. Viewers can read tenant context and use the read-only assistant. Member lists are visible to workspace members.

Set stable independent secrets for JWTs, webhook encryption, and service-to-service verification. Restrict MongoDB, Redis, FastAPI and runtime metrics to private networks. Deploy with HTTPS and a trusted proxy chain. Keep development-only demo mode disabled on production deployments unless isolated and intentionally exposed. Provider configuration and endpoints belong to operators, never to uploaded documents or workspace users.

Security tests cover access control, tenant and key scope, rotating sessions, authenticated signed webhook fixtures, source IDs, duplicate ingestion, field validation, and credential redaction. Residual hardening includes durable distributed IP quotas, session-family replay alerting, immutable audit storage, and stricter isolation for untrusted PDF parsing. Live integration configuration needs verification in the target environment. [Testing](TESTING.md)

## Final verification findings

| Finding                                                                                   | Resolution and verification                                                                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Credential traffic and routine refresh shared one 15-minute IP limit                      | Registration, login, reset and OAuth keep the credential limit. Refresh and logout have a separate session limit, and public availability uses the general API limit. The regression test reached the credential 429 and verified the refresh and public paths still responded. |
| Quoted multiword credentials and Basic authorization could survive part of text redaction | Redaction now consumes complete quoted values and scheme-prefixed authorization values. Unit tests check both and preserve the diagnostic text.                                                                                                                                 |
| The full tool buffer included IDs beyond the provider cutoff                              | FastAPI validates against the actual provider evidence IDs. A controlled HTTP fixture checks the last included and first excluded IDs. Express also validates its tenant-scoped source set.                                                                                     |
| The old Python environment contained advisory-affected packaging and audit tools          | The application bootstrap updates pip and setuptools. Verification isolates the scanner with a patched filelock. The post-fix scan checks both installed environments.                                                                                                          |
| Operational recovery and datastore isolation                                              | Live tests exercised key revocation, refresh replay denial, signed webhook deduplication, viewer and cross-tenant denial, an archived report, and a recovered incident. MongoDB listed the expected tenant-prefixed unique, partial and TTL indexes.                            |

The local review covered application and dependency controls. Public TLS, managed database security, network exposure, container image scans and gateway behavior require a staging environment. [Known issues](KNOWN_ISSUES.md)

The 9 December CI audit reported two MongoDB Node.js driver advisories. The dependency update pins Mongoose 9.13.3 and resolves MongoDB driver 7.9.1. Both advisories are patched from driver 7.8.0. The post-upgrade npm audit reported zero known vulnerabilities. [SRV validation advisory](https://github.com/advisories/GHSA-qmhq-mh7j-xr7c) · [Operation timeout advisory](https://github.com/advisories/GHSA-77w5-j825-v4qm)

Demo remediation requires an active isolated workspace, a completed scoped investigation, and human preflight and administrator approval. Approval binds the exact service, action, observation count and expiry. The worker rechecks membership and target identity. Recovery is limited to one fixed action that appends simulated healthy observations. Deterministic event IDs and a scoped unique execution slot prevent duplicate success. Earlier fault evidence and incident status remain recorded for human review.

Replay applies the incident's organization, application, environment and service scope to observations and restricts review audit records to administrators. The hosted Compose override requires three independent secrets and explicit private datastore connections, and disables demo actions by default. The hosted proxy trust configuration is defined for the two documented proxy hops. [Deployment](DEPLOYMENT.md)

Production startup rejects reused signing, AI and webhook encryption secrets and requires exact HTTPS origins for hosted proxies. The native compiled launcher retains HTTP access when both origins and the API listener are loopback and proxy trust is disabled. Operational investigation metrics store normalized failure categories and exclude provider response bodies and credentials.

Dedicated public demo deployments use separate credentials and databases. The runtime denies live model use, regular registration and external telemetry intake in that mode. Demo sessions expire after one hour and refreshing does not extend that deadline. Redis quotas cap demo admissions and model-backed workspace requests. The OTLP/HTTP JSON adapter uses the existing scoped API keys, bounded queue work and application resource attribution.
