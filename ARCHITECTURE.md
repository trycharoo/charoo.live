# Charoo application architecture

This repository implements Charoo's React application using Cloudflare Workers, Hono, Durable Objects, D1, R2 and Queues via a single root `wrangler.jsonc`. Local development and the native test harness run on `workerd` through `wrangler dev`.

Read [SRS.md](./SRS.md) for the current product and implementation contract and [AGENTS.md](./AGENTS.md) for agent continuity. The original migration did not import PostgreSQL/Redis data.

## Application authorities

| Component                                    | Authoritative responsibilities                                                                                                                   |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hono Worker (`celld/http`, `celld/features`) | Public HTTP validation through Zod/Standard Schema, sessions, CSRF/origin checks, socket upgrades, sanitized errors and provider HTTP calls      |
| D1 (`celld/migrations`)                      | Users, sessions, one-use email/OAuth flows, profiles, settings, blocks, requests, contacts, reports, audits and durable global operations/outbox |
| AppCoordinator (`APP`, name `charoo`)        | Serialized identity linking and global commands; room creation, matching reservations, relationship acceptance and retryable effects             |
| Room (`ROOM`, name `charoo:<uuid>`)          | Membership, ciphertext, deduplication, invitations, reactions, read receipts, attachments, consent, expiry, room sockets and a SQLite outbox     |
| Matcher (`MATCHER`, name `charoo`)           | Durable FIFO waiting leases, serialized selection/cancellation and reservations through AppCoordinator                                           |
| UserHub (`USER_HUB`, user UUID)              | Presence and fixed availability deadlines, notification sockets, user rate limits                                                                |
| Discovery / RateLimiter                      | Permission-checked discovery invalidations / anonymous HTTP limits                                                                               |
| R2 / Queues / Cron                           | Private quarantine/approved media, retry delivery and cleanup                                                                                    |

`room_index`, `membership_index`, `invite_index` and `entity_index` in D1 are query aids. Every history, upload, download, socket event and mutation asks the authoritative Room. UUID addresses and `charoo_` SQLite tables isolate application rooms from legacy data. Production deploys to Cloudflare Worker `charoo-live` defined in `wrangler.jsonc`. Preserve identities and migration history: `Room` is introduced by `v1`, and `v2` appends the other classes.

## Commit and recovery protocol

1. The coordinator serializes global commands with `blockConcurrencyWhile`. It commits a stable operation ID and outbox entry in an atomic D1 batch before contacting another authority. Room creation and match reservations retain their initialization intent. Contact acceptance includes its final relationship mutation in that recoverable intent.
2. A Room performs local changes and writes its projection/events/effects within synchronous SQLite transactions. Cryptography and D1 reads happen outside those transactions. External provider requests happen in the Worker or queue delivery.
3. A versioned projection publishes a complete room/membership/entity index in one D1 batch. Older versions cannot overwrite a newer projection. Creation and membership responses wait for the required projection; indexes do not grant access.
4. Durable outbox items stay until delivery succeeds. Deleting an R2 key, recording a stable audit ID, completing initialization and reapplying projections are idempotent. Notifications may repeat and trigger authoritative refreshes.
5. Queue delivery is at least once. Failed jobs retry; alarms and the scheduled handler also resubmit the durable source outbox, so dead-lettering does not lose the underlying work. Provider termination and object deletion are queued separately from synchronous command acknowledgments.
6. Room purging removes ciphertext, participants, reactions, fingerprints, calls, attachments and recoverable invitation secrets. A minimal version tombstone prevents stale projections from recreating deleted content. D1 query links are cleared, operation payloads are scrubbed, and unreferenced expired guests are deleted with report/audit identities anonymized.

Permissions reject expired sessions, guests, rooms and calls before cleanup runs. Stranger/private inactivity deadlines are checked during authorization. Shared/public rooms use their configured deadlines; contacts remain persistent until explicitly closed. Alarms replace process timers; UserHub and Matcher lease reads treat expired entries as absent.

## Identity and privacy

D1 batches replace PostgreSQL transaction callbacks; coordinator serialization replaces advisory locks. Google linking uses the same authority. OAuth state is one-use, browser/session bound and ten minutes long, with PKCE and nonce validation, and sessions rotate on successful sign-in. Email sign-in links were removed (ADR-07): a Google account whose address is not Gmail or Google Workspace can sign in only into an account already verified with that address, so it cannot claim someone else's account. Invitations return through the auth flow's saved fragment fields.

Web Crypto retains AES-256-GCM and the original `iv.tag.body` encoding with room ID authenticated data, plus the original normalized HMAC fingerprints. Messages are never stored as plaintext. Qualifying-message counters require distinct content and balanced participation before revealing ASL; profile visibility is still enforced after that threshold. Quick chat uses fixed milestones of five qualifying messages each for ASL and ten each for optional picture sharing, without a room-age wait. AppCoordinator owns private account pictures in D1/R2; authenticated profile uploads validate file format/size and commit the exact current upload attempt without an external scanner. Room owns independent consent tied to a specific picture. Authenticated image reads enforce current room and owner access; replacement never inherits approval. See [ADR-01](./docs/engineering/ARCHITECTURE_DECISIONS.md#adr-01-private-account-pictures-with-room-scoped-disclosure-consent) for storage, migration and recovery details. Staff evidence access is role-checked and audited. Operator D1 access is the only role-grant mechanism.

## Frontend and transport

`src/` contains Charoo's retained React components and CSS; `public/` holds its icons, manifest and service worker. Vite serves development and builds `dist/` for Worker static assets on the selected platform. The service worker bypasses API requests. Frontend changes cover API/transport connections, authenticated uploads, REST message writes and stable room-creation operation IDs.

Separate authenticated notification, room and discovery sockets persist connection metadata for hibernation. Browser transport keeps one active room subscription, reconnects with backoff and reloads history. Socket input accepts only typing/ping; message creation remains REST with `clientMessageId` deduplication. Close code 4001 represents permission revocation within the permitted application close-code range. Notifications contain invalidations rather than plaintext history.

Provider configuration, scanner capabilities, local commands, D1 migrations and Dashboard Git deployment procedures are documented in [README.md](./README.md). Backend tests model interruptions with SQLite; the native suite separately exercises local `wrangler dev` (`workerd`) storage, queues, provider adapters and a process restart. Live provider credentials remain deployment checks outside local provisioning.

---

# Architecture

This section describes the shared application structure and its Cloudflare Workers / Durable Objects design. The goal remains a small application structure built on native platform bindings.

## 1. Principles

1. **Use Cloudflare's native bindings.** Use Workers, Durable Objects, Queues, Cron, D1, R2 and `ASSETS` directly; verify compatibility on `workerd`/Cloudflare.
2. **Hono owns the public HTTP boundary, with RESTful HTTP as the default client contract.** It handles routing, authentication/authorization context, validation, middleware, errors, and public HTTP/WebSocket URLs.
3. **Durable Objects own stateful identities.** Use them when one logical entity needs a single consistent owner, durable local state, serialized coordination, alarms, or long-lived connections.
4. **Prefer native Durable Object RPC internally.** If a Worker wants to tell a Durable Object to do something, method-style RPC is normally clearer than inventing an internal HTTP endpoint. Keep the explicit client interface in `celld/env.ts` aligned with the RPC surface.
5. **Use Durable Object `fetch()` when HTTP semantics are actually useful.** WebSocket upgrades are the main example.
6. **Keep domain logic independent of transport.** Hono routes, queue consumers, workflows, and Durable Objects should be able to call shared feature code rather than embedding business logic in transport handlers.
7. **Keep configuration consolidated.** Root `wrangler.jsonc` owns production, Preview URLs, and local `wrangler dev`.
8. **Use explicit repository commands.** `pnpm dev` launches local `wrangler dev` + Vite together (`pnpm dev:worker` / `pnpm dev:web` run either separately); `pnpm run check:deploy` builds and dry-runs `wrangler.jsonc`; Cloudflare Dashboard Git deployment publishes production (`npx wrangler deploy`) and previews (`npx wrangler preview`).
9. **Keep Worker runtime variables separate from build/CI credentials.**
10. **Add complexity only after a concrete requirement appears.**

## 2. Default stack

```text
Cloudflare Workers / workerd
  +
Hono
  +
@hono/standard-validator
  +
Zod
```

Responsibilities:

```text
Selected runtime
  runtime, Workers, Durable Objects, bindings, queues,
  workflows, cron, storage surfaces, deployment

Hono
  public HTTP/WebSocket API boundary

Standard Schema
  validation integration contract

Zod
  default schema implementation
```

OpenAPI is not part of the baseline. It can be added when the application has external/non-TypeScript consumers or formal API-documentation requirements.

### Reference chat application

Charoo exercises this architecture with authenticated rooms, encrypted history, relationships and provider effects. The following flows use the implemented application interfaces.

```text
                    Browser
                      |
          +-----------+-----------+
          |                       |
          | REST                  | WebSocket
          v                       v
        Hono                    Hono
          |                       |
          | native RPC            | stub.fetch()
          v                       v
                Room Durable Object
                  |            |
                  |            +-- hibernatable WebSockets
                  |
                  +-- SQLite message history
```

The concrete flows are:

```text
GET /api/rooms/:roomId/messages
  -> Hono
  -> Room.command(actor, "messages")
  -> Durable Object SQLite

POST /api/rooms/:roomId/messages
  -> Hono validation
  -> Room.command(actor, "message", input)
  -> synchronous SQLite transaction with ciphertext and outbox
  -> required D1 projection
  -> permission-checked socket invalidation

GET /api/rooms/:roomId/socket
  -> Hono public route
  -> Room.fetch(request)
  -> WebSocket upgrade owned by the Durable Object
```

This intentionally keeps realtime delivery separate from message mutation. The public write contract remains RESTful, while WebSocket is used only where a long-lived realtime transport is useful.

## 3. Public and internal boundaries

The normal request path is:

```text
Internet
   |
   v
Cloudflare Edge / TLS
   |
   v
Worker Fetch Gateway (crawler throttling + ASSETS)
   |
   v
Hono
   |
   +---- stateless application work
   |
   +---- native RPC ---------> Durable Object
   |
   +---- stub.fetch() -------> Durable Object HTTP/WebSocket surface
```

Clients do not need to know:

- Durable Object IDs,
- storage placement,
- internal binding names or queue topology.

Those concerns remain inside the Cloudflare Worker runtime and bindings.

## 4. Hono as the front door

Public clients talk to the Worker through ordinary HTTPS or WebSocket URLs.

Hono is responsible for public concerns such as:

- routing,
- authentication,
- authorization context,
- validation,
- request IDs and trace context,
- error translation,
- response formatting,
- selecting the appropriate Durable Object.

Example:

```text
PATCH /api/rides/:rideId
              |
              | { "status": "accepted", "driverId": "..." }
              v
            Hono
              |
              v
env.RIDE.getByName(rideId)
              |
              v
ride.acceptDriver(driverId)
```

The public interface is RESTful HTTP. The internal stateful call is Durable Object RPC.

This keeps the public API stable even if the internal Durable Object model evolves.

## 5. RESTful public API, Durable Object RPC internally

The default public API is RESTful HTTP through Hono.

```text
Web / mobile / service client
            |
            | HTTPS
            v
        Hono REST API
            |
            | native Durable Object RPC when stateful work is needed
            v
      Durable Object
```

Public API design should prefer:

- resource-oriented URLs,
- standard HTTP methods,
- standard HTTP status codes,
- JSON request/response bodies where applicable,
- predictable validation and error responses.

Examples:

```text
GET  /api/rooms/:roomId
PUT  /api/rooms/:roomId/topic
GET  /api/users/:userId
POST /api/bookings
PATCH /api/bookings/:bookingId
```

Prefer nouns and resource state over RPC-style public procedure names. Domain actions that do not map cleanly to CRUD/resource updates may use an explicit action or subresource endpoint, but that should be the exception rather than the default.

A client does not need Hono-specific packages. Browsers, native mobile applications, third-party systems, and backend services can use any standard HTTP client.

### Optional Hono typed client

TypeScript consumers may use `hono/client` as a compile-time convenience over the same REST endpoints.

That client is optional and must not become the architectural contract or drive route design. The HTTP resources, methods, status codes, and payloads remain the public API.

### Internal Durable Object RPC

A Worker or another Durable Object can call a method on a Durable Object stub.

```text
Hono REST route
      |
      v
room.setTopic(topic)
      |
      v
Room Durable Object
```

This RPC is a runtime capability and is not exposed directly to arbitrary Internet clients.

## 6. Durable Objects

Use a Durable Object when a stateful entity benefits from one owner and coordinated execution.

Typical examples:

- chat room,
- ride session,
- driver session,
- shopping cart,
- collaborative room,
- rate limiter,
- game match,
- agent/session runtime,
- write-hot counter,
- stateful WebSocket hub.

A Durable Object can expose multiple runtime surfaces:

```text
Durable Object
├── RPC methods
├── fetch()
├── WebSockets
├── alarms
└── durable storage
```

The preferred interface depends on the operation.

### Prefer RPC for internal commands

Good:

```ts
const room = env.ROOM.getByName(roomId);
await room.setTopic(topic);
```

Avoid creating an internal HTTP endpoint only to express a method call.

### Use fetch for HTTP-shaped behavior

A Durable Object `fetch()` interface is appropriate when request/response semantics are useful, especially WebSocket upgrades or intentional resource-style interfaces.

Hono may also be used inside a Durable Object when the object's own HTTP surface is non-trivial, but that is opt-in rather than the default.

## 7. WebSockets

A WebSocket still starts at the public Worker boundary.

```text
Client
  |
  | GET /api/rooms/:roomId/socket
  | Upgrade: websocket
  v
Hono
  |
  | authenticate / authorize / resolve object
  v
Room Durable Object
  |
  | accepts WebSocket
  v
live stateful connection
```

The Worker/Hono route is responsible for the initial public contract. It forwards the upgrade request to the selected Durable Object with `stub.fetch(request)`.

Once the Durable Object accepts the connection, the Workers runtime carries WebSocket events to that object. Hono does not need to parse every frame.

This makes Durable Objects a natural place for chat rooms, live ride state, presence, and other stateful realtime coordination.

Clients must tolerate reconnects. Durable Object ownership can move, and a WebSocket transport cannot move with it.

## 8. Project layout

This repository represents a **mixed-project** layout: the frontend and Cloudflare Worker source share one repository (the Worker source tree retains the `celld/` directory path from the initial migration).

```text
project/
├── src/                         # React frontend source
├── public/
│
├── celld/                       # Worker, Hono routes, DOs, and migrations
│   ├── index.ts                 # runtime composition only
│   ├── env.ts                   # explicit Worker env contract
│   │
│   ├── http/
│   │   ├── app.ts               # Hono public API
│   │   └── gateway.ts           # crawler throttling + ASSETS routing
│   │
│   ├── durable-objects/
│   │   └── room.ts              # example stateful entity
│   │
│   └── scripts/
│       ├── env.ts               # shared env-loading helpers
│       ├── setup.ts             # initializes local .dev.vars
│       ├── dev.ts               # validates .dev.vars + launches wrangler dev
│       ├── admin.ts             # operator role grant via wrangler d1
│       └── native-test.ts       # isolated workerd + Playwright suite
│
├── wrangler.jsonc               # canonical Cloudflare & local Wrangler config
├── .dev.vars                    # local Wrangler vars/secrets, ignored
├── .dev.vars.example            # documented local template
├── .wrangler/                   # local Wrangler state, ignored
└── ...
```

Do not create empty architectural directories. Add `queues/`, `workflows/`, `scheduled/`, `features/`, or `migrations/` when the application actually needs them.

## 9. Runtime entrypoint

`celld/index.ts` should remain boring.

Its purpose is runtime composition:

```text
celld/index.ts
  |
  +-- default.fetch -> gateway -> Hono / ASSETS
  +-- exported Durable Object classes
  +-- queue handler
  +-- scheduled handler
```

Business logic should not accumulate in the entrypoint.

## 10. Feature organization

Prefer feature-oriented organization to framework layers.

Avoid making this the default:

```text
controllers/
services/
repositories/
models/
routes/
```

As an application grows, prefer something like:

```text
celld/features/
├── bookings/
│   ├── routes.ts
│   ├── schema.ts
│   └── matching.ts
├── users/
└── payments/
```

Shared business functions should be callable by Hono, Queues, Workflows, and Durable Objects without importing an HTTP framework unless HTTP is actually part of the concern.

## 11. Validation

Untrusted HTTP input crosses an explicit validation boundary:

```text
Hono
  |
  v
@hono/standard-validator
  |
  v
Zod
  |
  v
typed application input
```

Zod is the default implementation. Standard Schema is the integration contract, so a project can replace Zod later without redesigning the HTTP layer.

Validate the applicable:

- path parameters,
- query parameters,
- request bodies,
- forms,
- headers.

Do not repeatedly parse raw input deeper in the application.

## 12. Environments

The baseline has two operating modes:

```text
development
production
```

Do not add staging, beta, preview, QA, or pre-production by default.

An application does not need a mandatory `APP_ENV`; the invoked command already establishes whether the project is being developed or deployed. Add an environment-name variable only when business/runtime behavior genuinely needs it.

## 13. Application environment

Local development uses `.dev.vars` (documented by `.dev.vars.example`):

- `.dev.vars` is the local/private Wrangler vars and secrets file, overriding `wrangler.jsonc` `vars` during `wrangler dev`.
- `.dev.vars.example` documents development values.
- Production nonsecret variables live in `wrangler.jsonc` `vars`, and production secrets live in Cloudflare Dashboard Worker Secrets.

Local script validation resolves:

```text
process environment
        ↓ overrides
.dev.vars (or WRANGLER_DEV_VARS_FILE)
```

This means CI or local tooling can override individual settings via process environment variables without modifying `.dev.vars`.

## 14. Worker environment allowlist

Never copy the entire process environment into Worker bindings.

`celld/env.ts` declares the Worker `Env` bindings contract, and `celld/scripts/env.ts` maintains the matching validation allowlist (`wrangler dev` exposes all keys in `.dev.vars` directly, and `pnpm dev` warns on unexpected keys).

That boundary prevents accidental exposure of values such as:

- CI tokens,
- GitHub credentials,
- object-store credentials,
- shell variables,
- unrelated service credentials,
- host paths.

Development and production share the same Worker environment declaration.

## 15. Application config versus build/CI environment

Application environment variables belong to the Worker/application contract.

Examples used by this application:

```text
WEB_ORIGIN
MESSAGE_KEY
GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET
```

The application uses D1 and Durable Object SQLite instead of PostgreSQL, Durable Objects and Queues instead of Redis, the `MEDIA` R2 binding instead of application S3 credentials; email sign-in (formerly Resend HTTP instead of SMTP) was removed in ADR-07. Legacy settings such as `DATABASE_URL`, `REDIS_URL`, `S3_*`, `SMTP_URL`, `PORT` and `TRUST_PROXY_CIDRS` are outside the Worker allowlist. Current provider groups and the migration mapping are documented in [README.md](./README.md#application-environment).

Build, CI, and local tooling variables (such as `CONDUCTOR_PORT`, `VITE_PORT`, `WORKER_PORT`, or Cloudflare API tokens) stay out of Worker bindings.

## 16. Wrangler

Root `wrangler.jsonc` is the sole Wrangler configuration for Cloudflare production, prepared Cloudflare Preview bindings (`previews`), and local `wrangler dev`. Its root location preserves project-relative entrypoints, assets and migration paths, and the file remains free of secret values. Production and previews receive managed Worker Secrets via the Cloudflare Dashboard; local development uses `.dev.vars` (`.secrets.cloudflare*.json` and `.dev.vars` remain gitignored).

`wrangler.jsonc` deliberately omits `"secrets": { "required": [...] }` so `wrangler dev` loads all optional provider variables from `.dev.vars`, and omits `routes` so the dashboard-attached `chat.charoo.live` custom domain stays managed in Cloudflare Dashboard Domains & Routes while local `wrangler dev` keeps its local origin.

## 17. Development

In a mixed frontend/Worker project:

```text
pnpm dev         -> wrangler dev (workerd) + Vite frontend together
pnpm dev:worker  -> standalone wrangler dev (--worker-only)
pnpm dev:web     -> standalone Vite frontend dev server
```

`pnpm dev`:

1. requires `.dev.vars` (or `WRANGLER_DEV_VARS_FILE`) and loads it with `process.env` overrides,
2. defaults `NODE_ENV` to `"development"` if omitted, validates settings via `selectWorkerEnvironment`, and warns on unexpected `.dev.vars` keys,
3. resolves `WORKER_PORT` (`8787` default or `CONDUCTOR_PORT + 1`),
4. builds Vite assets with `LOCAL_DEV_HEADERS=1` if `dist/` is missing or contains production HSTS headers,
5. launches `wrangler dev --ip 127.0.0.1` with `--var NODE_ENV:...` and `--var WEB_ORIGIN:...` alongside Vite proxying `/api` to that Worker port (unless `--worker-only` is passed via `pnpm dev:worker`), tearing down both processes cleanly on exit.

Wrangler keeps local durable state under `.wrangler/state`.

## 18. Frontend development

Charoo uses React and Vite in development, with API/socket traffic proxied to `wrangler dev`. Production serves the Vite build through the Worker `ASSETS` binding.

For a framework-based frontend with its own dev server, proxy API and WebSocket requests to local `wrangler dev`:

```text
Browser
   |
   v
frontend dev server
   |
   +-- frontend
   |
   +-- /api/* ------> workspace Worker port (`CONDUCTOR_PORT + 1`, default 8787)
```

This preserves production-like URLs and avoids development-only CORS configuration.

## 19. Static frontend assets

Root `wrangler.jsonc` declares:

```text
assets.directory = ./dist
assets.not_found_handling = single-page-application
assets.binding = ASSETS
assets.run_worker_first = true
```

The [fetch gateway](./celld/http/gateway.ts) throttles self-declared crawlers before forwarding API/health requests to Hono or frontend requests to `ASSETS.fetch()`. A separate bucket in the existing `RateLimiter` Durable Object allows 30 requests/minute per verified client IP (configurable with `CRAWLER_REQUESTS_PER_MINUTE`), shared across paths and crawler identities. Health checks are exempt; `clientIp()` reads `CF-Connecting-IP` in production and returns `undefined` in development (missing IPs skip this quota). The asset binding retains SPA fallback and generated headers without initializing the application or looking up sessions. Ordinary browser user agents incur no crawler Durable Object call, though all Cloudflare asset requests invoke the Worker. See [ADR-02](./docs/engineering/ARCHITECTURE_DECISIONS.md#adr-02-throttle-self-declared-crawlers-before-asset-and-api-work) for the heuristic and cost limits.

React/Vite compiles Charoo into `dist/`. `pnpm build` merges build environment variables with `wrangler.jsonc` `vars` (so `wrangler.jsonc` takes precedence over shell `NODE_ENV` while optional build variables such as `LIVEKIT_URL` from Dashboard Build Variables or `wrangler.jsonc` are preserved), emitting `Strict-Transport-Security` and `upgrade-insecure-requests`. Setting `LOCAL_DEV_HEADERS=1` omits those HTTPS-only headers for local HTTP builds without altering React's production bundle mode. LiveKit's configured origins are included in the CSP; provider secrets never enter the browser bundle.

## 20. Production and Preview deployment

Cloudflare production deploys via Cloudflare Dashboard Git integration (Workers Builds) reading root `wrangler.jsonc` (`pnpm run build`, followed by `npx wrangler deploy`, with non-production Preview Builds configured for `npx wrangler preview`).

- Non-secret variables (`vars` / `previews.vars`) stay tracked directly in `wrangler.jsonc` rather than in the Dashboard, while sensitive keys stay in Cloudflare Worker Secrets.
- `"workers_dev": false` disables the public `charoo-live.*.workers.dev` hostname; production traffic is served exclusively through the dashboard-managed `chat.charoo.live` custom domain matching `WEB_ORIGIN`.
- `"preview_urls": false` stays off permanently so Version URLs (`wrangler versions upload`) can never expose top-level production bindings. Isolated branch Previews use `npx wrangler preview` with `previews` (D1 `charoo-d1-preview` currently marked `"<REPLACE_ME>"`, R2 `charoo-media-preview`, Queue producer `charoo-jobs-preview`, and Preview Base Config secrets via `npx wrangler preview base-config secret put`). Dynamic HTTPS preview URLs pass same-origin checks (`Origin === request URL origin`) via `trustedOrigin` and `requestPublicOrigin`, so room invite links, email verification links, and scanner callbacks follow the active preview URL automatically; additional static origins can be supplied via comma-delimited `CORS_ORIGIN`.
- Apply remote D1 migrations with `pnpm run db:migrate:remote` before releasing schema changes; the Worker does not run migrations in production and intentionally returns `503` when migrations are pending.

## 21. Persistent identities and migrations

Treat these as persistent schema rather than cosmetic names:

- Worker/script name (`charoo-live`),
- Durable Object class names,
- Durable Object binding names,
- Durable Object migration tags (`v1`, `v2`, ...),
- D1 identities (`charoo-d1-db` / `7db6b08c-c9ef-44ae-8815-0c789eac81ff`),
- queue identities (`charoo-jobs`, `charoo-jobs-dead-letter`),
- R2 bucket names (`charoo-media`).

Do not casually rename them. Durable Object and D1 migrations must remain append-only after production deployment.

## 22. Command surface

```text
pnpm setup
pnpm dev
pnpm dev:worker
pnpm dev:web
pnpm typecheck
pnpm test
pnpm check
pnpm run check:deploy
pnpm run db:migrate:local
pnpm run db:migrate:remote
pnpm test:native
```

## 23. Decision guide

Use these defaults when adding functionality.

| Need                                          | Default                                               |
| --------------------------------------------- | ----------------------------------------------------- |
| Public API endpoint                           | RESTful HTTP through Hono                             |
| HTTP validation                               | Standard Schema + Zod                                 |
| Internal method-style call to stateful entity | Durable Object RPC                                    |
| Durable Object HTTP interface                 | `fetch()`                                             |
| Stateful WebSocket hub                        | Durable Object                                        |
| Stateless reusable logic                      | plain application functions                           |
| Background asynchronous work                  | Queue                                                 |
| Durable multi-step execution                  | Workflow                                              |
| Scheduled work                                | Cron/scheduled handler                                |
| Read/write blob storage                       | R2 binding                                            |
| Strongly owned/write-hot state                | Durable Object                                        |
| SQL-shaped local durable data                 | D1 or Durable Object SQLite, based on ownership model |

Do not use a Durable Object merely because one is available. Use it when the ownership/state model benefits from one.

## 24. Final architecture

```text
                      PUBLIC

                Web / mobile client
                        |
                 HTTPS / WebSocket
                        |
                        v
               +------------------+
               |  Worker Gateway  |
               |   Hono / ASSETS  |
               | auth / validate  |
               | route / errors   |
               +---------+--------+
                         |
            +------------+-------------+
            |            |             |
            | RPC        | fetch()     | bindings
            v            v             v
       Durable       Durable        D1 / R2 /
       Object        Object         Queue / Cron
       methods       HTTP/WS
            |            |
            +------+-----+
                   |
                   v
          state + coordination

Other Worker execution surfaces:

Queue ----------+
Scheduled ------+----> shared application / feature logic
```

The governing rule is:

> Use Cloudflare Workers primitives directly. Use RESTful HTTP through Hono for the public API. Prefer native RPC for internal stateful calls. Use Durable Object fetch/WebSockets when HTTP semantics are useful. Keep business logic independent of transport. Add complexity only when a concrete requirement appears.
