# Charoo shared engineering handoff

Updated **2026-12-08** after consolidating onto a single Cloudflare-only `wrangler.jsonc`, preparing isolated Cloudflare `previews` bindings, fixing review findings for `vite.config.ts`/`dev.ts`/`env.ts`/`migrations.ts`, and adopting HTTPS same-origin preview trust (`requestPublicOrigin`) plus comma-delimited `CORS_ORIGIN`. [SRS.md](../../SRS.md) remains canonical. Recheck repository and external state before continuing.

| Field | Current state |
| --- | --- |
| Repository / workspace | Charoo / `filthy-camel` |
| Branch / base | `fix/wrangler-config-production-safety` / `main` (`518bc957b40095ce26fdd5384e54c93db0a41ed4`) |
| Objective / delivery | Consolidate onto one standard `wrangler.jsonc` for Cloudflare Dashboard Git deployment (`workers_dev: false`, `preview_urls: false`, prepared `previews` bindings) and local `wrangler dev`, drop Celld and `wrangler.staging.jsonc`, resolve `IMP-09`/`IMP-10`/`IMP-11`, and apply review fixes. |
| Production target | `charoo-live`, `https://chat.charoo.live` (`wrangler.jsonc`, dashboard-managed custom domain) |
| Decisions | [ADR-03](ARCHITECTURE_DECISIONS.md#adr-03-single-cloudflare-wranglerjsonc-dashboard-git-deployment-and-local-wrangler-dev) |

## Implementation

- **Single `wrangler.jsonc`, dynamic previews & `CORS_ORIGIN`:** Deleted `wrangler.cloudflare.jsonc` and `wrangler.staging.jsonc`. Root `wrangler.jsonc` configures `charoo-live` with `"workers_dev": false`, `"preview_urls": false`, `ASSETS` (`run_worker_first: true`), `vars` (`WEB_ORIGIN: "https://chat.charoo.live"`, `NODE_ENV: "production"`, `TRUSTED_CLIENT_IP_HEADER: "CF-Connecting-IP"`, `CRAWLER_REQUESTS_PER_MINUTE: "30"`), and all DO/D1/R2/Queue bindings. Added an isolated `previews` block (`charoo-d1-preview` with `"database_id": "<REPLACE_ME>"`, `charoo-media-preview`, `charoo-jobs-preview`, 6 DO bindings, and `previews.vars`). Replaced the separate single-origin admin and wildcard preview-suffix settings with HTTPS same-origin trust (`origin === new URL(requestUrl).origin` over `https:`) and validated comma-delimited `CORS_ORIGIN` in `celld/http/context.ts` and `celld/scripts/env.ts`; `requestPublicOrigin` keeps preview room invites, email sign-in links, and scanner callbacks on the active preview origin (Google OAuth retains `WEB_ORIGIN`). `routes` and `secrets` remain omitted intentionally.
- **Tooling, Vite, and dev parity:** Removed Celld scripts (`cli.ts`, `deploy.ts`, `migrate.ts`) and `.env*.example`; added `.dev.vars.example`. `vite.config.ts` lets `wrangler.jsonc` `vars` override shell `NODE_ENV` during `pnpm build` (using `LOCAL_DEV_HEADERS=1` for local HTTP `_headers` while keeping React in production mode) and shares `loadApplicationEnvironment()` from `celld/scripts/env.ts` (moved `workerEnvironment` allowlist out of `celld/env.ts` so `tsconfig.web.json` stays clean). `celld/scripts/dev.ts` requires `.dev.vars`, defaults `NODE_ENV=development` (`--var NODE_ENV:...`), warns on unexpected `.dev.vars` keys, and rebuilds `dist/` with `LOCAL_DEV_HEADERS=1` when `dist/_headers` contains `Strict-Transport-Security`. Removed dead `serializeDevVars`.
- **Fixes (`IMP-09`, `IMP-10`, `IMP-11`):** `dev.ts` resolves `WORKER_PORT` from the merged `.dev.vars`/env and launches `wrangler dev` directly without stale-port reuse. `celld/shared/migrations.ts` exports `splitSqlStatements` (stripping `--` line comments) and runs development migrations via `env.DB.batch` instead of multiline `env.DB.exec()`.

## Verification and continuity

- PASS: `pnpm check` — `tsc --noEmit`, `tsc -p tsconfig.web.json --noEmit`, and **140/140** Vitest tests across 13 files (including `CORS_ORIGIN` validation in `tests/env.test.ts` and `tests/staff-auth.test.ts`, HTTPS same-origin preview checks + rewritten room/email preview links in `tests/http.test.ts`, `splitSqlStatements` comment-stripping test, and updated `previews.vars` assertions in `tests/crawler-rate-limit.test.ts`).
- PASS: `pnpm run check:deploy` — production Vite build + `wrangler deploy --dry-run` against `wrangler.jsonc` with `previews`.
- PASS: Earlier in session before this origin simplification: `NODE_ENV=development pnpm build` / `LOCAL_DEV_HEADERS=1 pnpm build` HSTS vs React prod verification, `celld/scripts/dev.ts` smoke on `workerd`, isolated `wrangler d1 migrations apply DB --local`, `pnpm setup` idempotency, `pnpm dev:worker` reading file-based `WORKER_PORT`, and `pnpm admin:grant -- --local`.
- NOT RUN locally: `pnpm test:native` and `pnpm test:browser` (Chromium is not installed in this container; left for CI in `.github/workflows/check.yml`), and no remote Cloudflare deployment, preview resource provisioning, or remote D1 mutation was performed.
- Existing open product/access findings `IMP-01`–`IMP-08` and `GAP-01` remain open.

## Next action

Run CI (or `pnpm test:native` locally with Chromium installed) and confirm Cloudflare Workers Builds Git deployment settings in the Dashboard (`pnpm run build` build command, `npx wrangler deploy` deploy command, `chat.charoo.live` attached under Domains & Routes, and Worker Secrets retained). To enable isolated Previews later, create `charoo-d1-preview` (and migrate it), `charoo-media-preview`, and `charoo-jobs-preview`, paste the preview D1 ID into `wrangler.jsonc`, add preview Worker Secrets in the Dashboard, and set `"preview_urls": true`.
