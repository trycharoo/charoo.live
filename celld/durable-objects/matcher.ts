import { DurableObject } from "cloudflare:workers";
import type { Env } from "../env";
import {
  all,
  first,
  run,
  user,
  authenticate,
  settings,
  blocked,
  hub,
  coordinator,
  roomStub,
  type Actor,
} from "../shared/data";
import { result, requireThat, unwrap, type Result } from "../shared/errors";
import { QUICK_CHAT_SEARCH_TIMEOUT_MS } from "@charoo/contracts";
export type MatchSearch = {
  maxKm: number | null;
  at: { lat: number; lon: number } | null;
  minAge?: number | null;
  maxAge?: number | null;
};
type Waiting = {
  lat: number | null;
  lon: number | null;
  max_km: number | null;
  age: number | null;
  min_age: number | null;
  max_age: number | null;
};
// Each person's age range must accept the other's profile age. Age is
// optional, so a person without one never passes an active range.
export function agesFit(
  me: { age: number | null; minAge?: number | null; maxAge?: number | null },
  other: Pick<Waiting, "age" | "min_age" | "max_age">,
) {
  const accepts = (
    age: number | null,
    min: number | null | undefined,
    max: number | null | undefined,
  ) =>
    (min == null && max == null) ||
    (age != null && age >= (min ?? 0) && age <= (max ?? Infinity));
  return (
    accepts(other.age, me.minAge, me.maxAge) &&
    accepts(me.age, other.min_age, other.max_age)
  );
}
// Great-circle distance in km.
export function distanceKm(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
) {
  const rad = Math.PI / 180,
    dLat = (b.lat - a.lat) * rad,
    dLon = (b.lon - a.lon) * rad,
    h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
// Both people's limits must allow the pair. A limit needs both locations;
// shortcut: an unknown location (no Cloudflare geo, e.g. unit tests) ignores
// limits rather than blocking every match.
export function withinReach(
  me: MatchSearch,
  other: { lat: number | null; lon: number | null; max_km: number | null },
) {
  const limit = Math.min(me.maxKm ?? Infinity, other.max_km ?? Infinity);
  if (limit === Infinity || !me.at || other.lat == null || other.lon == null)
    return true;
  return distanceKm(me.at, { lat: other.lat, lon: other.lon }) <= limit;
}
export class Matcher extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS charoo_waiting(user_id TEXT PRIMARY KEY,queued_at INTEGER NOT NULL,until INTEGER NOT NULL)",
    );
    // Added after launch: approximate location and distance limit per search.
    const cols = ctx.storage.sql
      .exec("SELECT name FROM pragma_table_info('charoo_waiting')")
      .toArray()
      .map((r) => r.name);
    if (!cols.includes("lat"))
      ctx.storage.sql.exec(
        "ALTER TABLE charoo_waiting ADD COLUMN lat REAL; ALTER TABLE charoo_waiting ADD COLUMN lon REAL; ALTER TABLE charoo_waiting ADD COLUMN max_km REAL",
      );
    // Added later: profile age and age range per search.
    if (!cols.includes("age"))
      ctx.storage.sql.exec(
        "ALTER TABLE charoo_waiting ADD COLUMN age INTEGER; ALTER TABLE charoo_waiting ADD COLUMN min_age INTEGER; ALTER TABLE charoo_waiting ADD COLUMN max_age INTEGER",
      );
  }
  async status() {
    return {
      queue: Number(
        this.ctx.storage.sql
          .exec(
            "SELECT count(*) AS n FROM charoo_waiting WHERE until>?",
            Date.now(),
          )
          .toArray()[0]!.n,
      ),
    };
  }
  async match(
    actor: Actor,
    search: MatchSearch = { maxKm: null, at: null },
  ): Promise<
    Result<{ roomId: string } | { queued: true } | { timedOut: true }>
  > {
    return this.ctx.blockConcurrencyWhile(() =>
      result(async () => {
        const env = this.env,
          u = await authenticate(env, actor),
          cfg = await settings(env);
        requireThat(
          u.verified || cfg.guest_access_enabled,
          403,
          "Guest matching disabled",
        );
        requireThat(
          (await hub(env, u.id).presence()).status !== "Offline",
          403,
          "Go online first",
        );
        const active = await first(
          env,
          "SELECT room_id FROM active_matches WHERE user_id=?",
          [u.id],
        );
        if (active) {
          const room = await roomStub(env, active.room_id).authorize(actor);
          if (room.ok) return { roomId: active.room_id };
          await coordinator(env).recoverRoom(active.room_id);
          const recovered = await roomStub(env, active.room_id).authorize(
            actor,
          );
          if (recovered.ok) return { roomId: active.room_id };
          if (recovered.status === 410)
            await roomStub(env, active.room_id).sweep();
          const index = await first(
            env,
            "SELECT state FROM room_index WHERE id=?",
            [active.room_id],
          );
          if (!index || index.state === "OPEN") {
            if (recovered.status === 403) {
              // Stale pointer at a room the user can no longer enter
              // (blocked peer, removed, suspended). Drop it and queue fresh
              // instead of surfacing "Conversation unavailable".
              await run(env, "DELETE FROM active_matches WHERE user_id=?", [
                u.id,
              ]);
            } else unwrap(recovered);
          } else
            await run(env, "DELETE FROM active_matches WHERE user_id=?", [
              u.id,
            ]);
        }
        const now = Date.now();
        const existingQueue = this.ctx.storage.sql
          .exec("SELECT queued_at FROM charoo_waiting WHERE user_id=?", u.id)
          .toArray()[0];
        if (
          existingQueue &&
          now - Number(existingQueue.queued_at) >= QUICK_CHAT_SEARCH_TIMEOUT_MS
        ) {
          this.ctx.storage.sql.exec(
            "DELETE FROM charoo_waiting WHERE user_id=?",
            u.id,
          );
          await this.arm();
          return { timedOut: true };
        }
        const queuedAt = existingQueue ? Number(existingQueue.queued_at) : now;
        // The server's copy of the profile age, never a client claim.
        const myAge = u.profile?.age ?? null;
        const leaseUntil = Math.min(
          now + 90000,
          queuedAt + QUICK_CHAT_SEARCH_TIMEOUT_MS,
        );
        this.ctx.storage.sql.exec(
          "INSERT INTO charoo_waiting(user_id,queued_at,until,lat,lon,max_km,age,min_age,max_age) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET until=excluded.until,lat=excluded.lat,lon=excluded.lon,max_km=excluded.max_km,age=excluded.age,min_age=excluded.min_age,max_age=excluded.max_age",
          u.id,
          queuedAt,
          leaseUntil,
          search.at?.lat ?? null,
          search.at?.lon ?? null,
          search.maxKm,
          myAge,
          search.minAge ?? null,
          search.maxAge ?? null,
        );
        for (const row of this.ctx.storage.sql
          .exec(
            "SELECT user_id,queued_at,lat,lon,max_km,age,min_age,max_age FROM charoo_waiting WHERE until>? AND queued_at>? ORDER BY queued_at,user_id LIMIT 200",
            now,
            now - QUICK_CHAT_SEARCH_TIMEOUT_MS,
          )
          .toArray()) {
          const id = row.user_id as string;
          if (id === u.id) continue;
          if (!withinReach(search, row as any)) continue;
          if (!agesFit({ ...search, age: myAge }, row as any)) continue;
          if (
            Date.now() - Number(row.queued_at) >=
            QUICK_CHAT_SEARCH_TIMEOUT_MS
          ) {
            this.ctx.storage.sql.exec(
              "DELETE FROM charoo_waiting WHERE user_id=?",
              id,
            );
            continue;
          }
          if ((await hub(env, id).presence()).status === "Offline") {
            this.ctx.storage.sql.exec(
              "DELETE FROM charoo_waiting WHERE user_id=?",
              id,
            );
            continue;
          }
          const expiresAt =
            Math.min(queuedAt, Number(row.queued_at)) +
            QUICK_CHAT_SEARCH_TIMEOUT_MS;
          const reservation = await coordinator(env).reserveMatch(
            u.id,
            id,
            expiresAt,
          );
          if (!reservation.ok) {
            if (Date.now() >= expiresAt) {
              if (Date.now() >= queuedAt + QUICK_CHAT_SEARCH_TIMEOUT_MS) {
                this.ctx.storage.sql.exec(
                  "DELETE FROM charoo_waiting WHERE user_id=?",
                  u.id,
                );
                await this.arm();
                return { timedOut: true };
              }
              this.ctx.storage.sql.exec(
                "DELETE FROM charoo_waiting WHERE user_id=?",
                id,
              );
              continue;
            }
            if (reservation.status >= 500) throw new Error(reservation.message);
            continue;
          }
          this.ctx.storage.sql.exec(
            "DELETE FROM charoo_waiting WHERE user_id IN (?,?)",
            u.id,
            id,
          );
          await this.arm();
          return reservation.value;
        }
        if (Date.now() >= queuedAt + QUICK_CHAT_SEARCH_TIMEOUT_MS) {
          this.ctx.storage.sql.exec(
            "DELETE FROM charoo_waiting WHERE user_id=?",
            u.id,
          );
          await this.arm();
          return { timedOut: true };
        }
        await this.arm();
        return { queued: true };
      }),
    );
  }
  async cancel(actor: Actor) {
    return this.ctx.blockConcurrencyWhile(() =>
      result(async () => {
        await authenticate(this.env, actor);
        this.ctx.storage.sql.exec(
          "DELETE FROM charoo_waiting WHERE user_id=?",
          actor.userId,
        );
        await this.arm();
        return null;
      }),
    );
  }
  async cancelInternal(id: string) {
    this.ctx.storage.sql.exec("DELETE FROM charoo_waiting WHERE user_id=?", id);
    await this.arm();
  }
  async heartbeat(id: string) {
    const row = this.ctx.storage.sql
      .exec("SELECT queued_at FROM charoo_waiting WHERE user_id=?", id)
      .toArray()[0];
    const now = Date.now();
    if (row && now - Number(row.queued_at) >= QUICK_CHAT_SEARCH_TIMEOUT_MS) {
      this.ctx.storage.sql.exec(
        "DELETE FROM charoo_waiting WHERE user_id=?",
        id,
      );
    } else if (row) {
      this.ctx.storage.sql.exec(
        "UPDATE charoo_waiting SET until=? WHERE user_id=?",
        Math.min(
          now + 90000,
          Number(row.queued_at) + QUICK_CHAT_SEARCH_TIMEOUT_MS,
        ),
        id,
      );
    }
    await this.arm();
  }
  private async arm() {
    const r = this.ctx.storage.sql
      .exec("SELECT min(until) AS due FROM charoo_waiting")
      .toArray()[0];
    if (r?.due)
      await this.ctx.storage.setAlarm(
        Math.max(Date.now() + 100, Number(r.due)),
      );
    else await this.ctx.storage.deleteAlarm();
  }
  async alarm() {
    this.ctx.storage.sql.exec(
      "DELETE FROM charoo_waiting WHERE until<=?",
      Date.now(),
    );
    await this.arm();
  }
}
