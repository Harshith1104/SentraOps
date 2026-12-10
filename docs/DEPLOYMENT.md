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

GitHub Actions built and ran the containerized demo, confirmed the API and worker reported unavailable during a Redis outage, and verified readiness after Redis reconnected. Observations, the completed investigation and resolution survived the container restart. The local Windows Docker daemon endpoint was unavailable. To reproduce on a machine with Docker, use a fresh project name and unused loopback ports.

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

## Hosted Compose

The [hosted override](../infrastructure/docker/hosted.compose.yml) uses the same images on an authorized host with Docker Compose 2.24.4 or later. It starts web, API, worker and AI. Supply authenticated private MongoDB and persistent Redis connections, a dedicated queue prefix, the public HTTPS origin, and independent JWT, AI and webhook encryption secrets through the host's secret environment. The public demo defaults to disabled. [Compose override syntax](https://docs.docker.com/reference/compose-file/merge/)

```sh
docker compose -p sentraops-hosted -f docker-compose.yml -f infrastructure/docker/hosted.compose.yml config --quiet
docker compose -p sentraops-hosted -f docker-compose.yml -f infrastructure/docker/hosted.compose.yml up --build --wait
docker compose -p sentraops-hosted -f docker-compose.yml -f infrastructure/docker/hosted.compose.yml logs --tail=100 api worker ai
```

Keep the Nginx container's published port on loopback. Terminate TLS on the host and forward to that port with WebSocket support. For a directly connected Caddy edge with the default web port, configure this site block after pointing the authorized hostname to the host. The API trusts the two proxies in this topology. Place an edge using the same topology before enabling internet traffic. [Automatic HTTPS](https://caddyserver.com/docs/automatic-https) · [Reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)

```caddyfile
sentraops.example.org {
  reverse_proxy 127.0.0.1:5173
}
```

For a separate public demo deployment, set `HOSTED_DEMO_ENABLED=true` on its dedicated origin, MongoDB database, Redis queue prefix and secrets. Keep model inference deterministic unless a provider and its budget have been approved. Verify TLS redirect, signup, secure session cookies, live updates, the simulated incident workflow, backups and rollback in authorized staging before publishing the URL.

## AWS reference architecture

- Store images in ECR. Run the web, API, worker, and AI service on separate ECS Fargate services. Use application health checks and deployment circuit breakers for web and API workloads. [ECS on Fargate](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/AWS_Fargate.html)
- Expose the web service through an HTTPS ALB with ACM and Route 53. Keep API, worker, AI, MongoDB and Redis in private network paths. Route the proxy to API via a stable private service name. Configure WebSocket support and the SSE idle timeout on the edge. [Application Load Balancer listeners](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-listeners.html)
- Use MongoDB Atlas with private networking, a least-privilege database user, tested snapshot restores, and alerting. Run Redis through ElastiCache on a supported configuration with TLS, authentication and an eviction policy appropriate for queues. [Amazon ElastiCache](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/WhatIs.html)
- Keep provider secrets, database credentials, JWT and encryption keys in Secrets Manager. Grant each task only the secret and network access it needs. Route logs to CloudWatch and metrics/traces to an OTLP-compatible backend. [ECS Secrets Manager integration](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/secrets-envvar-secrets-manager.html)
- Plan the rollout with a replica-set index migration, Redis persistence, backups, health alerting, SLOs, and a tested rollback. Scale workers by queue delay. Measure costs for Fargate, Atlas, Redis, logs, egress, and model calls. NAT and observability volume can be significant for a small deployment.

CI builds and executes the local container profile. The hosted override has configuration validation. A hosted rollout requires an authorized host, private data service credentials and a DNS and TLS owner.

Use the [Windows quick start](../README.md#windows-powershell) for the verified native build. To use host Ollama from a container, set `AI_BASE_URL` to the host address reachable from the AI container and keep access limited to the required private network. A container's loopback address refers to that container.
