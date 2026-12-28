import { DurableObject } from "cloudflare:workers";
import type { Env } from "../env";
import {
  all,
  authenticate,
  settings,
  eligible,
  type Actor,
} from "../shared/data";
import { result, requireThat } from "../shared/errors";
import { sendSocket, closeSocket } from "../shared/sockets";
import { z } from "@charoo/contracts";
class Hub extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS charoo_values(key TEXT PRIMARY KEY,value TEXT NOT NULL,until INTEGER NOT NULL)",
    );
  }
  protected get(key: string): any {
    const r = this.ctx.storage.sql
      .exec(
        "SELECT value FROM charoo_values WHERE key=? AND until>?",
        key,
        Date.now(),
      )
      .toArray()[0];
    return r ? JSON.parse(r.value as string) : null;
  }
  protected put(key: string, value: any, until: number) {
    this.ctx.storage.sql.exec(
      "INSERT INTO charoo_values(key,value,until) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,until=excluded.until",
      key,
      JSON.stringify(value),
      until,
    );
  }
  protected remove(key: string) {
    this.ctx.storage.sql.exec("DELETE FROM charoo_values WHERE key=?", key);
  }
  async limit(key: string, max: number, seconds: number) {
    const r = this.get(`rate:${key}`) || {
      n: 0,
      until: Date.now() + seconds * 1000,
    };
    r.n++;
    this.put(`rate:${key}`, r, r.until);
    await this.arm();
    return r.n <= max;
  }
  protected async arm() {
    const r = this.ctx.storage.sql
      .exec("SELECT min(until) AS until FROM charoo_values")
      .toArray()[0];
    const due = Number(r?.until) || 0;
    const sockets = this.ctx.getWebSockets().length;
    const next = sockets ? Math.min(due || Infinity, Date.now() + 30000) : due;
    if (next) await this.ctx.storage.setAlarm(Math.max(Date.now() + 100, next));
    else await this.ctx.storage.deleteAlarm();
  }
  protected async connectionLimit(actor: Actor) {
    return this.env.USER_HUB.getByName(actor.userId).limit(
      "socket:discovery",
      20,
      60,
    );
  }
  protected async eventLimit(actor: Actor) {
    return this.env.USER_HUB.getByName(actor.userId).limit(
      "socket:event",
      100,
      60,
    );
  }
  protected async validate(actor: Actor) {
    return authenticate(this.env, actor);
  }
  async notify(event: any) {
    for (const ws of this.ctx.getWebSockets())
      try {
        await this.validate(
          (ws.deserializeAttachment() as { actor: Actor }).actor,
        );
        sendSocket(ws, event);
      } catch {
        ws.close(4001, "Session unavailable");
      }
  }
  async fetch(request: Request) {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket")
      return new Response("Expected WebSocket", { status: 426 });
    const actor = {
      userId: request.headers.get("X-Charoo-User") || "",
      sessionHash: request.headers.get("X-Charoo-Session") || "",
    };
    try {
      await this.validate(actor);
      requireThat(
        await this.connectionLimit(actor),
        429,
        "Socket limit reached",
      );
    } catch {
      return new Response("Session unavailable", { status: 401 });
    }
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ actor });
    await this.arm();
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    try {
      requireThat(
        typeof message === "string" && message.length < 8192,
        400,
        "Invalid event",
      );
      z.object({ type: z.literal("ping") }).parse(
        JSON.parse(message as string),
      );
      const actor = (ws.deserializeAttachment() as { actor: Actor }).actor;
      await this.validate(actor);
      requireThat(await this.eventLimit(actor), 429, "Too many events");
      sendSocket(ws, { type: "pong" });
    } catch {
      ws.close(4001, "Session unavailable");
    }
  }
  async webSocketClose(ws: WebSocket, code: number, reason: string) {
    try {
      ws.close(code, reason);
    } catch {}
    await this.arm();
  }
  async webSocketError(ws: WebSocket) {
    try {
      ws.close(4002, "Reconnect");
    } catch {}
    await this.arm();
  }
  async alarm() {
    this.ctx.storage.sql.exec(
      "DELETE FROM charoo_values WHERE until<=?",
      Date.now(),
    );
    for (const ws of this.ctx.getWebSockets())
      try {
        await this.validate(
          (ws.deserializeAttachment() as { actor: Actor }).actor,
        );
      } catch {
        ws.close(4001, "Session unavailable");
      }
    await this.arm();
  }
}
export class RateLimiter extends Hub {}
type OnlineUser = { id: string; displayName: string; verified: boolean };
type Watcher = {
  viewer: string;
  hidden: Set<string>;
  // False until the viewer's blocks are loaded, so nothing unfiltered is sent.
  ready: boolean;
  writer: WritableStreamDefaultWriter<Uint8Array>;
  ends: number;
};
const ONLINE_LEASE_MS = 90000;
const ONLINE_DEBOUNCE_MS = 3000;
const ONLINE_KEEPALIVE_MS = 30000;
// Streams end so EventSource reconnects and the session is re-authenticated.
const ONLINE_STREAM_MS = 10 * 60000;
const ONLINE_LIST_MAX = 100;
const ONLINE_WATCHERS_MAX = 2000;
const encoder = new TextEncoder();
export class Discovery extends Hub {
  private watchers = new Set<Watcher>();
  private pending?: ReturnType<typeof setTimeout>;
  private keepalive?: ReturnType<typeof setInterval>;
  protected override async validate(actor: Actor) {
    const u = await authenticate(this.env, actor);
    await eligible(this.env, u);
    return u;
  }
  // Called from presence heartbeats; only joins/renames trigger a broadcast.
  async seen(u: OnlineUser) {
    const row = this.ctx.storage.sql
      .exec(
        "SELECT value,until FROM charoo_values WHERE key=? AND until>?",
        `online:${u.id}`,
        Date.now(),
      )
      .toArray()[0];
    const known = row ? (JSON.parse(row.value as string) as OnlineUser) : null;
    const same =
      known?.displayName === u.displayName && known.verified === u.verified;
    // Heartbeats (25s) renew the 90s lease only every other time: this DO is
    // global, so skipping the write and alarm halves its storage load.
    if (same && Number(row?.until) - Date.now() > ONLINE_LEASE_MS / 2) return;
    this.put(`online:${u.id}`, u, Date.now() + ONLINE_LEASE_MS);
    await this.arm();
    if (!same) this.changed();
  }
  async gone(id: string) {
    if (!this.get(`online:${id}`)) return;
    this.remove(`online:${id}`);
    this.changed();
  }
  override async alarm() {
    const rows = () =>
      Number(
        this.ctx.storage.sql
          .exec(
            "SELECT count(*) AS n FROM charoo_values WHERE key LIKE 'online:%'",
          )
          .toArray()[0]?.n,
      );
    const before = rows();
    await super.alarm();
    if (rows() < before) this.changed();
  }
  // A block or unblock changed: reload both people's hidden sets.
  async blocksChanged(a: string, b: string) {
    for (const w of this.watchers)
      if (w.viewer === a || w.viewer === b) await this.loadHidden(w);
    this.changed();
  }
  private async loadHidden(w: Watcher) {
    const blocks = await all<{ user_id: string; target_id: string }>(
      this.env,
      "SELECT user_id,target_id FROM blocks WHERE user_id=? OR target_id=?",
      [w.viewer, w.viewer],
    );
    w.hidden = new Set(
      blocks.map((x) => (x.user_id === w.viewer ? x.target_id : x.user_id)),
    );
    w.ready = true;
  }
  override async fetch(request: Request) {
    if (new URL(request.url).pathname !== "/online")
      return super.fetch(request);
    const viewer = request.headers.get("X-Charoo-User") || "";
    let open = 0;
    for (const w of this.watchers) if (w.viewer === viewer) open++;
    if (!viewer || open >= 5 || this.watchers.size >= ONLINE_WATCHERS_MAX)
      return new Response("Too many streams", { status: 429 });
    const { readable, writable } = new TransformStream<Uint8Array>();
    const w: Watcher = {
      viewer,
      hidden: new Set(),
      ready: false,
      writer: writable.getWriter(),
      ends: Date.now() + ONLINE_STREAM_MS,
    };
    // Reserve the slot before awaiting so concurrent opens respect the cap.
    this.watchers.add(w);
    try {
      await this.loadHidden(w);
    } catch {
      this.drop(w);
      return new Response("Unavailable", { status: 503 });
    }
    request.signal?.addEventListener("abort", () => this.drop(w));
    this.keepalive ??= setInterval(() => this.tick(), ONLINE_KEEPALIVE_MS);
    // retry: a slow reconnect keeps clients from hammering after drops.
    void this.write(w, `retry: 15000\n\n${this.event(w, this.online())}`);
    return new Response(readable, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }
  private online(): OnlineUser[] {
    // shortcut: reads every live row per broadcast; paginate past ~10k online.
    return this.ctx.storage.sql
      .exec(
        "SELECT value FROM charoo_values WHERE key LIKE 'online:%' AND until>?",
        Date.now(),
      )
      .toArray()
      .map((r) => JSON.parse(r.value as string));
  }
  private event(w: Watcher, everyone: OnlineUser[]) {
    const users = everyone
      .filter((u) => !w.hidden.has(u.id))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
    // No ids: an id would let a quick-chat peer be matched to this list and
    // defeat the anonymous-until-reveal rule. `self` marks the viewer.
    return `event: online\ndata: ${JSON.stringify({
      count: users.length,
      users: users.slice(0, ONLINE_LIST_MAX).map((u) => ({
        displayName: u.displayName,
        verified: u.verified,
        self: u.id === w.viewer,
      })),
    })}\n\n`;
  }
  private changed() {
    if (this.pending || !this.watchers.size) return;
    this.pending = setTimeout(() => {
      this.pending = undefined;
      const everyone = this.online();
      for (const w of this.watchers)
        if (w.ready) void this.write(w, this.event(w, everyone));
    }, ONLINE_DEBOUNCE_MS);
  }
  private tick() {
    const now = Date.now();
    for (const w of this.watchers)
      if (w.ends <= now) this.drop(w);
      else void this.write(w, ": keepalive\n\n");
  }
  private async write(w: Watcher, text: string) {
    try {
      await w.writer.write(encoder.encode(text));
    } catch {
      this.drop(w);
    }
  }
  private drop(w: Watcher) {
    if (!this.watchers.delete(w)) return;
    // abort, not close: close waits on writes a stalled client never drains.
    w.writer.abort().catch(() => {});
    if (!this.watchers.size) {
      clearInterval(this.keepalive);
      this.keepalive = undefined;
    }
  }
}
export class UserHub extends Hub {
  protected override async connectionLimit(_actor: Actor) {
    return this.limit("socket:user", 20, 60);
  }
  protected override async eventLimit(_actor: Actor) {
    return this.limit("socket:event", 100, 60);
  }
  async presence(): Promise<{ status: string; availableExpires: boolean }> {
    const p = this.get("presence");
    return {
      status: p
        ? p === "Available Tonight" && !this.get("available")
          ? "Online"
          : p
        : "Offline",
      availableExpires: !!this.get("available"),
    };
  }
  async setPresence(
    actor: Actor,
    input: { status: string; heartbeat: boolean },
  ) {
    return result(async () => {
      const u = await authenticate(this.env, actor);
      requireThat(this.ctx.id.name === u.id, 403, "User unavailable");
      if (input.status === "Offline") {
        this.remove("presence");
        this.remove("available");
        await this.arm();
        return this.presence();
      }
      const cfg = await settings(this.env);
      if (input.status === "Available Tonight") {
        requireThat(
          u.verified,
          403,
          "Verify your email to use Available Tonight",
        );
        requireThat(
          cfg.available_tonight_enabled,
          403,
          "Available Tonight is currently disabled",
        );
      }
      this.ctx.storage.transactionSync(() => {
        if (input.status === "Available Tonight") {
          if (!input.heartbeat && !this.get("available"))
            this.put(
              "available",
              true,
              Date.now() + cfg.available_tonight_duration_hours * 3600000,
            );
        } else this.remove("available");
        this.put(
          "presence",
          input.status === "Available Tonight" && this.get("available")
            ? "Available Tonight"
            : "Online",
          Date.now() + 90000,
        );
      });
      await this.arm();
      return this.presence();
    });
  }
  async offline(sessionHash?: string) {
    this.remove("presence");
    this.remove("available");
    for (const ws of this.ctx.getWebSockets())
      try {
        if (
          sessionHash &&
          (ws.deserializeAttachment() as { actor: Actor }).actor.sessionHash !==
            sessionHash
        )
          continue;
        ws.send(JSON.stringify({ type: "session.revoked" }));
        ws.close(4001, "Session unavailable");
      } catch {}
    await this.arm();
  }
  protected override async validate(actor: Actor) {
    requireThat(this.ctx.id.name === actor.userId, 403, "User unavailable");
    return authenticate(this.env, actor);
  }
}
