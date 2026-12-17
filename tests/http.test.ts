import { afterEach, describe, expect, it, vi } from "vitest";
import { fixture } from "./runtime";
import { app } from "../celld/http/app";
import { trustedOrigin } from "../celld/http/context";
import { iso, roomStub } from "../celld/shared/data";
import { unwrap } from "../celld/shared/errors";
import { LEGAL_VERSION } from "@charoo/contracts";
const origin = "http://localhost:5173";
afterEach(() => vi.unstubAllGlobals());
async function request(
  f: Awaited<ReturnType<typeof fixture>>,
  path: string,
  method = "GET",
  body?: unknown,
  credentials?: Awaited<ReturnType<typeof f.guest>>,
  headers: Record<string, string> = {},
) {
  return app.request(
    `/api${path}`,
    {
      method,
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        ...(credentials
          ? {
              Cookie: `charoo_session=${credentials.token}`,
              "X-CSRF-Token": credentials.csrf,
            }
          : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    f.env,
  );
}
describe("HTTP API", () => {
  it.each(["http://localhost:5173", "http://127.0.0.1:5173"])(
    "creates rooms from either development loopback origin when WEB_ORIGIN is %s",
    async (configuredOrigin) => {
      const f = await fixture(),
        host = await f.guest();
      f.env.WEB_ORIGIN = configuredOrigin;
      for (const browserOrigin of [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
      ]) {
        const created = await request(
          f,
          "/rooms",
          "POST",
          { type: "SHARED_GROUP", title: "Local origin room" },
          host,
          { Origin: browserOrigin },
        );
        expect(created.status).toBe(201);
        expect(created.headers.get("Access-Control-Allow-Origin")).toBe(
          browserOrigin,
        );
        expect(await created.json()).toMatchObject({
          id: expect.any(String),
          shareUrl: expect.any(String),
        });
        const withoutCsrf = await request(
          f,
          "/rooms",
          "POST",
          { type: "SHARED_GROUP", title: "Rejected room" },
          host,
          { Origin: browserOrigin, "X-CSRF-Token": "" },
        );
        expect(withoutCsrf.status).toBe(403);
        expect(await withoutCsrf.json()).toMatchObject({
          error: "Invalid request token",
        });
      }
    },
  );
  it("rejects missing, foreign and protocol-mismatched origins for room creation", async () => {
    const f = await fixture(),
      host = await f.guest(),
      input = { type: "SHARED_GROUP", title: "Rejected origin room" };
    const withoutOrigin = await app.request(
      "/api/rooms",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: `charoo_session=${host.token}`,
          "X-CSRF-Token": host.csrf,
        },
        body: JSON.stringify(input),
      },
      f.env,
    );
    expect(withoutOrigin.status).toBe(403);
    expect(await withoutOrigin.json()).toMatchObject({
      error: "Origin required",
    });
    for (const browserOrigin of [
      "https://evil.example",
      "http://localhost:5174",
      "http://127.0.0.1:5174",
      "https://127.0.0.1:5173",
    ]) {
      const rejected = await request(f, "/rooms", "POST", input, host, {
        Origin: browserOrigin,
      });
      expect(rejected.status).toBe(403);
      expect(await rejected.json()).toMatchObject({
        error: "Untrusted origin",
      });
    }
    f.env.NODE_ENV = "production";
    const rejected = await request(f, "/rooms", "POST", input, host, {
      Origin: "http://127.0.0.1:5173",
    });
    expect(rejected.status).toBe(403);
    expect(await rejected.json()).toMatchObject({ error: "Untrusted origin" });
    expect((await request(f, "/rooms", "POST", input, host)).status).toBe(201);
  });
  it("explains a visitor's own block, allows unblocking and preserves host block privacy", async () => {
    const f = await fixture(),
      host = await f.guest(),
      visitor = await f.guest();
    const created: any = await (
      await request(
        f,
        "/rooms",
        "POST",
        { type: "SHARED_GROUP", title: "Block recovery room" },
        host,
      )
    ).json();
    const token = new URL(created.shareUrl).hash.slice(6);
    expect(
      (
        await request(
          f,
          "/blocks",
          "POST",
          { targetId: host.actor.userId },
          visitor,
        )
      ).status,
    ).toBe(204);
    const denied = await request(f, "/shared/join", "POST", { token }, visitor);
    expect(denied.status).toBe(403);
    expect(await denied.json()).toMatchObject({
      error: expect.stringContaining("Unblock them in Your profile"),
    });
    const blocks: any = await (
      await request(f, "/blocks", "GET", undefined, visitor)
    ).json();
    expect(blocks).toMatchObject([{ id: host.actor.userId }]);
    expect(
      (
        await request(
          f,
          `/blocks/${blocks[0].id}`,
          "DELETE",
          undefined,
          visitor,
        )
      ).status,
    ).toBe(204);
    const joined = await request(f, "/shared/join", "POST", { token }, visitor);
    expect(joined.status).toBe(200);
    expect(await joined.json()).toMatchObject({
      pending: true,
      roomId: created.id,
    });
    expect(
      (
        await request(
          f,
          "/blocks",
          "POST",
          { targetId: visitor.actor.userId },
          host,
        )
      ).status,
    ).toBe(204);
    const deniedByHost = await request(
      f,
      "/shared/join",
      "POST",
      { token },
      visitor,
    );
    expect(deniedByHost.status).toBe(403);
    expect(await deniedByHost.json()).toMatchObject({
      error: "Room unavailable",
    });
  });
  it("preserves case-insensitive Unicode discovery and canonical UUID deduplication", async () => {
    const f = await fixture(),
      u = await f.guest(true);
    const created: any = await (
      await request(
        f,
        "/rooms",
        "POST",
        {
          type: "AVAILABLE_TONIGHT",
          title: "CAFÉ conversation",
          description: "Été in Manila",
          tags: ["MÜSIC"],
        },
        u,
      )
    ).json();
    for (const q of ["café", "été", "müsic"]) {
      const found: any = await (
        await request(
          f,
          `/rooms?q=${encodeURIComponent(q)}`,
          "GET",
          undefined,
          u,
        )
      ).json();
      expect(found.rooms.map((r: any) => r.id)).toContain(created.id);
    }
    const clientMessageId = crypto.randomUUID();
    expect(
      (
        await request(
          f,
          `/rooms/${created.id.toUpperCase()}/messages`,
          "POST",
          {
            clientMessageId: clientMessageId.toUpperCase(),
            text: "One canonical submission",
          },
          u,
        )
      ).status,
    ).toBe(201);
    const duplicate: any = await (
      await request(
        f,
        `/rooms/${created.id}/messages`,
        "POST",
        { clientMessageId, text: "One canonical submission" },
        u,
      )
    ).json();
    expect(duplicate.duplicate).toBe(true);
  });
  it("keeps no-time-limit public rooms discoverable and counts them as active", async () => {
    const f = await fixture(),
      host = await f.guest(true),
      created: { id: string }[] = [];
    for (let index = 0; index < 3; index++) {
      const response = await request(
        f,
        "/rooms",
        "POST",
        {
          type: "AVAILABLE_TONIGHT",
          title: `Unlimited room ${index + 1}`,
          noTimeLimit: true,
        },
        host,
      );
      expect(response.status).toBe(201);
      created.push((await response.json()) as { id: string });
    }
    const expiry = await f.db
      .prepare("SELECT expires_at FROM room_index WHERE id=?")
      .bind(created[0].id)
      .first();
    expect(expiry.expires_at).toBeNull();

    const discovery: any = await (
      await request(f, "/rooms", "GET", undefined, host)
    ).json();
    expect(discovery.rooms.map((room: any) => room.id)).toEqual(
      expect.arrayContaining(created.map((room: any) => room.id)),
    );

    const capped = await request(
      f,
      "/rooms",
      "POST",
      {
        type: "AVAILABLE_TONIGHT",
        title: "One too many",
        noTimeLimit: true,
      },
      host,
    );
    expect(capped.status).toBe(429);
  });
  it("serves health, sanitizes errors and requires consent", async () => {
    const f = await fixture();
    expect((await request(f, "/health")).status).toBe(200);
    expect((await request(f, "/auth/guest", "POST", {})).status).toBe(400);
    for (const partial of [
      { adultConsent: true },
      { privacyConsent: true },
      { communityConsent: true },
    ])
      expect((await request(f, "/auth/guest", "POST", partial)).status).toBe(
        400,
      );
    const r = await request(f, "/auth/guest", "POST", {
      adultConsent: true,
      privacyConsent: true,
    });
    expect(r.status).toBe(201);
    const consent = (await f.db
      .prepare("SELECT * FROM audit_logs WHERE action='user.consent'")
      .first()) as any;
    expect(JSON.parse(consent.details)).toEqual({
      version: LEGAL_VERSION,
      adult: true,
      privacy: true,
    });
    expect(r.headers.get("set-cookie")).toContain("HttpOnly");
    expect(r.headers.get("x-request-id")).toBeTruthy();
    expect((await request(f, "/rooms")).status).toBe(401);
  });
  it("rejects CSRF, foreign origins, oversized input and forged actor headers", async () => {
    const f = await fixture(),
      u = await f.guest();
    expect(
      (
        await request(f, "/presence", "POST", { status: "Online" }, u, {
          "X-CSRF-Token": "bad",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(f, "/me", "GET", undefined, u, {
          Origin: "https://evil.example",
        })
      ).status,
    ).toBe(403);
    expect(
      (await request(f, "/presence", "POST", { status: "x".repeat(33000) }, u))
        .status,
    ).toBe(413);
    expect(
      (
        await request(f, "/me", "GET", undefined, undefined, {
          "X-Charoo-User": u.actor.userId,
          "X-Charoo-Session": u.actor.sessionHash,
        })
      ).status,
    ).toBe(401);
  });
  it("saves a guest's chosen nickname and optional private profile across requests", async () => {
    const f = await fixture();
    for (const details of [
      { displayName: "  Coffee friend  ", age: 29, gender: "Female" },
      { displayName: "Anonymous friend", age: null, gender: "" },
    ]) {
      const profile = {
        ...details,
        region: "",
        bio: "",
        interests: [],
        aslVisibility: "private",
      };
      const created = await request(f, "/auth/guest", "POST", {
        adultConsent: true,
        privacyConsent: true,
        profile,
      });
      expect(created.status).toBe(201);
      const expected = { ...profile, displayName: details.displayName.trim() };
      expect(await created.json()).toMatchObject({
        user: { displayName: expected.displayName, profile: expected },
      });
      const cookie = created.headers.get("set-cookie")!.split(";")[0];
      const reloaded = await request(f, "/me", "GET", undefined, undefined, {
        Cookie: cookie,
      });
      expect(reloaded.status).toBe(200);
      expect(await reloaded.json()).toMatchObject({
        user: { displayName: expected.displayName, profile: expected },
      });
    }
    for (const details of [
      { displayName: "  ", age: null, gender: "" },
      { displayName: "Friend", age: 17, gender: "" },
      { displayName: "Friend", age: 29.5, gender: "" },
      { displayName: "Friend", age: 121, gender: "" },
    ]) {
      expect(
        (
          await request(f, "/auth/guest", "POST", {
            adultConsent: true,
            privacyConsent: true,
            profile: {
              ...details,
              region: "",
              bio: "",
              interests: [],
              aslVisibility: "private",
            },
          })
        ).status,
      ).toBe(400);
    }
  });
  it("preserves REST room, history and duplicate message responses", async () => {
    const f = await fixture(),
      u = await f.guest();
    const r = await request(
      f,
      "/rooms",
      "POST",
      { type: "SHARED_GROUP", title: "Coffee with friends" },
      u,
    );
    expect(r.status).toBe(201);
    const room: any = await r.json();
    const message = {
      text: "Hello everyone",
      clientMessageId: crypto.randomUUID(),
    };
    const first = await request(
      f,
      `/rooms/${room.id}/messages`,
      "POST",
      message,
      u,
    );
    expect(first.status).toBe(201);
    const second = await request(
      f,
      `/rooms/${room.id}/messages`,
      "POST",
      message,
      u,
    );
    expect(((await second.json()) as any).duplicate).toBe(true);
    const history: any = await (
      await request(f, `/rooms/${room.id}/messages`, "GET", undefined, u)
    ).json();
    expect(history.messages).toHaveLength(1);
    expect(history.messages[0].text).toBe(message.text);
    expect(
      (
        await request(
          f,
          `/rooms/${room.id}/messages`,
          "GET",
          undefined,
          await f.guest(),
        )
      ).status,
    ).toBe(404);
  });
  it("requires roomId for message reports and membership for room reports", async () => {
    const f = await fixture(),
      u = await f.guest();
    expect(
      (
        await request(
          f,
          "/reports",
          "POST",
          { messageId: crypto.randomUUID(), reason: "Unsafe message" },
          u,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await request(
          f,
          "/reports",
          "POST",
          { roomId: crypto.randomUUID(), reason: "Unsafe room" },
          u,
        )
      ).status,
    ).toBe(404);
  });
  it("preserves optional provider unavailable responses", async () => {
    const f = await fixture(),
      u = await f.guest();
    expect(
      (
        await request(
          f,
          "/auth/google",
          "POST",
          { adultConsent: true, privacyConsent: true },
          u,
        )
      ).status,
    ).toBe(503);
    expect(
      (
        await request(
          f,
          "/auth/email",
          "POST",
          { adultConsent: true, privacyConsent: true, email: "a@example.com" },
          u,
        )
      ).status,
    ).toBe(503);
    const room: any = await (
      await request(
        f,
        "/rooms",
        "POST",
        { type: "SHARED_GROUP", title: "Test room" },
        u,
      )
    ).json();
    expect(
      (
        await request(
          f,
          "/assistant",
          "POST",
          { roomId: room.id, style: "icebreaker" },
          u,
        )
      ).status,
    ).toBe(503);
    expect(
      (
        await request(
          f,
          "/media/init",
          "POST",
          {
            roomId: room.id,
            name: "test.pdf",
            mime: "application/pdf",
            size: 10,
          },
          u,
        )
      ).status,
    ).toBe(503);
  });
  it("enforces staff roles and audits evidence reads", async () => {
    const f = await fixture(),
      u = await f.guest(),
      support = await f.guest(true, "SUPPORT"),
      mod = await f.guest(true, "MODERATOR");
    expect(
      (await request(f, "/admin/dashboard", "GET", undefined, u)).status,
    ).toBe(403);
    expect(
      (await request(f, "/admin/dashboard", "GET", undefined, support)).status,
    ).toBe(200);
    expect(
      (await request(f, "/admin/audit", "GET", undefined, support)).status,
    ).toBe(403);
    const id = crypto.randomUUID();
    await f.db
      .prepare("INSERT INTO reports(id,reason,created_at) VALUES(?,?,?)")
      .bind(id, "Unsafe content", iso())
      .run();
    expect(
      (
        await request(
          f,
          `/admin/reports/${id}/evidence`,
          "GET",
          undefined,
          support,
        )
      ).status,
    ).toBe(403);
    expect(
      (await request(f, `/admin/reports/${id}/evidence`, "GET", undefined, mod))
        .status,
    ).toBe(200);
    expect(
      (
        await f.db
          .prepare("SELECT * FROM audit_logs WHERE action<>'user.consent'")
          .all()
      ).results,
    ).toHaveLength(1);
  });
  it("records email and Google consent and hides it from the staff audit view", async () => {
    const f = await fixture(),
      staff = await f.guest(true, "ADMIN");
    unwrap(
      await f.app.command(null, "email", {
        email: "consent@example.com",
        adultConsent: true,
        privacyConsent: true,
      }),
    );
    unwrap(
      await f.app.command(null, "oauth.finish", {
        identity: {
          subject: "consent-google",
          email: "consent@gmail.com",
          name: "Friend",
          emailAuthoritative: true,
        },
        sessionHash: null,
      }),
    );
    const rows = (
      await f.db
        .prepare("SELECT * FROM audit_logs WHERE action='user.consent'")
        .all()
    ).results;
    // Fixture guest + email request + Google sign-in.
    expect(rows).toHaveLength(3);
    const res = await request(f, "/admin/audit", "GET", undefined, staff);
    expect(res.status).toBe(200);
    expect(
      ((await res.json()) as any[]).some((r) => r.action === "user.consent"),
    ).toBe(false);
  });
  it("deletes an account: anonymizes and revokes sessions, staff are refused", async () => {
    const f = await fixture(),
      u = await f.guest(true),
      staff = await f.guest(true, "MODERATOR");
    await f.db
      .prepare("UPDATE users SET email='gone@example.com' WHERE id=?")
      .bind(u.actor.userId)
      .run();
    expect((await request(f, "/me", "DELETE", undefined, staff)).status).toBe(
      403,
    );
    expect((await request(f, "/me", "DELETE", undefined, u)).status).toBe(204);
    const row = (await f.db
      .prepare("SELECT * FROM users WHERE id=?")
      .bind(u.actor.userId)
      .first()) as any;
    expect(row).toMatchObject({
      email: null,
      verified: 0,
      display_name: "Deleted user",
    });
    expect(
      await f.db
        .prepare("SELECT 1 FROM sessions WHERE user_id=?")
        .bind(u.actor.userId)
        .first(),
    ).toBeNull();
    expect(
      await f.db
        .prepare("SELECT 1 FROM audit_logs WHERE action='user.delete'")
        .first(),
    ).not.toBeNull();
  });
  it("lists users for staff search", async () => {
    const f = await fixture(),
      u = await f.guest(),
      mod = await f.guest(true, "MODERATOR");
    expect((await request(f, "/admin/users", "GET", undefined, u)).status).toBe(
      403,
    );
    const all: any = await (
      await request(f, "/admin/users", "GET", undefined, mod)
    ).json();
    expect(all.length).toBe(2);
    expect(all.map((u: any) => u.role).sort()).toEqual(["MODERATOR", "USER"]);
    const other = all.find((u: any) => u.role === "USER");
    const filtered: any = await (
      await request(
        f,
        `/admin/users?q=${encodeURIComponent(other.display_name)}`,
        "GET",
        undefined,
        mod,
      )
    ).json();
    expect(filtered.length).toBe(1);
  });
  it("trusts matching HTTPS request origins and validated comma-delimited CORS_ORIGIN values", () => {
    const prodEnv = {
      NODE_ENV: "production",
      WEB_ORIGIN: "https://chat.charoo.live",
      CORS_ORIGIN:
        "https://app.charoo.live, *, https://bad.example/path, https://companion.example",
    };
    const previewUrl =
      "https://abc12345-charoo-live.shy-star-eff8.workers.dev/api/rooms";
    expect(
      trustedOrigin(
        prodEnv,
        "https://abc12345-charoo-live.shy-star-eff8.workers.dev",
        previewUrl,
      ),
    ).toBe(true);
    expect(trustedOrigin(prodEnv, "https://chat.charoo.live", previewUrl)).toBe(
      true,
    );
    expect(trustedOrigin(prodEnv, "https://app.charoo.live", previewUrl)).toBe(
      true,
    );
    expect(
      trustedOrigin(prodEnv, "https://companion.example", previewUrl),
    ).toBe(true);
    for (const rejected of [
      "https://other-charoo-live.shy-star-eff8.workers.dev",
      "https://evil.example",
      "http://abc12345-charoo-live.shy-star-eff8.workers.dev",
      "https://bad.example/path",
      "*",
    ]) {
      expect(trustedOrigin(prodEnv, rejected, previewUrl)).toBe(false);
    }
    expect(
      trustedOrigin(
        prodEnv,
        "http://abc12345-charoo-live.shy-star-eff8.workers.dev",
        "http://abc12345-charoo-live.shy-star-eff8.workers.dev/api/rooms",
      ),
    ).toBe(false);
    const devEnv = {
      NODE_ENV: "development",
      WEB_ORIGIN: "http://127.0.0.1:5173",
      CORS_ORIGIN: "http://127.0.0.1:5179",
    };
    expect(trustedOrigin(devEnv, "http://localhost:5179")).toBe(true);
    expect(
      trustedOrigin(
        { ...devEnv, NODE_ENV: "production" },
        "http://localhost:5179",
      ),
    ).toBe(false);
  });

  it("routes dynamic HTTPS preview requests through same-origin trust and rewrites preview links", async () => {
    const f = await fixture(),
      host = await f.guest();
    const previewOrigin = "https://pr-42-charoo-live.shy-star-eff8.workers.dev";
    f.env.WEB_ORIGIN = "https://chat.charoo.live";
    f.env.MAILPIT_URL = "http://mailpit.test";
    const send = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", send);

    const emailResponse = await app.request(
      `${previewOrigin}/api/auth/email`,
      {
        method: "POST",
        headers: {
          Origin: previewOrigin,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: "preview@example.com",
          adultConsent: true,
          privacyConsent: true,
        }),
      },
      f.env,
    );
    expect(emailResponse.status).toBe(200);
    const [, mailInit] = send.mock.calls.at(-1)! as unknown as [
      string,
      RequestInit,
    ];
    expect(JSON.parse(String(mailInit.body)).Text).toContain(
      `${previewOrigin}/#verify=`,
    );

    f.env.NODE_ENV = "production";
    const created = await app.request(
      `${previewOrigin}/api/rooms`,
      {
        method: "POST",
        headers: {
          Origin: previewOrigin,
          "Content-Type": "application/json",
          Cookie: `charoo_session=${host.token}`,
          "X-CSRF-Token": host.csrf,
        },
        body: JSON.stringify({
          type: "SHARED_GROUP",
          title: "Preview room",
        }),
      },
      f.env,
    );
    expect(created.status).toBe(201);
    const room = (await created.json()) as { id: string; shareUrl: string };
    expect(room.shareUrl.startsWith(`${previewOrigin}/#room=`)).toBe(true);

    const fetched = await app.request(
      `${previewOrigin}/api/rooms/${room.id}`,
      {
        method: "GET",
        headers: {
          Origin: previewOrigin,
          Cookie: `charoo_session=${host.token}`,
        },
      },
      f.env,
    );
    expect(fetched.status).toBe(200);
    const snapshot = (await fetched.json()) as { shareUrl: string };
    expect(snapshot.shareUrl).toBe(room.shareUrl);

    const crossPreview = await app.request(
      `${previewOrigin}/api/rooms`,
      {
        method: "POST",
        headers: {
          Origin: "https://pr-99-charoo-live.shy-star-eff8.workers.dev",
          "Content-Type": "application/json",
          Cookie: `charoo_session=${host.token}`,
          "X-CSRF-Token": host.csrf,
        },
        body: JSON.stringify({
          type: "SHARED_GROUP",
          title: "Cross-preview room",
        }),
      },
      f.env,
    );
    expect(crossPreview.status).toBe(403);
  });
  it("exposes sent reconnects, per-archive reconnect state and sender-only cancel over HTTP", async () => {
    const f = await fixture(),
      a = await f.guest(true),
      b = await f.guest(true),
      matcher = f.matcher.getByName("charoo");
    await matcher.match(a.actor);
    const match: any = (await matcher.match(b.actor)) as any;
    const roomId = match.value.roomId;
    unwrap(
      await roomStub(f.env, roomId).command(a.actor, "leave", { next: true }),
    );
    await f.drain();
    const history = async () =>
      (await (
        await request(f, "/quick-chat-history", "GET", undefined, b)
      ).json()) as any[];
    expect((await history())[0].reconnect_state).toBeNull();
    const sent = await request(
      f,
      "/requests",
      "POST",
      { kind: "RECONNECT", targetId: a.actor.userId },
      b,
    );
    expect(sent.status).toBe(201);
    const { id } = (await sent.json()) as { id: string };
    expect((await history())[0].reconnect_state).toBe("PENDING");
    expect(
      await (await request(f, "/requests/sent", "GET", undefined, b)).json(),
    ).toMatchObject([{ id, kind: "RECONNECT", target_id: a.actor.userId }]);
    // Only the sender can cancel; the target sees a 404 and the request stays pending.
    expect(
      (await request(f, `/requests/${id}`, "DELETE", undefined, a)).status,
    ).toBe(404);
    expect(
      (await request(f, `/requests/${id}`, "DELETE", undefined, b)).status,
    ).toBe(204);
    expect(
      await (await request(f, "/requests/sent", "GET", undefined, b)).json(),
    ).toEqual([]);
    expect((await history())[0].reconnect_state).toBeNull();
    expect(
      await (await request(f, "/requests", "GET", undefined, a)).json(),
    ).toEqual([]);
  });
});
