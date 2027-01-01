// Group-room "Join as" personas and the contacts profile list.
import { describe, expect, it } from "vitest";
import { fixture, qualifyQuickChat } from "./runtime";
import { app } from "../celld/http/app";
import { roomStub } from "../celld/shared/data";
import { unwrap } from "../celld/shared/errors";

type Fixture = Awaited<ReturnType<typeof fixture>>;
type Guest = Awaited<ReturnType<Fixture["guest"]>>;
const post = (f: Fixture, path: string, body: unknown, u: Guest) =>
  app.request(
    `/api${path}`,
    {
      method: "POST",
      headers: {
        Origin: "http://localhost:5173",
        "Content-Type": "application/json",
        Cookie: `charoo_session=${u.token}`,
        "X-CSRF-Token": u.csrf,
      },
      body: JSON.stringify(body),
    },
    f.env,
  );
describe("Group room Join as", () => {
  it("shows the chosen avatar, age and location, never the hidden photo", async () => {
    const f = await fixture(),
      host = await f.guest(),
      visitor = await f.guest();
    const created: any = await (
      await post(
        f,
        "/rooms",
        { type: "SHARED_GROUP", title: "Persona room" },
        host,
      )
    ).json();
    const token = new URL(created.shareUrl).hash.slice(6);
    const knock: any = await (
      await post(
        f,
        "/shared/join",
        { token, persona: { avatar: "banana-cat", age: 30, region: "Manila" } },
        visitor,
      )
    ).json();
    expect(knock.pending).toBe(true);
    const room = roomStub(f.env, created.id);
    unwrap(
      await room.command(host.actor, "join_respond", {
        requestId: knock.requestId,
        accept: true,
      }),
    );
    const snap = unwrap(await room.command(host.actor, "snapshot"));
    const member = snap.participants.find(
      (p: any) => p.id === visitor.actor.userId,
    );
    expect(member).toMatchObject({
      asl: { age: 30, gender: "", region: "Manila" },
      picture: { preset: "banana-cat" },
    });
    expect(
      snap.participants.find((p: any) => p.id === host.actor.userId).asl,
    ).toBeNull();
    const photo = await room.command(host.actor, "picture.download", {
      userId: visitor.actor.userId,
    });
    expect(photo.ok).toBe(false);
  });
  it("lets the host choose how they appear when creating the room", async () => {
    const f = await fixture(),
      host = await f.guest();
    const persona = { avatar: "noodle-owl", age: 41, region: "Cebu" };
    const created: any = await (
      await post(
        f,
        "/rooms",
        { type: "SHARED_GROUP", title: "Host persona", persona },
        host,
      )
    ).json();
    const snap = unwrap(
      await roomStub(f.env, created.id).command(host.actor, "snapshot"),
    );
    expect(
      snap.participants.find((p: any) => p.id === host.actor.userId),
    ).toMatchObject({
      asl: { age: 41, gender: "", region: "Cebu" },
      picture: { preset: "noodle-owl" },
    });
    const bad = await post(
      f,
      "/rooms",
      {
        type: "SHARED_GROUP",
        title: "Host persona",
        persona: { ...persona, avatar: "not-an-avatar" },
      },
      host,
    );
    expect(bad.status).toBe(400);
  });
  it("shows a Discover joiner as the avatar they chose", async () => {
    const f = await fixture(),
      host = await f.guest(true),
      joiner = await f.guest(true);
    const created: any = await (
      await post(
        f,
        "/rooms",
        { type: "AVAILABLE_TONIGHT", title: "Open coffee" },
        host,
      )
    ).json();
    const joined = await post(
      f,
      `/rooms/${created.id}/join`,
      { persona: { avatar: "toast-frog", age: null, region: "Davao" } },
      joiner,
    );
    expect(joined.status).toBe(200);
    const snap = unwrap(
      await roomStub(f.env, created.id).command(host.actor, "snapshot"),
    );
    expect(
      snap.participants.find((p: any) => p.id === joiner.actor.userId),
    ).toMatchObject({
      asl: { age: null, gender: "", region: "Davao" },
      picture: { preset: "toast-frog" },
    });
  });
  it("rejects an invalid persona", async () => {
    const f = await fixture(),
      host = await f.guest(),
      visitor = await f.guest();
    const created: any = await (
      await post(
        f,
        "/rooms",
        { type: "SHARED_GROUP", title: "Persona room" },
        host,
      )
    ).json();
    const token = new URL(created.shareUrl).hash.slice(6);
    const res = await post(
      f,
      "/shared/join",
      { token, persona: { avatar: "not-an-avatar", age: 12, region: "" } },
      visitor,
    );
    expect(res.status).toBe(400);
  });
});

describe("Contacts list", () => {
  it("returns each contact's profile details and photo id, not blocked ones", async () => {
    const f = await fixture(),
      a = await f.guest(true),
      b = await f.guest(true),
      matcher = f.matcher.getByName("charoo");
    await matcher.match(a.actor);
    const match = unwrap(await matcher.match(b.actor));
    if (!("roomId" in match)) throw new Error("Expected match");
    qualifyQuickChat(f, match.roomId, 15);
    const req = unwrap(
      await f.app.command(a.actor, "social.create", {
        kind: "CONTACT",
        targetId: b.actor.userId,
        roomId: match.roomId,
      }),
    );
    unwrap(
      await f.app.command(b.actor, "social.respond", {
        id: req.id,
        accept: true,
      }),
    );
    const get = async () =>
      (await (
        await app.request(
          "/api/contacts",
          { headers: { Cookie: `charoo_session=${a.token}` } },
          f.env,
        )
      ).json()) as any[];
    const [contact] = await get();
    expect(contact).toMatchObject({ id: b.actor.userId, picture_id: null });
    expect(contact).toHaveProperty("bio");
    expect(contact).not.toHaveProperty("profile");
    unwrap(await f.app.command(a.actor, "block", { targetId: b.actor.userId }));
    expect(await get()).toEqual([]);
  });
});
