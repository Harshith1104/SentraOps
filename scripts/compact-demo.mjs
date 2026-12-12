import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:http";

const renderSecrets = "/etc/secrets/sentraops.env";
if (existsSync(renderSecrets)) process.loadEnvFile(renderSecrets);

const shared = {
  ...process.env,
  NODE_ENV: "production",
  WEB_ORIGINS: process.env.WEB_ORIGINS || process.env.RENDER_EXTERNAL_URL,
  HOST: "127.0.0.1",
  PORT: "4000",
  WORKER_PORT: "4001",
  AI_URL: "http://127.0.0.1:8000",
  AI_PROVIDER: "deterministic",
  AI_API_KEY: "",
  AI_MODEL: "",
  AI_BASE_URL: "",
  EMBEDDING_MODEL: "",
  LOCAL_EMBEDDING_MODEL: "",
  ATLAS_VECTOR_INDEX: "",
  DEMO_ENABLED: "true",
  PUBLIC_DEMO_ONLY: "true",
  WORKER_CONCURRENCY: "1",
  MONGO_MAX_POOL_SIZE: "8",
  TRUST_PROXY: "true",
  TRUST_PROXY_HOPS: "2",
  NODE_OPTIONS: "--max-old-space-size=128",
};
for (const key of [
  "WEB_ORIGINS",
  "MONGO_URL",
  "REDIS_URL",
  "QUEUE_PREFIX",
  "JWT_SECRET",
  "AI_SHARED_SECRET",
  "WEBHOOK_ENCRYPTION_SECRET",
]) {
  if (!shared[key]) throw new Error(`Compact demo requires ${key}.`);
}
if (
  process.env.RENDER === "true" &&
  (!/^mongodb\+srv:\/\//.test(shared.MONGO_URL) || !/^rediss:\/\//.test(shared.REDIS_URL))
) {
  throw new Error("Render requires an Atlas SRV connection and a TLS Valkey connection.");
}

const readiness = createServer(async (req, res) => {
  if (req.url !== "/") {
    res.writeHead(404).end();
    return;
  }
  try {
    const checks = await Promise.all(
      [4000, 4001, 8000].map((port) =>
        fetch(`http://127.0.0.1:${port}/ready`, { signal: AbortSignal.timeout(2500) }),
      ),
    );
    res.writeHead(checks.every((response) => response.ok) ? 200 : 503).end();
  } catch {
    res.writeHead(503).end();
  }
});
const children = new Map();
let stopping = false;
function shutdown(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  readiness.close();
  for (const [name, child] of children) child.kill(name === "web" ? "SIGQUIT" : "SIGTERM");
  const deadline = setTimeout(
    () => {
      for (const child of children.values()) child.kill("SIGKILL");
    },
    process.env.RENDER === "true" ? 27000 : 48000,
  );
  deadline.unref();
}
readiness.once("error", () => {
  console.error("Could not start compact demo readiness listener.");
  shutdown(1);
});
readiness.listen(4002, "127.0.0.1");
process.once("SIGTERM", () => shutdown(0));
process.once("SIGINT", () => shutdown(0));

const commands = {
  ai: [
    process.env.PYTHON_BIN ?? "python3",
    "-m",
    "uvicorn",
    "main:app",
    "--app-dir",
    "apps/ai-service",
    "--host",
    "127.0.0.1",
    "--port",
    "8000",
    "--limit-concurrency",
    "12",
  ],
  worker: [process.execPath, "dist/apps/worker/src/index.js"],
  api: [
    process.execPath,
    "--import",
    "./dist/apps/api/src/tracing.js",
    "dist/apps/api/src/server.js",
  ],
  web: ["nginx", "-g", "daemon off;"],
};
for (const [name, [command, ...args]] of Object.entries(commands)) {
  const child = spawn(command, args, { env: shared, stdio: ["ignore", "inherit", "inherit"] });
  children.set(name, child);
  child.once("error", () => {
    children.delete(name);
    console.error(`Could not start compact demo component: ${name}.`);
    shutdown(1);
  });
  child.once("exit", (code, signal) => {
    children.delete(name);
    if (stopping) return;
    console.error(`Compact demo component ${name} stopped (${signal ?? code}).`);
    shutdown(1);
  });
}
