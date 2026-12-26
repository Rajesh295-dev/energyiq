# Implementation Plan — Spec 010: Secure Cloud Deployment & Operational Acceptance

## Gates Overview

- **G0 (Done)**: Reconcile baseline `797e19b`, clean working tree, existing Worker (`energyiq`), Railway 3-service architecture (`core-api`, `ai-engine`, `energyiq-db`), and `ADR-0008`/`ADR-0009`/`ADR-0010`.
- **G1 (Done)**: Verify Cloudflare, Railway, and GroqCloud official limits vs. trial credits; document conditional Free Plan fit (`512 MB` `core-api` cap + idle-sleep required to stay inside `$5/mo`).
- **G2 & G3 (Done locally)**:
  - Update `apps/web/worker.ts` with Phase 8A/8B route allowlist, validated `X-Session-Token` forwarding, `15_000 ms` upstream timeout, `X-Frame-Options: DENY`, and API `CSP`.
  - Add `apps/web/public/_headers` for static asset security headers & immutable hashed chunk caching.
  - Update `services/core-api/src/main/resources/application-cloud.yml` (`AI_ENGINE_READ_TIMEOUT_MS: 12000`, `server.compression.enabled: true`, `prometheus.enabled: false`, `api-docs.enabled: false`, explicit `require-session-token: true`).
  - Remove duplicate top-level `payload.evSimulation` in `EvTelemetryWebSocketHandler.java` (preserving `payload.campusSimulation.evSimulation`).
  - Expand `workerGateway.test.ts` covering all Phase 8A/8B routes, token validation, and blocked `/api/v1/ai/tools`.
- **G4 (Done locally)**: Measure representative WS/REST snapshot sizes (raw & gzip), egress/visitor-hour, and AI engine `1/5/10/25`-concurrency latencies + peak RSS.
- **G5 (Done locally)**: Document cloud observability degradation (`GrafanaDashboardPanel` honest offline message), incident/budget kill switch, secret rotation, and rollback runbook.
- **G6 (CLOSED — Approval Gate A `PASS`, `2026-12-25`)**: All local suites + owner-host Java `54/54`, `512 MiB` Railway simulation, measured gzip (`84.6%–84.7%`), and bounded `25`-visitor `30s` wave (`375/375 HTTP 200`, `p95=102.8 ms`, `0` restarts) verified. *(Bounded test only — not sustained soak or max production capacity.)*
- **G7 (Approval Gate B — `HOLD` / Owner Live Verification Pending)**: Reconcile existing Railway Hobby (`$5/mo` included usage) services (`energyiq-core-api`, `energyiq-ai-engine`, `energyiq-db`), push/deploy `6982cbd` + `wrangler.jsonc` `keep_vars: true` if approved, run live E2E security/browser/billing acceptance behind Cloudflare Access, and approve before any public release.
- **G8 (Pending G7 owner sign-off)**: Final closeout docs, sanitized cloud acceptance artifacts, and Go/No-Go release recommendation.

## Operational Runbook Summary

### Secret Rotation (`ORIGIN_AUTH_SECRET` / `GROQ_API_KEY`)
1. `ORIGIN_AUTH_SECRET`: Rotate on Railway `core-api` (triggers redeploy), then immediately run `npx wrangler secret put ORIGIN_AUTH_SECRET` in `apps/web`. Confirm `200` via Worker and `401` directly on Railway.
2. `GROQ_API_KEY`: Rotate solely on Railway `ai-engine` env vars; redeploy `ai-engine`. Never set on Worker, `core-api`, or frontend build env.

### Restart & Recovery Notes
- `VisitorSessionAuthService` and `GlobalQuotaBudget` are **in-memory** (`1` replica per service). A `core-api` restart invalidates active `X-Session-Token`s (`401` — visitor refreshes tab to issue a new session); `ai-engine` restart resets in-memory minute/day quota counters (Groq org-wide enforcement remains authoritative).
- PostgreSQL `advisor_action_proposals` (`V6`) and seeded campus state survive container restarts intact.

### Owner Host Pre-Deployment Verification
1. Java Core API full suite (54/54 expected):
   `JAVA_HOME=/Library/Java/JavaVirtualMachines/temurin-21.jdk/Contents/Home ./services/core-api/mvnw -f services/core-api/pom.xml -B test`
2. Rebuild Docker & verify `core-api` boots cleanly under a `512m` RAM cap (`JAVA_TOOL_OPTIONS=-XX:MaxRAMPercentage=62.5`) matching Railway Free Plan ceiling.
3. Confirm existing `energyiq` Worker secrets/vars in Cloudflare dashboard and existing Railway services (`core-api`, `ai-engine`, `energyiq-db`) before authorizing G7.
