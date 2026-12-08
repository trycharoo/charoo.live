import { spawn, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  cpSync,
  symlinkSync,
} from "node:fs";
import { resolve } from "node:path";
import { parse } from "jsonc-parser";
import { nativeProviderPort, nativeRuntimePort, nativeVitePort } from "./ports";

function localBinEnvironment() {
  return {
    ...process.env,
    PATH: `${resolve("node_modules/.bin")}:${process.env.PATH || ""}`,
    WRANGLER_SEND_METRICS: "false",
  };
}

mkdirSync(".context", { recursive: true });
const directory = mkdtempSync(resolve(".context/native-"));
const runtimePort = nativeRuntimePort();
const providerPort = nativeProviderPort();
const frontendPort = nativeVitePort();
const runtimeOrigin = `http://127.0.0.1:${runtimePort}`;
const providerOrigin = `http://127.0.0.1:${providerPort}`;
const frontendOrigin = `http://127.0.0.1:${frontendPort}`;
const config = parse(readFileSync("wrangler.jsonc", "utf8"));
delete config.account_id;
config.main = "./tests/native/worker.ts";
config.assets.directory = "./dist";
config.d1_databases[0].migrations_dir = "celld/migrations";
config.vars = {
  NODE_ENV: "development",
  WEB_ORIGIN: runtimeOrigin,
  MESSAGE_KEY: Buffer.from("x".repeat(32)).toString("base64"),
  EMAIL_FROM: "Charoo <hello@fixture.example>",
  MAILPIT_URL: providerOrigin,
  GOOGLE_CLIENT_ID: "fixture-google-client",
  GOOGLE_CLIENT_SECRET: "fixture-google-secret",
  MEDIA_SCANNER_URL: `${providerOrigin}/scan`,
  MEDIA_SCANNER_TOKEN: "fixture-scanner-secret",
  LIVEKIT_URL: providerOrigin,
  LIVEKIT_API_KEY: "fixture-livekit-key",
  LIVEKIT_API_SECRET: "fixture-livekit-secret",
  AI_BASE_URL: `${providerOrigin}/v1`,
  AI_API_KEY: "fixture-ai-key",
  AI_MODEL: "fixture-model",
  TRUSTED_CLIENT_IP_HEADER: "X-Fixture-Client",
};
writeFileSync(`${directory}/wrangler.jsonc`, JSON.stringify(config));
const build = spawnSync("vite", ["build"], {
  stdio: "inherit",
  env: {
    ...localBinEnvironment(),
    NODE_ENV: "development",
  },
});
if (build.status !== 0) throw new Error("Frontend build failed");
for (const folder of ["celld", "packages", "dist"])
  cpSync(folder, `${directory}/${folder}`, { recursive: true });
mkdirSync(`${directory}/tests/native`, { recursive: true });
cpSync("tests/native/worker.ts", `${directory}/tests/native/worker.ts`);
symlinkSync(resolve("node_modules"), `${directory}/node_modules`, "dir");
const providers = spawn("tsx", ["tests/native/providers.ts"], {
  stdio: "inherit",
  env: {
    ...localBinEnvironment(),
    NATIVE_PROVIDER_PORT: String(providerPort),
  },
});

function startRuntime() {
  return spawn(
    "wrangler",
    [
      "dev",
      "--config",
      `${directory}/wrangler.jsonc`,
      "--ip",
      "127.0.0.1",
      "--port",
      String(runtimePort),
      "--inspector-port",
      "0",
      "--persist-to",
      `${directory}/.wrangler/state`,
      "--local",
      "--show-interactive-dev-session=false",
    ],
    { stdio: "inherit", env: localBinEnvironment() },
  );
}

let runtime = startRuntime();
let frontend: ReturnType<typeof spawn> | undefined;

async function stopRuntime() {
  if (runtime.exitCode !== null) return;
  await new Promise<void>((done) => {
    runtime.once("exit", () => done());
    runtime.kill("SIGINT");
  });
}

async function restart(beforeStart?: () => void) {
  await stopRuntime();
  beforeStart?.();
  runtime = startRuntime();
  await ready();
}

async function ready() {
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    if (runtime.exitCode !== null)
      throw new Error("Native runtime exited before readiness");
    try {
      if ((await fetch(`${runtimeOrigin}/api/health`)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("Native runtime did not start");
}

async function tests(
  args: string[],
  configFile = "playwright.native.config.ts",
) {
  const child = spawn("playwright", ["test", "--config", configFile, ...args], {
    stdio: "inherit",
    env: {
      ...localBinEnvironment(),
      BROWSER_BASE_URL: config.vars.WEB_ORIGIN,
      NATIVE_PROVIDER_ORIGIN: providerOrigin,
    },
  });
  return new Promise<number>((resolveExit, reject) => {
    child.on("error", reject);
    child.on("exit", (code) => resolveExit(code ?? 1));
  });
}

const stop = () => {
  frontend?.kill("SIGINT");
  if (runtime.exitCode === null) runtime.kill("SIGINT");
  providers.kill("SIGINT");
};
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, stop);
try {
  await ready();
  const code = await tests(["--grep-invert", "verify restart persistence"]);
  if (code !== 0) process.exitCode = code;
  else {
    await restart();
    process.exitCode = await tests(["--grep", "verify restart persistence"]);
    if (!process.exitCode)
      process.exitCode = await tests([], "playwright.config.ts");
    if (!process.exitCode) {
      await restart(() => {
        config.vars.WEB_ORIGIN = frontendOrigin;
        writeFileSync(`${directory}/wrangler.jsonc`, JSON.stringify(config));
      });
      frontend = spawn(
        "vite",
        ["--host", "127.0.0.1", "--port", String(frontendPort), "--strictPort"],
        {
          stdio: "inherit",
          env: {
            ...localBinEnvironment(),
            WORKER_API_TARGET: runtimeOrigin,
            WEB_ORIGIN: frontendOrigin,
          },
        },
      );
      const deadline = Date.now() + 30000;
      let connected = false;
      while (Date.now() < deadline && !connected) {
        if (frontend.exitCode !== null)
          throw new Error("Vite exited before readiness");
        try {
          connected = (await fetch(frontendOrigin)).ok;
        } catch {}
        if (!connected) await new Promise((r) => setTimeout(r, 100));
      }
      if (!connected) throw new Error("Vite did not start");
      process.exitCode = await tests([], "playwright.config.ts");
    }
  }
} finally {
  stop();
}
