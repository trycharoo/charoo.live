// Quick-chat distance limit and the approximate-location endpoint.
import { describe, expect, it } from "vitest";
import { fixture } from "./runtime";
import { app } from "../celld/http/app";
import { unwrap } from "../celld/shared/errors";
import { agesFit, withinReach } from "../celld/durable-objects/matcher";
import { matchSchema } from "@charoo/contracts";

const manila = { lat: 14.6, lon: 121.0 },
  quezonCity = { lat: 14.68, lon: 121.04 },
  cebu = { lat: 10.3, lon: 123.9 };

describe("Quick-chat distance limit", () => {
  it("needs both limits to allow the pair and ignores unknown locations", () => {
    const near = { lat: quezonCity.lat, lon: quezonCity.lon, max_km: null };
    const far = { lat: cebu.lat, lon: cebu.lon, max_km: null };
    expect(withinReach({ maxKm: 50, at: manila }, near)).toBe(true);
    expect(withinReach({ maxKm: 50, at: manila }, far)).toBe(false);
    expect(
      withinReach({ maxKm: null, at: manila }, { ...far, max_km: 50 }),
    ).toBe(false);
    expect(withinReach({ maxKm: null, at: manila }, far)).toBe(true);
    expect(withinReach({ maxKm: 50, at: null }, far)).toBe(true);
  });
  it("skips waiting people outside the radius", async () => {
    const f = await fixture(),
      [a, b, c] = [await f.guest(), await f.guest(), await f.guest()],
      matcher = f.matcher.getByName("charoo");
    expect(
      unwrap(await matcher.match(a.actor, { maxKm: 50, at: manila })),
    ).toMatchObject({ queued: true });
    expect(
      unwrap(await matcher.match(b.actor, { maxKm: null, at: cebu })),
    ).toMatchObject({ queued: true });
    expect(
      unwrap(await matcher.match(c.actor, { maxKm: null, at: quezonCity })),
    ).toMatchObject({ roomId: expect.any(String) });
  });
});

describe("Match location endpoint", () => {
  it("returns no location without Cloudflare geo and requires sign-in", async () => {
    const f = await fixture(),
      u = await f.guest();
    const get = (cookie?: string) =>
      app.request(
        "/api/match/location",
        {
          headers: {
            Origin: "http://localhost:5173",
            ...(cookie ? { Cookie: `charoo_session=${cookie}` } : {}),
          },
        },
        f.env,
      );
    expect(await (await get(u.token)).json()).toEqual({ at: null });
    expect((await get()).status).toBe(401);
  });
});

describe("Quick-chat age range", () => {
  it("needs both ranges to accept and skips unknown ages only when a range is set", () => {
    const none = { age: 30, min_age: null, max_age: null };
    expect(agesFit({ age: 25, minAge: 25, maxAge: 35 }, none)).toBe(true);
    expect(agesFit({ age: 25, minAge: 31 }, none)).toBe(false);
    expect(agesFit({ age: 25, maxAge: 29 }, none)).toBe(false);
    expect(agesFit({ age: 25 }, { ...none, age: null })).toBe(true);
    expect(agesFit({ age: 25, minAge: 18 }, { ...none, age: null })).toBe(
      false,
    );
    expect(agesFit({ age: 25 }, { ...none, min_age: 26 })).toBe(false);
    expect(agesFit({ age: null }, { ...none, max_age: 40 })).toBe(false);
  });
  it("skips waiting people outside the range", async () => {
    const f = await fixture(),
      [a, b, c] = [await f.guest(), await f.guest(), await f.guest()],
      matcher = f.matcher.getByName("charoo");
    // Guests here have no profile age, so a range excludes them.
    expect(
      unwrap(
        await matcher.match(a.actor, { maxKm: null, at: null, minAge: 18 }),
      ),
    ).toMatchObject({ queued: true });
    expect(
      unwrap(await matcher.match(b.actor, { maxKm: null, at: null })),
    ).toMatchObject({ queued: true });
    expect(
      unwrap(await matcher.match(c.actor, { maxKm: null, at: null })),
    ).toMatchObject({ roomId: expect.any(String) });
  });
  it("matches by the server-side profile age", async () => {
    const f = await fixture(),
      [a, b, c] = [await f.guest(), await f.guest(), await f.guest()],
      matcher = f.matcher.getByName("charoo");
    const setAge = async (u: typeof a, age: number) => {
      const row: any = await f.db
        .prepare("SELECT profile FROM users WHERE id=?")
        .bind(u.actor.userId)
        .first();
      await f.db
        .prepare("UPDATE users SET profile=? WHERE id=?")
        .bind(
          JSON.stringify({ ...JSON.parse(row.profile), age }),
          u.actor.userId,
        )
        .run();
    };
    await setAge(a, 25);
    await setAge(b, 40);
    await setAge(c, 30);
    const search = { maxKm: null, at: null, minAge: 28, maxAge: 35 };
    expect(unwrap(await matcher.match(a.actor, search))).toMatchObject({
      queued: true,
    });
    expect(unwrap(await matcher.match(b.actor, search))).toMatchObject({
      queued: true,
    });
    // a (25) and b (40) fall outside each other's 28–35 range, so both wait.
    // c (30, wants 35+) skips a and pairs with b, whose range accepts 30.
    expect(
      unwrap(
        await matcher.match(c.actor, { maxKm: null, at: null, minAge: 35 }),
      ),
    ).toMatchObject({ roomId: expect.any(String) });
  });
  it("rejects ranges narrow enough to reveal an exact age", () => {
    const ok = (minAge: number | null, maxAge: number | null) =>
      matchSchema.safeParse({ minAge, maxAge }).success;
    expect(ok(null, null)).toBe(true);
    expect(ok(25, 30)).toBe(true);
    expect(ok(25, 29)).toBe(false);
    expect(ok(30, 25)).toBe(false);
    expect(ok(null, 22)).toBe(false);
    expect(ok(null, 23)).toBe(true);
    expect(ok(116, null)).toBe(false);
    expect(ok(17, null)).toBe(false);
  });
});
