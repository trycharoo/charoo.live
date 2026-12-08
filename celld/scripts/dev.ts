import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import {
  defaultDevVarsFile,
  loadApplicationEnvironment,
  selectWorkerEnvironment,
} from "./env";
import { devWorkerPort, workspaceWebOrigin } from "./ports";

const devVarsFile = defaultDevVarsFile();
if (!existsSync(devVarsFile) && !process.env.MESSAGE_KEY) {
  throw new Error(
    `Missing local configuration file (${devVarsFile}). Run "pnpm setup" first.`,
  );
}

const source = loadApplicationEnvironment(devVarsFile);
const webOrigin =
  process.env.WEB_ORIGIN || workspaceWebOrigin(source.WEB_ORIGIN, source);
selectWorkerEnvironment({
  ...source,
  WEB_ORIGIN: webOrigin,
});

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

if (!existsSync("dist/index.html")) {
  const build = spawnSync("vite", ["build"], {
    stdio: "inherit",
    env: {
      ...devEnvironment,
      NODE_ENV: "development",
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
    ...(devVarsFile !== ".dev.vars" &&
    existsSync(devVarsFile) &&
    !hasEnvFileArgument
      ? ["--env-file", devVarsFile]
      : []),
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
