import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { z } from "zod";

const [id, role, ...args] = process.argv.slice(2);
const input = z
  .object({
    id: z
      .string()
      .uuid()
      .transform((value) => value.toLowerCase()),
    role: z.enum(["USER", "SUPPORT", "MODERATOR", "ADMIN"]),
  })
  .parse({ id, role });
const directory = mkdtempSync(join(tmpdir(), "charoo-role-")),
  file = join(directory, "grant.sql");
// Values are UUIDs and a fixed enum; no public HTTP route can grant staff roles.
writeFileSync(
  file,
  `UPDATE users SET role='${input.role}' WHERE id='${input.id}' AND verified=1;\nINSERT INTO audit_logs(id,actor_id,action,target_id,details,created_at) SELECT '${crypto.randomUUID()}',NULL,'operator.role','${input.id}','{"role":"${input.role}"}',strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM users WHERE id='${input.id}' AND verified=1;\n`,
  { mode: 0o600 },
);
const extraArgs = args.filter((arg) => arg !== "--");
const hasTarget = extraArgs.some((a) => a === "--local" || a === "--remote");
try {
  const result = spawnSync(
    "wrangler",
    [
      "d1",
      "execute",
      "DB",
      "--file",
      file,
      ...(hasTarget ? [] : ["--local"]),
      ...extraArgs,
    ],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        PATH: `${resolve("node_modules/.bin")}:${process.env.PATH || ""}`,
      },
    },
  );
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(directory, { recursive: true });
}
