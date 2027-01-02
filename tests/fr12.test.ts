import { profileSchema } from "@charoo/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../celld/http/app";
import { iso, roomStub, type Actor } from "../celld/shared/data";
import { unwrap } from "../celld/shared/errors";
import { fixture } from "./runtime";

type Fixture = Awaited<ReturnType<typeof fixture>>;
type Guest = Awaited<ReturnType<Fixture["guest"]>>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-12T10:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function quickChat() {
  const f = await fixture(),
    a = await f.guest(),
    b = await f.guest(),
    matcher = f.matcher.getByName("charoo");
  unwrap(await matcher.match(a.actor));
  const match = unwrap(await matcher.match(b.actor));
  if (!("roomId" in match)) throw new Error("Expected a quick chat");
  const roomId = match.roomId as string;
  return { f, a, b, roomId, room: roomStub(f.env, roomId) };
}
type Chat = Awaited<ReturnType<typeof quickChat>>;

async function send(chat: Chat, owner: Guest, count: number) {
  for (let i = 0; i < count; i++) {
    vi.setSystemTime(Date.now() + 3001);
    unwrap(
      await chat.room.command(owner.actor, "message", {
        text: `A different thought about our conversation ${crypto.randomUUID()}`,
        clientMessageId: crypto.randomUUID(),
      }),
    );
  }
}
// Alternate senders, starting with `first`: each message after the other
// person's is one FR-12 exchange.
async function talk(chat: Chat, messages: number, first = chat.a) {
  for (let i = 0; i < messages; i++)
    await send(chat, i % 2 === (first === chat.a ? 0 : 1) ? chat.a : chat.b, 1);
}
async function snapshot(chat: Chat, owner = chat.a) {
  return unwrap(await chat.room.command(owner.actor, "snapshot"));
}
async function setProfile(f: Fixture, actor: Actor, visibility: string) {
  const row = await f.db
    .prepare("SELECT profile FROM users WHERE id=?")
    .bind(actor.userId)
    .first();
  const profile = {
    ...JSON.parse(row.profile),
    age: 25,
    gender: "Woman",
    region: "Manila",
    aslVisibility: visibility,
  };
  await f.db
    .prepare("UPDATE users SET profile=? WHERE id=?")
    .bind(JSON.stringify(profile), actor.userId)
    .run();
}
async function http(
  f: Fixture,
  path: string,
  owner?: Guest,
  method = "GET",
  body?: unknown,
  headers: Record<string, string> = {},
) {
  return app.request(
    path.startsWith("/api/") ? path : `/api${path}`,
    {
      method,
      headers: {
        Origin: f.env.WEB_ORIGIN,
        "Content-Type": "application/json",
        ...(owner
          ? {
              Cookie: `charoo_session=${owner.token}`,
              "X-CSRF-Token": owner.csrf,
            }
          : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    f.env,
  );
}

async function addPicture(f: Fixture, owner: Guest, value = 7) {
  const picture = unwrap(
    await f.app.command(owner.actor, "picture.init", {
      mime: "image/png",
      size: 12,
    }),
  );
  const upload = unwrap(
    await f.app.command(owner.actor, "picture.upload.begin", {
      id: picture.id,
    }),
  );
  await f.env.MEDIA.put(upload.object_key, new Uint8Array(12).fill(value), {
    httpMetadata: { contentType: "image/png" },
  });
  unwrap(
    await f.app.command(owner.actor, "picture.upload.finish", {
      id: picture.id,
      attempt: upload.attempt,
    }),
  );
  // Domain fixture: HTTP validation is covered by profile-upload.test.ts.
  unwrap(
    await f.app.command(owner.actor, "picture.complete", {
      id: picture.id,
      attempt: upload.attempt,
      key: upload.object_key,
    }),
  );
  return { ...picture, bytes: new Uint8Array(12).fill(value) };
}
async function makeEligible(chat: Chat) {
  await talk(chat, 16);
}

describe("FR-12 quick-chat disclosure", () => {
  it("locks quick-chat pictures until the profile card is shown", async () => {
    const chat = await quickChat(),
      init = () =>
        chat.room.command(chat.a.actor, "attachment.init", {
          name: "photo.jpg",
          mime: "image/jpeg",
          size: 10,
        });
    expect((await init()).ok).toBe(false);
    await talk(chat, 6);
    await snapshot(chat);
    expect((await init()).ok).toBe(true);
  });
  it("replaces Stranger with each person's name after ASL unlocks, regardless of visibility", async () => {
    const chat = await quickChat();
    await setProfile(chat.f, chat.a.actor, "public");
    await setProfile(chat.f, chat.b.actor, "private");
    for (const [owner, name] of [
      [chat.a, "Alex Rivera"],
      [chat.b, "Sam Cruz"],
    ] as const)
      await chat.f.db
        .prepare("UPDATE users SET display_name=? WHERE id=?")
        .bind(name, owner.actor.userId)
        .run();
    await talk(chat, 5);
    const names = async (owner: Guest) => {
      const snap = await snapshot(chat, owner);
      const list = unwrap(await chat.room.command(owner.actor, "messages"));
      return {
        people: snap.participants.map((p: any) => p.name),
        senders: new Set(list.messages.map((m: any) => m.name)),
      };
    };
    // Before five exchanges, nobody is named.
    expect((await names(chat.b)).people).toEqual(["Stranger", "Stranger"]);
    await send(chat, chat.b, 1);
    // Each person sees the other's name; their own stays "Stranger".
    const seenByB = await names(chat.b);
    expect(seenByB.people).toContain("Alex Rivera");
    expect(seenByB.people).not.toContain("Sam Cruz");
    expect([...seenByB.senders].sort()).toEqual(["Alex Rivera", "Stranger"]);
    const seenByA = await names(chat.a);
    expect(seenByA.people).toContain("Sam Cruz");
    expect(seenByA.people).not.toContain("Alex Rivera");
  });

  it("uses the profile photo in quick chat even when a premade avatar is saved for group rooms", async () => {
    const chat = await quickChat();
    await addPicture(chat.f, chat.a);
    await addPicture(chat.f, chat.b, 9);
    const row = await chat.f.db
      .prepare("SELECT profile FROM users WHERE id=?")
      .bind(chat.a.actor.userId)
      .first();
    await chat.f.db
      .prepare("UPDATE users SET profile=? WHERE id=?")
      .bind(
        JSON.stringify({
          ...JSON.parse(row.profile),
          quickChatAvatar: "sneaker-shark",
        }),
        chat.a.actor.userId,
      )
      .run();
    await talk(chat, 5);
    expect((await snapshot(chat, chat.b)).pictureSharing.participants).toEqual(
      [],
    );
    await send(chat, chat.b, 1);
    // Quick chat ignores the premade choice: both see the real photos.
    for (const [viewer, owner] of [
      [chat.b, chat.a],
      [chat.a, chat.b],
    ] as const) {
      const shown = (
        await snapshot(chat, viewer)
      ).pictureSharing.participants.find(
        (p: any) => p.id === owner.actor.userId,
      );
      expect(shown).not.toHaveProperty("preset");
      expect((await http(chat.f, shown.url, viewer)).status).toBe(200);
    }
  });

  it.each(["expired", "banned", "suspended"] as const)(
    "hides an unavailable owner's public ASL before cleanup (%s)",
    async (state) => {
      const chat = await quickChat();
      await setProfile(chat.f, chat.a.actor, "public");
      await setProfile(chat.f, chat.b.actor, "public");
      await talk(chat, 6);
      expect(
        (await snapshot(chat, chat.b)).participants.find(
          (p: any) => p.id === chat.a.actor.userId,
        ).asl.age,
      ).toBe(25);
      if (state === "expired")
        await chat.f.db
          .prepare("UPDATE users SET guest_expires_at=? WHERE id=?")
          .bind(iso(Date.now() - 1), chat.a.actor.userId)
          .run();
      else if (state === "banned")
        await chat.f.db
          .prepare("UPDATE users SET banned=1 WHERE id=?")
          .bind(chat.a.actor.userId)
          .run();
      else
        await chat.f.db
          .prepare("UPDATE users SET suspended_until=? WHERE id=?")
          .bind(iso(Date.now() + 60000), chat.a.actor.userId)
          .run();
      const result = await snapshot(chat, chat.b);
      expect(result.asl_revealed).toBe(true);
      expect(
        result.participants.find((p: any) => p.id === chat.a.actor.userId).asl,
      ).toBeNull();
      expect(
        result.participants.find((p: any) => p.id === chat.b.actor.userId).asl
          .age,
      ).toBe(25);
    },
  );

  it.each([
    [10, 0, 0],
    [10, 4, 0],
    [0, 0, 5],
  ])(
    "keeps ASL and picture invitations hidden with %i/%i monologue messages and %i alternating",
    async (a, b, alternating) => {
      const chat = await quickChat();
      await setProfile(chat.f, chat.a.actor, "public");
      await setProfile(chat.f, chat.b.actor, "public");
      // Back-to-back messages from one person are not exchanges.
      await send(chat, chat.a, a);
      await send(chat, chat.b, b);
      await talk(chat, alternating);
      for (const viewer of [chat.a, chat.b]) {
        const state = await snapshot(chat, viewer);
        expect(state.asl_revealed).toBe(false);
        expect(state.participants.every((p: any) => p.asl === null)).toBe(true);
        expect(state.pictureSharing.eligible).toBe(false);
        expect(state.pictureSharing.participants).toEqual([]);
      }
    },
  );

  it("reveals ASL at five exchanges regardless of visibility, without room-age or legacy setting gates", async () => {
    const chat = await quickChat();
    await setProfile(chat.f, chat.a.actor, "public");
    await setProfile(chat.f, chat.b.actor, "private");
    const settings = JSON.parse(
      (await chat.f.db.prepare("SELECT value FROM settings").first()).value,
    );
    Object.assign(settings, {
      minimum_messages_per_user: 100,
      asl_reveal_threshold: 200,
      asl_minimum_duration_seconds: 3600,
    });
    await chat.f.db
      .prepare("UPDATE settings SET value=?")
      .bind(JSON.stringify(settings))
      .run();
    await talk(chat, 5);
    expect((await snapshot(chat)).asl_revealed).toBe(false);
    await send(chat, chat.b, 1);
    const a = await snapshot(chat),
      b = await snapshot(chat, chat.b);
    expect(a.asl_revealed).toBe(true);
    // Quick chat shows the profile regardless of the ASL visibility setting.
    for (const [snap, other] of [
      [a, chat.b],
      [b, chat.a],
    ] as const)
      expect(
        snap.participants.find((p: any) => p.id === other.actor.userId).asl,
      ).toEqual({ age: 25, gender: "Woman", region: "Manila" });
    expect(a.pictureSharing.eligible).toBe(false);
    expect(a.pictureSharing.participants).toEqual([]);
  });

  it("normalizes an old early ASL reveal against the five-exchange requirement", async () => {
    const chat = await quickChat();
    await setProfile(chat.f, chat.a.actor, "public");
    await setProfile(chat.f, chat.b.actor, "public");
    await talk(chat, 2);
    const state = chat.f.rooms.states.get(`charoo:${chat.roomId}`)!;
    const meta = JSON.parse(
      state.database.prepare("SELECT data FROM charoo_meta").get()!
        .data as string,
    );
    // Older deployments could reveal after one each under lowered admin settings.
    meta.asl_revealed = true;
    state.database
      .prepare("UPDATE charoo_meta SET data=?")
      .run(JSON.stringify(meta));
    for (const viewer of [chat.a, chat.b]) {
      const current = await snapshot(chat, viewer);
      expect(current.asl_revealed).toBe(false);
      expect(current.participants.every((p: any) => p.asl === null)).toBe(true);
    }
    await talk(chat, 4);
    const current = await snapshot(chat);
    expect(current.asl_revealed).toBe(true);
    expect(current.participants.every((p: any) => p.asl !== null)).toBe(true);
  });

  it("ignores legacy per-person message counts from before the exchange rule", async () => {
    const chat = await quickChat();
    chat.f.rooms.states
      .get(`charoo:${chat.roomId}`)!
      .database.prepare(
        "UPDATE charoo_participants SET data=json_remove(json_set(data,'$.meaningful_count',10),'$.reply_count')",
      )
      .run();
    const current = await snapshot(chat);
    expect(current.asl_revealed).toBe(false);
    expect(current.pictureSharing.eligible).toBe(false);
    await talk(chat, 6);
    expect((await snapshot(chat)).asl_revealed).toBe(true);
  });

  it("requires 15 exchanges for pictures even when one participant has sent twenty", async () => {
    const chat = await quickChat();
    await send(chat, chat.a, 20);
    await talk(chat, 14, chat.b);
    const state = await snapshot(chat);
    expect(state.asl_revealed).toBe(true);
    expect(state.pictureSharing.eligible).toBe(false);
    expect(state.pictureSharing.participants).toEqual([]);
  });

  it("counts only replies: not openers, stable-ID retries, back-to-back messages or failed writes", async () => {
    const chat = await quickChat();
    const message = (
      owner: Guest,
      text: string,
      clientMessageId = crypto.randomUUID(),
      replyTo?: string,
    ) =>
      chat.room.command(owner.actor, "message", {
        text,
        clientMessageId,
        ...(replyTo ? { replyTo } : {}),
      });
    // Counts are not in the snapshot (no hints), so read the room's own state.
    const total = async () =>
      chat.f.rooms.states
        .get(`charoo:${chat.roomId}`)!
        .database.prepare("SELECT data FROM charoo_participants")
        .all()
        .reduce(
          (n: number, row: any) => n + (JSON.parse(row.data).reply_count ?? 0),
          0,
        );
    const retry = crypto.randomUUID();
    unwrap(await message(chat.a, "hi", retry));
    unwrap(await message(chat.a, "hi", retry));
    unwrap(await message(chat.a, "you there?"));
    expect(
      await message(chat.b, "failed", undefined, crypto.randomUUID()),
    ).toMatchObject({ ok: false });
    expect(await total()).toBe(0);
    const reply = crypto.randomUUID();
    unwrap(await message(chat.b, "hey", reply));
    unwrap(await message(chat.b, "hey", reply));
    unwrap(await message(chat.b, "ok"));
    expect(await total()).toBe(1);
    expect((await snapshot(chat)).asl_revealed).toBe(false);
  });

  it("delivers both pictures at 5 exchanges (blurred client-side), lightens at 10, marks them eligible at 15, and never before 5", async () => {
    const chat = await quickChat();
    const aPicture = await addPicture(chat.f, chat.a);
    const bPicture = await addPicture(chat.f, chat.b, 9);
    await talk(chat, 5);
    for (const viewer of [chat.a, chat.b]) {
      const early = await snapshot(chat, viewer);
      expect(early.pictureSharing.eligible).toBe(false);
      expect(early.pictureSharing.participants).toEqual([]);
      const other = viewer === chat.a ? chat.b : chat.a;
      expect(
        (
          await http(
            chat.f,
            `/rooms/${chat.roomId}/pictures/${other.actor.userId}/content`,
            viewer,
          )
        ).status,
      ).toBe(404);
    }
    await send(chat, chat.b, 1);
    // Five exchanges: the URL is delivered, but the sharp reveal is not yet eligible.
    const blurred = await snapshot(chat, chat.a);
    expect(blurred.pictureSharing.eligible).toBe(false);
    expect(blurred.pictureSharing.lighter).toBe(false);
    expect(blurred.pictureSharing.participants.map((p: any) => p.id)).toContain(
      chat.b.actor.userId,
    );
    // Ten exchanges: lighter blur, still not the sharp reveal.
    await talk(chat, 5);
    const halfway = await snapshot(chat, chat.a);
    expect(halfway.pictureSharing).toMatchObject({
      eligible: false,
      lighter: true,
    });
    await talk(chat, 5, chat.b);
    for (const [viewer, owner, picture] of [
      [chat.b, chat.a, aPicture],
      [chat.a, chat.b, bPicture],
    ] as const) {
      const state = await snapshot(chat, viewer);
      expect(state.pictureSharing).toMatchObject({
        eligible: true,
        self: { hasPicture: true },
      });
      expect(state.pictureSharing.self).not.toHaveProperty("decision");
      const shown = state.pictureSharing.participants.find(
        (p: any) => p.id === owner.actor.userId,
      );
      expect(shown.url).toBe(
        `/api/rooms/${chat.roomId}/pictures/${owner.actor.userId}/content?pictureId=${picture.id}`,
      );
      expect((await http(chat.f, shown.url, viewer)).status).toBe(200);
    }
  });

  it("notifies both at 15 exchanges when only one has a picture, without inventing a missing picture", async () => {
    const chat = await quickChat();
    await addPicture(chat.f, chat.a);
    await makeEligible(chat);
    expect((await snapshot(chat)).pictureSharing).toMatchObject({
      eligible: true,
      self: { hasPicture: true },
    });
    const b = await snapshot(chat, chat.b);
    expect(b.pictureSharing).toMatchObject({
      eligible: true,
      self: { hasPicture: false },
    });
    expect(b.pictureSharing.participants.map((p: any) => p.id)).toEqual([
      chat.a.actor.userId,
    ]);
    expect(
      (
        await http(
          chat.f,
          `/rooms/${chat.roomId}/pictures/${chat.b.actor.userId}/content`,
          chat.a,
        )
      ).status,
    ).toBe(404);
  });

  it("serves the owner's latest picture and rejects a stale URL after a replacement", async () => {
    const chat = await quickChat();
    await addPicture(chat.f, chat.a);
    await makeEligible(chat);
    const urlFor = async () =>
      (await snapshot(chat, chat.b)).pictureSharing.participants.find(
        (p: any) => p.id === chat.a.actor.userId,
      ).url;
    const previousUrl = await urlFor();
    await addPicture(chat.f, chat.a, 13);
    const latestUrl = await urlFor();
    expect(latestUrl).not.toBe(previousUrl);
    expect((await http(chat.f, previousUrl, chat.b)).status).toBe(409);
    expect((await http(chat.f, latestUrl, chat.b)).status).toBe(200);
  });

  it.each(["leave", "block", "expiry"] as const)(
    "revokes picture retrieval after %s",
    async (revocation) => {
      const chat = await quickChat();
      await addPicture(chat.f, chat.a);
      await makeEligible(chat);
      const path = `/rooms/${chat.roomId}/pictures/${chat.a.actor.userId}/content`;
      expect((await http(chat.f, path, chat.b)).status).toBe(200);
      if (revocation === "leave")
        unwrap(await chat.room.command(chat.a.actor, "leave"));
      if (revocation === "block")
        unwrap(
          await chat.f.app.command(chat.a.actor, "block", {
            targetId: chat.b.actor.userId,
          }),
        );
      if (revocation === "expiry") {
        const state = chat.f.rooms.states.get(`charoo:${chat.roomId}`)!;
        const meta = JSON.parse(
          state.database.prepare("SELECT data FROM charoo_meta").get()!
            .data as string,
        );
        meta.expires_at = iso(Date.now() - 1);
        state.database
          .prepare("UPDATE charoo_meta SET data=?")
          .run(JSON.stringify(meta));
      }
      expect((await http(chat.f, path, chat.b)).status).toBeGreaterThanOrEqual(
        400,
      );
      if (revocation === "leave") {
        const c = await chat.f.guest();
        const matcher = chat.f.matcher.getByName("charoo");
        unwrap(await matcher.match(chat.a.actor));
        const matched = unwrap(await matcher.match(c.actor));
        if (!("roomId" in matched))
          throw new Error("Expected a new quick chat");
        const fresh = unwrap(
          await roomStub(chat.f.env, matched.roomId).command(
            chat.a.actor,
            "snapshot",
          ),
        );
        expect(fresh.asl_revealed).toBe(false);
        expect(fresh).not.toHaveProperty("aslProgress");
        expect(fresh.pictureSharing).toMatchObject({
          eligible: false,
          participants: [],
        });
      }
    },
  );

  it("rechecks room access after asynchronous picture storage retrieval", async () => {
    const chat = await quickChat();
    await addPicture(chat.f, chat.a);
    await makeEligible(chat);
    const get = chat.f.env.MEDIA.get.bind(chat.f.env.MEDIA);
    vi.spyOn(chat.f.env.MEDIA, "get").mockImplementation(async (key) => {
      const object = await get(key);
      unwrap(
        await chat.f.app.command(chat.a.actor, "block", {
          targetId: chat.b.actor.userId,
        }),
      );
      return object;
    });
    const response = await http(
      chat.f,
      `/rooms/${chat.roomId}/pictures/${chat.a.actor.userId}/content`,
      chat.b,
    );
    expect(response.status).toBe(403);
    expect(response.headers.get("Content-Type")).not.toBe("image/png");
  });

  it("rechecks owner picture identity after asynchronous storage retrieval", async () => {
    const f = await fixture(),
      owner = await f.guest();
    await addPicture(f, owner);
    const get = f.env.MEDIA.get.bind(f.env.MEDIA);
    vi.spyOn(f.env.MEDIA, "get").mockImplementation(async (key) => {
      const object = await get(key);
      await addPicture(f, owner, 13);
      return object;
    });
    expect((await http(f, "/profile/picture/content", owner)).status).toBe(409);
  });

  it("hides an expired owner's picture before background cleanup", async () => {
    const chat = await quickChat();
    await addPicture(chat.f, chat.a);
    await makeEligible(chat);
    await chat.f.db
      .prepare("UPDATE users SET guest_expires_at=? WHERE id=?")
      .bind(iso(Date.now() - 1), chat.a.actor.userId)
      .run();
    expect(
      (
        await http(
          chat.f,
          `/rooms/${chat.roomId}/pictures/${chat.a.actor.userId}/content`,
          chat.b,
        )
      ).status,
    ).toBeGreaterThanOrEqual(400);
    expect((await snapshot(chat, chat.b)).pictureSharing.participants).toEqual(
      [],
    );
  });

  it("rejects outsider and unauthenticated picture retrieval, and no longer exposes a consent endpoint", async () => {
    const chat = await quickChat();
    const outsider = await chat.f.guest();
    const picture = await addPicture(chat.f, chat.a);
    await makeEligible(chat);
    const path = `/rooms/${chat.roomId}/pictures/${chat.a.actor.userId}/content`;
    expect((await http(chat.f, path)).status).toBe(401);
    expect((await http(chat.f, path, outsider)).status).toBeGreaterThanOrEqual(
      400,
    );
    expect(
      (
        await http(
          chat.f,
          `/rooms/${chat.roomId}/picture-sharing`,
          chat.a,
          "POST",
          { decision: "approved", pictureId: picture.id },
        )
      ).status,
    ).toBe(404);
  });
});

describe("FR-12 quick-chat avatar choice contract", () => {
  const base = {
    displayName: "Alex",
    age: null,
    gender: "",
    region: "",
    bio: "",
    interests: [],
    aslVisibility: "private" as const,
  };
  it("defaults to the photo and accepts only allowlisted premade avatars", () => {
    expect(profileSchema.parse(base).quickChatAvatar).toBe("photo");
    expect(
      profileSchema.parse({ ...base, quickChatAvatar: "sneaker-shark" })
        .quickChatAvatar,
    ).toBe("sneaker-shark");
    expect(
      profileSchema.safeParse({ ...base, quickChatAvatar: "../etc" }).success,
    ).toBe(false);
  });
});

describe("FR-12 private profile picture cleanup", () => {
  it("durably deletes every pending image before deleting an expired guest with more than one cleanup batch", async () => {
    const f = await fixture(),
      owner = await f.guest();
    await f.db.exec("PRAGMA foreign_keys=ON");
    for (let i = 0; i < 101; i++) {
      const picture = unwrap(
        await f.app.command(owner.actor, "picture.init", {
          mime: "image/png",
          size: 12,
        }),
      );
      const upload = unwrap(
        await f.app.command(owner.actor, "picture.upload.begin", {
          id: picture.id,
        }),
      );
      await f.env.MEDIA.put(upload.object_key, new Uint8Array(12), {
        httpMetadata: { contentType: "image/png" },
      });
    }
    await f.db
      .prepare("UPDATE users SET guest_expires_at=? WHERE id=?")
      .bind(iso(Date.now() - 1), owner.actor.userId)
      .run();
    for (let pass = 0; pass < 3; pass++) {
      await f.app.cleanup();
      await f.drain();
      const pictures = (
        await f.db.prepare("SELECT data FROM profile_pictures").all()
      ).results;
      const retainedKeys = pictures.flatMap(
        (p: any) => JSON.parse(p.data).keys,
      );
      for (const key of f.media.keys()) expect(retainedKeys).toContain(key);
    }
    expect(f.media.size).toBe(0);
    expect(
      (await f.db.prepare("SELECT * FROM profile_pictures").all()).results,
    ).toHaveLength(0);
    expect(
      await f.db
        .prepare("SELECT * FROM users WHERE id=?")
        .bind(owner.actor.userId)
        .first(),
    ).toBeNull();
  });
});
