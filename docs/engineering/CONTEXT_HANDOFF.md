# Charoo shared engineering handoff

Updated **2026-12-08** after consolidating onto a single Cloudflare-only `wrangler.jsonc`, removing Celld and staging configuration, and migrating local development/native scripts to `wrangler dev`. [SRS.md](../../SRS.md) remains canonical. Recheck repository and external state before continuing.

| Field | Current state |
| --- | --- |
| Repository / workspace | Charoo / `filthy-camel` |
| Branch / base | `fix/wrangler-config-production-safety` / `main` (`518bc957b40095ce26fdd5384e54c93db0a41ed4`) |
| Objective / delivery | Consolidate onto one standard `wrangler.jsonc` for Cloudflare Dashboard Git deployment (`workers_dev: false`, `preview_urls: true`) and local `wrangler dev`, drop Celld and `wrangler.staging.jsonc`, and resolve `IMP-09`, `IMP-10`, and `IMP-11`. |
| Production target | `charoo-live`, `https://chat.charoo.live` (`wrangler.jsonc`, dashboard-managed custom domain) |
| Decisions | [ADR-03](ARCHITECTURE_DECISIONS.md#adr-03-single-cloudflare-wranglerjsonc-dashboard-git-deployment-and-local-wrangler-dev) |

## Implementation

- **Single `wrangler.jsonc`:** Deleted `wrangler.cloudflare.jsonc` and `wrangler.staging.jsonc`. Root `wrangler.jsonc` configures `charoo-live` with `"workers_dev": false`, `"preview_urls": true`, `ASSETS` (`run_worker_first: true`), `vars` (`WEB_ORIGIN: "https://chat.charoo.live"`, `NODE_ENV: "production"`, `TRUSTED_CLIENT_IP_HEADER: "CF-Connecting-IP"`, `CRAWLER_REQUESTS_PER_MINUTE: "30"`), and all DO/D1/R2/Queue bindings. `routes` is omitted so `chat.charoo.live` stays dashboard-managed and `wrangler dev` keeps its local origin; `secrets` is omitted so `wrangler dev` loads all `.dev.vars` keys.
- **Tooling & Vite:** Removed Celld scripts (`cli.ts`, `deploy.ts`, `migrate.ts`) and `.env*.example`; added `.dev.vars.example`. `vite.config.ts` reads `wrangler.jsonc` `vars` on `pnpm build` (allowing `NODE_ENV=development` overrides) and `.dev.vars`/`.env` on `pnpm dev` (proxying to `WORKER_PORT` default `8787`). Migrated `setup.ts`, `dev.ts`, `admin.ts`, `native-test.ts`, `package.json`, and `.github/workflows/check.yml` to Wrangler (`workerd`).
- **Fixes (`IMP-09`, `IMP-10`, `IMP-11`):** `dev.ts` resolves `WORKER_PORT` from the merged `.dev.vars`/env and launches `wrangler dev` directly without stale-port reuse. `celld/shared/migrations.ts` runs development migrations via `env.DB.batch` instead of multiline `env.DB.exec()`.
- **Preview deployment caveats:** Because `trustedOrigin` (`BE-05`) enforces exact `WEB_ORIGIN`, browser writes/WebSockets on generated `*.workers.dev` preview URLs fail `403 Untrusted origin` unless `WEB_ORIGIN` is overridden for a preview origin, and standard version previews share production bindings unless isolated via Cloudflare Worker Previews.

## Verification and continuity

- PASS: `pnpm check` — `tsc --noEmit`, `tsc -p tsconfig.web.json --noEmit`, and **138/138** Vitest tests across 13 files (including updated `tests/crawler-rate-limit.test.ts`, `tests/ports.test.ts`, and `DB.batch` migration test in `tests/env.test.ts`).
- PASS: `pnpm run check:deploy` — production Vite build + `wrangler deploy --dry-run` against `wrangler.jsonc`; `dist/_headers` includes `Strict-Transport-Security` and `upgrade-insecure-requests`.
- PASS: `NODE_ENV=development pnpm build` — `dist/_headers` includes `Content-Security-Policy` and `X-Content-Type-Options: nosniff`, omitting HSTS and `upgrade-insecure-requests`.
- PASS: isolated `wrangler dev --local` (`workerd`) smoke on fresh `--persist-to` state without pre-migration: auto-migrates all 5 D1 migrations via `DB.batch`, `/api/health` `200`, `/` SPA HTML `200` with CSP/`nosniff`, `/api/auth/guest` `201` (trusted origin) / `403` (foreign origin), crawler limit `429` on 3rd request; plus `wrangler d1 migrations apply DB --local` applying 0001–0005.
- PASS: isolated `pnpm setup` (twice, idempotent), `pnpm dev:worker` reading file-based `WORKER_PORT`, and `pnpm admin:grant -- --local` smoke.
- NOT RUN locally: `pnpm test:native` and `pnpm test:browser` (Chromium is not installed in this container; left for CI in `.github/workflows/check.yml`), and no remote Cloudflare deployment or remote D1 mutation was performed.
- Existing open product/access findings `IMP-01`–`IMP-08` and `GAP-01` remain open.

## Next action

Run CI (or `pnpm test:native` locally with Chromium installed) and confirm Cloudflare Workers Builds Git deployment settings in the Dashboard (`pnpm run build` build command, `npx wrangler deploy` deploy command, `chat.charoo.live` attached under Domains & Routes, and Worker Secrets retained) before deploying.
