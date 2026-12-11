import { existsSync, readFileSync } from "node:fs";
import { parse as parseDotEnv } from "dotenv";

export const workerEnvironment = {
  required: ["WEB_ORIGIN", "MESSAGE_KEY"] as const,
  optional: [
    "NODE_ENV",
    "CORS_ORIGIN",
    "EMAIL_FROM",
    "RESEND_API_KEY",
    "MAILPIT_URL",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "MEDIA_SCANNER_URL",
    "MEDIA_SCANNER_TOKEN",
    "LIVEKIT_URL",
    "LIVEKIT_API_KEY",
    "LIVEKIT_API_SECRET",
    "AI_BASE_URL",
    "AI_API_KEY",
    "AI_MODEL",
    "TRUSTED_CLIENT_IP_HEADER",
    "CRAWLER_REQUESTS_PER_MINUTE",
    "ADMIN_NO_AUTH",
  ] as const,
};

export type EnvironmentSource = Record<string, string | undefined>;

export function defaultDevVarsFile(
  processEnvironment: EnvironmentSource = process.env,
): string {
  return (
    processEnvironment.WRANGLER_DEV_VARS_FILE ||
    (existsSync(".dev.vars") ? ".dev.vars" : ".env")
  );
}

export function loadApplicationEnvironment(
  envFile = defaultDevVarsFile(),
  processEnvironment: EnvironmentSource = process.env,
): EnvironmentSource {
  const fileEnvironment = existsSync(envFile)
    ? parseDotEnv(readFileSync(envFile))
    : {};

  return {
    ...fileEnvironment,
    ...processEnvironment,
  };
}

export function selectWorkerEnvironment(
  source: EnvironmentSource,
): Record<string, string> {
  const selected: Record<string, string> = {};
  const missing: string[] = [];

  for (const name of workerEnvironment.required) {
    const value = source[name];

    if (value === undefined || value === "") {
      missing.push(name);
      continue;
    }

    selected[name] = value;
  }

  for (const name of workerEnvironment.optional) {
    const value = source[name];

    if (value !== undefined && value !== "") {
      selected[name] = value;
    }
  }

  if (missing.length > 0) {
    throw new Error(
      `Missing required Worker environment variables: ${missing.join(", ")}`,
    );
  }

  const webOrigin = parseHttpOrigin(
    selected.WEB_ORIGIN,
    "WEB_ORIGIN must be an HTTP origin without a trailing slash",
  );
  if (selected.NODE_ENV === "production" && webOrigin.protocol !== "https:")
    throw new Error("Production WEB_ORIGIN must use HTTPS");
  if (selected.CORS_ORIGIN) {
    for (const raw of selected.CORS_ORIGIN.split(",")) {
      const origin = parseHttpOrigin(
        raw.trim(),
        "CORS_ORIGIN must be a comma-separated list of HTTP origins without trailing slashes",
      );
      if (selected.NODE_ENV === "production" && origin.protocol !== "https:")
        throw new Error("Production CORS_ORIGIN must use HTTPS");
    }
  }
  if (
    !/^[A-Za-z0-9+/]{43}=$/.test(selected.MESSAGE_KEY!) ||
    Buffer.from(selected.MESSAGE_KEY!, "base64").length !== 32 ||
    Buffer.from(selected.MESSAGE_KEY!, "base64").toString("base64") !==
      selected.MESSAGE_KEY
  )
    throw new Error("MESSAGE_KEY must be a base64 encoded 32-byte secret");
  for (const group of [
    ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    ["MEDIA_SCANNER_URL", "MEDIA_SCANNER_TOKEN"],
    ["LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET"],
    ["AI_BASE_URL", "AI_API_KEY", "AI_MODEL"],
  ]) {
    if (
      group.some((name) => selected[name]) &&
      !group.every((name) => selected[name])
    )
      throw new Error(
        `Configure all provider variables together: ${group.join(", ")}`,
      );
  }
  if (selected.NODE_ENV === "production" && selected.MAILPIT_URL)
    throw new Error("MAILPIT_URL is local only");
  return selected;
}

function parseHttpOrigin(value: string, message: string): URL {
  if (!value) throw new Error(message);
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(message);
  }
  if (
    parsed.origin !== value ||
    !["http:", "https:"].includes(parsed.protocol)
  ) {
    throw new Error(message);
  }
  return parsed;
}

const localToolingKeys = new Set([
  "WORKER_PORT",
  "VITE_PORT",
  "CONDUCTOR_PORT",
  "WORKER_API_TARGET",
]);
const allowedWorkerKeys = new Set<string>([
  ...workerEnvironment.required,
  ...workerEnvironment.optional,
]);

export function extraDevVarsKeys(envFile: string): string[] {
  if (!existsSync(envFile)) return [];
  const parsed = parseDotEnv(readFileSync(envFile));
  return Object.keys(parsed).filter(
    (key) => !allowedWorkerKeys.has(key) && !localToolingKeys.has(key),
  );
}
