// Quick-chat connection and partner-presence behavior (FR-06).
import { describe, expect, it, vi } from "vitest";
import { fixture } from "./runtime";
import { app } from "../celld/http/app";
import { roomStub, type Actor } from "../celld/shared/data";
import { unwrap } from "../celld/shared/errors";
import type { UserHub } from "../celld/durable-objects/hubs";

const origin = "http://localhost:5173";
type Fixture = Awaited<ReturnType<typeof fixture>>;
type Guest = Awaited<ReturnType<Fixture["guest"]>>;

function request(f: Fixture, path: string, body: unknown, u: Guest) {
  return app.request(
    `/api${path}`,
    {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        Cookie: `charoo_session=${u.token}`,
        "X-CSRF-Token": u.csrf,
      },
      body: JSON.stringify(body),
    },
    f.env,
  );
}
async function matchedPair() {
  const f = await fixture(),
    a = await f.guest(),
    b = await f.guest(),
    matcher = f.matcher.getByName("charoo");
  expect(unwrap(await matcher.match(a.actor))).toMatchObject({ queued: true });
  const { roomId } = unwrap(await matcher.match(b.actor)) as {
    roomId: string;
  };
  expect(roomId).toBeTruthy();
  return { f, a, b, roomId, matcher };
}
async function partnerOnline(f: Fixture, roomId: string, viewer: Actor) {
  const room = unwrap(
    await roomStub(f.env, roomId).command(viewer, "snapshot"),
  );
  return room.participants.find((p: any) => p.id !== viewer.userId).online;
}
function socketFor(f: Fixture, roomId: string, actor: Actor) {
  const ws = {
    deserializeAttachment: () => ({ actor }),
    send: vi.fn(),
    close: vi.fn(),
  };
  f.rooms.states
    .get(`charoo:${roomId}`)!
    .sockets.push(ws as unknown as WebSocket);
  return (type: string) =>
    ws.send.mock.calls.filter(([data]) => JSON.parse(data).type === type)
      .length;
}

describe("Quick-chat connection and presence", () => {
  it("notifies the waiting partner of a match without waiting for the outbox alarm", async () => {
    const f = await fixture(),
      a = await f.guest(),
      b = await f.guest(),
      matcher = f.matcher.getByName("charoo");
    await matcher.match(a.actor);
    const hub = f.users.getByName(a.actor.userId) as unknown as UserHub;
    const notify = vi.spyOn(hub, "notify");
    const { roomId } = unwrap(await matcher.match(b.actor)) as {
      roomId: string;
    };
    // No drain()/alarm has run: the event must already have been delivered.
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ type: "matched", payload: { roomId } }),
    );
    expect(
      await f.db
        .prepare("SELECT 1 FROM app_outbox WHERE id=?")
        .bind(`match-event:${roomId}`)
        .first(),
    ).toBeNull();
  });

  it("marks a closing partner away at once and announces only transitions", async () => {
    const { f, a, b, roomId } = await matchedPair();
    const events = socketFor(f, roomId, b.actor);
    expect(await partnerOnline(f, roomId, b.actor)).toBe(true);

    // Steady heartbeats do not broadcast.
    const beat = { status: "Online", heartbeat: true, roomId };
    expect((await request(f, "/presence", beat, a)).status).toBe(200);
    expect(events("room.changed")).toBe(0);

    // Closing page: away immediately, one notification.
    const leave = { ...beat, leaving: true };
    expect((await request(f, "/presence", leave, a)).status).toBe(200);
    expect(await partnerOnline(f, roomId, b.actor)).toBe(false);
    expect(events("room.changed")).toBe(1);

    // The conversation itself stays open for the partner.
    expect(
      unwrap(await roomStub(f.env, roomId).command(b.actor, "snapshot")).state,
    ).toBe("OPEN");

    // Coming back is announced once.
    expect((await request(f, "/presence", beat, a)).status).toBe(200);
    expect(await partnerOnline(f, roomId, b.actor)).toBe(true);
    expect(events("room.changed")).toBe(2);
  });

  it("marks a closing offline user away in the room", async () => {
    const { f, a, b, roomId } = await matchedPair();
    const leave = {
      status: "Offline",
      heartbeat: true,
      leaving: true,
      roomId,
    };
    expect((await request(f, "/presence", leave, a)).status).toBe(200);
    expect(await partnerOnline(f, roomId, b.actor)).toBe(false);
  });

  it("keeps heartbeats successful after the quick chat has ended", async () => {
    const { f, a, b, roomId } = await matchedPair();
    unwrap(
      await roomStub(f.env, roomId).command(a.actor, "leave", { next: true }),
    );
    // The room is closed server-side; presence is best-effort telemetry and
    // must not fail the client's heartbeat into a false disconnect.
    const beat = { status: "Online", heartbeat: true, roomId };
    expect((await request(f, "/presence", beat, a)).status).toBe(200);
    expect(
      (await request(f, "/presence", { ...beat, leaving: true }, b)).status,
    ).toBe(200);
  });

  it("drops a closing page from the match queue", async () => {
    const f = await fixture(),
      a = await f.guest(),
      matcher = f.matcher.getByName("charoo");
    await matcher.match(a.actor);
    expect((await matcher.status()).queue).toBe(1);
    const leave = { status: "Online", heartbeat: true, leaving: true };
    expect((await request(f, "/presence", leave, a)).status).toBe(200);
    expect((await matcher.status()).queue).toBe(0);
  });
});
