# Charoo shared engineering handoff

Updated **2026-12-11** after consolidating onto a single Cloudflare-only `wrangler.jsonc` (tracking all `vars` in Git without `keep-vars`), removing the configurable client-IP header variable so production reads `CF-Connecting-IP` directly (`clientIp()`), trimming local variables, fixing `LIVEKIT_URL` build merging + `npx wrangler preview` docs, combining Worker + Vite under `pnpm dev`, removing orphaned `esbuild`, and adopting HTTPS same-origin preview trust plus comma-delimited `CORS_ORIGIN`. [SRS.md](../../SRS.md) remains canonical. Recheck repository and external state before continuing.

| Field | Current state |
| --- | --- |
| Repository / workspace | Charoo / `filthy-camel` |
| Branch / base | `fix/wrangler-config-production-safety` / `main` (`518bc957b40095ce26fdd5384e54c93db0a41ed4`) |
| Objective / delivery | Consolidate onto one standard `wrangler.jsonc` for Cloudflare Dashboard Git deployment (tracked `vars`, `workers_dev: false`, permanent `preview_urls: false` with isolated `previews` bindings for `npx wrangler preview`), streamline single-command `pnpm dev`, drop Celld/staging/`esbuild` and configurable client-IP env vars, resolve `IMP-09`/`IMP-10`/`IMP-11`, and apply review fixes. |
| Production target | `charoo-live`, `https://chat.charoo.live` (`wrangler.jsonc`, dashboard-managed custom domain) |
| Decisions | [ADR-03](ARCHITECTURE_DECISIONS.md#adr-03-single-cloudflare-wranglerjsonc-dashboard-git-deployment-and-local-wrangler-dev) |

## Reveal photo framing and stale own picture (FR-12)

- **2027-01-02**, workspace `lilongwe`, branch `dJangg0/3o3z4`, base `main` (`4988b87`); uncommitted at time of writing.
- Changed: quick-chat card photos fill a centre-cropped square like the profile picture; `GET /api/profile/picture` returns a picture-specific URL so the sidebar chip and quick-chat notice no longer keep the old photo after a replacement. New workerd end-to-end spec `tests/native/quick-chat-pictures.spec.ts` (real D1/DO/R2, two browsers, real UI upload) reproduced both bugs before the fix.
- PASS locally: `pnpm check` (186), `pnpm format:check`, `pnpm test:native` (8 native + restart + 72 browser on workerd + 72 on Vite). Not deployed; peers still see a replacement only on the next room event.

## Quick-chat connecting state and partner presence (FR-06)

- **2026-12-13**, same workspace/branch; PR #19 (traffic shaping) still open at time of writing, so these changes are uncommitted.
- Changed: AppCoordinator delivers the `matched` event inline after room initialization; `/api/presence` accepts `leaving` (room presence away + match queue cancel); Room presence emits `room.changed` only on away/back transitions. Client: "Connecting" match state with deduplicated, parallel room load; visibility/pageshow resume (`Realtime.resume()`, heartbeat, refresh); `pagehide` keepalive leaving signal; "Stranger is away" notice; quick-chat heartbeat refreshes presence. Push notifications deferred.
- PASS locally: typecheck, `pnpm test` (150), `pnpm test:native` (56 browser specs). Not verified on real mobile/PWA devices.
- **2026-12-13 review fixes (uncommitted, same branch):** `connectMatch` retries transient room-load failures while Connecting stays up and surfaces a final failure once via toast (previously the search-poll path failed silently and stranded the match); `Realtime.resume()` closes an open socket that does not answer the resume ping within 5 s (zombie half-open connections previously waited for TCP); Room `presence` is best-effort (no-op on closed/expired rooms or departed participants, exempt from the `permit()` gate) so heartbeats cannot false-disconnect; `/api/presence` marks a closing **offline** user away in their room; refresh-retry timers are per-room; typing throttle resets on room load. New tests: `tests/realtime-resume.test.ts`, two cases in `tests/quick-chat-presence.test.ts` (offline-leaving, heartbeat-after-close), two browser scenarios in `tests/browser/random-chat.spec.ts` (transient retry, persistent-failure toast). PASS: typecheck, `pnpm test` (155), `pnpm test:native` (58 browser specs). `tests/quick-chat-presence.test.ts` and `tests/realtime-resume.test.ts` are untracked — add them when committing. Per-room retry-timer and typing-reset paths have no dedicated automated test (mechanisms mirror tested patterns); real-device suspension/pagehide still unverified.

## Chat traffic shaping (ADR-05)

- **2026-12-12**, workspace `lome`, branch `dJangg0/prod-chat-rate-limit-error`, base `main` (`2caac9f`). Trigger: rapid quick-chat sending in production hit the per-IP 180/min HTTP limit and closed the chat; D1 metrics showed ~8k reads/min during the burst.
- Changed: client refresh coalescing, conditional read receipts, typing throttle (1/3 s), status-aware `ApiError` so 429/5xx/network keep the chat open; Room DO limits before authorization, dropped (not socket-closing) excess events, per-request history lookup memoization, 5 s socket-auth reuse for broadcasts. No migration/config change; FR-05 message semantics unchanged.
- PASS locally: `pnpm typecheck`, `pnpm test` (147), `pnpm test:native` (workerd + 53 browser specs), `pnpm build`. Not done: deploy, production retest, post-deploy D1 metrics comparison.

## Fork integration: dJangg0/charoo.live main into trycharoo/charoo.live main (PR #17)

- **2026-12-11**, branch `resolve/pr-17-into-main`, base `main` (`6cce93b`), merging fork `main` (`5e62d8b`; commits `31c7b88`, `5e62d8b`).
- Rule applied: parent repository changes win for configuration, deployment and origin trust (single `wrangler.jsonc`, `CORS_ORIGIN` + HTTPS same-origin trust, `CF-Connecting-IP`). The fork's `wrangler.cloudflare.jsonc` `previews` block, `preview:cloudflare` script and `PREVIEW_MODE` are dropped as superseded by ADR-03.
- Fork feature work kept: direct-validated profile-photo upload (ADR-04, `celld/features/profile-pictures/image.ts`, legacy scan links return `410`), profile card/bio UI, quick-chat disclosure and messaging UX, and their tests.
- Open: the fork's Preview used staging resources (`charoo-media-staging`, staging D1, `charoo-jobs-staging-dead-letter`); main's `previews` block still has `<REPLACE_ME>` / `charoo-*-preview` TODOs. Owner must choose and provision Preview resources.
- No push, deployment, migration, secret upload or Cloudflare mutation performed.

## Imported fork history (dJangg0/charoo.live; config notes superseded by ADR-03)

- **2026-11-17**, workspace `denver`, branch `dJangg0/asl-profile-display-chat-fix`, base `origin/main`. Integrated `origin/main` commit `31c7b88` after the Cloudflare Preview configuration commit `4472fec`.
- Preserved upstream profile photo direct-upload and integrated avatar/bio work, plus this branch's chat delivery/reply/progress UI and Cloudflare Preview configuration. Resolved documentation conflicts in SRS FR-12/BE-05/BE-06, architecture decisions, and the implementation matrix. Profile uploads no longer require an external scanner; room attachments remain scanner-gated.
- PASS: `pnpm typecheck` (both TypeScript projects) and `git diff --check` after resolving the documentation conflicts. No application, browser, native or Cloudflare suite was rerun for the merge; earlier evidence below applies only to the commits/environments noted there.
- No Cloudflare resource mutation, secret upload, migration, or deployment was performed as part of this merge.

## Imported upstream milestone: integrated profile photo and bio

- **2026-11-17**, workspace `stockholm`, branch `dJangg0/upload-picture-profile-offset`, HEAD `f9fff70`, target `origin/main`. User requested removing the separate photo panel, clicking the photo in the identity card to add/change it repeatedly, and a bio. Prior direct upload fix remains; no external service or unrelated work was added.
- `ProfilePicture` now renders the identity card with a native avatar button, hidden file picker and camera affordance. Uploaded images appear in the avatar; both pointer and keyboard activation choose a file. Existing upload/replace validation, pending/error/retry and authoritative success checks remain. Removed obsolete standalone-panel styles.
- `App` exposes the existing `profile.bio` as a clearly labeled **Bio** editor (300 characters) before region/interests, saves through the existing profile PATCH and displays only the saved bio in the owner's identity card. It persists after reload. No backend schema, endpoint, dependency or other-user visibility change.
- PASS: `pnpm check` (types and110tests); owned profile/bio/layout/responsive browser files27cases plus existing disclosure8cases (**35 total**); `pnpm build:cloudflare` (existing third-party annotation/chunk warnings). Tests caught a portrait-avatar sizing issue; absolute positioning inside the fixed avatar corrected it, and all responsive cases passed afterward.
- PASS: actual built local workerd app in Playwright, no API mocks: avatar chooser upload, repeated same-file replacement, square photo, Bio save and reload persistence, and absence of a standalone photo panel. Synthetic mobile/desktop screenshots inspected: `.context/profile-card-mobile.png`, `.context/profile-card-desktop.png`. Test session used the existing HTTP-only local cookie override; no production cookie behavior is inferred. No remote deployment or migration.
- Checkpoint `.context/handoffs/profile-card-root.md`; Vite55040 remains available. The existing direct-upload backend is unchanged. Next: normal code review/deployment when requested; local implementation is complete and uncommitted. The owned local workerd smoke server was stopped; Vite55040 remains for preview.


## Previous milestone: scoped profile-photo upload and layout fix

- **2026-11-17**, workspace `stockholm`, branch `dJangg0/upload-picture-profile-offset`, starting HEAD `f9fff70`, target `origin/main`. Latest user steering: fix profile upload only; remove the added scanner service, moderation API, container/dependency and unrelated room-attachment work. Those additions were removed. Profile layout correction remains.
- Profile status/init no longer depend on scanner settings. Authenticated JPEG/PNG/WebP (up to5MB) uploads use existing private R2, server file/container/size/dimension checks and serialized exact-attempt completion. Failed replacements preserve the current image, successful replacements keep existing cleanup and sharing-consent rules, and duplicate completion is idempotent. Legacy profile scan links return unavailable. Room attachment source/configuration is unchanged.
- Frontend verifies the backend's matching saved ID/state before success and refreshes the preview. Pending/error/retry states remain. Profile identity/photo/form alignment and mobile account-button spacing are fixed.
- PASS: `pnpm check` — type checks and **110 tests**. New direct-upload cases run with no scanner settings or external fetch; existing disclosure/privacy/cleanup remains covered. PASS: `pnpm exec playwright test tests/browser/profile-upload.spec.ts tests/browser/profile-layout.spec.ts tests/browser/disclosure.spec.ts tests/browser/disclosure-responsive.spec.ts` — **32 tests** in46.9s. PASS: `pnpm run deploy:cloudflare:dry-run` — frontend/Worker build and bundle, existing dependency annotation/chunk warnings only. No production deployment inferred.
- PASS: actual isolated local workerd/D1/DO/R2/Queues HTTP smoke with no scanner settings/service:JPEG/PNG/WebP exact private bytes, replacement/idempotence, invalid/MIME/size rejection with same-upload retry, foreign/anonymous/CSRF denials and unchanged room-attachment scanner prerequisite. Existing local migrations were checked with none pending; no replay. Evidence `.context/profile-upload-workerd/results.json`. No remote migrations, resource creation, deployment, push or PR performed.
- PASS: actual Playwright browser file selection and saved preview against the built local workerd app (no API mocks). Synthetic preview screenshot: `.context/profile-upload-fixed.png`. The isolated HTTP origin used a test-only manually installed session cookie; this is not evidence of production HTTPS cookie behavior.
- Canonical SRS and ADR-04 document the user's profile-only override of the old scanner prerequisite. Validation is basic file-format checking, not a claim of decoding, metadata removal or automatic content moderation. No new dependencies or database migrations.
- Task checkpoint: `.context/handoffs/profile-upload-root.md`. Prior scanner-work checkpoints/results are superseded and do not describe this branch's current behavior. Vite55040 is available for local UI preview; recheck processes before reuse. Next: review the scoped diff, then use the normal publication/deployment process if authorized. Local implementation is complete; it has not been deployed.

## Previous staging history

Sanitized summary for the latest Cloudflare staging milestone. Root [SRS.md](../../SRS.md) remains canonical. Recheck repository and external state before continuing.

| Field | Current state |
|---|---|
| Updated | 2026-11-17 — Cloudflare Preview check diagnosis and local configuration verification |
| Repository / workspace | Charoo / `denver` |
| Branch / target | `dJangg0/asl-profile-display-chat-fix` / `origin/main` |
| Starting commit | `f9fff705664d8079f6860acc988c72914e2dfce6` |
| Objective / state | Chat UX changes are committed and [PR #2](https://github.com/dJangg0/charoo.live/pull/2) is open. Current task: correct the Cloudflare PR Preview check that failed at `npx wrangler preview` for missing bindings. Local preview config, command, and origin handling are implemented and build/config-checked. No remote Preview deploy, resource mutation, or secret upload. Prior task details and staging notes follow below. |

## Cloudflare Preview check (2026-11-17)

- Attachment `.context/attachments/FjuUkt/pasted_text_2026-11-17_14-10-49.txt` shows Cloudflare's `pnpm run build` and both TypeScript checks passed; deploy failed because bare `npx wrangler preview` had no `previews` block. It was using Wrangler's default config selection.
- Added `pnpm run preview:cloudflare` selecting `wrangler.cloudflare.jsonc`, Preview-only bindings to shared staging D1/R2 and staging dead-letter queue, and isolated-per-Preview DO bindings. Added `PREVIEW_MODE`; browser Origin must equal the request origin while enabled. README documents dashboard build/deploy command settings and limitations; SRS/AD-04 and matrix reflect the security/config contract.
- Preview shares staging D1/R2 and uses a dedicated Preview base `MESSAGE_KEY`; only synthetic data is appropriate. Static Preview `WEB_ORIGIN` is the staging URL, so generated absolute links go to staging; provider sign-in/email are not configured. Queue consumers and Cron do not run in Previews.
- PASS: `pnpm run build:cloudflare`; `pnpm exec wrangler deploy --dry-run --config wrangler.cloudflare.jsonc`; code/config Prettier; `git diff --check`. Vite emitted existing Zod annotation and large-chunk warnings. The Wrangler dry-run validates the production config/bundle, not the Preview block or remote deployment. No tests run, no Cloudflare mutation/deploy/secret upload. Markdown Prettier fails at HEAD for all four edited docs; no broad reformat.
- Next: owner updates Cloudflare Worker Build commands to `pnpm run build:cloudflare` and `pnpm run preview:cloudflare`, configures a dedicated synthetic Preview `MESSAGE_KEY`, then reruns the connected Preview build. Dashboard changes are outside this workspace.

## Chat UX task in denver (2026-11-17)

- Screenshot showed quick-chat counts You 4/5 and Stranger 3/5. The five-each milestone was not met. Qualifying content also requires at least eight normalized characters, four distinct characters, a three-second gap and a new content fingerprint. Peer ASL remains subject to the owner's visibility preference.
- Source review confirmed room WebSockets carry authenticated updates/typing; message writes use REST with a stable client ID, transactionally committed before durable outbox projection/event delivery. Keep this transport split.
- Local changes: optimistic bubbles show `Sending…`, become `Sent` pending authoritative history refresh, and offer retry only after a failed write; post-ack history refresh is background work. Refresh now targets the room that accepted the message and reconciles pending IDs when a room is reopened. Reply history includes a privacy-checked quoted message preview. Quick-chat progress is a compact two-person bar above history, with counts to five each; permitted age/sex/location appears after qualification.
- Commits: `b860984` ASL progress, `e4ec997` quoted replies, and `58f3b44` delivery states/reconciliation. Pushed to `origin/dJangg0/asl-profile-display-chat-fix`; PR #2 is open. `pnpm typecheck`, `git diff --check`, changed-file Prettier checks, and all 10 `tests/browser/disclosure.spec.ts` scenarios pass, including the delayed-send room-switch and quoted-reply regressions. Other Vitest/browser suites, responsive follow-up, Cloudflare runtime, deployment and migration were not run.

## Earlier staging milestone (2026-11-16)

## Implementation

- **Single `wrangler.jsonc`, direct `CF-Connecting-IP`, dynamic previews & `CORS_ORIGIN`:** Deleted `wrangler.cloudflare.jsonc` and `wrangler.staging.jsonc`. Root `wrangler.jsonc` configures `charoo-live` with `"workers_dev": false`, `"preview_urls": false` permanently (keeping Version URLs off so they never expose production bindings), `ASSETS` (`run_worker_first: true`), Git-tracked `vars` trimmed to `NODE_ENV` + `WEB_ORIGIN`, and DO/D1/R2/Queue bindings. Isolated `previews` (`charoo-d1-preview` with `"<REPLACE_ME>"`, `charoo-media-preview`, `charoo-jobs-preview`, 6 DO bindings, trimmed `previews.vars`) targets `npx wrangler preview`. Removed the configurable client-IP header env setting; `clientIp()` in `celld/http/context.ts` reads `CF-Connecting-IP` in production and returns `undefined` in development (`CRAWLER_REQUESTS_PER_MINUTE` defaults to 30 in `celld/http/gateway.ts`). Replaced separate admin-origin and preview-suffix settings with HTTPS same-origin trust (`origin === new URL(requestUrl).origin` over `https:`) and comma-delimited `CORS_ORIGIN`; `requestPublicOrigin` keeps preview room invites, email links, and scanner callbacks on the active preview origin (Google OAuth retains `WEB_ORIGIN`). `routes` and `secrets` remain omitted intentionally.
- **Tooling, Vite, and one-command local dev:** Removed Celld scripts (`cli.ts`, `deploy.ts`, `migrate.ts`), `.env*.example`, and `esbuild` (`pnpm remove esbuild`). `vite.config.ts` merges `{ ...process.env, ...wranglerVars }` during `pnpm build` (preserving `LIVEKIT_URL` from build env while enforcing `wrangler.jsonc` `NODE_ENV`, using `LOCAL_DEV_HEADERS=1` for local HTTP `_headers` while keeping React in production mode) and calls `loadApplicationEnvironment()` on serve. `defaultDevVarsFile()` strictly defaults to `.dev.vars`. `.dev.vars.example` and `pnpm setup` trim `EMAIL_FROM` and client-IP defaults. `pnpm dev` (`celld/scripts/dev.ts`) starts both `wrangler dev` (`workerd`) and Vite together (`--worker-only` via `pnpm dev:worker`, standalone Vite via `pnpm dev:web`), tearing both down on exit.
- **Fixes (`IMP-09`, `IMP-10`, `IMP-11`):** `dev.ts` resolves `WORKER_PORT` from merged `.dev.vars`/env and launches `wrangler dev` directly without stale-port reuse. `celld/shared/migrations.ts` exports `splitSqlStatements` (stripping `--` line comments) and runs development migrations via `env.DB.batch` instead of multiline `env.DB.exec()`.

## Verification and continuity

- PASS: `pnpm check` — `tsc --noEmit`, `tsc -p tsconfig.web.json --noEmit`, and **141/141** Vitest tests across 13 files (including trimmed `vars`/`previews.vars`, `clientIp()` prod `CF-Connecting-IP` + 30/min default vs dev skip in `tests/crawler-rate-limit.test.ts`, `defaultDevVarsFile()` in `tests/env.test.ts`, `CORS_ORIGIN`, and dynamic HTTPS preview links in `tests/http.test.ts`).
- PASS: `pnpm run check:deploy` — production Vite build + `wrangler deploy --dry-run` showing only `NODE_ENV` and `WEB_ORIGIN` in `vars`.
- PASS (earlier in session after `vite.config.ts` / `dev.ts` cleanup): `LIVEKIT_URL=wss://livekit.example pnpm build` (`dist/_headers` CSP preserved `LIVEKIT_URL`), and `celld/scripts/dev.ts` smoke (missing `.dev.vars` error + combined `wrangler dev`/Vite startup and `SIGINT` exit `0`).
- NOT RUN locally: `pnpm test:native` and `pnpm test:browser` (Chromium is not installed in this container; left for CI in `.github/workflows/check.yml`), and no remote Cloudflare deployment, preview resource provisioning, or remote D1 mutation was performed.
- `IMP-01`–`IMP-08` resolved 2026-12-19 with regression tests: approval rechecks blocks, join-status `NONE` hides the title, LiveKit DeleteRoom uses `roomCreate`, purged projections drop `creator_id` (cleanup ignores legacy tombstones, no migration), and the UI guards room opens/pagination by navigation intent, merges refreshes into loaded history (`src/message-pages.ts`), and keeps presence failures out of transport state. Room hosts now choose their "Join as" persona at creation. Verified: `pnpm check`, `format:check`, full Playwright suite against `wrangler dev`. Gaps: no dedicated browser race tests for IMP-05/06/08; no live LiveKit account. `GAP-01` was resolved on 2026-12-13 by free, consent-based reconnect (PD-02).

## Next action

Run CI (or `pnpm test:native` locally with Chromium installed) and confirm Cloudflare Workers Builds Git deployment settings in the Dashboard (`pnpm run build` build command, `npx wrangler deploy` production deploy command, `npx wrangler preview` non-production branch command once Preview Builds are enabled, `chat.charoo.live` attached under Domains & Routes, and Worker Secrets retained). To activate isolated Previews later, create `charoo-d1-preview` (and migrate it), `charoo-media-preview`, and `charoo-jobs-preview`, paste the preview D1 ID into `wrangler.jsonc`, add preview secrets via `npx wrangler preview base-config secret put MESSAGE_KEY`, and enable Preview Builds in the Dashboard (keep `"preview_urls": false`).
