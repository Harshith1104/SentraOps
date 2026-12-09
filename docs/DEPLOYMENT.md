# Deployment

## Local Compose

```sh
docker compose config --quiet
docker compose up --build -d
docker compose ps
docker compose --profile monitoring up -d
docker compose down
```

Named volumes retain MongoDB, Redis, Prometheus, and Grafana data across restarts. Core services start after MongoDB, Redis, and AI readiness. Nginx exposes the SPA and same-origin API, with upgrade headers for Socket.IO. The web, Node, and Python runtime images run without root. Set `COMPOSE_OTEL_TRACES_ENDPOINT=http://otel:4318/v1/traces` for the collector profile.

The 8 December verification reached Compose configuration validation. The local Docker daemon endpoint was unavailable. To run an isolated smoke test where the daemon is available, use fresh project names and unused loopback ports.

```powershell
$env:WEB_HOST_PORT = '15173'
$env:MONGO_HOST_PORT = '37017'
$env:REDIS_HOST_PORT = '36379'
docker compose -p sentraops-release-smoke --profile sample --profile monitoring config --quiet
docker compose -p sentraops-release-smoke up --build -d
docker compose -p sentraops-release-smoke ps
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:15173/api/v1/demo/availability
docker compose -p sentraops-release-smoke down
```

Before stopping that stack, open port 15173 in Chromium and complete the simulated incident and investigation workflow. The named verification volumes persist after this command.

GitHub Actions uses MongoDB 7.0.48 in fresh CI volumes. The Ubuntu runner rejected MongoDB 8.0.23 before health checks because of the Linux kernel compatibility check. Compose keeps MongoDB 8.0 for existing environments and accepts `MONGO_IMAGE` for isolated verification. Check the host kernel and the database upgrade path before switching an existing volume to another database version. [MongoDB 8.0 compatibility notes](https://www.mongodb.com/docs/v8.0/release-notes/8.0/).

| Setting                                                           | Usage                                                                                                                  |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `APP_NODE_ENV`                                                    | Compose runtime mode. Set to production only with TLS configured, because cookies become Secure.                       |
| `COMPOSE_WEB_ORIGINS`                                             | Public HTTPS workspace origins for CORS, cookie-protected actions, and OAuth return links.                             |
| `MONGO_URL`, `REDIS_URL`                                          | Native connections. Set `COMPOSE_MONGO_URL`, `COMPOSE_REDIS_URL` to override the Compose hosts.                        |
| `JWT_SECRET`, `AI_SHARED_SECRET`                                  | Independent random values. Rotate deliberately.                                                                        |
| `WEBHOOK_ENCRYPTION_SECRET`                                       | A stable independent encryption secret. If omitted, webhook encryption derives a separate key from the JWT secret.     |
| `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY`, `AI_BASE_URL`            | Optional model provider configuration.                                                                                 |
| `AI_TIMEOUT_SECONDS`                                              | Optional chat model deadline of 5–120 seconds. Defaults to 22 seconds for hosted providers and 75 for Ollama.          |
| `ATLAS_VECTOR_INDEX`, `EMBEDDING_MODEL`                           | Optional Atlas retrieval backend and semantic embedding model.                                                         |
| `SMTP_URL`, `MAIL_FROM`                                           | Optional SMTP password reset delivery.                                                                                 |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_CALLBACK_URL` | Optional GitHub OAuth app configuration. Use the exact public `/api/v1/auth/github/callback` URL registered in GitHub. |
| `DEMO_ENABLED`                                                    | Whether demo workspaces can be created and acted on. Set to false for public production installations.                 |
| `WORKER_CONCURRENCY`                                              | BullMQ parallel job count per worker.                                                                                  |

To receive deployment and commit events, configure a repository within the application’s **GitHub webhook** dialog. Copy the generated secret and URL to a GitHub JSON webhook subscribed to push and deployment status. The API maps authenticated events to the configured application and suppresses duplicate deliveries. [GitHub OAuth flow](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)

## AWS reference architecture

- Store images in ECR. Run the web, API, worker, and AI service on separate ECS Fargate services. Use application health checks and deployment circuit breakers for web and API workloads. [ECS on Fargate](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/AWS_Fargate.html)
- Expose the web service through an HTTPS ALB with ACM and Route 53. Keep API, worker, AI, MongoDB and Redis in private network paths. Route the proxy to API via a stable private service name. Use ALB or another compatible configuration that supports WebSocket and SSE idle time. [Application Load Balancers](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/introduction.html)
- Use MongoDB Atlas with private networking, a least-privilege database user, tested snapshot restores, and alerting. Run Redis through ElastiCache on a supported configuration with TLS, authentication and an eviction policy appropriate for queues. [Amazon ElastiCache](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/WhatIs.html)
- Keep provider secrets, database credentials, JWT and encryption keys in Secrets Manager. Grant each task only the secret and network access it needs. Route logs to CloudWatch and metrics/traces to an OTLP-compatible backend. [ECS Secrets Manager integration](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/secrets-envvar-secrets-manager.html)
- Plan the rollout with a replica-set index migration, Redis persistence, backups, health alerting, SLOs, and a tested rollback. Scale workers by queue delay. Measure costs for Fargate, Atlas, Redis, logs, egress, and model calls. NAT and observability volume can be significant for a small deployment.

The repository includes build and configuration validation in CI. The local workstation verified Compose syntax; actual image builds, an AWS rollout, and external integrations require the corresponding engine or environment.

Use the [Windows quick start](../README.md#windows-powershell) for the verified native build. To use host Ollama from a container, set `AI_BASE_URL` to the host address reachable from the AI container and keep access limited to the required private network. A container's loopback address refers to that container.
