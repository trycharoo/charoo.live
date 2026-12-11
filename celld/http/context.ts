import type { Context, MiddlewareHandler } from "hono";
import { sValidator } from "@hono/standard-validator";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "@charoo/contracts";
import type { Env } from "../env";
import { first, iso, type Account, type Actor } from "../shared/data";
import { hash } from "../shared/crypto";
import { HttpError, requireThat } from "../shared/errors";

export type HttpEnv = {
  Bindings: Env;
  Variables: {
    actor: Actor | null;
    user: Account;
    session: any;
    input: any;
    requestId: string;
    clientKey: string;
  };
};
export type HttpContext = Context<HttpEnv>;
export const body = (schema: z.ZodType): MiddlewareHandler<HttpEnv> =>
  sValidator("json", schema, (r, c) => {
    if (!r.success) throw new HttpError(400, "Invalid input");
    c.set("input", r.data);
  });
export const actor = (c: HttpContext): Actor => {
  const a = c.get("actor");
  requireThat(a, 401, "Sign in to continue");
  return a;
};
export const uuid = (value: string | undefined) =>
  z
    .string()
    .uuid()
    .transform((value) => value.toLowerCase())
    .parse(value);
function validHttpOrigin(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return (
      parsed.origin === value &&
      (parsed.protocol === "http:" || parsed.protocol === "https:")
    );
  } catch {
    return false;
  }
}

export function parseCorsOrigins(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => validHttpOrigin(entry));
}

export function clientIp(
  env: Pick<Env, "NODE_ENV">,
  headers: Pick<Headers, "get">,
): string | undefined {
  return env.NODE_ENV === "production"
    ? headers.get("CF-Connecting-IP")?.trim() || undefined
    : undefined;
}

export function requestPublicOrigin(
  env: Pick<Env, "WEB_ORIGIN">,
  requestUrl: string,
): string {
  try {
    const parsed = new URL(requestUrl);
    if (parsed.protocol === "https:") return parsed.origin;
  } catch {}
  return env.WEB_ORIGIN;
}

// Browsers treat localhost and 127.0.0.1 as separate origins even when they
// reach the same Vite server. Accept that alias only on the configured port;
// Vite normalizes same-origin fallback-port requests before proxying to the Worker.
export function trustedOrigin(
  env: Pick<Env, "WEB_ORIGIN" | "CORS_ORIGIN" | "NODE_ENV">,
  origin: string | undefined | null,
  requestUrl?: string,
): boolean {
  if (!origin || !validHttpOrigin(origin)) return false;
  const configuredOrigins = [
    ...(validHttpOrigin(env.WEB_ORIGIN) ? [env.WEB_ORIGIN] : []),
    ...parseCorsOrigins(env.CORS_ORIGIN),
  ];
  if (configuredOrigins.includes(origin)) return true;
  if (requestUrl) {
    try {
      const requestOrigin = new URL(requestUrl);
      if (
        requestOrigin.protocol === "https:" &&
        requestOrigin.origin === origin
      )
        return true;
    } catch {}
  }
  if (env.NODE_ENV === "production") return false;
  try {
    const a = new URL(origin),
      loopbacks = new Set(["localhost", "127.0.0.1"]);
    return configuredOrigins.some((configured) => {
      const b = new URL(configured);
      return (
        a.protocol === b.protocol &&
        a.port === b.port &&
        a.hostname !== b.hostname &&
        loopbacks.has(a.hostname) &&
        loopbacks.has(b.hostname)
      );
    });
  } catch {
    return false;
  }
}
export async function session(c: HttpContext) {
  const t = getCookie(c, "charoo_session");
  return t
    ? first(
        c.env,
        "SELECT * FROM sessions WHERE token_hash=? AND expires_at>?",
        [await hash(t), iso()],
      )
    : null;
}
export function sessionCookie(c: HttpContext, value: string, maxAge = 604800) {
  setCookie(c, "charoo_session", value, {
    httpOnly: true,
    secure: c.env.NODE_ENV === "production",
    sameSite: "Lax",
    path: "/",
    maxAge,
  });
}
export function oauthCookie(c: HttpContext, value: string, maxAge = 600) {
  setCookie(c, "charoo_oauth", value, {
    httpOnly: true,
    secure: c.env.NODE_ENV === "production",
    sameSite: "Lax",
    path: "/api/auth/google",
    maxAge,
  });
}
export async function rate(
  c: HttpContext,
  key: string,
  max: number,
  seconds: number,
  message: string,
) {
  requireThat(
    await c.env.RATE_LIMITER.getByName(c.get("clientKey")).limit(
      key,
      max,
      seconds,
    ),
    429,
    message,
  );
}
export async function userRate(
  c: HttpContext,
  key: string,
  max: number,
  seconds: number,
  message: string,
) {
  requireThat(
    await c.env.USER_HUB.getByName(actor(c).userId).limit(key, max, seconds),
    429,
    message,
  );
}
export function socketRequest(c: HttpContext) {
  requireThat(
    trustedOrigin(c.env, c.req.header("Origin"), c.req.url),
    403,
    "Untrusted origin",
  );
  requireThat(
    c.req.header("Upgrade")?.toLowerCase() === "websocket",
    426,
    "Expected WebSocket",
  );
  const a = actor(c),
    headers = new Headers(c.req.raw.headers);
  headers.set("X-Charoo-User", a.userId);
  headers.set("X-Charoo-Session", a.sessionHash);
  return new Request(c.req.raw, { headers });
}
