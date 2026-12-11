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

const args = process.argv.slice(2).filter((arg) => arg !== "--");
const hasPortArgument =
  args.some((arg, index) => arg === "--port" && !!args[index + 1]) ||
  args.some((arg) => arg.startsWith("--port="));
const allocatedPort = hasPortArgument ? undefined : devWorkerPort(source);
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

const child = spawn(
  "wrangler",
  [
    "dev",
    "--ip",
    "127.0.0.1",
    ...(allocatedPort ? ["--port", String(allocatedPort)] : []),
    ...(devVarsFile !== ".dev.vars" && !hasEnvFileArgument
      ? ["--env-file", devVarsFile]
      : []),
    "--var",
    `NODE_ENV:${nodeEnv}`,
    "--var",
    `WEB_ORIGIN:${webOrigin}`,
    ...args,
  ],
  {
    stdio: "inherit",
    env: devEnvironment,
  },
);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => child.kill(signal));
}

process.exitCode = await new Promise<number>((resolveExit, reject) => {
  child.on("error", reject);
  child.on("exit", (code) => resolveExit(code ?? 1));
});
