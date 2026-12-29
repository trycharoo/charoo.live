// App-wide "online now" list pushed over SSE.
import { describe, expect, it, vi } from "vitest";
import { fixture } from "./runtime";
import { app } from "../celld/http/app";
import { unwrap } from "../celld/shared/errors";

const origin = "http://localhost:5173";
type Fixture = Awaited<ReturnType<typeof fixture>>;
type Guest = Awaited<ReturnType<Fixture["guest"]>>;

const presence = (f: Fixture, u: Guest, status = "Online") =>
  app.request(
    "/api/presence",
    {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        Cookie: `charoo_session=${u.token}`,
        "X-CSRF-Token": u.csrf,
      },
      body: JSON.stringify({ status, heartbeat: true }),
    },
    f.env,
  );

async function open(f: Fixture, u: Guest) {
  const res = await app.request(
    "/api/online/stream",
    { headers: { Cookie: `charoo_session=${u.token}` } },
    f.env,
  );
  expect(res.headers.get("Content-Type")).toContain("text/event-stream");
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  return async () => {
    for (;;) {
      const { value } = await reader.read();
      const m = decoder.decode(value).match(/event: online\ndata: (.*)\n/);
      if (m) return JSON.parse(m[1]) as { count: number; users: any[] };
    }
  };
}

describe("Online users SSE", () => {
  it("lists online users, hides blocked pairs and drops users going offline", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval"] });
    try {
      const f = await fixture(),
        a = await f.guest(),
        b = await f.guest(),
        c = await f.guest();
      await f.db
        .prepare("INSERT INTO blocks(user_id,target_id) VALUES(?,?)")
        .bind(c.actor.userId, a.actor.userId)
        .run();
      for (const u of [a, b, c])
        expect((await presence(f, u)).status).toBe(200);

      const next = await open(f, a);
      const first = await next();
      expect(first.users.map((u) => u.displayName).sort()).toEqual(
        [a.name, b.name].sort(),
      );
      expect(first.users.filter((u) => u.self)).toHaveLength(1);
      expect(JSON.stringify(first)).not.toContain(a.actor.userId);

      // Heartbeats alone do not push; going offline pushes once, debounced.
      await presence(f, b);
      await presence(f, b, "Offline");
      const pending = next();
      await vi.advanceTimersByTimeAsync(3000);
      expect((await pending).users.map((u) => u.displayName)).toEqual([a.name]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps people in an open quick chat off the list", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval"] });
    try {
      const f = await fixture(),
        a = await f.guest(),
        b = await f.guest(),
        c = await f.guest(),
        matcher = f.matcher.getByName("charoo");
      for (const u of [a, b, c]) await presence(f, u);
      const next = await open(f, c);
      expect((await next()).count).toBe(3);
      await matcher.match(a.actor);
      expect(unwrap(await matcher.match(b.actor))).toHaveProperty("roomId");
      const pending = next();
      await vi.advanceTimersByTimeAsync(3000);
      expect((await pending).users.map((u) => u.displayName)).toEqual([c.name]);
      // Heartbeats during the chat do not put them back.
      await presence(f, a);
      const again = await open(f, c);
      expect((await again()).count).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("allows at most five streams per user", async () => {
    const f = await fixture(),
      a = await f.guest();
    const get = () =>
      app.request(
        "/api/online/stream",
        { headers: { Cookie: `charoo_session=${a.token}` } },
        f.env,
      );
    for (let i = 0; i < 5; i++) expect((await get()).status).toBe(200);
    expect((await get()).status).toBe(429);
  });

  it("applies a block made while the stream is open", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval"] });
    try {
      const f = await fixture(),
        a = await f.guest(),
        b = await f.guest();
      for (const u of [a, b]) await presence(f, u);
      const next = await open(f, a);
      expect((await next()).users).toHaveLength(2);
      await f.env.DISCOVERY.getByName("charoo").blocksChanged(
        a.actor.userId,
        b.actor.userId,
      );
      // Not blocked in the database yet, so nothing changes...
      await f.db
        .prepare("INSERT INTO blocks(user_id,target_id) VALUES(?,?)")
        .bind(a.actor.userId, b.actor.userId)
        .run();
      await f.env.DISCOVERY.getByName("charoo").blocksChanged(
        a.actor.userId,
        b.actor.userId,
      );
      const pending = next();
      await vi.advanceTimersByTimeAsync(3000);
      expect((await pending).users.map((u) => u.displayName)).toEqual([a.name]);
    } finally {
      vi.useRealTimers();
    }
  });
});
