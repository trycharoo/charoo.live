import type { Hono } from "hono";
import {
  z,
  roomSchema,
  messageSchema,
  matchSchema,
  roomPersonaSchema,
} from "@charoo/contracts";
import {
  all,
  first,
  roomStub,
  coordinator,
  eligible,
  iso,
  parseCursor,
  cursor,
} from "../../shared/data";
import { hash } from "../../shared/crypto";
import { currentPicture } from "../profile-pictures/state";
import { unwrap, requireThat } from "../../shared/errors";
import {
  actor,
  body,
  requestPublicOrigin,
  uuid,
  userRate,
  socketRequest,
  type HttpEnv,
  type HttpContext,
} from "../../http/context";

function rewriteShareUrl(
  record: unknown,
  configuredPrefix: string,
  publicPrefix: string,
): unknown {
  if (
    !record ||
    typeof record !== "object" ||
    !("shareUrl" in record) ||
    typeof record.shareUrl !== "string" ||
    !record.shareUrl.startsWith(configuredPrefix)
  ) {
    return record;
  }
  return {
    ...record,
    shareUrl: `${publicPrefix}${record.shareUrl.slice(configuredPrefix.length)}`,
  };
}

function withPublicShareUrl<T>(c: HttpContext, value: T): T {
  const publicOrigin = requestPublicOrigin(c.env, c.req.url);
  if (publicOrigin === c.env.WEB_ORIGIN) return value;
  const configuredPrefix = `${c.env.WEB_ORIGIN}/`;
  const publicPrefix = `${publicOrigin}/`;
  if (Array.isArray(value)) {
    return value.map((item) =>
      rewriteShareUrl(item, configuredPrefix, publicPrefix),
    ) as T;
  }
  return rewriteShareUrl(value, configuredPrefix, publicPrefix) as T;
}

// Cloudflare's approximate (city-level) request location; absent when `cf` is missing (unit tests).
function approxLocation(c: HttpContext) {
  const cf = c.req.raw.cf as
    | { latitude?: string; longitude?: string }
    | undefined;
  const lat = Number(cf?.latitude),
    lon = Number(cf?.longitude);
  return cf?.latitude && Number.isFinite(lat) && Number.isFinite(lon)
    ? { lat, lon }
    : null;
}
export function roomRoutes(app: Hono<HttpEnv>) {
  app.post("/api/match", body(matchSchema), async (c) => {
    const who = actor(c);
    // FR-12: quick chat always shows the real profile picture, so it needs one.
    requireThat(
      await currentPicture(c.env, who.userId),
      403,
      "Add a profile picture to use quick chat",
    );
    return c.json(
      unwrap(
        await c.env.MATCHER.getByName("charoo").match(who, {
          maxKm: c.get("input").maxKm,
          at: approxLocation(c),
        }),
      ),
    );
  });
  // The person's own approximate location, for the distance map.
  app.get("/api/match/location", (c) => {
    actor(c);
    return c.json({ at: approxLocation(c) });
  });
  app.delete("/api/match", async (c) => {
    unwrap(await c.env.MATCHER.getByName("charoo").cancel(actor(c)));
    return c.body(null, 204);
  });
  app.get("/api/rooms", async (c) => {
    await eligible(c.env, c.get("user"));
    const q = z
      .object({
        q: z.string().max(100).default(""),
        category: z.string().max(30).default(""),
        before: z.string().max(300).optional(),
      })
      .parse(c.req.query());
    const pos = parseCursor(q.before),
      uid = actor(c).userId;
    const rows = await all(
      c.env,
      `SELECT r.* FROM room_index r WHERE type='AVAILABLE_TONIGHT' AND state='OPEN' AND (expires_at IS NULL OR expires_at>?)
      AND (?='' OR coalesce(json_extract(data,'$.searchFolded.title'),lower(json_extract(data,'$.title'))) LIKE '%'||?||'%' OR coalesce(json_extract(data,'$.searchFolded.description'),lower(json_extract(data,'$.description'))) LIKE '%'||?||'%' OR coalesce(json_extract(data,'$.searchFolded.tags'),lower(json_extract(data,'$.tags'))) LIKE '%'||?||'%')
      AND (?='' OR json_extract(data,'$.category')=?) AND (? IS NULL OR (created_at,id)<(?,?))
      AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.user_id=? AND b.target_id=r.creator_id) OR (b.target_id=? AND b.user_id=r.creator_id)) ORDER BY created_at DESC,id DESC LIMIT 30`,
      [
        iso(),
        q.q.toLowerCase(),
        q.q.toLowerCase(),
        q.q.toLowerCase(),
        q.q.toLowerCase(),
        q.category,
        q.category,
        pos?.at || null,
        pos?.at || null,
        pos?.id || null,
        uid,
        uid,
      ],
    );
    const rooms = [];
    for (const r of rows) {
      const value = await roomStub(c.env, r.id).preview(actor(c));
      if (value.ok) rooms.push(value.value);
      else if (value.status >= 500) unwrap(value);
    }
    return c.json({
      rooms,
      next: rows.length === 30 ? cursor(rows.at(-1)!) : null,
    });
  });
  app.get("/api/conversations", async (c) => {
    const rows = await all(
      c.env,
      `SELECT r.id FROM room_index r JOIN membership_index p ON p.room_id=r.id WHERE p.user_id=? AND p.state='JOINED' AND r.state='OPEN' AND (r.expires_at IS NULL OR r.expires_at>?) ORDER BY r.last_activity DESC LIMIT 50`,
      [actor(c).userId, iso()],
    );
    const rooms = [];
    for (const r of rows) {
      const value = await roomStub(c.env, r.id).command(actor(c), "snapshot");
      if (value.ok) rooms.push(value.value);
      else if (value.status >= 500) unwrap(value);
    }
    return c.json(withPublicShareUrl(c, rooms));
  });
  app.post("/api/rooms", body(roomSchema), async (c) => {
    await userRate(c, "room-create", 10, 3600, "Room creation limit reached");
    if (c.get("input").type === "AVAILABLE_TONIGHT")
      await eligible(c.env, c.get("user"));
    return c.json(
      withPublicShareUrl(
        c,
        unwrap(
          await coordinator(c.env).command(
            actor(c),
            "room.create",
            c.get("input"),
          ),
        ),
      ),
      201,
    );
  });
  app.post(
    "/api/shared/join",
    body(
      z.object({
        token: z.string().min(30).max(100),
        persona: roomPersonaSchema.optional(),
      }),
    ),
    async (c) => {
      const tokenHash = await hash(c.get("input").token),
        r = await first(
          c.env,
          "SELECT room_id FROM invite_index WHERE token_hash=?",
          [tokenHash],
        );
      requireThat(r, 404, "Room unavailable");
      return c.json(
        withPublicShareUrl(
          c,
          unwrap(
            await roomStub(c.env, r.room_id).command(actor(c), "join", {
              tokenHash,
              persona: c.get("input").persona,
            }),
          ),
        ),
      );
    },
  );
  const command = (
    c: HttpContext,
    kind: string,
    input = c.get("input") || {},
  ) =>
    roomStub(c.env, uuid(c.req.param("roomId")))
      .command(actor(c), kind, input)
      .then(unwrap);
  app.get("/api/rooms/:roomId", async (c) =>
    c.json(withPublicShareUrl(c, await command(c, "snapshot"))),
  );
  app.get("/api/rooms/:roomId/messages", async (c) =>
    c.json(
      await command(
        c,
        "messages",
        z
          .object({ before: z.string().max(300).optional() })
          .parse(c.req.query()),
      ),
    ),
  );
  app.get("/api/rooms/:roomId/socket", (c) =>
    roomStub(c.env, uuid(c.req.param("roomId"))).fetch(socketRequest(c)),
  );
  app.post(
    "/api/rooms/:roomId/join",
    body(z.object({ persona: roomPersonaSchema.optional() })),
    async (c) => {
      const result = withPublicShareUrl(c, await command(c, "join"));
      if (result && typeof result === "object" && "pending" in result)
        return c.json(result, 202);
      return c.json(result ?? {});
    },
  );
  app.get("/api/rooms/:roomId/join-status", async (c) =>
    c.json(await command(c, "join_status")),
  );
  app.get("/api/rooms/:roomId/join-requests", async (c) =>
    c.json(await command(c, "join_requests")),
  );
  app.post(
    "/api/rooms/:roomId/join-requests/:requestId/respond",
    body(
      z.object({
        accept: z.boolean(),
        reason: z.string().trim().max(300).optional().default(""),
      }),
    ),
    async (c) =>
      c.json(
        await command(c, "join_respond", {
          ...c.get("input"),
          requestId: c.req.param("requestId"),
        }),
      ),
  );
  app.post("/api/rooms/:roomId/join-requests/cancel", async (c) => {
    await command(c, "join_cancel");
    return c.body(null, 204);
  });
  app.post("/api/rooms/:roomId/invite", async (c) =>
    c.json(withPublicShareUrl(c, await command(c, "invite"))),
  );
  app.post("/api/rooms/:roomId/messages", body(messageSchema), async (c) => {
    return c.json(await command(c, "message"), 201);
  });
  app.post("/api/rooms/:roomId/read", async (c) => {
    await command(c, "read");
    return c.body(null, 204);
  });
  app.post(
    "/api/rooms/:roomId/reactions",
    body(
      z.object({
        messageId: z
          .string()
          .uuid()
          .transform((value) => value.toLowerCase()),
        emoji: z.enum(["❤️", "👍", "😂", "🔥"]),
        remove: z.boolean().default(false),
      }),
    ),
    async (c) => {
      await command(c, "reaction");
      return c.body(null, 204);
    },
  );
  app.post(
    "/api/rooms/:roomId/leave",
    body(z.object({ next: z.boolean().optional() })),
    async (c) => {
      await command(c, "leave");
      return c.body(null, 204);
    },
  );
  app.patch(
    "/api/rooms/:roomId",
    body(
      z.object({
        title: z.string().trim().min(3).max(100),
        description: z.string().trim().max(500),
        slowMode: z.number().int().min(0).max(60),
      }),
    ),
    async (c) => {
      await command(c, "edit");
      return c.body(null, 204);
    },
  );
  app.post(
    "/api/rooms/:roomId/moderate",
    body(
      z.object({
        action: z.enum(["CLOSE", "REMOVE", "MUTE", "UNMUTE"]),
        targetId: z
          .string()
          .uuid()
          .transform((value) => value.toLowerCase())
          .optional(),
        reason: z.string().trim().max(300).optional().default(""),
      }),
    ),
    async (c) => {
      await command(c, "moderate");
      return c.body(null, 204);
    },
  );
}
