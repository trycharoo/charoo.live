import { describe, expect, it, vi } from "vitest";
import type { Env } from "../celld/env";
import {
  defaultDevVarsFile,
  selectWorkerEnvironment,
} from "../celld/scripts/env";
import { ensureSchema, splitSqlStatements } from "../celld/shared/migrations";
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
        CLOUDFLARE_API_TOKEN: "private",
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
  it("rejects HTTP origins in production and drops the removed email settings", () => {
    expect(
      selectWorkerEnvironment({
        ...required,
        NODE_ENV: "production",
        MAILPIT_URL: "http://localhost:8025",
        RESEND_API_KEY: "old",
      }),
    ).not.toHaveProperty("MAILPIT_URL");
    expect(() =>
      selectWorkerEnvironment({
        ...required,
        NODE_ENV: "production",
        WEB_ORIGIN: "http://localhost:5173",
      }),
    ).toThrow();
  });
  it("strips SQL line comments when splitting development migrations", () => {
    expect(
      splitSqlStatements(
        "-- leading comment\nCREATE TABLE a(id TEXT); -- inline\nCREATE TABLE b(id TEXT);\n-- trailing comment\n",
      ),
    ).toEqual(["CREATE TABLE a(id TEXT)", "CREATE TABLE b(id TEXT)"]);
  });
  it("validates comma-delimited CORS_ORIGIN values", () => {
    expect(
      selectWorkerEnvironment({
        ...required,
        CORS_ORIGIN: "https://a.example",
      }),
    ).toMatchObject({ CORS_ORIGIN: "https://a.example" });
    expect(
      selectWorkerEnvironment({
        ...required,
        CORS_ORIGIN: "https://a.example, http://127.0.0.1:5179",
      }),
    ).toMatchObject({
      CORS_ORIGIN: "https://a.example, http://127.0.0.1:5179",
    });
    for (const CORS_ORIGIN of [
      "*",
      "   ",
      "https://a.example,",
      ",https://a.example",
      "https://a.example,,https://b.example",
      "https://a.example/",
      "https://a.example/path",
      "https://a.example?token=x",
      "ftp://a.example",
    ]) {
      expect(() =>
        selectWorkerEnvironment({ ...required, CORS_ORIGIN }),
      ).toThrow(
        "CORS_ORIGIN must be a comma-separated list of HTTP origins without trailing slashes",
      );
    }
    expect(() =>
      selectWorkerEnvironment({
        ...required,
        NODE_ENV: "production",
        CORS_ORIGIN: "https://a.example, http://127.0.0.1:5179",
      }),
    ).toThrow("Production CORS_ORIGIN must use HTTPS");
  });
  it("defaults local environment file to .dev.vars unless overridden", () => {
    expect(defaultDevVarsFile({})).toBe(".dev.vars");
    expect(defaultDevVarsFile({ WRANGLER_DEV_VARS_FILE: "custom.vars" })).toBe(
      "custom.vars",
    );
  });
});
