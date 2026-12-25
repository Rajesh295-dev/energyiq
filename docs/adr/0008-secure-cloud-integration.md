# ADR-0008: Secure Cloud Integration (Cloudflare Workers Gateway & Fail-Closed Origin Auth)

- **Status**: Accepted (`006-secure-cloud-integration`)
- **Date**: 2026-12-24
- **Extends**: [ADR-0001](./0001-monorepo-and-service-boundaries.md), [ADR-0003](./0003-websocket-protocol-and-contract-strategy.md), [ADR-0007](./0007-prometheus-grafana-observability-architecture.md)

## Context

EnergyIQ's static frontend is hosted on Cloudflare Workers (`energyiq.rajeshgautam766.workers.dev`), while `services/core-api` (Spring Boot) and PostgreSQL run on Railway. Without a server-side gateway and fail-closed origin authentication:
1. Direct browser-to-Railway calls would require exposing `core-api` publicly without authentication.
2. Cloudflare Worker-level Access does not currently support authenticated WebSocket upgrades.
3. Development-only endpoints (`/api/v1/simulation/ev/fixture*`, `/actuator/prometheus`, `/v3/api-docs`) and localhost Grafana URLs (`http://127.0.0.1:3001`) must not be reachable or loaded in cloud staging.

## Decisions

### 1. Trust Boundaries
- **Browser <-> Cloudflare Access & Worker (`energyiq.rajeshgautam766.workers.dev`)**: Untrusted browser traffic is authenticated by Cloudflare Access. The Worker verifies `Cf-Access-Jwt-Assertion` cryptographically (RS256 JWKS from `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`, checking `aud`, `iss`, `exp`, `nbf`, `sub`, valid `email`, and mandatory `ALLOWED_OPERATOR_EMAIL` single-operator match) and fails closed (`503`) if Access or operator configuration is missing/invalid.
- **Worker Bounded Rate Limiting & Streaming**: Enforces per-isolate sliding/fixed-window rate limiting (`RATE_LIMIT_MAX_REQUESTS`, default `120` req/60s for authenticated operator polling/controls; `30` req/60s for unauthenticated IP), a `30s` cooldown on unknown-`kid` JWKS refreshes, and a streaming `16 KiB` body cap (even without `Content-Length`). *Limitation*: In-memory Worker rate limiting is per-isolate (best-effort without paid Durable Objects / Cloudflare Rate Limiting rules); edge Access/WAF provides global enforcement.
- **Cloudflare Worker <-> Railway `core-api`**: The Worker strips all browser `Cookie`, `Authorization`, `Cf-Access-*`, `X-EnergyIQ-Origin-Auth`, and `X-Forwarded-*` headers and injects `X-EnergyIQ-Origin-Auth: <ORIGIN_AUTH_SECRET>` over a fixed, validated `https://` `CORE_API_ORIGIN`. Upstream `3xx` redirects are blocked (`502`) and `Set-Cookie`, `Server`, `X-Powered-By`, `Via`, `Location`, `WWW-Authenticate` response headers are stripped.
- **Route & Query Parameter Allowlist**: Only active `/api/v1/*` routes and explicitly validated query parameters (`/api/v1/assets?category=`, `/api/v1/lighting/zones?assetId=&scope=`) are forwarded. Legacy unisolated `/api/v1/simulation/lighting*` endpoints are intentionally excluded (verified unused by the active frontend).
- **Railway `core-api` <-> `ai-engine` & PostgreSQL**: `ai-engine` and PostgreSQL remain on Railway private networking with zero public ingress.
- **Session Isolation (`X-Session-Id`)**: `X-Session-Id` is a per-tab simulation state key, **never** an authentication credential. Staging is strictly restricted to the single operator configured in `ALLOWED_OPERATOR_EMAIL`.

### 2. Fail-Closed Backend Origin Authentication
- `core-api` validates `X-EnergyIQ-Origin-Auth` via constant-time `MessageDigest.isEqual` in both `OriginAuthFilter` (HTTP) and `OriginAuthHandshakeInterceptor` (WebSocket `/ws/v1/simulation/campus`).
- Only `GET /actuator/health`, `GET /actuator/health/liveness`, and `GET /actuator/health/readiness` (`show-details: never`) are permitted without origin auth for Railway healthchecks.
- `OriginAuthStartupValidator` refuses startup if `cloud` profile or Railway environment variables (`RAILWAY_*`) are detected without `origin-auth.enabled=true` and a >=32-character `ORIGIN_AUTH_SECRET`.

### 3. WebSocket & Observability in Cloud Staging
- **WebSocket**: Cloud staging (`VITE_API_BASE_URL=same-origin`) uses the existing bounded 2s REST polling fallback (`POLLING_FALLBACK`) and avoids unsupported WS upgrade attempts; `/ws/*` on the Worker returns `426`. Local dev retains full RFC 6455 WebSocket streaming.
- **Grafana**: `application-cloud.yml` sets `GRAFANA_PUBLIC_BASE_URL` to empty, and `GrafanaDashboardPanel.tsx` blocks `127.0.0.1`/`localhost` Grafana embeds on HTTPS cloud origins, rendering the offline/unavailable state cleanly.

## Configuration, Secrets & Rotation

### Cloudflare Worker (`energyiq`)
- **Non-secret Vars**: `CORE_API_ORIGIN=https://<railway-core-api-domain>`, `CF_ACCESS_TEAM_DOMAIN=<team>.cloudflareaccess.com`, `CF_ACCESS_AUD=<access-app-aud>`, `ALLOWED_OPERATOR_EMAIL=<owner-email>`, `ALLOWED_ORIGINS=https://energyiq.rajeshgautam766.workers.dev` (optional comma-separated HTTPS allowlist; defaults to same-origin `url.origin` over HTTPS), `RATE_LIMIT_MAX_REQUESTS=120`.
- **Secrets (`wrangler secret put`)**: `ORIGIN_AUTH_SECRET` (>=32-char random secret, e.g., `openssl rand -hex 32`).

### Railway (`core-api`)
- `SPRING_PROFILES_ACTIVE=cloud`
- `ORIGIN_AUTH_ENABLED=true`
- `ORIGIN_AUTH_SECRET=<same >=32-char secret>`
- `EV_FIXTURES_ENABLED=false`
- `CORS_ALLOWED_ORIGINS=https://energyiq.rajeshgautam766.workers.dev`

### Secret Rotation Procedure
1. Add dual-secret or maintenance window? With a single secret, rotate during a brief maintenance window: update `ORIGIN_AUTH_SECRET` on Railway `core-api` (triggers redeploy), then immediately run `wrangler secret put ORIGIN_AUTH_SECRET` on the Worker.
2. Verify `/api/v1/system/status` returns `200` through `https://energyiq.rajeshgautam766.workers.dev/api/v1/system/status` and `401` when hitting Railway directly without the header.

## Deployment Order & Rollback

### Deployment Order (Manual Owner Approval Required)
1. Provision Railway PostgreSQL + `ai-engine` (private) + `core-api` (`SPRING_PROFILES_ACTIVE=cloud`, `ORIGIN_AUTH_SECRET` set). Verify health probe.
2. Enable Railway public networking for `core-api` and record its `https://*.up.railway.app` domain.
3. Configure Cloudflare Access application on `energyiq.rajeshgautam766.workers.dev`.
4. Set Worker runtime vars (`CORE_API_ORIGIN`, `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`, `ALLOWED_OPERATOR_EMAIL`, `ALLOWED_ORIGINS`, `RATE_LIMIT_MAX_REQUESTS`) and encrypted secret (`wrangler secret put ORIGIN_AUTH_SECRET`). Future Workers builds must preserve these dashboard/Wrangler bindings without overwriting or committing them.
5. Build `apps/web` with build-time `VITE_API_BASE_URL=same-origin` (`VITE_API_BASE_URL=same-origin npm --prefix apps/web run build`), upload a controlled Worker version (`npx wrangler versions upload`), verify preview URL, and activate (`npx wrangler versions deploy`).
6. Run post-activation security acceptance: unauthenticated requests return `401`/Access redirect; authenticated `/api/v1/system/status` returns `200`; `/actuator/health`, `/actuator/prometheus`, `/v3/api-docs`, and `/swagger-ui.html` return `403 RESERVED_ENDPOINT_BLOCKED` JSON (never `200` SPA HTML).

### Rollback Procedure
- **Frontend/Gateway**: `npx wrangler rollback` (or `npx wrangler versions deploy <previous-version-id>`, e.g., `cfe9ef51-3f97-4b19-b237-4664fb75f6f2`) to restore the prior Worker version immediately while preserving runtime vars and encrypted secrets.
- **Backend**: Disable public Railway networking or set `ORIGIN_AUTH_ENABLED=true` with a rotated secret / stop the `core-api` service.

## Future Custom Domain Migration & WebSocket Qualification
- When migrating to a custom domain (e.g., `energyiq.<domain>`), update `CORS_ALLOWED_ORIGINS` on Railway, add the custom domain to Cloudflare Access, and update `Origin` checks in `worker.ts` (which dynamically allow `url.origin`).
- Once Cloudflare Access is bound to a custom domain / hostname-level Access rule supporting authenticated WebSocket upgrades (or Service Token/headerless WS auth), `VITE_TELEMETRY_TRANSPORT=ws` can be qualified in staging.

## Security Assumptions & Unverified Requirements
- Assumes Railway TLS termination (`https://`) between Cloudflare Worker and `core-api`.
- Assumes Cloudflare Access is enabled on `energyiq.rajeshgautam766.workers.dev` before live traffic; `worker.ts` enforces `Cf-Access-Jwt-Assertion` independently as defense-in-depth.
- Live Cloudflare Access JWKS fetch and live Railway ingress cannot be verified locally until owner approves cloud deployment.
