# EnergyIQ — Engineering Evidence Index

Structured cross-reference linking verifiable repository artifacts, test suites, performance baselines, and sanitized traces to future **Inside EnergyIQ** case study chapters.
*Status legend*: `VERIFIED` (directly observed in repo/CI/tool output) · `SIMULATED` (fictional Gautam University model output) · `PENDING` (awaiting owner cloud activation or CI/host Docker run).

---

## 1. Milestone-to-Artifact Matrix

| Milestone | Commits / Branch | Spec & ADRs | Key Implementation Files | Verification Evidence | Case Study Chapter |
|---|---|---|---|---|---|
| `001` Foundation | `7cc2248`, `5aad6d2` | [spec](../../specs/001-energyiq-foundation/spec.md), [ADR-0001](../adr/0001-monorepo-and-service-boundaries.md) | `contracts/`, `V1`–`V2` SQL, `SystemStatusController.java`, `services/ai-engine/app/main.py` | `41/41` Phase 1 checks (`VERIFIED`), PG `16.16` `PostgresMigrationIT` `1/1` (`VERIFIED`), CI `50988006272` (`VERIFIED`) | *01 — Contract-First Architecture* |
| `002` 3D Twin & Weather | `eeb7bd6`, `743a248` | [spec](../../specs/002-campus-twin-lighting/spec.md), [ADR-0004](../adr/0004-procedural-3d-campus-rendering.md), [ADR-0005](../adr/0005-location-aware-session-environment.md) | `V3`–`V5` SQL, `SeasonalProfileCalculator.java`, `WeatherProxyService.java`, `CampusPage.tsx` | `24/24` Surefire, `23/23` Vitest, `5/5` contracts, `V5` PG 16 acceptance (`VERIFIED`); Open-Meteo `40.7,-74.0` live probe (`VERIFIED`) | *02 — Physics-Consistent Twin & 3D* |
| `003`/`004` EV, WS & GLB | `fc556e3` | [spec-003](../../specs/003-ev-movement-charging/spec.md), [spec-004](../../specs/004-3d-campus-modernization/spec.md), [ADR-0003](../adr/0003-websocket-protocol-and-contract-strategy.md), [ADR-0006](../adr/0006-hybrid-glb-pbr-campus-rendering.md) | `EvSimulationEngine.java`, `EvTelemetryWebSocketHandler.java`, `campus-road-graph-v1.json`, `CampusCanvas.tsx` | `33/33` Surefire, `29/29` Vitest (`roadGraphParity.test.ts`), `6/6` contracts (`VERIFIED`); Apple M4 Pro `60+ fps` / `724` draw calls (`VERIFIED`) | *03 — Real-Time Sim & WebGL* |
| `005` Observability | `b7e1294`, `903997a`, `cda108b`, `fix/cloud-security-acceptance`, `main` checkpoint | [spec](../../specs/005-monitor-observability/spec.md), [ADR-0007](../adr/0007-prometheus-grafana-observability-architecture.md) | `docker-compose.observability.yml`, `observability/`, `OperationalSummaryPublisher.java`, `PublicEventLogPublisher.java`, `ObservabilityDashboardsController.java`, `GrafanaDashboardPanel.tsx`, `MonitorPage.tsx`, `SystemStatusPanel.tsx`, `system-health.json` (`v5`) | `56/56` Vitest, `45/45` Java Surefire (owner host), `5/5` pytest + `ruff`, `6/6` contracts, `wrangler deploy --dry-run` (`20.11 KiB`), `OBSERVABILITY_RUNTIME_ACCEPTANCE=PASS` (`13/13` Compose, `3/3` public + `4/4` internal dashboards, `VERIFIED`) | *04 — Observability & Boundaries* |
| `006A`/`006B` Cloud Security | `7fd5854`, `27dec10`, `7895c26`, `fix/cloud-security-acceptance` | [spec](../../specs/006-secure-cloud-integration/spec.md), [ADR-0008](../adr/0008-secure-cloud-integration.md) | `apps/web/worker.ts`, `apps/web/wrangler.jsonc`, `OriginAuthFilter.java`, `OriginAuthStartupValidator.java`, `EvWebSocketConfig.java`, `rendererMetrics.ts` | Live `cfe9ef51-3f97-4b19-b237-4664fb75f6f2`: `12/12` external, `10/13` auth (`VERIFIED`); `006B` local: `54/54` Vitest, `40/40` Surefire, `5/5` pytest, `6/6` contracts (`VERIFIED`); `006B` live cloud activation (`PENDING`) | *05 — Zero-Trust Cloud Gateway* |

---

## 2. Reproducible Performance & Bundle Baselines

- **Hardware / Environment (Local Dev)**: Apple Silicon macOS (`darwin arm64`), Temurin Java `21.0.13.1`, Python `3.12.16` (`uv 0.14.0`), Node.js `v24.22.3` (`.tools/node`).
- **3D Campus Rendering (`fc556e3`, Apple M4 Pro)**: `60+ fps`, `724` draw calls, `336 KB` across 6 Meshopt `.glb` models ([PROGRESS.md](../PROGRESS.md)).
- **Degraded-Mode `core-api` Response (`5aad6d2`)**: `1026.7 ms` (`<= 3000 ms` target) with `overallStatus=DEGRADED` and `13/13` campus assets available during `ai-engine` outage ([PROGRESS.md](../PROGRESS.md)).
- **Frontend & Worker Production Build (`fix/cloud-security-acceptance`, `VITE_API_BASE_URL=same-origin`)**:
  - `vite build` (`1.16 s`): `index.html` `0.59 kB`, main CSS `42.38 kB` (`8.69 kB` gzip), main JS `413.09 kB` (`121.99 kB` gzip), lazy `CampusCanvas` `1,307.50 kB` (`364.30 kB` gzip).
  - `wrangler deploy --dry-run`: `20.11 KiB` Worker (`6.11 KiB` gzip) + `36` static assets (`VERIFIED`).

---

## 3. Sanitized Request & Security Trace References

- **Browser → Worker → `core-api` (Cloud Staging)**:
  1. Browser sends `GET https://energyiq.rajeshgautam766.workers.dev/api/v1/simulation/campus` with `credentials: 'same-origin'`, `X-Correlation-Id`, and `X-Session-Id` (non-auth simulation key).
  2. Worker (`worker.ts`) verifies Cloudflare Access RS256 JWT (`aud`, `iss`, `exp`, `nbf`, `sub`, `email === ALLOWED_OPERATOR_EMAIL`), applies per-isolate rate limit (`120` req/60s), strips browser `Cookie`/`Authorization`/`Cf-Access-*`/`X-Forwarded-*`, and injects `X-EnergyIQ-Origin-Auth` over fixed `https://` `CORE_API_ORIGIN`.
  3. `core-api` (`OriginAuthFilter`) verifies `X-EnergyIQ-Origin-Auth` via constant-time `MessageDigest.isEqual`; returns `Cache-Control: no-store` JSON.
- **Reserved Route Protection (`006B`)**:
  - `wrangler.jsonc` `run_worker_first` intercepts `/actuator*`, `/v3/api-docs*`, `/swagger-ui*`; `worker.ts` returns `403 RESERVED_ENDPOINT_BLOCKED` JSON before SPA fallback.

---

## 4. Future ML & Agentic AI Evidence Requirements (Planned — Phases 4–5)

When implementing Phases 4–5, append entries to `journal.md` and this index recording:
- Public dataset provenance, licensing, and time-aware train/eval split (zero leakage).
- Simple reproducible baselines (persistence / seasonal naive) vs. trained model `MAE`/`RMSE`.
- OR-Tools optimization objectives, constraints, solve times, and constraint-violation counts (`target: 0`).
- Bounded MCP tool schemas, input validation, and provider-independent fallback behavior.
