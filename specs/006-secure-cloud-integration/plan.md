# Implementation Plan: Secure Cloud Integration (`006-secure-cloud-integration`)

## Architecture Summary

See [ADR-0008](../../docs/adr/0008-secure-cloud-integration.md) for full architectural decisions, trust boundaries, secret rotation, deployment order, and rollback procedures.

### Layer 1: Cloudflare Worker (`apps/web/worker.ts`, `apps/web/wrangler.jsonc`)
- Route `/api/*` and `/ws/*` to the Worker (`run_worker_first` in `wrangler.jsonc`); all other routes serve static assets / SPA fallback via `env.ASSETS.fetch(request)`.
- Reject `/ws/*` with `426` JSON (`WEBSOCKET_NOT_SUPPORTED_IN_STAGING`).
- Verify `Cf-Access-Jwt-Assertion` JWT signature (RS256 via Web Crypto against `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`), `aud`, `iss`, `exp`, `nbf`, and optional `ALLOWED_OPERATOR_EMAIL`. Fail closed (`503`) if Access env vars are missing.
- Enforce strict `(method, path)` allowlist; block `/actuator/*`, `/v3/api-docs*`, `/swagger-ui*`, `/api/v1/simulation/ev/fixture*`, and path traversal (`..`, `%2e`, `%2f`, `%5c`).
- Enforce `Origin` / `Sec-Fetch-Site` check on `PUT`/`POST`.
- Enforce 16 KiB body limit (`413`) and 8s upstream timeout (`504`).
- Strip browser `Cookie`, `Authorization`, `Cf-Access-*`, `X-EnergyIQ-Origin-Auth`, `X-Forwarded-*`; inject `X-EnergyIQ-Origin-Auth` from `env.ORIGIN_AUTH_SECRET`.
- Set `Cache-Control: no-store` on all `/api/v1/*` responses.

### Layer 2: Spring Boot Backend (`services/core-api`)
- Add `OriginAuthProperties` (`energyiq.security.origin-auth.*`, `energyiq.security.ev-fixtures-enabled`).
- Add `OriginAuthStartupValidator` to fail closed if running on Railway (`RAILWAY_*` env) or `cloud` profile without `origin-auth.enabled=true` and a >=32-char secret, or with wildcard/localhost CORS.
- Add `OriginAuthFilter` (`OncePerRequestFilter`) protecting all endpoints except `GET /actuator/health(/liveness|/readiness)?`, using `MessageDigest.isEqual`.
- Add `OriginAuthHandshakeInterceptor` in `EvWebSocketConfig` to protect `/ws/v1/simulation/campus`.
- Guard `/api/v1/simulation/ev/fixture*` in `CampusSimulationController` when `ev-fixtures-enabled=false`.
- Add `application-cloud.yml` profile defaults (`origin-auth.enabled=true`, `ev-fixtures-enabled=false`, `grafana-public-base-url=""`).

### Layer 3: Frontend (`apps/web`)
- Update `resolveApiBaseUrl()` in `client.ts` to support `VITE_API_BASE_URL=same-origin` -> `window.location.origin`, and pass `credentials: 'same-origin'`.
- Update `useCampusTelemetryStream.ts` to skip WebSocket upgrades and start REST polling fallback immediately when `VITE_API_BASE_URL=same-origin` or `VITE_TELEMETRY_TRANSPORT=polling`.
- Update `GrafanaDashboardPanel.tsx` to treat localhost/127.0.0.1 Grafana URLs as unavailable on HTTPS non-localhost origins.

## Verification Plan
- Vitest unit tests for `worker.ts` (auth, spoofing, allowlist, CSRF, size limit, SPA/assets), `client.ts` (`same-origin`), `useCampusTelemetryStream.ts` (polling fallback), and `GrafanaDashboardPanel.tsx` (cloud unavailable).
- JUnit / MockMvc / WebSocket tests in `core-api` for `OriginAuthFilter`, `OriginAuthHandshakeInterceptor`, `OriginAuthStartupValidator`, and disabled EV fixtures.
- Full test suites (`core-api`, `ai-engine`, `web`), `eslint`, `tsc`, `validate_contracts.py`, and Docker builds.
