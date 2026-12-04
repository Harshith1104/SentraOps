# AWS deployment

Use the ECS Fargate architecture and environment matrix in [deployment](../../docs/DEPLOYMENT.md). The operations image serves both the API and worker with different commands. The web image proxies to the API service, and the AI image accepts requests on the private service network.

Before rollout, configure the HTTPS hostname and origin allowlist, set independent secrets, verify private database and Redis connectivity, and configure health checks and rollback. Use the same OpenAPI contract tests in a disposable staging workspace before setting production retention or enabling external providers.
