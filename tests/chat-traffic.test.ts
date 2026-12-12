// Regression coverage for chat traffic shaping (FR-05): rapid chatting must
// not amplify into per-message D1 reads or close a member's live socket.
import { describe, expect, it, vi } from "vitest";
import { fixture } from "./runtime";
import { unwrap } from "../celld/shared/errors";
import { roomStub, type Actor } from "../celld/shared/data";
import { hash } from "../celld/shared/crypto";
import type { Room } from "../celld/durable-objects/room";
import { ApiError, isTransientError } from "../src/api";

async function groupWithTwoMembers() {
  const f = await fixture(),
    a = await f.guest(),
    b = await f.guest(),
    created = unwrap(
      await f.app.command(a.actor, "room.create", {
        type: "SHARED_GROUP",
        title: "Busy group",
      }),
    ),
    room = roomStub(f.env, created.id),
    tokenHash = await hash(new URL(created.shareUrl).hash.slice(6));
  unwrap(await room.command(b.actor, "join", { tokenHash }));
  const [request] = unwrap(await room.command(a.actor, "join_requests", {}));
  unwrap(
    await room.command(a.actor, "join_respond", {
      requestId: request.id,
      accept: true,
    }),
  );
  // Owner turns slow mode off so the tests can send a realistic burst.
  unwrap(
    await room.command(a.actor, "edit", {
      title: "Busy group",
      description: "",
      slowMode: 0,
    }),
  );
  const state = f.rooms.states.get(`charoo:${created.id}`)!;
  const instance = f.rooms.getByName(`charoo:${created.id}`) as Room;
  return { f, a, b, room, instance, state };
}
async function send(
  room: ReturnType<typeof roomStub>,
  actor: Actor,
  text: string,
) {
  return unwrap(
    await room.command(actor, "message", {
      text,
      clientMessageId: crypto.randomUUID(),
    }),
  );
}
function fakeSocket(actor: Actor) {
  return {
    deserializeAttachment: () => ({ actor }),
    send: vi.fn(),
    close: vi.fn(),
  } as unknown as WebSocket & {
    send: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  };
}
function countQueries(db: { prepare: (sql: string) => unknown }) {
  const seen: string[] = [];
  const original = db.prepare.bind(db);
  vi.spyOn(db, "prepare").mockImplementation((sql: string) => {
    seen.push(sql);
    return original(sql);
  });
  return (pattern: RegExp) => seen.filter((sql) => pattern.test(sql)).length;
}

describe("Chat traffic shaping", () => {
  it("loads a history page with per-sender, not per-message, D1 lookups", async () => {
    const { f, a, b, room } = await groupWithTwoMembers();
    for (let i = 0; i < 30; i++)
      await send(room, i % 2 ? a.actor : b.actor, `Message ${i}`);
    const count = countQueries(f.db);
    const page = unwrap(await room.command(a.actor, "messages"));
    expect(page.messages).toHaveLength(30);
    expect(page.messages[1].name).toBeTruthy();
    // One block check (other sender) and two name lookups (both senders),
    // instead of one of each per message.
    expect(count(/display_name FROM users/)).toBe(2);
    expect(count(/FROM blocks/)).toBeLessThanOrEqual(3);
  });

  it("drops excess typing events without closing the socket or reading D1", async () => {
    const { f, a, instance, state } = await groupWithTwoMembers();
    const ws = fakeSocket(a.actor);
    state.sockets.push(ws);
    const count = countQueries(f.db);
    for (let i = 0; i < 150; i++)
      await instance.webSocketMessage(ws, JSON.stringify({ type: "typing" }));
    expect(ws.close).not.toHaveBeenCalled();
    // Typing is capped at two broadcasts per two seconds, so only those pay
    // for authorization; the rest are rejected by the in-memory limiter.
    expect(count(/FROM sessions/)).toBeLessThanOrEqual(4);
    await instance.webSocketMessage(
      ws,
      JSON.stringify({ type: "message", payload: { text: "forged" } }),
    );
    expect(ws.close).toHaveBeenCalledWith(4001, "Session unavailable");
  });

  it("reuses socket authorization across a burst but still drops removed members", async () => {
    const { f, a, b, room, state } = await groupWithTwoMembers();
    const host = fakeSocket(a.actor),
      member = fakeSocket(b.actor);
    state.sockets.push(host, member);
    const count = countQueries(f.db);
    for (let i = 0; i < 10; i++) await send(room, a.actor, `Burst ${i}`);
    expect(member.send).toHaveBeenCalled();
    // Without the cache each message re-authorized both sockets (2 session
    // reads per message for broadcast alone, plus the sender's command).
    expect(count(/FROM sessions/)).toBeLessThan(10 + 2 * 10);
    unwrap(
      await room.command(a.actor, "moderate", {
        action: "REMOVE",
        targetId: b.actor.userId,
        reason: "Spamming the room",
      }),
    );
    await send(room, a.actor, "After removal");
    expect(member.close).toHaveBeenCalled();
    expect(
      member.send.mock.calls.some((call) =>
        String(call[0]).includes("After removal"),
      ),
    ).toBe(false);
  });

  it("classifies rate limits and outages as transient, access loss as final", () => {
    expect(isTransientError(new ApiError("Too many requests", 429))).toBe(true);
    expect(isTransientError(new ApiError("Unavailable", 503))).toBe(true);
    expect(isTransientError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isTransientError(new ApiError("Forbidden", 403))).toBe(false);
    expect(isTransientError(new ApiError("Not found", 404))).toBe(false);
    expect(isTransientError(new ApiError("Session expired", 401))).toBe(false);
  });
});
