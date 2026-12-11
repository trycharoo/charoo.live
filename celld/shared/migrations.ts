import schema from "../migrations/0001_charoo.sql";
import indexes from "../migrations/0002_indexes.sql";
import emailNavigation from "../migrations/0003_email_navigation.sql";
import quickChatArchives from "../migrations/0004_quick_chat_archives.sql";
import profilePictures from "../migrations/0005_profile_pictures.sql";
import type { Env } from "../env";
import { defaultSettings } from "@charoo/contracts";
import { first, run } from "./data";
export function splitSqlStatements(sql: string): string[] {
  return sql
    .replace(/--.*$/gm, "")
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);
}

export async function ensureSchema(env: Env) {
  const migrations = [
    ["0001_charoo.sql", schema],
    ["0002_indexes.sql", indexes],
    ["0003_email_navigation.sql", emailNavigation],
    ["0004_quick_chat_archives.sql", quickChatArchives],
    ["0005_profile_pictures.sql", profilePictures],
  ] as const;
  if (env.NODE_ENV === "production") {
    let ready = false;
    try {
      ready =
        Number(
          (
            await first(
              env,
              `SELECT count(*) AS n FROM d1_migrations WHERE name IN (${migrations.map(() => "?").join(",")})`,
              migrations.map((m) => m[0]),
            )
          )?.n,
        ) === migrations.length;
    } catch {}
    if (!ready) throw new Error("DATABASE_NOT_MIGRATED");
  } else {
    await env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS d1_migrations(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT UNIQUE,applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)",
    ).run();
    for (const [name, sql] of migrations) {
      if (
        !(await first(env, "SELECT 1 FROM d1_migrations WHERE name=?", [name]))
      ) {
        const statements = splitSqlStatements(sql);
        await env.DB.batch([
          ...statements.map((statement) => env.DB.prepare(statement)),
          env.DB.prepare("INSERT INTO d1_migrations(name) VALUES(?)").bind(
            name,
          ),
        ]);
      }
    }
  }
  await run(
    env,
    "INSERT INTO settings(id,value) VALUES(1,?) ON CONFLICT(id) DO NOTHING",
    [JSON.stringify(defaultSettings)],
  );
}
