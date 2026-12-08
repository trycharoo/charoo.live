import { describe, expect, it, vi } from "vitest";
import type { Env } from "../celld/env";
import {
  selectWorkerEnvironment,
  serializeDevVars,
} from "../celld/scripts/env";
import { ensureSchema } from "../celld/shared/migrations";
import { TestD1 } from "./runtime";
const required = {
  WEB_ORIGIN: "https://charoo.example",
  MESSAGE_KEY: Buffer.from("x".repeat(32)).toString("base64"),
};
describe("Worker environment", () => {
  it("applies all development migrations via D1 batch without calling exec", async () => {
    const db = new TestD1();
    const exec = vi.spyOn(db, "exec");
    const batch = vi.spyOn(db, "batch");
    const env = { DB: db, NODE_ENV: "development" } as unknown as Env;
    await ensureSchema(env);
    expect(exec).not.toHaveBeenCalled();
    expect(batch).toHaveBeenCalledTimes(5);
    const applied = await db
      .prepare("SELECT name FROM d1_migrations ORDER BY name")
      .all();
    expect(applied.results.map((row: { name: string }) => row.name)).toEqual([
      "0001_charoo.sql",
      "0002_indexes.sql",
      "0003_email_navigation.sql",
      "0004_quick_chat_archives.sql",
      "0005_profile_pictures.sql",
    ]);
    await ensureSchema(env);
    expect(batch).toHaveBeenCalledTimes(5);
  });
  it("exposes only the application allowlist", () =>
    expect(
      selectWorkerEnvironment({
        ...required,
        CELLD_BUCKET: "private-fleet",
        AWS_SECRET_ACCESS_KEY: "private",
        CI_JOB_TOKEN: "private",
      }),
    ).toEqual(required));
  it("rejects invalid keys, origins and incomplete provider groups", () => {
    expect(() =>
      selectWorkerEnvironment({ ...required, MESSAGE_KEY: "bad" }),
    ).toThrow();
    expect(() =>
      selectWorkerEnvironment({
        ...required,
        WEB_ORIGIN: "https://charoo.example/",
      }),
    ).toThrow();
    expect(() =>
      selectWorkerEnvironment({ ...required, GOOGLE_CLIENT_ID: "partial" }),
    ).toThrow();
  });
  it("rejects Mailpit and HTTP origins in production", () => {
    expect(() =>
      selectWorkerEnvironment({
        ...required,
        NODE_ENV: "production",
        MAILPIT_URL: "http://localhost:8025",
      }),
    ).toThrow();
    expect(() =>
      selectWorkerEnvironment({
        ...required,
        NODE_ENV: "production",
        WEB_ORIGIN: "http://localhost:5173",
      }),
    ).toThrow();
  });
  it("quotes values and rejects newlines", () => {
    expect(serializeDevVars({ EMAIL_FROM: 'Charoo \"Friends\"' })).toBe(
      'EMAIL_FROM="Charoo \\"Friends\\""\n',
    );
    expect(() => serializeDevVars({ MESSAGE_KEY: "a\nb" })).toThrow();
  });
  it("validates and exposes the separate admin origin", () => {
    expect(
      selectWorkerEnvironment({
        ...required,
        ADMIN_ORIGIN: "https://admin.example",
      }),
    ).toMatchObject({ ADMIN_ORIGIN: "https://admin.example" });
    for (const ADMIN_ORIGIN of [
      "https://admin.example/",
      "https://admin.example/path",
      "https://admin.example?token=x",
      "ftp://admin.example",
    ]) {
      expect(() =>
        selectWorkerEnvironment({ ...required, ADMIN_ORIGIN }),
      ).toThrow();
    }
    expect(() =>
      selectWorkerEnvironment({
        ...required,
        NODE_ENV: "production",
        ADMIN_ORIGIN: "http://127.0.0.1:5179",
      }),
    ).toThrow("Production ADMIN_ORIGIN must use HTTPS");
  });
});
