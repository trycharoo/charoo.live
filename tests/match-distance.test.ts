// Quick-chat distance limit and the approximate-location endpoint.
import { describe, expect, it } from "vitest";
import { fixture } from "./runtime";
import { app } from "../celld/http/app";
import { unwrap } from "../celld/shared/errors";
import { agesFit, withinReach } from "../celld/durable-objects/matcher";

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
});
