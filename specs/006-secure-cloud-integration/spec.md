# Specification: Secure Cloud Integration (`006-secure-cloud-integration`)

- **Branch**: `feat/secure-cloud-integration`
- **Baseline**: `cda108b` (Cloudflare Workers static frontend + `005-monitor-observability`)
- **Target Staging Frontend Hostname**: `energyiq.rajeshgautam766.workers.dev`
- **Status**: Drafted for Implementation

## Problem Statement

EnergyIQ's frontend is hosted on Cloudflare Workers (`energyiq.rajeshgautam766.workers.dev`), while the Spring Boot `core-api` backend is intended for Railway hosting. Connecting them directly from the browser would expose `core-api` unauthenticated on the public internet and require cross-origin credentials. Furthermore, Cloudflare Worker-level Access does not currently support authenticated WebSocket upgrades, and cloud staging must not attempt to load `localhost`/`127.0.0.1` Grafana embeds.

## Goals

1. **Cloudflare Worker API Gateway**: Extend the static-asset Worker to proxy only approved `/api/v1/*` routes (including supported query parameters on `/api/v1/assets?category=` and `/api/v1/lighting/zones?assetId=&scope=`) to a fixed, explicitly configured HTTPS `CORE_API_ORIGIN`. Enforce Cloudflare Access RS256 JWT verification, mandatory `ALLOWED_OPERATOR_EMAIL` single-operator authorization (fail-closed `503` if missing/invalid), configurable `ALLOWED_ORIGINS` / same-origin CSRF checks on `PUT`/`POST`, streaming `16 KiB` body limit, `8s` upstream timeout, bounded per-isolate rate limiting + `30s` JWKS refresh cooldown, header stripping, `3xx` upstream redirect blocking, and server-side `X-EnergyIQ-Origin-Auth` injection.
2. **Legacy Endpoint Exclusion**: Intentionally exclude legacy unisolated `/api/v1/simulation/lighting*` endpoints from the gateway allowlist (verified unused by the active frontend UI; all active lighting controls use session-scoped `/api/v1/simulation/campus`).
3. **Fail-Closed Spring Boot Security**: Protect all API, Actuator (except minimal `/actuator/health*` probes), OpenAPI, and WebSocket (`/ws/v1/simulation/campus`) endpoints with constant-time `X-EnergyIQ-Origin-Auth` validation when enabled or when running on Railway/`cloud` profile, while disabling dev-only EV fixture endpoints and unsafe CORS in cloud/Railway deployments.
4. **Frontend Same-Origin & Polling Fallback**: Support `VITE_API_BASE_URL=same-origin`, send `same-origin` credentials for Cloudflare Access, use REST polling fallback in cloud staging without repeated failing WebSocket upgrades, and block localhost Grafana embeds on HTTPS cloud origins.
5. **Local Parity**: Preserve all local development, Docker Compose, H2, PostgreSQL 16 IT, and WebSocket workflows without regression.

## Out of Scope

- Purchasing a custom domain or modifying unrelated projects (e.g., ReactEstate).
- Enabling public Railway networking or deploying to Cloudflare/Railway during this milestone.
- Implementing multi-tenant user accounts (staging uses Cloudflare Access single-operator / allowlisted-operator boundary; `X-Session-Id` is never treated as an authentication credential).
