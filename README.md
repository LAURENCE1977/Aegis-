# AEGIS

Your personal AI workspace — open-source, mobile-first, and designed to run on your own hosting.

AEGIS is an evolving project. The current repository is an early Cloudflare Pages prototype. Its larger autonomous assistant, voice, model router, durable knowledge store, managed integrations and full AEGIS Forge workshop are still being developed.

## Current foundation

- Mobile-friendly chat interface for iPhone, iPad and Chromebook browsers
- Cloudflare Pages Functions API
- Selective AEGIS request membrane for `POST /api/login`, with canonical API-path screening, strict JSON schema validation, duplicate-key rejection and bounded request reconstruction
- Cloudflare Workers AI binding for the current chat model
- Optional Cloudflare KV binding for simple notes
- Password sign-in with signed, expiring, HttpOnly browser sessions
- AEGIS-native skills registry seeded with ten adapted Superpowers engineering skills
- Contextual skill guidance injected into chat for relevant engineering and planning requests
- Authenticated, no-store module and skills registry endpoints
- AEGIS Forge capability declarations for universal source discovery, inspection, comparison, evaluation, planning and benchmarking
- AEGIS Engineering Intelligence capability boundary for attributed, evidence-rated knowledge
- Pure validators for Forge source-candidate and engineering-knowledge records
- Read-only public GitHub repository discovery behind session authentication and same-origin protection
- Initial authenticated, stateless MCP Bridge endpoint (`POST /mcp`) with read-only status, modules and skills tools
- First standalone AEGIS Runtime Worker source: authenticated job API, D1 job/event schema, Queue consumer, Cron outbox/lease recovery and attempt-fenced state transitions (not yet deployed)
- Owner-only capability approval inbox and approve/deny API under development on a feature branch (not deployed; no capability execution is enabled)

## Security setup

**Do not expose a deployment until the authentication configuration is complete.**

In the Cloudflare dashboard, open the AEGIS Pages project and configure these for the production environment (and separately for Preview if used):

1. `AEGIS_SESSION_SECRET` — encrypted secret; a unique cryptographically random value of at least 32 characters.
2. `AEGIS_PASSWORD` — encrypted secret; the root bootstrap password, at least 12 characters.
3. `AEGIS_PASSWORD_PEPPER_KEYRING` — encrypted secret for named-principal credentials; a JSON object of version-to-secret mappings (for example `{"v1":"...32+ random characters...","v2":"...another 32+ random characters..."}`). Each pepper must be 32–512 characters; the keyring accepts at most eight versions.
4. `AEGIS_PASSWORD_PEPPER_ACTIVE_VERSION` — **plain environment variable, not a secret**; it must name a key present in the keyring.

Keep old keys in the keyring during rotation: existing credentials verify against their recorded version and are transparently rehashed with the active version after successful login. Never remove an old key until its credentials have migrated or affected users have completed a reset. The legacy `AEGIS_PASSWORD_PEPPER` plus `AEGIS_PASSWORD_PEPPER_VERSION` pair remains supported for a single-version deployment.

AI provider keys are optional and must be provisioned only when the corresponding server-side adapter is deliberately activated: `ANTHROPIC_API_KEY` for Anthropic and `AEGIS_QWEN_API_KEY` for Alibaba Qwen. Cloudflare Workers AI uses the `AI` binding and does not require a third-party provider key. Provider keys are never browser-visible; GitHub Actions secrets are not automatically available to Cloudflare runtime bindings.

Redeploy after changing runtime secrets or configuration. The browser session lasts 12 hours and is stored in a Secure, HttpOnly, SameSite=Strict, host-only cookie. Never put secrets in `index.html`, browser storage, GitHub, or a public build variable. See [the production migration runbook](docs/PRODUCTION_MIGRATION_RUNBOOK.md) before any production database migration.

## Native desktop client authentication

The desktop client signs in with a P-256 (ES256) passkey and then uses a short-lived bearer token (`Authorization: Bearer aegis_nat_…`, 10 minutes, revocable server-side) that is separate from the browser cookie session. Routes: `POST /api/native-auth/challenges`, `…/challenges/:id/verify`, `POST /api/native-auth/token`, `POST /api/native-auth/logout`, and cookie-only passkey enrolment at `POST /api/native-auth/passkeys/challenges` and `POST /api/native-auth/passkeys`.

Required configuration (these are not secrets, but set them as Pages environment variables for the production environment; without them the verify and enrolment routes return 503):

1. `AEGIS_WEBAUTHN_RP_ID` — the relying-party ID the client uses, for example your AEGIS domain.
2. `AEGIS_WEBAUTHN_ORIGINS` — comma-separated list of exact allowed assertion origins (for example the desktop client's origin).

The routes also need the existing `AEGIS_DB` D1 binding with `migrations/native-auth/` applied (`0001_native_auth.sql`, `0002_challenge_purpose.sql`). Apply them to production only as an explicit, owner-approved step, for example `npx wrangler d1 migrations apply <DB_NAME> --remote` against a config whose `migrations_dir` is `migrations/native-auth`.

## Forge and engineering intelligence

Forge is being developed as a universal, safe transformation engine for repositories, MCP servers, APIs, SDKs, packages, frameworks and authorised application interfaces. Its first live adapter performs read-only public GitHub repository metadata discovery at authenticated `POST /api/forge/discover`.

Candidate and knowledge records preserve source versions, licence review, attribution, evidence and limitations. Unknown licences are a hold, not permission to reuse. Retrieved source material is untrusted data: discovery does not execute repository code or grant tool permissions.

See [docs/FORGE_INTELLIGENCE.md](docs/FORGE_INTELLIGENCE.md).

## MCP Bridge (initial read-only phase)

The first AEGIS Bridge slice exposes the current stateless MCP Streamable HTTP protocol at `POST /mcp`. It supports `server/discover`, `tools/list` and `tools/call`, with read-only status, module and skills tools. It does not yet provide OAuth 2.1/PKCE, per-client scopes, write operations or a general outbound connector manager. See [docs/AEGIS_BRIDGE.md](docs/AEGIS_BRIDGE.md) for the protocol, authentication boundary and current limitations. The endpoint fails closed until an authorised bearer secret or valid AEGIS session is configured.

## Skills library

The first skills library is based on [obra/superpowers](https://github.com/obra/superpowers) (MIT). AEGIS adapts ten high-value engineering skills into its own registry and selects up to four relevant guidance entries per chat request. It does not install upstream plugins, scripts, hooks or telemetry, and imported skills receive no tool permissions. See [docs/SUPERPOWERS.md](docs/SUPERPOWERS.md).

## Data and provider notes

The source code is open for inspection and modification. Hosting, storage, and model inference may have separate provider limits or costs. Requests sent to an external AI provider are processed under that provider's terms; open-source application code does not by itself make model inference private or free.

## Development

Run the full test suite with Node.js 22:

```sh
node --test tests/*.test.mjs
```

The first durable runtime slice is now implemented in source under `workers/runtime/` and `migrations/runtime/`, with a single allowlisted health-check task. It is not yet deployed: D1/Queue resources and an encrypted Worker secret must be configured first. See [docs/AEGIS_RUNTIME.md](docs/AEGIS_RUNTIME.md). The full autonomous task runner, model/provider router, durable engineering knowledge store, general MCP/API connector manager, voice engine and production Forge sandbox remain on the roadmap.

## Project blueprint and AI handover

The canonical architecture, operating principles, verified baseline, roadmap and fresh-session handover are maintained in [docs/AEGIS_MASTER_BLUEPRINT.md](docs/AEGIS_MASTER_BLUEPRINT.md). AI and engineering agents must read [AGENTS.md](AGENTS.md) before making changes. These documents are living records; always verify live repository and deployment state before relying on status notes.


## Cross-platform roadmap

AEGIS is being designed around one portable core and replaceable client/platform adapters. The first target is a responsive web/PWA experience across Chromebook, iPhone and iPad browsers, with Android, Windows, macOS and Linux extensions added when validated. See [docs/PLATFORM_COMPATIBILITY.md](docs/PLATFORM_COMPATIBILITY.md). This roadmap does not claim those later clients are already implemented.


## Project Spaces

AEGIS includes owner-scoped Project Spaces and an append-only activity timeline as the durable project-context layer. The implementation is documented in [docs/AEGIS_PROJECT_SPACES.md](docs/AEGIS_PROJECT_SPACES.md). The API and migration are source-level foundations; production D1 provisioning and deployment remain separate gated steps.


## Governed capability foundation

The repository includes source-level capability grants, provider connection metadata, an AES-GCM secret vault, append-only invocation audit and provider/model token planning. Production D1 migrations, vault keyring provisioning, live provider connections and adapter execution remain separately gated; see the capability architecture documents.


## Durable agent orchestration

AEGIS has a plan-only durable specialist-run workflow on the existing runtime Worker and Queue. It stores objectives, idempotency and plans in D1; it does not run LLM agents or tools. See [docs/AEGIS_AGENT_ORCHESTRATION.md](docs/AEGIS_AGENT_ORCHESTRATION.md). Production activation requires the D1 migration and explicit `AGENT_RUNS_ENABLED=true` configuration.


## Forge repository inspection

AEGIS Forge now has owner-authenticated, read-only endpoints to inspect public GitHub repository trees and read selected text blobs by immutable SHA. Requests and responses are bounded; outbound requests use only the fixed GitHub API origin, reject redirects and have a timeout. Source is never installed or executed and remains untrusted reference data. See [AEGIS Forge](AEGIS_FORGE.md).


## Owner-controlled capability grants

The owner-only `/api/grants` route provides bounded grant history, exact-resource grant creation and revocation. The server derives principal, actor, capability version and scopes from the approved registry; browser-supplied principals/scopes are rejected. A grant is not an approval and cannot bypass Sentinel's human approval gate. See [AEGIS capability grant management](AEGIS_CAPABILITY_GRANT_MANAGEMENT.md).


## Project Space handover briefs

The owner-only `GET /api/workspaces/:id/brief` endpoint creates a bounded, read-only handover brief from one active Project Space. It includes recent event summaries and accepted, non-restricted, unexpired project memories only; source URLs and raw event bodies are excluded. Content is marked untrusted reference data and never grants permissions. See [AEGIS Project Space briefs](AEGIS_PROJECT_BRIEFS.md).


## Forge candidate review

Forge can persist inspected public repositories as owner-reviewed candidates pinned to a Git tree SHA. Candidates begin unassessed and licence-review-required; owner attestation and evidence are required before reuse/adaptation or approval. D1 triggers enforce the licence gate and append-only history. No repository is installed or executed.


## First owner-facing invocation route

`POST /api/sentinel/invoke` exposes exactly one action: `aegis-module-catalogue:list` on resource `aegis:modules` with empty input. It requires a valid owner session, same-origin request, configured AEGIS D1 and an exact active grant. The route derives the canonical input digest server-side and calls `runSentinelInvocation` through the trusted D1 composition root. It returns output only after the success audit is recorded. Unknown capabilities, actions, resources, adapter names, endpoints and non-empty inputs are rejected. This is a source-level restricted route, not a general tool endpoint; no external or consequential action is exposed.


## AG-UI and guarded model tools

AEGIS exposes an authenticated AG-UI 1.0 streaming endpoint. Text-only Workers AI is the default; optional Qwen function calling is disabled unless explicitly enabled with owner-configured runtime settings. The only tools are a local read-only module catalogue and bounded public GitHub repository metadata, both mediated by Sentinel. See [docs/AEGIS_AGENT_TOOLS.md](docs/AEGIS_AGENT_TOOLS.md).


## Anthropic provider adapter

The server-side AG-UI model gateway now has an optional Anthropic Messages SSE adapter. It uses the fixed Anthropic API endpoint, a server-side ANTHROPIC_API_KEY runtime secret and an explicitly configured AEGIS_ANTHROPIC_MODEL. Anthropic text deltas are translated into the existing AG-UI stream. Tool calling remains disabled for this adapter; the governed Qwen tool loop is separate. A GitHub Actions secret is not automatically available to Cloudflare runtime. See docs/AEGIS_MODEL_PROVIDERS.md.


## Request membrane status

The request membrane now explicitly governs login, memories, ask, tenant/principal administration, sessions, health, password changes, invitations and account recovery. Each migrated route has a closed schema, method allowlist and bounded request policy. Step 2.6.12 is implemented on `feature/production-migrations` at `3274431bec30886395aa1b6db6fc00dc70f16b8b` (not merged or deployed). Verified CI: 505 Node tests (489 passed, 0 failed, 16 conditional skips) and 16/16 Wrangler Pages runtime tests. This is application-layer middleware, not hardware or hypervisor isolation. Production D1 and deployments remain untouched. See the [master blueprint](docs/AEGIS_MASTER_BLUEPRINT.md) for scope and limitations.


## Multi-tenant account governance — Step 2.6.12

On the `feature/production-migrations` branch, AEGIS adds versioned pepper-keyring verification with login-time rehash, self-service password change, single-use tenant invitations, and administrator-issued one-hour recovery tokens. The D1 schema stores SHA-256 token digests only. The invitation and recovery APIs are membrane-registered, same-origin protected where authenticated, and scoped to the caller’s active tenant. Recovery completion is a bearer-token operation and restores only the target tenant membership; all existing principal sessions are revoked. The `usr-root` bootstrap password remains managed through the encrypted `AEGIS_PASSWORD` deployment secret and is intentionally not changed through the named-principal endpoint. These endpoints and migration are branch-only until reviewed and merged. Do not run migrations against production D1 before an approved deployment plan.
