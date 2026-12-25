# EnergyIQ — Engineering Journal

Lightweight, evidence-linked engineering record supporting the future **Inside EnergyIQ** case study.
All campus energy values and telemetry are **SIMULATED** reference data for fictional Gautam University; all test counts, bundle sizes, and timings below are directly verified from repository artifacts and [PROGRESS.md](../PROGRESS.md).

---

## Milestone 001 — Governance, Monorepo & Contract-First Foundation
- **Milestone ID & Date**: `001-energyiq-foundation` · `2026-12-22`
- **Problem / Objective**: Establish a modular monorepo (`apps/web`, `services/core-api`, `services/ai-engine`) with deterministic PostgreSQL/Flyway campus seeding, contract-first OpenAPI/JSON schemas, and degraded-mode health reporting.
- **Constraints & Requirements**: No Kubernetes or message brokers; single-owner PostgreSQL via Flyway (`V1`–`V2`); core app must degrade gracefully when `ai-engine` is unavailable; zero committed secrets.
- **Alternatives Considered**: Separate repositories vs. modular monorepo; H2-only testing vs. real PostgreSQL 16 Failsafe IT.
- **Decision**: Modular monorepo with versioned `contracts/`, `core-api` owning PostgreSQL + Flyway, `ai-engine` isolated on private HTTP, and `PostgresMigrationIT` for real DB verification ([ADR-0001](../adr/0001-monorepo-and-service-boundaries.md)).
- **Challenges & Root Causes**: Local macOS Node (`Homebrew node@24` `libsimdjson` mismatch) and default Python `3.14` conflicted with pinned LTS runtimes. Resolved via repo-isolated `.tools/node` (`v24.22.3`) and `uv` + Python `3.12.16`.
- **Implemented Solution**: Scaffolded React 19/Vite 7, Spring Boot 3.4.5, FastAPI, `V1`–`V2` migrations (1 campus, 13 assets, 13 feeders, 7 scenarios), and GitHub Actions CI.
- **Validation & Results**: `41/41` Phase 1 acceptance checks passed (`PostgresMigrationIT` `1/1` on PostgreSQL `16.16`, `10/10` live contract checks, degraded-mode HTTP response `1026.7 ms <= 3000 ms`, CI run `50988006272` PASS).
- **Evidence**: Commits `7cc2248`, `5aad6d2`; [spec.md](../../specs/001-energyiq-foundation/spec.md); [ADR-0001](../adr/0001-monorepo-and-service-boundaries.md).
- **Limitations & Lessons**: Sandbox restricts Docker socket; host-executed Docker model adopted.
- **Future Case Study Chapter**: *01 — Contract-First Architecture & Deterministic Foundations*.

---

## Milestone 002 — Immersive 3D Campus Twin, Seasonal Physics & Weather Sync
- **Milestone ID & Date**: `002-campus-twin-lighting` · `2026-12-22`
- **Problem / Objective**: Build an interactive 14-asset campus digital twin with 20 independent lighting zones, 4-season physics, and location/weather synchronization.
- **Constraints & Requirements**: Lazy-loaded 3D bundle with accessible 2D SVG fallback; zero energy double-counting; no paid weather APIs; `prefers-reduced-motion` support.
- **Alternatives Considered**: 2D SVG-only map ([ADR-0002](../adr/0002-campus-map-rendering-svg.md), superseded) vs. procedural Three.js / React Three Fiber v9 ([ADR-0004](../adr/0004-procedural-3d-campus-rendering.md)).
- **Decision**: Procedural 3D with R3F v9 + 2D SVG fallback ([ADR-0004](../adr/0004-procedural-3d-campus-rendering.md)) and privacy-preserving timezone/city/approximate-coords Open-Meteo sync ([ADR-0005](../adr/0005-location-aware-session-environment.md)).
- **Challenges & Root Causes**:
  1. Live Open-Meteo probe (`WMO 1`, `28%` cloud) was mis-mapped as `Cloudy`, and `WMO 45/48` (`FOG`) was lumped into `OVERCAST` — fixed via `mapWmoCode(code, cloudCoverPct)` + `V5` `FOG` migration.
  2. Winter demand froze across weather conditions because `hvacFactor` clamped at `1.42` below `-1.92°C` — widened headroom (`1.55`) and decomposed occupancy vs. thermal load in `SeasonalProfileCalculator.java`.
- **Implemented Solution**: 14-asset campus (`V4` `bld-sports-center`, `4,975.44 / 5,000.00 kW` headroom), 20-zone lighting, 5-state weather, 4-season procedural vegetation, and `X-Session-Id` per-tab isolation.
- **Validation & Results**: `24/24` Java Surefire, `23/23` Vitest (`11` files), `4/4` pytest, `5/5` contracts, `V5` PG 16 runtime acceptance, `0.0 kW` balance drift.
- **Evidence**: Commits `eeb7bd6`, `743a248`; [spec.md](../../specs/002-campus-twin-lighting/spec.md); [ADR-0004](../adr/0004-procedural-3d-campus-rendering.md); [ADR-0005](../adr/0005-location-aware-session-environment.md).
- **Limitations & Lessons**: Open-Meteo timezone approximation maps visitors to city centroids unless explicit city or approx. geolocation is chosen.
- **Future Case Study Chapter**: *02 — Physics-Consistent Digital Twin & Procedural 3D Rendering*.

---

## Milestone 003 / 004 — EV Fleet Simulation, WebSocket Streaming & GLB/PBR Modernization
- **Milestone ID & Date**: `003-ev-movement-charging` & `004-3d-campus-modernization` · `2026-12-22`
- **Problem / Objective**: Simulate an 8-state EV lifecycle across 26 charging ports (16 Hub A + 10 Hub B) streamed over WebSocket, while upgrading 3D visuals with Blender/Meshopt `.glb` assets and adaptive day/night rendering.
- **Constraints & Requirements**: Java/TypeScript road-graph parity (`< 0.05 m`), zero port double-booking, low-cardinality metrics, plain RFC 6455 WebSocket ([ADR-0003](../adr/0003-websocket-protocol-and-contract-strategy.md)).
- **Alternatives Considered**: STOMP/SockJS vs. plain RFC 6455 WebSocket; manual quality toggle UI vs. unified auto-managed day/night HDR bloom ([ADR-0006](../adr/0006-hybrid-glb-pbr-campus-rendering.md)).
- **Decision**: Plain WebSocket (`ws-telemetry-v1.schema.json`), canonical `campus-road-graph-v1.json` mirrored across services, and unified adaptive rendering (daytime bloom bypassed, HDR `UnrealBloomPass` at night).
- **Challenges & Root Causes**: Intersection turnoffs caused a `40.19 m` jump due to un-trimmed spline endpoints (`south_west_boulevard`, `east_boulevard`). Trimmed endpoints and aligned queue progress spacing (`>= 6.0 m` headway).
- **Implemented Solution**: `EvSimulationEngine`, `EvSessionTicker` (idle-zero when disconnected), `336 KB` Meshopt `.glb` assets (`724` draw calls, `60+ fps` measured on Apple M4 Pro), and `CampusEnergyActivityPanel` + `LiveEvActivityPanel`.
- **Validation & Results**: `33/33` Java Surefire (incl. `WeatherSeasonalMatrixTest`), `29/29` Vitest (incl. `roadGraphParity.test.ts`), `4/4` pytest, `6/6` contracts, deterministic `full-lifecycle-single` & `full-hub-queue` fixture QA (`0` console errors).
- **Evidence**: Commit `fc556e3`; [ADR-0003](../adr/0003-websocket-protocol-and-contract-strategy.md); [ADR-0006](../adr/0006-hybrid-glb-pbr-campus-rendering.md).
- **Limitations & Lessons**: Host PG 16 acceptance on Phase 3A was pending at commit time; Phase 3B historical playback/BESS dispatch remains deferred.
- **Future Case Study Chapter**: *03 — Real-Time Simulation, Spline Parity & Adaptive WebGL Performance*.

---

## Milestone 005 — Monitor Modernization & Grafana OSS Light-Theme Observability
- **Milestone ID & Date**: `005-monitor-observability` · `2026-12-24`
- **Problem / Objective**: Modernize `/monitor` around Prometheus + Grafana OSS (Light Theme) without duplicating time-series analytics in React or exposing admin/Explore endpoints.
- **Constraints & Requirements**: Optional loopback-only Docker overlay (`127.0.0.1:9090`, `127.0.0.1:3001` preserving `open-webui:3000`); non-superuser `postgres-exporter`; zero high-cardinality session/vehicle Prometheus tags.
- **Alternatives Considered**: Custom React PromQL charting vs. curated `/public-dashboards/:token` Grafana embeds ([ADR-0007](../adr/0007-prometheus-grafana-observability-architecture.md)).
- **Decision**: Optional `docker-compose.observability.yml` overlay, 3 public-safe + 4 private admin dashboards, `GET /api/v1/system/dashboards` probe, and `ai-engine` `/metrics`.
- **Challenges & Root Causes**: `postgres-exporter` credential failures can leak passwords in structured `dsn` logs — resolved via `postgres-exporter-init` writing a `0600` `PGPASSFILE` (UID `65534`) and passwordless `DATA_SOURCE_NAME`. Also fixed Grafana public dashboard query payload in `903997a`.
- **Implemented Solution**: 7 provisioned dashboards, alert rules, `EvTelemetryMetrics` global-aggregate instrumentation (`scope="global_aggregate"`), and 5-tab `/monitor` preserving interactive EV & WebGL diagnostics.
- **Validation & Results**: `36/36` Java Surefire, `37/37` Vitest, `5/5` pytest, OpenAPI `1.6.0` (`6/6` contracts).
- **Evidence**: Commits `b7e1294`, `903997a`, `cda108b`; [spec.md](../../specs/005-monitor-observability/spec.md); [ADR-0007](../adr/0007-prometheus-grafana-observability-architecture.md).
- **Limitations & Lessons**: cAdvisor and OpenTelemetry tracing remain deferred (sandbox Docker socket restriction and YAGNI).
- **Future Case Study Chapter**: *04 — Observability Architecture & Public/Private Telemetry Boundaries*.

---

## Milestone 006A & 006B — Secure Cloud Integration & Final Cloud Hardening
- **Milestone ID & Date**: `006-secure-cloud-integration` (`2026-12-24`) & Batch `006B` (`2026-12-25`, branch `fix/cloud-security-acceptance`)
- **Problem / Objective**: Connect Cloudflare Workers (`energyiq.rajeshgautam766.workers.dev`) to Railway `core-api` with fail-closed authentication, zero unauthenticated Railway exposure, and accurate degraded/offline UX.
- **Constraints & Requirements**: No paid Cloudflare/Railway add-ons; Cloudflare Worker-level Access does not support authenticated WS upgrades; no secrets in `VITE_*`; preserve local dev & WS.
- **Alternatives Considered**: Direct browser-to-Railway CORS vs. Cloudflare Worker API Gateway injecting `X-EnergyIQ-Origin-Auth` ([ADR-0008](../adr/0008-secure-cloud-integration.md)).
- **Decision**: Worker gateway verifying Cloudflare Access RS256 JWTs + mandatory `ALLOWED_OPERATOR_EMAIL`, stripping browser auth/cookies, injecting `X-EnergyIQ-Origin-Auth`; Spring Boot `OriginAuthFilter`, `OriginAuthHandshakeInterceptor`, and `OriginAuthStartupValidator`; `VITE_API_BASE_URL=same-origin` + REST polling fallback.
- **Challenges & Root Causes (006A → 006B)**:
  1. `/actuator/health`, `/actuator/prometheus`, `/v3/api-docs` returned `200` SPA HTML on `cfe9ef51-3f97-4b19-b237-4664fb75f6f2` because `wrangler.jsonc` `run_worker_first` only matched `/api/*` and `/ws/*` — fixed by adding reserved paths to `run_worker_first` and returning `403 RESERVED_ENDPOINT_BLOCKED` JSON in `worker.ts`.
  2. Cloud `/monitor` showed local `docker compose` instructions when Grafana was unprovisioned — fixed in `GrafanaDashboardPanel.tsx` (`Cloud Observability Unavailable`).
  3. Navigating `/` → `/monitor` triggered `webglcontextlost` during R3F unmount, falsely marking `WebGL Unavailable` — fixed via `isUnmountingRef` + `INITIALIZING`/`ACTIVE`/`DISPOSED` lifecycle in `CampusCanvas.tsx` and `rendererMetrics.ts`.
- **Implemented Solution**: Hardened `worker.ts` (per-isolate rate limiting, `30s` JWKS cooldown, streaming `16 KiB` body cap, query-param allowlist, `3xx` redirect blocking), `OriginAuthStartupValidator` (Railway + `cloud` profile), and frontend cloud UX/lifecycle fixes.
- **Validation & Results**:
  - Live staging (`7895c26`, Worker `cfe9ef51-3f97-4b19-b237-4664fb75f6f2`): External security `12/12 PASS`; Authenticated gateway `10/13 PASS` (3 reserved-route findings closed in `006B`).
  - Batch `006B` local suite (+ Monitor UI refinement & Loki OSS structured logging): `54/54` Vitest (`15` files, incl. routing-level `wrangler.jsonc` + `worker.ts` test), `42/42` Java Surefire (incl. `PublicEventLogPublisherTest`), `5/5` pytest, `6/6` contracts, `eslint`/`tsc`/`vite build`/`wrangler deploy --dry-run` (`20.11 KiB` Worker + `36` assets), `git diff --check` clean.
  - Monitor refinement & Loki: Compact dedicated `/monitor` workspace (`App.tsx` minimal Monitor header omitting campus subtitle/KPIs/weather/season/day-night, understated 5-tab bar, edge-to-edge native dark Grafana embeds with Fullscreen toggle, side-by-side dashboard charts, `UP`/`DOWN` service mappings, explicit `Visitor Session` vs `Global Aggregate` scope distinction), `grafana/loki:3.4.2` (`168h` retention, internal `energyiq_net`, zero Docker socket) + `PublicEventLogPublisher` sanitized state-transition event stream + contextual `logs` panels on all 3 public dashboards.
- **Evidence**: Commits `7fd5854`, `27dec10`, `7895c26`, branch `fix/cloud-security-acceptance`; [spec.md](../../specs/006-secure-cloud-integration/spec.md); [ADR-0008](../adr/0008-secure-cloud-integration.md).
- **Limitations & Lessons**: Per-isolate Worker rate limiting is best-effort without paid Durable Objects; `006B` Worker activation and `PostgresMigrationIT` await owner execution/CI.
- **Future Case Study Chapter**: *05 — Zero-Trust Cloud Gateway & Fail-Closed Origin Security*.

---

## Navigation Simplification & System Health Observatory (`2026-12-25`)
- **Problem / Objective**: Remove redundant `Operations` from primary navigation (`Campus`, `Assets`, `Monitor`), redirect `/operations` to `/monitor?tab=system-health`, preserve `/api/v1/system/status` readiness/degraded-mode UX, relocate & audit Campus Simulation Assumptions, and upgrade `public/system-health.json` into a 20-panel real-time performance observatory.
- **Constraints & Requirements**: Zero fabricated metrics, zero new exporters/Docker sockets/privileged containers, preserve all 4 private dashboards and 3 public tokens, maintain `127.0.0.1` bindings and `now-15m` / `15s` refresh.
- **Implemented Solution**:
  - Removed `OperationsPage.tsx` and `Operations` nav item (`App.tsx`, `useAppRoute.ts`); redirected `/operations` to `/monitor?tab=system-health`; integrated `SystemStatusPanel` into `Monitor → System Health` with dark tokens (`index.css`) and natural vertical scrolling (`GrafanaDashboardPanel.tsx`, `MonitorPage.tsx`); relocated reviewed simulation assumptions to `docs/PROJECT.md` and updated `DESIGN.md`.
  - Upgraded `observability/grafana/dashboards/public/system-health.json` (`version: 4`, `17` panels) reusing existing Micrometer (`process_cpu_usage`, `jvm_memory_used_bytes`, `http_server_requests_seconds_*`, `process_uptime_seconds`, `energyiq_ev_active_sessions`), AI Engine (`up`, `energyiq_ai_ready`, `process_cpu_seconds_total`, `process_resident_memory_bytes`, `energyiq_ai_http_*`), PostgreSQL (`pg_up`, `pg_stat_database_*`, `pg_stat_activity_count`, `pg_settings_max_connections`), scrape freshness strip + historical chart, and sanitized Loki `logs` panel.
  - **Root-Cause Discrepancy Resolved**: The temporary consolidated Grafana `Service Readiness` panel (`v3`, `id=1`) had duplicate `refId: "A"` across all 3 targets (`core-api`, `ai-engine`, `postgres-exporter`), causing Grafana's public-dashboard query frame merger to drop frames and render `UNKNOWN` while `/api/v1/system/status` reported `UP`. Removed the redundant Grafana readiness panel, promoted `<SystemStatusPanel compact />` as the primary availability display (with `Diagnostics` expansion), and moved the 6 numeric KPI cards directly to `y=0`.
  - **Scenario-Transition Telemetry & Loki Event Stream Validation**: Traced the 6-stage pipeline (`App.tsx` `PUT /api/v1/simulation/campus` → `CampusSimulationService.updateControls` [`EXPLORE`] → `publishGlobalAggregateMetrics()` → Prometheus `15s` scrape → Grafana `15s` refresh → `PublicEventLogPublisher` `2s` flush). Confirmed `EXPLORE` sessions **do** contribute to `scope="global_aggregate"` Prometheus gauges immediately on `evaluateSession`, with `15–30 s` bounded propagation to Grafana (`scrape_interval: 15s` + `refresh: 15s`). Identified why Loki `campus-energy` showed no entries for Season/Weather/Day-Night changes that stayed within the `NORMAL` (`< 3500 kW`) grid band or `<= 10 kW` solar threshold: `CampusSimulationService` did not emit scenario-transition events. Added `EvTelemetryMetrics.recordScenarioTransition(...)` (sanitized, zero `sessionId`, transition-only, never on 1 Hz ticks); verified via `ScenarioTelemetryTransitionTest` and `PublicEventLogPublisherTest`.
  - **Live Observability Responsiveness (`5s` Scrape & Refresh)**: Updated `prometheus.yml` (`scrape_interval: 5s`, `evaluation_interval: 5s`, `scrape_timeout: 4s`), Grafana datasource `timeInterval: 5s`, and all 3 public dashboards (`campus-energy.json`, `ev-operations.json`, `system-health.json`) to `from: now-15m` + `refresh: 5s` (with `[1m]` EV rate windows providing `12` samples/window at `5s` scrape). Preserved `1s` simulation tick and `2s` Loki batch flush. Cloud staging omits Prometheus/Grafana/Loki for zero-cost free-tier operation; `5s` is recommended for local Compose demos and `15s` for resource-constrained cloud VMs.
  - **Operational Log Visibility (~60s System Health & ~30s Campus Energy Summaries)**: Verified Loki retention (`168h`), `max_entries_limit_per_query: 200`, and `public_events` channel filters. Added `OperationalSummaryPublisher` (~60s `system-health` summary, rate-limited `>= 55s`, zero threads when `LOKI_PUSH_URL` is blank), `EvTelemetryMetrics.maybePublishCampusSummary(...)` (~30s `campus-energy` summary while `activeSessions > 0`, deduplicated up to `90s`), and `PublicEventLogPublisher` flush-failure/recovery tracking. Bounded overhead: at most `1` `system-health` event/min + `2` `campus-energy` events/min (`< 1 KB/min`, well below `1 MB/s` Loki limit and `168h` retention).
  - **Local Demo Summary Tuning (`10s` / `15s`) & Checkpoint Acceptance (`2026-12-25`)**: Made summary intervals configurable (`CAMPUS_SUMMARY_INTERVAL_MS=10000`, `SYSTEM_HEALTH_SUMMARY_INTERVAL_MS=15000` local defaults; `30000`/`60000` cloud overrides) with `30s`/`60s` steady-state deduplication. Expanded Loki `logs` panels (`h=12`/`10`/`10`) across all 3 public dashboards for standalone/fullscreen viewport utilization. Host-executed Docker Compose (`13/13` up), full Java suite (`45/45`, `OriginAuthSecurityTest` `4/4`), `56/56` Vitest, `5/5` pytest + `ruff`, `6/6` contracts, and `wrangler deploy --dry-run` (`20.11 KiB`) all passed.
  - **Stage 6 Grafana Acceptance HTTP 400 Root Cause & Resolution**: `scripts/observability-runtime-acceptance.sh` Stage 6 failed at `POST /api/public/dashboards/{token}/panels/{panelId}/query` with `HTTP 400 {"statusCode":400,"messageId":"publicdashboards.invalidTimeRange","message":"Invalid time range"}` across all 3 public dashboards (`e1900001...` panel `1`, `e1900002...` panel `1`, `e1900003...` panel `10`). Confirmed as an **acceptance-script defect**: Grafana `11.6.0` rejects Python `.isoformat()` timestamps (`+00:00`) in `timeRange` and requires epoch-millisecond strings (`str(from_ms)`, `str(to_ms)`) or relative strings. Updated `observability-runtime-acceptance.sh` to send epoch-millisecond strings (`15m` window, `intervalMs: 5000`) plus sanitized `HTTPError` diagnostics; live revalidation against `127.0.0.1:3001` passed (`3/3` metric panels, `3/3` Loki logs panels, `3/3` private boundary `401` checks; `3` public + `4` private = `7` dashboards).
  - **Host Milestone Closeout (`2026-12-25`)**: Owner-executed `./scripts/observability-runtime-acceptance.sh` returned `OBSERVABILITY_RUNTIME_ACCEPTANCE=PASS` (`13/13` Compose services healthy, `45/45` Java Surefire incl. `4/4` `OriginAuthSecurityTest`). Note: `--grafana-only` skips Stage 1–5 exporter credential rotation & synthetic auth failure unless run without `--grafana-only`. Milestone `005` + `006B` observability baseline accepted and checkpointed on `main`.
- **Validation & Results**:
  - `56/56` Vitest (`15` files), `tsc --noEmit`, `eslint .`, `vite build` (`1.13 s`), `ObservabilityDashboardsControllerTest` + `SystemStatusControllerTest` (`PASS`), and `system-health.json` schema/gridPos/security query validation (`20` panels, zero overlaps or leaked hostnames/ports).
  - Live host Docker Compose Grafana/Prometheus/Loki runtime acceptance and browser screenshots remain `PENDING` owner terminal execution (`./scripts/observability-runtime-acceptance.sh`).
