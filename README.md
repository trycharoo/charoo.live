# Charoo

Charoo's React application runs on Cloudflare Workers, Hono, Durable Objects, D1, R2 and Queues using a single root `wrangler.jsonc`. Local development runs on `workerd` via `wrangler dev`. PostgreSQL, Redis and application S3 credentials are unnecessary.

The original Charoo working tree remains the design reference. React components, CSS, icons, manifest and service worker live in `src/` and `public/`. Vite builds `dist/`, which the selected Worker runtime serves alongside the API.

## Requirements and agent continuity

[SRS.md](./SRS.md) records product flows, backend ownership, REST/WebSocket transport, security, recovery, and acceptance requirements. [AGENTS.md](./AGENTS.md) tells coding agents to read that contract and preserve it during feature work. It also requires a local implementation gist before context compaction or handoff, using [docs/HANDOFF_TEMPLATE.md](./docs/HANDOFF_TEMPLATE.md).

For a harness that does not automatically discover `AGENTS.md`, use this startup instruction: **Read `AGENTS.md` and `SRS.md` before implementing this feature; follow the documented contract and checkpoint/resume procedure.** Commit/merge these repository notes into the branch used for new feature workspaces so those workspaces inherit them. Task checkpoints under gitignored `.context/handoffs/` must be transferred explicitly when continuing the same unfinished task elsewhere.

Engineering SRS Guardian is installed at [.agents/skills/engineering-srs-guardian](./.agents/skills/engineering-srs-guardian/SKILL.md). Use it for architecture, features, significant bug fixes and engineering reviews. Start with [docs/engineering/PROJECT_SRS.md](./docs/engineering/PROJECT_SRS.md) for the contract index, assessment, decisions, traceability and shared handoff. `SRS.md` remains the canonical product contract.

In Codex, invoke it with `$engineering-srs-guardian`, for example: **Use $engineering-srs-guardian to review this change against SRS.md.** Codex supports repository skills under `.agents/skills`; if it does not appear, restart the session in this workspace. Other Conductor agents may use different discovery conventions: explicitly ask them to read `AGENTS.md` and the linked `SKILL.md`. Installation details and compatibility evidence are in the [skill README](./.agents/skills/engineering-srs-guardian/README.md).

## Local development

Requirements: Node.js 22.13+ (24 recommended), pnpm 12.9.1. Wrangler is included in project devDependencies.

```sh
pnpm install --frozen-lockfile
pnpm setup
pnpm dev
```

`pnpm dev` starts both `wrangler dev` (`workerd`) and the React/Vite server together. Use `pnpm dev:worker` or `pnpm dev:web` if you need to run either side separately. Open the URL printed by Vite. In Conductor, Vite uses `CONDUCTOR_PORT` and `wrangler dev` uses the next port, so separate workspaces can run side by side. Native tests use the next three ports for their runtime, provider fixtures, and test Vite server. Without Conductor's allocation, the defaults remain 5173 for Vite and 8787 for `wrangler dev`. `VITE_PORT` and `WORKER_PORT` override those choices.

`pnpm setup` writes `.dev.vars` (or the file in `WRANGLER_DEV_VARS_FILE`) with `NODE_ENV="development"`, `WEB_ORIGIN="http://127.0.0.1:5173"`, a generated `MESSAGE_KEY`, and `MAILPIT_URL="http://127.0.0.1:8025"`. Keep `.dev.vars` out of Git and retain its `MESSAGE_KEY` for existing local Wrangler state. This local development key does not configure production secrets.

Vite proxies `/api` HTTP and socket requests to `wrangler dev`. `WEB_ORIGIN` must match the browser origin exactly in production, including its port and without a trailing slash. In development, Vite normalizes same-origin requests to the workspace's configured `WEB_ORIGIN`; direct Worker requests still need a configured origin. `localhost` and `127.0.0.1` are accepted as aliases on the configured port. Guest rooms work immediately. Start Mailpit separately on port 8025 to enable local email sign-in; production uses Resend HTTP.

Room invitation links open the join dialog automatically. Recipients can continue as guests or sign in with Google/email, then enter the invited room using their chosen nickname. Nickname is required; age and sex are optional. New guests keep these details private by default, and returning users retain their profile visibility setting. Google and email returns preserve the invitation until the recipient confirms their profile.

Use **Join a room** on the home screen or in the main navigation to paste a full invitation URL. The app validates the link and continues through the same guest/sign-in and nickname confirmation flow. Rooms that require host approval keep that requirement, and closed or expired invitations are rejected by the server.

Quick chat searches for up to two minutes, then cancels the queue if no match is available; you can start another search at any time. It provides **Next** in the chat header and member sidebar to leave the current conversation and find someone new. Retrying a stale blocked match queues a new conversation instead of failing.

After **five qualifying messages from each person**, quick chat reveals the ASL fields allowed by each person's privacy settings. After **ten each**, both see that profile-picture sharing is available. Each person independently chooses **Show my profile picture** or **Not now**; declining keeps a share-later action available in that chat. Pictures remain private until their owner approves. A new match starts with fresh progress and consent. Qualifying messages must be distinct and meaningful; rapid/repeated messages and retries do not inflate progress.

Click the photo/avatar in the top card on **Your profile** to add or replace a private picture (JPEG, PNG or WebP, up to 5 MB). You can change it again anytime. Edit **Bio** in the profile form (up to 300 characters), then select **Save profile**; the saved bio appears in your own profile card. Profile-photo uploads use the existing authenticated backend and private R2 storage, with server-side file-format and size checks; no scanner configuration is needed. Replacing a picture never shares the replacement under an earlier consent. Apply the additive `0005_profile_pictures.sql` D1 migration before deploying this feature; the legacy ASL threshold/duration settings no longer control quick-chat milestones.

Inside a room, the left sidebar shows members, invitation tools, and host controls. Back restores the main navigation; on mobile, the Members button opens the same sidebar. Hosts can mute members for 30 minutes or unmute them immediately. Muted members can read but cannot send messages, reactions, or attachments. Block/Unblock hides or restores a person's messages for the user who clicks it and stops private interactions.

Appearance is available from the top bar's palette button and the main sidebar, including before sign-in. Choose Pop, Fern, Sunshine, Lavender, Ocean, Mint, Rose, Amber or Slate; switch between light, dark and device appearance; or pick custom accent and background colors. Panels and text adapt across the app, including rooms and dialogs. Changes apply immediately and persist in this browser, with separate custom colors for light and dark appearances. Reset to default restores Charoo's light Pop theme with a warm paper background and bright yellow accents.

Wrangler preserves local durable state under `.wrangler/state`. Development automatically initializes the same SQL migrations used in production via `DB.batch` and records them in `d1_migrations`, or you can apply them explicitly with `pnpm run db:migrate:local`. Application rooms use `charoo:<uuid>` and SQLite tables beginning with `charoo_`.

`pnpm dev` (and `pnpm dev:worker`) rebuilds the frontend with `LOCAL_DEV_HEADERS=1` if `dist/` is missing or carries production HSTS headers. To test a production-bundled frontend directly through `wrangler dev`, set `WEB_ORIGIN` in `.dev.vars` to the `wrangler dev` origin, run `LOCAL_DEV_HEADERS=1 pnpm build`, start `pnpm dev:worker`, and open the Worker port. Keep the Vite origin in `WEB_ORIGIN` when using Vite.

## Commands

| Command                           | Purpose                                                                                                             |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `pnpm setup`                      | Fill missing `.dev.vars` defaults and generate a local `MESSAGE_KEY`                                                |
| `pnpm dev`                        | Start both `wrangler dev` (`workerd`) and the React/Vite server together                                            |
| `pnpm dev:web`                    | Standalone React/Vite development server                                                                            |
| `pnpm dev:worker`                 | Standalone `wrangler dev` (`workerd`) development with persistent state                                             |
| `pnpm build`                      | Check types and build production assets using `wrangler.jsonc` `vars`                                               |
| `pnpm check`                      | Check types and run SQLite-backed backend tests                                                                     |
| `pnpm run check:deploy`           | Build production assets and validate `wrangler.jsonc` with `wrangler deploy --dry-run`                              |
| `pnpm run db:migrate:local`       | Apply append-only D1 migrations to local Wrangler state                                                             |
| `pnpm run db:migrate:remote`      | Apply append-only D1 migrations to remote production D1                                                             |
| `pnpm admin:grant USER_UUID ROLE` | Grant USER/SUPPORT/MODERATOR/ADMIN through D1 (`--local` by default, or `--remote`)                                 |
| `pnpm test:browser`               | Existing desktop/mobile browser scenarios against running Vite and `wrangler dev`                                   |
| `pnpm test:native`                | Build, start isolated `wrangler dev` (`workerd`) and fixture providers, run scenarios, restart & verify persistence |

`WRANGLER_DEV_VARS_FILE` can select a custom local vars file; process variables override it. Extra flags pass through to `wrangler dev` (for example `pnpm dev:worker -- --port 8788`).

## Application environment

`celld/env.ts` declares the current application environment. `WEB_ORIGIN` and `MESSAGE_KEY` are required; `NODE_ENV` selects development or production behavior. Preserve `MESSAGE_KEY` while keeping the same D1/Room data: existing encrypted messages and room invitations depend on it. Local and production stores do not need a shared key.

`ADMIN_NO_AUTH=true` enables admin tools without a staff session in development only. Keep the API on a trusted network; this mode bypasses browser origin checks for admin endpoints, while signed-in sessions still require CSRF tokens. Production always requires staff authentication.

To trust additional browser origins alongside `WEB_ORIGIN` (such as a companion app on another subdomain or port), set `CORS_ORIGIN` to a comma-separated list of HTTP(S) origins (for example `CORS_ORIGIN=http://127.0.0.1:5179`). HTTPS requests hitting a Cloudflare Preview URL also pass same-origin checks automatically, and room invites, email sign-in links, and scanner callbacks follow that preview origin (Google OAuth still uses `WEB_ORIGIN`). Staff roles and CSRF checks still apply; staff email/Google sign-ins and sign-outs are audited, and settings updates record the changed values before and after saving. Authentication tokens and CSRF values are excluded from audit metadata.

`.dev.vars.example` documents all supported local variables and leaves optional provider groups commented out. Uncomment and fill a complete group when enabling Google, Resend, scanning, video or AI.

When carrying an environment file over from an earlier setup, remove obsolete settings:

| Obsolete settings                                                                          | Current configuration                                                                        |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                                             | D1 and Durable Object SQLite bindings in `wrangler.jsonc`                                    |
| `REDIS_URL`                                                                                | Durable Objects, alarms and Queues                                                           |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`, `S3_ENDPOINT`, `S3_PUBLIC_ENDPOINT`, `S3_REGION` | The `MEDIA` R2 binding in `wrangler.jsonc`                                                   |
| `SMTP_URL`                                                                                 | `RESEND_API_KEY` and `EMAIL_FROM` for production email; Mailpit for local email              |
| `CONDUCTOR_PORT`                                                                           | First port in this workspace's allocated block; Vite uses it and `wrangler dev` uses +1      |
| `VITE_PORT`                                                                                | Optional Vite port override; defaults to `CONDUCTOR_PORT` or 5173                            |
| `WORKER_PORT`                                                                              | Optional `wrangler dev` port override; defaults to `CONDUCTOR_PORT + 1` or 8787              |
| `TRUST_PROXY_CIDRS`                                                                        | Cloudflare production reads `CF-Connecting-IP` automatically                                |

`wrangler dev` loads all keys from `.dev.vars` directly into the Worker environment, so keep unrelated credentials out of `.dev.vars`. `pnpm dev` validates required values, origins, and provider groups via `selectWorkerEnvironment` and warns if unexpected keys are present.

### Crawler rate limits

In production (`NODE_ENV === "production"`), Charoo reads Cloudflare's verified `CF-Connecting-IP` header automatically and throttles self-declared crawlers to **30 requests per minute per IP**, shared across pages, assets and API paths (`NODE_ENV !== "production"` ignores client-IP headers and skips shared crawler bucketing). Set `CRAWLER_REQUESTS_PER_MINUTE` in `wrangler.jsonc` to override that quota; invalid/missing values use 30. Excess requests receive `429`, `Retry-After: 60` and `Cache-Control: no-store`. A limiter outage returns `503` to identified crawlers. Health checks are exempt. Never trust unverified forwarded IP headers (`X-Forwarded-For`, `X-Real-IP`).

This uses the existing `RateLimiter` Durable Object and requires no migration or new service. Cloudflare asset requests invoke the Worker before `ASSETS.fetch`. User-agent identification can be disguised and does not verify a search engine's identity. No crawler gets an exemption based on its claimed name.

Guest access remains available. Existing API protection includes 10 guest-session requests/hour per client key and 180 general API requests/minute. Bots can submit directly without using the form; mandatory login is not required for throttling. Human verification for guest creation would be a separate addition if disguised automation becomes a concern.

## Architecture and API

[ARCHITECTURE.md](./ARCHITECTURE.md) describes authorities, recovery and runtime boundaries.

The REST API remains under `/api`: authentication, profiles, presence, matching, discovery, conversations, rooms, invitations, messages, read receipts, reactions, host moderation, blocks, reports, requests, contacts, reconnects, media, calls, assistant and staff administration. Messages use REST and retain `clientMessageId` deduplication. Message reports require both `messageId` and `roomId`.

Realtime upgrades are authenticated through Hono:

- `/api/events/socket`: the user's notifications
- `/api/rooms/:roomId/socket`: room events, typing and ping
- `/api/discovery/socket`: public discovery invalidations

These sockets retain authentication metadata during hibernation. Each incoming event and outgoing delivery checks current permissions. Clients reconnect with backoff and reload authoritative history. Close code **4001** means access was revoked; **4002** asks the client to reconnect.

## Providers

Providers are optional; missing integrations return an unavailable response. AI and video also require their admin feature flags to be enabled.

| Provider         | Configuration                                                                                 |
| ---------------- | --------------------------------------------------------------------------------------------- |
| Local email      | `MAILPIT_URL`, `EMAIL_FROM`; Mailpit HTTP `/api/v1/send`                                      |
| Production email | `RESEND_API_KEY`, `EMAIL_FROM`; Resend HTTP                                                   |
| Google           | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`; callback `${WEB_ORIGIN}/api/auth/google/callback` |
| Scanner          | `MEDIA_SCANNER_URL`, `MEDIA_SCANNER_TOKEN`                                                    |
| LiveKit          | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`                                        |
| Assistant        | `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`; OpenAI-compatible `/chat/completions`                |

Email links and Google callbacks retain shared-room invitations. Google uses PKCE, browser/session-bound one-use state and nonce-checked signed ID tokens. Gmail and Workspace identities can link automatically; other mailboxes require email verification first. Guest upgrades keep their identity. Signing into an existing email account preserves that account's history.

Uploads use authenticated Worker endpoints with origin and CSRF checks. R2 keys remain private. Profile photos save directly after format/size validation; scanning below applies to room attachments. The scanner receives the retained JSON contract:

```json
{
  "url": "temporary read URL",
  "writeUrl": "temporary output URL",
  "mime": "image/png",
  "size": 1234,
  "stripMetadata": true
}
```

It authenticates with the configured bearer token, reads the quarantine object with GET, and writes sanitized output with PUT using the same MIME type. It must return boolean `clean`, `magicBytesValid`, `metadataStripped` and `contentSafe` fields. Output must exist, be nonempty, and fit the declared size. Each URL expires after five minutes and is restricted to one attachment, scan attempt and operation; aborts and approval revoke it earlier. Downloads recheck current membership and approval. Failed deletions and call termination remain in durable outboxes for retry.

The assistant sends a bounded style prompt without conversation history. LiveKit tokens require both users' consent, last five minutes, and grant access only to the corresponding call room. An ended call cannot issue new tokens while provider deletion is retried.

## Cloudflare deployment

`wrangler.jsonc` is the single Wrangler configuration for Cloudflare production, Cloudflare Preview deployments, and local `wrangler dev`.

- **Worker & custom domain:** Deploys `charoo-live` with its Durable Objects, `charoo-d1-db` D1 database, `charoo-media` R2 bucket, and `charoo-jobs` queues. `"workers_dev": false` keeps the `*.workers.dev` hostname disabled so traffic uses the custom domain **https://chat.charoo.live** attached in Cloudflare Dashboard **Domains & Routes** (`vars.WEB_ORIGIN` must match it exactly).
- **Dashboard Git deployment (Workers Builds):** Connect the repository in the Cloudflare Dashboard with build command `pnpm run build`, production deploy command `npx wrangler deploy`, and non-production branch deploy command `npx wrangler preview` (keep Preview Builds turned off until preview bindings and secrets below are ready). `pnpm build` merges build environment variables with `wrangler.jsonc` `vars` (including `LIVEKIT_URL` if set in Dashboard Build Variables or `wrangler.jsonc`) for generated security headers (`Strict-Transport-Security`, `upgrade-insecure-requests`, and LiveKit CSP origins).
- **Logs:** Workers Logs (with invocation logs) is enabled in `wrangler.jsonc` `observability`, so Git deploys keep it on; change it there, not only in the Dashboard. Cloudflare redacts cookies and token/auth/key headers and query values, but logs keep client IPs and other URL parts, so never put secrets in URLs.
- **Secrets & variables:** Manage `MESSAGE_KEY` (a base64-encoded 32-byte random key) and optional provider secrets (`GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `MEDIA_SCANNER_TOKEN`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `AI_API_KEY`) as Worker Secrets in the Cloudflare Dashboard — never in `wrangler.jsonc` `vars` or frontend `VITE_*` variables. Preserve `MESSAGE_KEY` across deployments: replacing it prevents existing messages and invitations from being decrypted. Keep nonsecret settings (`CORS_ORIGIN`, `GOOGLE_CLIENT_ID`, `EMAIL_FROM`, `LIVEKIT_URL`, `AI_BASE_URL`, `AI_MODEL`, `MEDIA_SCANNER_URL`) tracked in `wrangler.jsonc` `vars` / `previews.vars` (`wrangler deploy` reconciles `vars` from Git). (`CF-Connecting-IP` and the 30/min crawler limit apply automatically in production.)
- **Preview deployments (`npx wrangler preview`, keeping `"preview_urls": false`):** `"preview_urls": false` stays off permanently so Version URLs (`wrangler versions upload`) can never expose top-level production bindings. Isolated branch Previews use the `previews` block in `wrangler.jsonc` (currently with `"<REPLACE_ME>"` for `previews.d1_databases[0].database_id`), and dynamic per-PR HTTPS preview URLs pass same-origin checks (`Origin === request URL origin`) automatically. To activate isolated Cloudflare Previews later:
  1. Provision the preview resources and apply D1 migrations:

     ```sh
     pnpm exec wrangler d1 create charoo-d1-preview
     pnpm exec wrangler r2 bucket create charoo-media-preview
     pnpm exec wrangler queues create charoo-jobs-preview
     ```

  2. Replace `"<REPLACE_ME>"` in `previews.d1_databases[0].database_id` in `wrangler.jsonc` with the new preview D1 UUID and apply migrations (`pnpm exec wrangler d1 migrations apply DB --remote` against the preview database).
  3. Configure Preview Base Config secrets (at least `MESSAGE_KEY`):

     ```sh
     npx wrangler preview base-config secret put MESSAGE_KEY
     ```

  4. Enable Preview Builds in Cloudflare Dashboard (**Settings → Build → Branch control**) using deploy command `npx wrangler preview`.
- **Database migrations before release:** The deploy step publishes Worker code and assets; it does not apply D1 migrations, and the backend intentionally returns `503` when required migrations are missing. Before releasing schema changes, check pending migrations and apply them to production D1:

  ```sh
  pnpm exec wrangler d1 migrations list DB --remote
  pnpm run db:migrate:remote
  ```

- **Initial queue setup (if provisioning a fresh account):**

  ```sh
  pnpm exec wrangler queues create charoo-jobs
  pnpm exec wrangler queues create charoo-jobs-dead-letter
  ```

- **Granting staff roles:** After an operator's account verifies its email, grant its staff role via D1:

  ```sh
  pnpm admin:grant USER_UUID ADMIN -- --remote
  ```

## Validation

Install Chromium once with `pnpm exec playwright install chromium`. `pnpm test:native` uses ports `CONDUCTOR_PORT + 2` through `+4` and isolated storage under `.context`; outside Conductor it falls back to 9887, 8026 and 5176. It does not consume production provider credentials. Backend tests use SQLite and controlled provider responses to exercise concurrent linking, matching/cancellation, acceptance, limits, duplicates, permission denial, ciphertext tampering and interrupted projections. Native scenarios exercise local `wrangler dev` (`workerd`) D1, Durable Object SQLite, R2, Queues, sockets, provider HTTP adapters and process restart; the same command then runs the original desktop/mobile browser scenarios against both the built frontend and Vite development. The original browser scenarios cover invitations and desktop/mobile host controls.

Real provider accounts are deployment integration checks outside local provisioning.

## Visual comparison

`pnpm test:visual` compares the original and migrated interfaces with identical, controlled API data at 1440×1000 and 390×844. It covers landing/consent, rooms, discovery, matching, contacts, profile, administration, chat, invitations, creation and mobile host controls. Start the original Charoo Vite server on a separate port, then run:

```sh
VISUAL_REFERENCE_URL=http://127.0.0.1:5175 VISUAL_OUTPUT_DIR=.context/visual pnpm test:visual
```

The report records exact PNG equality and horizontal overflow. Controlled data isolates the design comparison; native browser tests separately check real authentication, storage and sockets. See [MIGRATION.md](./MIGRATION.md) for the implementation and validation record.
