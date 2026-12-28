import type { Room } from "./durable-objects/room";
import type { AppCoordinator } from "./durable-objects/app";
import type { Matcher } from "./durable-objects/matcher";
import type { UserHub, Discovery, RateLimiter } from "./durable-objects/hubs";
// Keep celld/scripts/env.ts workerEnvironment in sync with Env variables below.
// Keep the structural Durable Object client surface explicit;
// Cloudflare's promise-pipelining conditional types recurse through command payloads.
interface ObjectBinding<T> {
  getByName(name: string): T;
}
type RoomClient = Pick<
  Room,
  | "initialize"
  | "authorize"
  | "preview"
  | "hasParticipant"
  | "command"
  | "closeInternal"
  | "revokePair"
  | "revokeUser"
  | "evidence"
  | "scanAccess"
  | "fetch"
  | "deliver"
  | "sweep"
  | "flush"
>;
type AppClient = Pick<
  AppCoordinator,
  | "pictureScanAccess"
  | "ready"
  | "command"
  | "recoverRoom"
  | "reserveMatch"
  | "deliver"
  | "cleanup"
>;
type MatcherClient = Pick<
  Matcher,
  "match" | "cancel" | "cancelInternal" | "heartbeat" | "status"
>;
type UserClient = Pick<
  UserHub,
  "presence" | "setPresence" | "offline" | "notify" | "limit" | "fetch"
>;
type DiscoveryClient = Pick<
  Discovery,
  "notify" | "fetch" | "seen" | "gone" | "blocksChanged"
>;
type RateClient = Pick<RateLimiter, "limit">;
export interface Env {
  WEB_ORIGIN: string;
  CORS_ORIGIN?: string;
  MESSAGE_KEY: string;
  NODE_ENV?: string;
  EMAIL_FROM?: string;
  RESEND_API_KEY?: string;
  MAILPIT_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  MEDIA_SCANNER_URL?: string;
  MEDIA_SCANNER_TOKEN?: string;
  LIVEKIT_URL?: string;
  LIVEKIT_API_KEY?: string;
  LIVEKIT_API_SECRET?: string;
  AI_BASE_URL?: string;
  AI_API_KEY?: string;
  AI_MODEL?: string;
  CRAWLER_REQUESTS_PER_MINUTE?: string;
  ASSETS?: { fetch(request: Request): Promise<Response> };
  ADMIN_NO_AUTH?: string;
  DB: D1Database;
  MEDIA: R2Bucket;
  JOBS: Queue<Job>;
  ROOM: ObjectBinding<RoomClient>;
  APP: ObjectBinding<AppClient>;
  MATCHER: ObjectBinding<MatcherClient>;
  USER_HUB: ObjectBinding<UserClient>;
  DISCOVERY: ObjectBinding<DiscoveryClient>;
  RATE_LIMITER: ObjectBinding<RateClient>;
}
export type Job = { source: "room" | "app"; id: string; operationId: string };
