# Deployment

## Zero-cost public demo

### Hyderabad CLI provisioning

Public activation is pending A1 capacity in Hyderabad AD-1. The 13 December 2026 check found one existing VCN and subnet, zero instances, volumes or public IPs, and room for the intended Always Free configuration. Oracle rejected the single 2-OCPU / 12-GB A1 launch for insufficient host capacity. The ARM64 deployment profile, guest isolation, restart persistence and backup restoration passed the [verified release CI](https://github.com/Harshith1104/SentraOps/actions/runs/48990968588).

**1. Validate the session and inventory the tenancy.** Run in Windows PowerShell from the SentraOps checkout. If validation fails, complete Oracle's browser sign-in yourself. [OCI CLI sessions](https://docs.oracle.com/en-us/iaas/Content/API/SDKDocs/clitoken.htm)

```powershell
$ociBin = Join-Path $env:LOCALAPPDATA 'SentraOps\oci-cli\Scripts'
$oci = Join-Path $ociBin 'oci.exe'
$ociPython = Join-Path $ociBin 'python.exe'
$auth = @('--region', 'ap-hyderabad-1', '--auth', 'security_token', '--profile', 'SENTRAOPS')
& $oci session validate @auth
if ($LASTEXITCODE -ne 0) {
    & $oci session authenticate --region ap-hyderabad-1 --tenancy-name harshith1104 --profile-name SENTRAOPS
    if ($LASTEXITCODE -ne 0) { throw 'Oracle sign-in did not complete.' }
    & $oci session validate @auth
    if ($LASTEXITCODE -ne 0) { throw 'Oracle session is invalid.' }
}
& $ociPython scripts/oci-free-demo.py --profile SENTRAOPS
if ($LASTEXITCODE -ne 0) { throw 'OCI inventory failed.' }
```

**2. Confirm Always Free and authorize one attempt.** In OCI Console, verify the Free Tier account, the dedicated `sentraops-vcn` and public subnet, and the existing TCP 22 source in the subnet security list. Use that existing public IPv4 CIDR and confirm it matches your current SSH egress. Keep HTTP and HTTPS open and SSH scoped to that /32. Check that the inventory lists `[2,12]` under `eligibleSizes`. The requested Ubuntu 24.04 ARM64 instance uses 2 OCPUs, 12 GB RAM and a 64 GB Balanced boot volume. OCI includes 1,500 OCPU-hours, 9,000 GB-hours of memory, 200 GB of combined boot/block storage and 10 TB of outbound transfer per month under its published allowances. [OCI Always Free resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)

If `sentraops-server` already exists, find its IPv4 address in OCI Console and resume at step 3. Otherwise, use the following block once. On a capacity error, stop. After an ambiguous failure, reconcile the instance and boot-volume inventory before authorizing any later attempt.

```powershell
$sshKey = Join-Path $env:USERPROFILE '.ssh\sentraops_oci'
if (!(Test-Path -LiteralPath "$sshKey.pub")) { throw 'Existing SSH public key is missing.' }
$sshCidr = (Read-Host 'Enter the existing TCP 22 source CIDR from the OCI subnet security list').Trim()
if ($sshCidr -notmatch '^(\d{1,3}\.){3}\d{1,3}/32$') { throw 'Use the existing IPv4 /32.' }
$confirm = Read-Host 'Type CREATE ALWAYS FREE to confirm Free Tier eligibility and authorize one VM launch'
if ($confirm -cne 'CREATE ALWAYS FREE') { throw 'Creation cancelled.' }
& $ociPython scripts/oci-free-demo.py --profile SENTRAOPS --apply --free-tier-confirmed --ssh-cidr $sshCidr --public-key "$sshKey.pub" --capacity-attempts 1
if ($LASTEXITCODE -ne 0) { throw 'OCI activation stopped. Review the script output.' }
```

**3. Pin the SSH host identity.** Read the VM's Ed25519 **host** fingerprint from its cloud-init output in OCI instance console history. If the boot output omits it, use the OCI serial recovery procedure to read the fingerprint of `/etc/ssh/ssh_host_ed25519_key.pub` on the guest. Compare it to the first SSH prompt, then accept only a match. If the IP was reused and a known host key differs, verify the replacement through OCI before updating the local entry. [OCI instance console and history](https://docs.oracle.com/en-us/iaas/Content/Compute/References/serialconsole.htm)

```powershell
$vmIp = (Read-Host 'Enter the public IPv4 from the provisioning output or OCI Console').Trim()
$sshKey = Join-Path $env:USERPROFILE '.ssh\sentraops_oci'
$sshOptions = @('-i', $sshKey, '-o', 'IdentitiesOnly=yes', '-o', 'HostKeyAlgorithms=ssh-ed25519')
ssh @sshOptions -o StrictHostKeyChecking=ask "ubuntu@$vmIp"
# Subsequent connections use the pinned host key.
ssh @sshOptions -o StrictHostKeyChecking=yes "ubuntu@$vmIp"
```

**4. Install server dependencies in the Ubuntu SSH session.** On this dedicated demo VM, preserve the OCI image's firewall and add TCP 80/443 to its IPv4 input rules. The existing subnet rule continues to limit SSH to the operator's /32. Install Docker from its Ubuntu APT repository and Caddy from Ubuntu. Reconnect with strict SSH after adding the Ubuntu user to the Docker group, which grants Docker administrator access. [OCI Ubuntu firewall guidance](https://docs.oracle.com/en-us/iaas/Content/Compute/known-issues.htm) · [Docker Engine for Ubuntu](https://docs.docker.com/engine/install/ubuntu/) · [Caddy installation](https://caddyserver.com/docs/install)

```bash
(
  set -euo pipefail
  test "$(uname -m)" = aarch64
  web_rule='-A INPUT -p tcp -m multiport --dports 80,443 -j ACCEPT'
  sudo grep -q '^-A INPUT ' /etc/iptables/rules.v4
  if ! sudo grep -Fxq -- "$web_rule" /etc/iptables/rules.v4; then
    sudo sed -i "0,/^-A INPUT /s//${web_rule}\n&/" /etc/iptables/rules.v4
  fi
  if ! sudo iptables -C INPUT -p tcp -m multiport --dports 80,443 -j ACCEPT; then
    sudo iptables -I INPUT -p tcp -m multiport --dports 80,443 -j ACCEPT
  fi
  sudo apt-get update
  sudo apt-get install -y ca-certificates curl git caddy
  sudo install -m 0755 -d /etc/apt/keyrings
  sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  sudo chmod a+r /etc/apt/keyrings/docker.asc
  printf '%s\n' 'deb [arch=arm64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu noble stable' |
    sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
  sudo apt-get update
  sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  sudo systemctl enable --now docker caddy
  sudo usermod -aG docker "$USER"
)
```

**5. Set DNS and deploy the verified commit.** In the Duck DNS dashboard, register an authorized free subdomain and set its IPv4 to the VM address. An authorized existing DNS name also works with an A record to that address. Confirm public DNS from Windows before enabling TLS. Keep the provider token in the provider's session. [Duck DNS](https://www.duckdns.org/)

```powershell
$demoHost = (Read-Host 'Enter the authorized hostname, including .duckdns.org if applicable').Trim().ToLowerInvariant()
$dnsAddresses = @((Resolve-DnsName $demoHost -Type A -Server 1.1.1.1 -ErrorAction Stop).IPAddress |
    Where-Object { $_ } | Select-Object -Unique)
if ($dnsAddresses.Count -ne 1 -or $dnsAddresses[0] -ne $vmIp) { throw 'Public DNS must point only to the demo VM.' }
```

Run in the reconnected SSH session. Existing deployment credentials are reused only if the configured origin matches. Keep the generated `.env.free-demo` private and retain it for restart and rollback.

```bash
read -r -p 'Enter the same authorized public hostname: ' demo_host
(
  set -euo pipefail
  docker compose version
  cd "$HOME"
  if [ ! -d SentraOps/.git ]; then
    git clone https://github.com/Harshith1104/SentraOps.git
  fi
  cd SentraOps
  git switch --detach 882a48413fcb4fe1b41a3471487f19a126b0a31a
  if [ ! -e .env.free-demo ]; then
    bash scripts/free-demo.sh init "$demo_host"
  else
    grep -Fxq "COMPOSE_WEB_ORIGINS=https://$demo_host" .env.free-demo || {
      echo 'Existing configuration uses a different origin. Reconcile it before continuing.' >&2
      exit 1
    }
  fi
  bash scripts/free-demo.sh compose config --quiet
  bash scripts/free-demo.sh compose up -d --build --wait --wait-timeout 150
  bash scripts/free-demo.sh compose ps
  curl -fsS http://127.0.0.1:15173/api/v1/demo/availability
  printf '%s {\n  reverse_proxy 127.0.0.1:15173\n}\n' "$demo_host" |
    sudo tee /etc/caddy/Caddyfile.sentraops >/dev/null
  sudo caddy validate --adapter caddyfile --config /etc/caddy/Caddyfile.sentraops
  sudo install -m 0644 /etc/caddy/Caddyfile.sentraops /etc/caddy/Caddyfile
  sudo systemctl reload caddy
)
```

Caddy issues and renews TLS for the public name. The frontend binds to loopback port 15173. MongoDB, Redis, API, workers and AI stay on the Compose network. [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https)

**6. Verify independently before sharing the URL.** From Windows, check the HTTP redirect and HTTPS API without bypassing TLS verification.

```powershell
$redirect = curl.exe -fsSI "http://$demoHost/"
if ($LASTEXITCODE -ne 0 -or $redirect -notcontains "Location: https://$demoHost/") {
    throw 'HTTP did not redirect to the expected HTTPS origin.'
}
curl.exe -fsS "https://$demoHost/api/v1/demo/availability"
if ($LASTEXITCODE -ne 0) { throw 'HTTPS check failed.' }
```

In a fresh browser session, run the [guided demo](DEMO_GUIDE.md#live-demo) from simulated database timeout through cited investigation and verified recovery. In DevTools, confirm `sentraops_refresh` is Secure and HttpOnly and that Socket.IO upgrades to WebSocket with HTTP 101. Copy the incident URL, create a second guest session in a separate browser profile, and confirm that URL reveals no incident data to the second guest. On the VM, use `bash scripts/free-demo.sh compose ps` to verify that the web port is loopback-only and MongoDB and Redis have no published ports.

**7. Back up, check restart persistence and retain rollback.** On the VM, run the following from `~/SentraOps` during a quiet period. The backup briefly pauses writes and creates a private, gzip-verified MongoDB archive. Keep an encrypted off-host copy of the archive and a separately protected copy of the deployment configuration. Confirm the previously recorded incident in the original browser session after restart and before the guest session expires.

```bash
cd ~/SentraOps
git rev-parse HEAD
bash scripts/free-demo.sh backup
bash scripts/free-demo.sh compose restart mongo redis
bash scripts/free-demo.sh compose up -d --no-build --wait --wait-timeout 120
```

For a restore drill, follow the [ARM64 CI restore steps](../.github/workflows/ci.yml#L209) with a fresh, isolated destination namespace, and compare a known guest's records. To roll back an application update, back up first, then use the last known-good commit and keep the existing project name, secrets and volumes. The command below returns to the verified initial release. Confirm data compatibility before switching revisions.

```bash
cd ~/SentraOps
git switch --detach 882a48413fcb4fe1b41a3471487f19a126b0a31a &&
  bash scripts/free-demo.sh compose config --quiet &&
  bash scripts/free-demo.sh compose up -d --build --wait --wait-timeout 150
```

Repeat the HTTPS and WebSocket checks after rollback. Record the actual public HTTPS URL and verified hosted results in [Implementation status](IMPLEMENTATION_STATUS.md).

### Compact on-demand demo candidate

The [Render Blueprint](../render.yaml) packages Nginx, the existing API, operational and AI consumers, and deterministic FastAPI in a single Free web service in Singapore. The Node supervisor stops the instance if a component exits. `/__ready` checks API, workers and AI readiness. Only Nginx is public. The same origin serves the SPA, JSON API, and Socket.IO. The local launcher and OCI Compose profiles retain their existing configuration.

The account owner verified Render Hobby with no payment method. Atlas accepted the request for one AWS Singapore M0 cluster named `sentraops-demo`. The existing Aiven `sentraops-redis` in Bangalore uses TLS and `noeviction`. It had 5.14 MB used against a 311 MB cap at the earlier sample, and uses RDB snapshots with AOF disabled. No managed queue data was reset. [Aiven persistence](https://aiven.io/docs/products/valkey/reference/advanced-params) · [Render overage behavior](https://render.com/docs/outbound-bandwidth)

**Current hosted checkpoint.** Atlas reports `IDLE` and the scoped `sentraops_render` user has `readWrite` on `sentraops_demo`. Render service `srv-dcetb0q9lscs73f0hci0` is Free in Singapore with automatic deployment disabled. Its provider hostname was allocated, but deployment `dep-dcetb1i9lscs73f0hetg` failed readiness with Atlas ingress closed. Open **Connect → Outbound** on the [service dashboard](https://dashboard.render.com/web/srv-dcetb0q9lscs73f0hci0) and use only those provider-published CIDRs in the Atlas and Aiven allowlists. The configured secrets can be reused. After both allowlists apply, redeploy the CI-passed revision.

```powershell
$render = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links\render.exe'
& $render deploys create srv-dcetb0q9lscs73f0hci0 --commit 00c141e1291ddf44db99178c4da72bb6558df020 --wait
```

Dedicated public demos persist accepted telemetry batches and job references in MongoDB with majority acknowledgement before responding. BullMQ carries a tenant-scoped job ID and attempt generation. A worker reconciles due records in bounded pages and reclaims expired leases. The worker keeps active leases current and only the current generation can settle a job. Interrupted processing can retry, so the delivery guarantee is **at least once**. Completed investigations and remediation state stay authoritative, and simulated recovery observations use stable IDs. Terminal receipts drop their payload and expire after one hour. Guest cleanup removes any remaining work. A local or self-hosted environment can opt in with `DURABLE_JOBS=true`.

| Option          | Verified constraints                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Render          | One Free web instance has 0.1 CPU and 512 MB. A Hobby workspace includes 750 Free compute hours, 5 GB outbound traffic and 500 Starter build minutes monthly. Render suspends idle services after 15 minutes and wakes them on demand. Use the provider's documented regional egress CIDRs. [Free instances](https://render.com/docs/free) · [Compute](https://render.com/docs/compute-plans) · [Outbound IPs](https://render.com/docs/outbound-ip-addresses) |
| Railway         | Authentication succeeded and the usage API showed no recorded charges at the check. The recurring published Free plan includes $5 of usage, up to 0.5 GB RAM per service, and suspension when credits run out. Persistent queue connections can keep compute awake, and static outbound IPs require Pro. [Free plan](https://docs.railway.com/pricing/free-plan) · [Static IPs](https://docs.railway.com/networking/static-outbound-ips)                      |
| Atlas and Aiven | Atlas M0 allows 0.5 GB and has no VPC peering. Aiven Free is single-node with no VPC and supports backups. Zero ingress or egress and restart behavior were not established for a hosted combination. [M0 limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/) · [Aiven Free](https://aiven.io/docs/products/valkey/concepts/valkey-free-tier)                                                                                      |
| Vercel          | The CLI login succeeded. Hosted static files would add another origin while the demo would still need a worker host and WebSocket server. This profile serves the frontend from the same origin. [Hobby](https://vercel.com/docs/plans/hobby) · [WebSockets](https://vercel.com/guides/do-vercel-serverless-functions-support-websocket-connections)                                                                                                          |

For planning, three isolated five-minute visits per day plus a 15-minute idle tail per visit would use about 31 instance hours in a 31-day month, excluding cold starts. A continuously awake instance would use at most 744 hours. The shared 5 GB outbound allowance averages about 161 MB per day over 31 days and includes traffic to external datastores. ARM64 CI ran the compact image at 512 MB and 0.1 CPU and peaked at 286 MB during queue-loss recovery and the recruiter workflow fixture. A local guest sample had 6,517 observations with 3.22 MB of raw BSON and 33 ledger receipts using 13.2 KB before indexes. Hosted traffic, storage growth and cold-start latency remain unmeasured. [Resource-limited CI](https://github.com/Harshith1104/SentraOps/actions/runs/49038901209)

**Activation sequence**

1. Import the Blueprint or create its equivalent Free Docker web service on Render. Select a CI-passed commit and leave automatic deploys disabled. Copy the Singapore service's shared egress CIDRs from **Connect → Outbound**. Use the provider hostname.
2. Reuse an unused M0 deployment or create exactly one Atlas Free cluster in Singapore, if the selected M0 provider offers the region. Allowlist only the documented Render ranges. Create a database user with `readWrite` on `sentraops_demo` and use an SRV URI naming that database. The compact profile caps each Node MongoDB pool at eight connections. Keep any operator test entry separate and time-limited.
3. In Render's secret settings, provide the Atlas TLS `MONGO_URL` and Aiven TLS `REDIS_URL`. Use the same approved regional egress ranges for both datastores. The Blueprint generates independent app secrets. For CLI-managed deployment, supply the same values and independent `JWT_SECRET`, `AI_SHARED_SECRET`, and `WEBHOOK_ENCRYPTION_SECRET` in the Render secret file named `sentraops.env`. Keep secrets stable across deploys.
4. Deploy the approved commit. In an independent browser, verify the provider HTTPS URL, secure cookie flags, WebSocket upgrade, isolated guests, and the complete [guided demo](DEMO_GUIDE.md#live-demo). Redeploy the same commit and check that the active guest's completed report persists. Check actual bandwidth and compute in Render, storage in Atlas, and queue memory in Valkey before sharing the URL.
5. To roll back, redeploy the previously verified commit using Render's rollback controls and keep the same datastore credentials and queue prefix. For an Atlas backup, use the existing MongoDB Database Tools procedure with a scoped operator and a separate restore namespace. To migrate to OCI, use the same-origin Compose profile above with independent secrets and restore only the data still within the guest retention policy. [Backup, restore and rollback](#backup-restore-and-rollback)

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
| `AI_WORKSPACE_LIVE_REQUESTS_PER_HOUR`                             | Workspace request limit for model-backed investigation and assistant requests. Defaults to 60.                         |
| `ATLAS_VECTOR_INDEX`, `EMBEDDING_MODEL`                           | Optional Atlas retrieval backend and semantic embedding model.                                                         |
| `SMTP_URL`, `MAIL_FROM`                                           | Optional SMTP password reset delivery.                                                                                 |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_CALLBACK_URL` | Optional GitHub OAuth app configuration. Use the exact public `/api/v1/auth/github/callback` URL registered in GitHub. |
| `DEMO_ENABLED`                                                    | Whether demo workspaces can be created and acted on. Set to false for public production installations.                 |
| `WORKER_CONCURRENCY`                                              | BullMQ parallel job count per worker.                                                                                  |

To receive deployment and commit events, configure a repository within the application’s **GitHub webhook** dialog. Copy the generated secret and URL to a GitHub JSON webhook subscribed to push and deployment status. The API maps authenticated events to the configured application and suppresses duplicate deliveries. [GitHub OAuth flow](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)

## Hosted Compose

Use an authorized Linux VM with Compose, Caddy and private MongoDB and Redis. One always-on x86 VM is the smallest operational footprint for deterministic mode. A 4 GiB development or demo VM is a starting point for staging measurements. DigitalOcean lists its 4 GiB Basic Droplet at USD 24 per month before backups and data services. Render's free web tier sleeps and its continuously running background workers require a paid plan. Atlas Flex can serve a small workload with up to 5 GB of storage and USD 30 per month of Atlas usage. A production Atlas tier must be chosen against private networking, restore and capacity needs. These are listed rates. No infrastructure has been purchased. [DigitalOcean pricing](https://www.digitalocean.com/pricing/droplets) · [Render free tier](https://render.com/docs/free) · [Render pricing](https://render.com/pricing) · [Atlas pricing](https://www.mongodb.com/pricing)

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

For a separate public demo deployment, use a dedicated origin, MongoDB database, Redis queue prefix and secrets. Set `HOSTED_DEMO_ENABLED=true`. The app requires deterministic analysis and local indexing. It enforces one-hour sessions without sliding refresh, a global admission quota, and backlog gates. The dedicated instance accepts simulation telemetry and denies public key-based ingestion and regular registration. Its worker purges explicitly expiring guest workspaces and their tenant records in bounded batches after a ten-minute drain period. Legacy records without a management marker are retained for an operator to review. Keep private operational data in its separate deployment.

The remaining operator action is to provide an authorized Linux host with managed access, the public DNS name or an approved HTTPS hostname, and a way to inject the private datastore endpoints and independent secrets. Use the host's secret store. Verify TLS redirects, secure cookies, live updates, backups and the complete demo from an independent client before sharing the link.

### Backup, restore and rollback

1. Record the deployed Git commit and MongoDB server version. Schedule backups with the datastore provider or use MongoDB Database Tools from a private administration host. For a standalone logical dump, pause API and worker writes during the dump. Use the provider's consistent snapshot path when available.
2. Keep archives encrypted and private. Set retention with the staging or production data owner. For a small demo, start with daily backups and keep seven daily and four weekly copies if capacity permits.
3. Restore the archive into an empty, separately named verification database using a limited restore credential. Compare a known incident, its tenant-scoped observations, the completed investigation and its remediation. Restore application secrets separately if old encrypted integrations must continue working.
4. Test rollback to the recorded application commit with a compatible database. Check readiness and Socket.IO after restart. An incompatible application or MongoDB version requires its migration or restore procedure before switching traffic.

```sh
umask 077
mongodump --uri "$SENTRA_BACKUP_URI" --archive=sentraops.archive.gz --gzip
mongorestore --uri "$SENTRA_RESTORE_URI" --archive=sentraops.archive.gz --gzip \
  --nsFrom 'sentraops.*' --nsTo 'sentraops_restore_verification.*' --stopOnError
```

Set the source URI database to `sentraops` for this example. The restore credential must target an empty verification database. Use no `--drop` for the restore exercise. [MongoDB dump and restore](https://www.mongodb.com/docs/database-tools/mongorestore/)

## AWS reference architecture

- Store images in ECR. Run the web, API, worker, and AI service on separate ECS Fargate services. Use application health checks and deployment circuit breakers for web and API workloads. [ECS on Fargate](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/AWS_Fargate.html)
- Expose the web service through an HTTPS ALB with ACM and Route 53. Keep API, worker, AI, MongoDB and Redis in private network paths. Route the proxy to API via a stable private service name. Configure WebSocket support and the SSE idle timeout on the edge. [Application Load Balancer listeners](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-listeners.html)
- Use MongoDB Atlas with private networking, a least-privilege database user, tested snapshot restores, and alerting. Run Redis through ElastiCache on a supported configuration with TLS, authentication and an eviction policy appropriate for queues. [Amazon ElastiCache](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/WhatIs.html)
- Keep provider secrets, database credentials, JWT and encryption keys in Secrets Manager. Grant each task only the secret and network access it needs. Route logs to CloudWatch and metrics/traces to an OTLP-compatible backend. [ECS Secrets Manager integration](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/secrets-envvar-secrets-manager.html)
- Plan the rollout with a replica-set index migration, Redis persistence, backups, health alerting, SLOs, and a tested rollback. Scale workers by queue delay. Measure costs for Fargate, Atlas, Redis, logs, egress, and model calls. NAT and observability volume can be significant for a small deployment.

CI builds and executes the local container profile. The hosted override has configuration validation. A hosted rollout requires an authorized host, private data service credentials and a DNS and TLS owner.

Use the [Windows quick start](../README.md#windows-powershell) for the verified native build. To use host Ollama from a container, set `AI_BASE_URL` to the host address reachable from the AI container and keep access limited to the required private network. A container's loopback address refers to that container.
