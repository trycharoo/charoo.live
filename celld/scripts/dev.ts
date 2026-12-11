import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  defaultDevVarsFile,
  extraDevVarsKeys,
  loadApplicationEnvironment,
  selectWorkerEnvironment,
} from "./env";
import { devWorkerPort, workspaceWebOrigin } from "./ports";

const devVarsFile = defaultDevVarsFile();
if (!existsSync(devVarsFile)) {
  throw new Error(
    `Missing local configuration file (${devVarsFile}). Run "pnpm setup" first.`,
  );
}

const source = loadApplicationEnvironment(devVarsFile);
const nodeEnv = source.NODE_ENV || "development";
const webOrigin =
  process.env.WEB_ORIGIN || workspaceWebOrigin(source.WEB_ORIGIN, source);
selectWorkerEnvironment({
  ...source,
  NODE_ENV: nodeEnv,
  WEB_ORIGIN: webOrigin,
});

const extraKeys = extraDevVarsKeys(devVarsFile);
if (extraKeys.length > 0) {
  console.warn(
    `Warning: ${devVarsFile} contains extra keys (${extraKeys.join(", ")}); wrangler dev exposes all keys in ${devVarsFile} to the Worker.`,
  );
}

function parsePortArgument(args: string[]): number | undefined {
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    const value =
      arg === "--port"
        ? args[index + 1]
        : arg.startsWith("--port=")
          ? arg.slice("--port=".length)
          : undefined;
    if (!value) continue;
    const port = Number(value);
    if (Number.isInteger(port) && port > 0 && port <= 65535) return port;
  }
  return undefined;
}

const rawArgs = process.argv.slice(2).filter((arg) => arg !== "--");
const workerOnly = rawArgs.includes("--worker-only");
const args = rawArgs.filter((arg) => arg !== "--worker-only");
const hasPortArgument =
  args.some((arg, index) => arg === "--port" && !!args[index + 1]) ||
  args.some((arg) => arg.startsWith("--port="));
const workerPort = parsePortArgument(args) ?? devWorkerPort(source);
const allocatedPort = hasPortArgument ? undefined : workerPort;
const hasEnvFileArgument = args.some(
  (arg) => arg === "--env-file" || arg.startsWith("--env-file="),
);
const devEnvironment = {
  ...process.env,
  PATH: `${resolve("node_modules/.bin")}:${process.env.PATH || ""}`,
};

const needsLocalAssets =
  !existsSync("dist/index.html") ||
  !existsSync("dist/_headers") ||
  readFileSync("dist/_headers", "utf8").includes("Strict-Transport-Security");
if (needsLocalAssets) {
  const build = spawnSync("vite", ["build"], {
    stdio: "inherit",
    env: {
      ...devEnvironment,
      LOCAL_DEV_HEADERS: "1",
    },
  });
  if (build.status !== 0) throw new Error("Frontend build failed");
}

const worker = spawn(
  "wrangler",
  [
    "dev",
    "--ip",
    "127.0.0.1",
    ...(allocatedPort ? ["--port", String(allocatedPort)] : []),
    ...(devVarsFile !== ".dev.vars" && !hasEnvFileArgument
      ? ["--env-file", devVarsFile]
      : []),
    ...(!workerOnly ? ["--show-interactive-dev-session=false"] : []),
    "--var",
    `NODE_ENV:${nodeEnv}`,
    "--var",
    `WEB_ORIGIN:${webOrigin}`,
    ...args,
  ],
  {
    stdio: workerOnly ? "inherit" : ["ignore", "inherit", "inherit"],
    env: devEnvironment,
  },
);

const children = [worker];
if (!workerOnly) {
  children.push(
    spawn("vite", ["--host", "127.0.0.1"], {
      stdio: "inherit",
      env: {
        ...devEnvironment,
        WEB_ORIGIN: webOrigin,
        WORKER_API_TARGET: `http://127.0.0.1:${workerPort}`,
      },
    }),
  );
}

let stopping = false;
let firstFailure: number | undefined;

function stopAll(signal: NodeJS.Signals) {
  stopping = true;
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill(signal);
    }
  }
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => stopAll(signal));
}

await Promise.all(
  children.map(
    (child) =>
      new Promise<void>((resolveChild, rejectChild) => {
        child.on("error", (error) => {
          stopAll("SIGTERM");
          rejectChild(error);
        });
        child.on("exit", (code, signal) => {
          const gracefulSignal = signal === "SIGINT" || signal === "SIGTERM";
          if (!stopping && !gracefulSignal) {
            if (code !== 0 && firstFailure === undefined) {
              firstFailure = code ?? 1;
            }
            if (children.length > 1) {
              stopAll("SIGTERM");
            }
          }
          resolveChild();
        });
      }),
  ),
);

process.exitCode = firstFailure ?? 0;
