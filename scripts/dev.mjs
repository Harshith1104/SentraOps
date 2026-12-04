import { spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { config } from "dotenv";

config({ quiet: true });
const require = createRequire(import.meta.url);
const windows = process.platform === "win32";
const built = process.argv.includes("--production");
const managed = process.argv.includes("--managed");
const sample = process.argv.includes("--sample");
const localPython = windows ? ".venv/Scripts/python.exe" : ".venv/bin/python";
const python =
  process.env.PYTHON_BIN ??
  (existsSync(localPython) ? localPython : windows ? "python" : "python3");
const env = {
  ...process.env,
  JWT_SECRET: process.env.JWT_SECRET || randomBytes(48).toString("hex"),
};
const ports = {
  web: Number(env.VITE_WEB_PORT ?? 5173),
  api: Number(env.PORT ?? 4000),
  worker: Number(env.WORKER_PORT ?? 4001),
  ai: Number(env.AI_PORT ?? 8000),
  ...(sample ? { sample: Number(env.SAMPLE_PORT ?? 4100) } : {}),
};
for (const [name, port] of Object.entries(ports)) {
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid " + name + " port.");
}
env.AI_URL ||= "http://127.0.0.1:" + ports.ai;
env.VITE_API_TARGET ||= "http://127.0.0.1:" + ports.api;
if (built) {
  for (const artifact of ["dist/apps/api/src/server.js", "apps/web/dist/index.html"])
    if (!existsSync(artifact)) throw new Error("Build artifacts missing. Run npm run build.");
  env.NODE_ENV ||= "production";
  env.AI_SHARED_SECRET ||= randomBytes(32).toString("hex");
  env.DEMO_ENABLED ||= "true";
  env.WEB_ORIGINS ||= ["http://127.0.0.1:", "http://localhost:"]
    .map((origin) => origin + ports.web)
    .join(",");
}
const worker = built
  ? ["dist/apps/worker/src/index.js"]
  : ["--import", "tsx", "apps/worker/src/index.ts"];
const instrumentation = built
  ? ["--import", "./dist/apps/api/src/tracing.js"]
  : ["--import", "tsx", "--import", "./apps/api/src/tracing.ts"];
const jobs = [
  [
    "ai",
    python,
    [
      "-m",
      "uvicorn",
      "main:app",
      "--app-dir",
      "apps/ai-service",
      "--host",
      "127.0.0.1",
      "--port",
      String(ports.ai),
      ...(built ? ["--limit-concurrency", "30"] : []),
    ],
  ],
  ["worker", process.execPath, worker],
  [
    "api",
    process.execPath,
    [...instrumentation, built ? "dist/apps/api/src/server.js" : "apps/api/src/server.ts"],
  ],
];
if (!process.argv.includes("--backend")) {
  const vite = resolve(dirname(require.resolve("vite/package.json")), "bin/vite.js");
  jobs.push([
    "web",
    process.execPath,
    [
      vite,
      ...(built ? ["preview"] : []),
      "--config",
      "apps/web/vite.config.ts",
      "--host",
      "127.0.0.1",
      "--port",
      String(ports.web),
      "--strictPort",
    ],
  ]);
}
if (sample) {
  env.SAMPLE_API_URL ||= "http://127.0.0.1:" + ports.api;
  jobs.push([
    "sample",
    process.execPath,
    [
      ...instrumentation,
      built ? "dist/demo/sample-application/server.js" : "demo/sample-application/server.ts",
    ],
  ]);
}
const stateFile = ".runtime/local-stack.json";
const stopFile = ".runtime/local-stack.stop";
let watch;
if (managed) {
  mkdirSync(".runtime", { recursive: true });
  writeFileSync(stateFile, JSON.stringify({ pid: process.pid, ports }), { flag: "wx" });
  process.once("exit", () => {
    rmSync(stopFile, { force: true });
    rmSync(stateFile, { force: true });
  });
  watch = setInterval(() => {
    if (existsSync(stopFile)) stop(0);
  }, 250);
}
const children = [];
let stopped = false;
function stop(code) {
  if (stopped) return;
  stopped = true;
  process.exitCode = code;
  clearInterval(watch);
  for (const child of children) {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) continue;
    if (windows) {
      const killer = spawn("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
      });
      killer.on("error", () => child.kill());
    } else {
      child.kill();
    }
  }
}
for (const [name, command, args] of jobs) {
  const child = spawn(command, args, { env, stdio: ["ignore", "pipe", "pipe"] });
  children.push(child);
  child.stdout.on("data", (data) => process.stdout.write("[" + name + "] " + data));
  child.stderr.on("data", (data) => process.stderr.write("[" + name + "] " + data));
  child.on("error", (error) => {
    console.error(name, error.message);
    stop(1);
  });
  child.on("exit", (code) => {
    if (!stopped) {
      console.error(name + " exited with code " + code);
      stop(code || 1);
    }
  });
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
if (windows) process.on("SIGBREAK", () => stop(0));
