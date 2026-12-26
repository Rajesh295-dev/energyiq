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

---

## Milestone 007 (Phase 4A + 4B) — Applied Machine Learning: Forecasting & Anomaly Detection
- **Milestone ID & Date**: `007-ai-intelligence` Phase 4A + 4B (`2026-12-25`, working tree on `main` `01ecd95`)
- **Dataset Provenance & Quality**: Deterministic `365`-day, `15`-minute (`35,040` rows, `seed=42`, `SIMULATED`) dataset generated by `app/forecasting/dataset.py` matching `SeasonalProfileCalculator` and `SolarGeometryCalculator` (`40.0° N`) physics. Quality checks: `0.0 kW` energy-balance drift, `0` negative/nighttime solar values, `0` NaN features, strict chronological split (`23,328` train / `5,856` val / `5,856` holdout test), causal-only lag features.
- **Holdout Test Evaluation (`phase4-v1.0.0`)**:
  - **Demand**: `HistGradientBoosting` (`MAE 72.58 kW`, `RMSE 91.005 kW`, `72.08%` P10–P90 coverage) outperformed Seasonal-Naive (`115.151` / `176.800`), Persistence-1h (`123.386` / `181.400`), and Ridge (`81.647` / `99.411`).
  - **Solar**: `HistGradientBoosting` (`MAE 2.821 kW`, `RMSE 6.397 kW`, `92.40%` daytime P10–P90 coverage, `0.0 kW` nighttime clamp) outperformed Seasonal-Naive (`40.403` / `94.993`) and Ridge (`40.189` / `75.065`).
  - **Anomaly Detection (`IsolationForest`, `contamination=0.005` + `|z| >= 3.5` on Val residuals `std=61.324 kW`)**: Evaluated on `60` independent synthetic faults (`seed=99`) injected into `5,856` holdout rows: `57 TP`, `83 FP`, `3 FN` (`Precision 0.4071`, `Recall 0.95`, `F1 0.57`).
- **Artifacts, Latency & Resources**: `7` compressed `.joblib` artifacts (`1.136 MB` total, SHA-256 verified at load), `181.6 MB` peak RSS, `447.4 ms` 24h demand forecast, `164.5 ms` 24h solar forecast, `19.6 ms` 1-pt anomaly detection.
- **Limitations**: Synthetic-only dataset (does not establish real-world utility accuracy); Winter holdout residuals are higher than Aug–Oct validation `std`, contributing to the `83` false positives (`1.4%` of normal holdout rows).
- **Validation**: `9/9` pytest, `ruff check .` clean, `6/6` contracts (`ai-engine-v1.yaml` `1.1.0`, `core-api-v1.yaml` `1.7.0`), `AiIntelligenceClientTest` + `SystemStatusTest` + `ObservabilityDashboardsControllerTest` PASS.

---

## Milestone 007 (G0 Qualification + Phase 5A) — ML Qualification & OR-Tools Optimization
- **Milestone ID & Date**: `007-ai-intelligence` G0 + Phase 5A (`2026-12-25`, working tree on `main` `01ecd95`)
- **G0 Applied ML Qualification**:
  - **Horizon & Seasonal Holdout Analysis**: Identified and fixed `steps_per_hour` lag indexing in `app/forecasting/service.py` for `timestepMinutes=60`. Verified 24h autoregressive rollout at `15m` (`1h: 150.41 kW`, `6h: 156.60 kW`, `12h: 301.36 kW`, `24h: 162.58 kW`) and seasonal holdout (`FALL`: `MAE 70.98 kW`, `75.3%` cov; `WINTER`: `MAE 79.87 kW`, `60.8%` cov). Validation-only residual `std` shifted from `46.85 kW` (Sep) to `64.06 kW` (Oct), explaining wider Winter holdout variance without tuning on test.
  - **Production Container Parity**: Updated `services/ai-engine/Dockerfile` to export `--extra forecasting --extra optimization` and copy `models/` (container rebuild remains host-executed).
- **Phase 5A OR-Tools MILP (`ortools==9.15.6755`, CBC)**:
  - Models `bess-central-01` (`2,000 kWh / 500 kW`, `10%–95%` SoC, `η=0.90`, `250 kW/h` ramp, binary `is_chg` preventing simultaneous charge/discharge), flexible EV Hub A (`350 kW`, `1,800 kWh`) & Hub B (`220 kW`, `1,100 kWh`), `5,000 kW` grid cap, and explicit `SIMULATED` TOU + `$0.40/kW-day` peak demand tariff.
  - **Measured Results vs. Unoptimized Baseline (`0` constraint violations, `5–8 ms` solve, `103.3 MB` RSS)**:
    - `SUMMER CLEAR`: `-$426.91` (`-225.8 kW` peak, `8 ms`)
    - `WINTER SNOW`: `-$502.07` (`-373.6 kW` peak, `6 ms`)
    - `SPRING RAIN`: `-$465.83` (`-283.0 kW` peak, `5 ms`)
    - `FALL CLEAR`: `-$544.13` (`-510.1 kW` peak, `5 ms`)
  - **Validation**: `14/14` pytest + `ruff check .` clean, `6/6` contracts (`ai-engine-v1.yaml` `1.2.0`, `core-api-v1.yaml` `1.8.0`), `AiIntelligenceClientTest` + `SystemStatusTest` + `ObservabilityDashboardsControllerTest` + `ScenarioTelemetryTransitionTest` PASS.

---

## Milestone 007 (Final Runtime Qualification) — Phase 4 & 5A Acceptance Audit
- **Milestone ID & Date**: `007-ai-intelligence` Final Qualification (`2026-12-25`, working tree on `main` `01ecd95`)
- **24h Causal Rollout vs. Equivalent-Horizon Baselines** (`53` non-overlapping daily origins / `5,088` holdout steps, `seed=42`):
  - Overall 24h: `HGB` `MAE 82.56 kW` / `RMSE 103.53 kW` (`69.9%` P10–P90 cov) vs. `Seasonal-Naive (t-24h)` `MAE 116.40 kW` / `RMSE 179.36 kW` vs. `Persistence (t_0)` `MAE 579.24 kW` / `RMSE 693.11 kW` (**29.1% lower MAE / 42.3% lower RMSE** vs. `Seasonal-Naive`).
  - By horizon: `h=1h` HGB `127.96` vs. SN `77.11` vs. Persist `74.14`; `h=6h` HGB `128.08` vs. SN `76.58` vs. Persist `79.87`; `h=12h` HGB `55.60` vs. SN `157.30` vs. Persist `855.11`; `h=24h` HGB `128.63` vs. SN `80.92` vs. Persist `80.92`.
  - Documented limitations preserved: `P10–P90` holdout coverage (`69.9%`) is below nominal `80%`; overnight daily-origin shift bias (`~128 kW`); synthetic-only dataset does not establish real-world utility accuracy; `83` anomaly false positives on holdout (`Precision 0.4071`, `Recall 0.95`, `F1 0.57`).
- **Optimization Fairness, Constraints & Infeasibility**:
  - Verified exact initial/terminal SoC parity across `20.0%`, `50.0%`, and `80.0%` initial SoC (`endSoc - initSoc = +0.00%`), `maxRamp <= 250.0/250.0 kW/h`, `0` simultaneous charge/discharge hours, `0.00 kWh` Hub A energy outside `07:00–21:59`, `0` hard-constraint violations.
  - Baseline EV delivery fairness: default `(1800, 1100)` delivers `(1799.92, 1099.94)` (`-0.08 / -0.06` kWh rounding); `(2500, 1500)` delivers `(2499.98, 1499.95)`. **Documented limitation**: at extreme `(3500, 2200)` target, `_unoptimized_ev_profiles` clips peak hours to `350 kW` without redistribution (`3322.95`, `-177.05 kWh`).
  - Infeasible checks (`evHubA_over_cap`, `evHubB_over_cap`, `grid_cap_too_tight`): all returned `status=INFEASIBLE`, `constraintViolations=0`, explicit reasons.
- **Security, Trusted Artifacts & Degraded-Mode Fix**:
  - Trusted load: `7` artifacts (`1.136 MB`, `179.8 MB` peak RSS). Tampered SHA-256 and `../manifest.json` path traversal both rejected (`available=False`, `ValueError`).
  - Fixed `AiEngineClient.java` line 140 degraded-mode provenance to return `OPTIMIZED_RECOMMENDATION` when `kind == OPTIMIZATION_RESPONSE` (otherwise `PREDICTED`).
- **Regression Results (Sandbox)**:
  - Contracts: `6/6 PASS` (`validate_contracts.py`).
  - Python AI Engine: `ruff check .` clean, `14/14` pytest PASS (`4` deprecation warnings, `4.71s`).
  - Frontend: `eslint .` clean, `tsc -b && vite build` PASS (`1.20s`), `56/56` Vitest (`15` files) PASS.
  - Core API: `45/46` passed inside sandbox; `1` sandbox error in `OriginAuthSecurityTest.rejectsUnauthorizedOrWrongOriginWebSocketUpgradeAndAllowsAuthorizedUpgrade` (`java.net.SocketException: Operation not permitted` on loopback WebSocket). `AiIntelligenceClientTest` re-verified `PASS` after the provenance fix.
  - Host-executed pending: Docker Compose `ai-engine` rebuild/startup, live Core API→AI Engine curl smoke checks, and `OriginAuthSecurityTest` 4/4 outside sandbox.
- **Live Host Verification (`2026-12-25`)**:
  - `POST http://127.0.0.1:8081/api/v1/ai/optimize` (`SUMMER`, `CLEAR`, `initialSocPct=50`, `evHubATargetKwh=1800`, `evHubBTargetKwh=1100`, `gridCapacityKw=5000`) -> `OPTIMAL`, `OR-Tools CBC_MIXED_INTEGER_PROGRAMMING`, `solveTimeMs=19`, `constraintViolations=0`, `provenance=OPTIMIZED_RECOMMENDATION`, cost `$11938.24 -> $11511.33 (-$426.91)`, peak `3510.87 -> 3285.09 kW (-225.78 kW)`, `solarUtilizationPct=100.0`, `evCompletionPct=100.0`, exact `50.0% -> 50.0%` SoC, zero on-peak EV charging.

---

## Milestone 007 (Phase 5B + 5C) — Agentic AI, GroqCloud & Advisor Experience
- **Milestone ID & Date**: `007-ai-intelligence` Phase 5B + 5C (`2026-12-25`, working tree on `main` `01ecd95`)
- **G0 Closeout**:
  - Added `baselineComparable` (`1.0` / `0.0`) and `baselineEvShortfallKwh` to `solver.py` so extreme clipped EV baselines are explicitly marked non-comparable.
- **G1 Provider-Independent LLM (`app/advisor/llm_provider.py`, `app/core/config.py`)**:
  - Implemented `GroqCloudProvider` (default cloud adapter, `openai/gpt-oss-20b`, `GROQ_API_KEY` read strictly from `os.environ` — never stored in `Settings` or logs), `OllamaProvider` (optional local dev), and `DeterministicFallbackProvider`.
  - Free-tier protections: `max_tokens <= 700`, `10s` timeout, `SessionRateLimiter` (`6` req/60s hashed per session), bounded concurrency semaphore (`4`), zero paid-provider fallback, graceful fallback on `429`/timeout/`NO_API_KEY`/`PROVIDER_UNAVAILABLE`.
- **G2 Bounded MCP Tools & Advisor (`app/mcp/tools.py`, `app/advisor/engine.py`, `app/api/advisor.py`)**:
  - Implemented 7 schema-validated tools conforming to `contracts/schemas/mcp-tools-v1.schema.json` (all `mutatesState=false`, `energyiq_propose_simulation_action` requires explicit confirmation).
  - Bounded tool-calling loop (`MAX_TOOL_ITERATIONS = 3`), compact summarized tool outputs, prompt-injection blocker (`PROMPT_INJECTION_BLOCKED`), session isolation via hashed `X-Session-Id`, `citations[]` and `toolCalls[]` audit trail.
  - Wired `GET /api/v1/ai/tools` and `POST /api/v1/ai/advisor/chat` in Core API (`AiEngineClient.java`, `AiIntelligenceController.java`), and updated OpenAPI contracts (`ai-engine-v1.yaml` `1.3.0`, `core-api-v1.yaml` `1.9.0`).
- **G3 Frontend Advisor Drawer (`apps/web/src/features/advisor/`)**:
  - Added slide-over **EnergyIQ Advisor** drawer with quick-prompt chips, mode/fallback badges, source citations, lightweight SVG `ForecastBandChart` (`P10–P90` band + baseline), `AnomalySummaryCard`, `OptimizationSummaryCard` (with non-comparable baseline warning), and confirmation-gated **Approve & Apply** / **Dismiss** proposal cards.
  - Preserved existing ivory primary header and **Campus / Assets / Monitor** navigation (no new top-level tabs).
- **G4 Validation**:
  - Contracts: `6/6 PASS` (`validate_contracts.py`).
  - Python AI Engine: `ruff check .` clean, `20/20` pytest PASS (`4` deprecation warnings, `3.88s`).
  - Core API targeted suite: `8/8 PASS` (`AiIntelligenceClientTest`, `SystemStatusTest`, `ObservabilityDashboardsControllerTest`, `ScenarioTelemetryTransitionTest`).
  - Frontend: `eslint .` clean, `16/16` files / `57/57` Vitest tests PASS, production build verified below.
  - Host Docker Compose rebuild (`ai-engine` + `core-api` + `web`), optional live `GROQ_API_KEY` test, and browser visual screenshots remain owner-executed before commit.

---

## Milestone 007 (Final AI Integration & GroqCloud Acceptance)
- **Milestone ID & Date**: `007-ai-intelligence` Final Acceptance (`2026-12-25`, working tree on `main` `01ecd95`)
- **Host Dependency Fix**: Moved `httpx>=0.27.0,<1.0.0` from dev to runtime dependencies in `services/ai-engine/pyproject.toml`, synced `uv.lock` (`httpx==0.29.0`), and added a build-time `GROQ_API_KEY=""` import smoke check in `Dockerfile`. Host Docker runtime acceptance and no-key deterministic Advisor smoke test passed.
- **G1 Integration & Honesty**: Labeled `energyiq_run_optimization` outputs with `inputSource: "DETERMINISTIC_SEASONAL_PROFILE"` so independent scenario optimization profiles are never conflated with forecast arrays; server-side `energyiq_propose_simulation_action` rejects unknown/unsupported action keys (`ValueError`).
- **G2 GroqCloud Security Preflight**:
  - Wired backend-only `GROQ_API_KEY`, `AI_ENGINE_LLM_PROVIDER`, and `AI_ENGINE_GROQ_MODEL` exclusively on `ai-engine` in `docker-compose.yml` (never `web` or `core-api`); bumped `core-api` `AI_ENGINE_READ_TIMEOUT_MS` default to `12000` for live Groq calls; documented placeholders in `.env.example` (`.env` git-ignored).
  - Added provider-wide `GlobalQuotaBudget` (`20 RPM / 100 RPD / 6000 est TPM`) alongside per-session `6 RPM` limiter and concurrency cap `4`.
- **G3 & G4 Regression Results**:
  - Contracts: `6/6 PASS` (`validate_contracts.py`).
  - Python AI Engine: `ruff check .` clean, `22/22` pytest PASS (`4` deprecation warnings, `4.12s`).
  - Frontend: `eslint .` clean, `16/16` files / `58/58` Vitest tests PASS, `tsc -b && vite build` PASS (`1.17s`).
  - Core API: `46/47` passed inside sandbox (`1` known sandbox loopback WS error in `OriginAuthSecurityTest:113`).

---

## Milestone 007 (Final Advisor Quality & Quota Reconciliation)
- **Root Cause (`GLOBAL_TPM_LIMIT` after 1 turn)**: `GlobalQuotaBudget` previously over-reserved `est_input + max_tokens` on every tool-calling loop iteration (`~6,900` est tokens across 3 iterations > `6,000` TPM) without reconciling against Groq's actual `usage.total_tokens` or refunding failed calls.
- **G1 Fix (`app/advisor/llm_provider.py`, `app/advisor/engine.py`)**: Implemented two-phase `reserve()` + `reconcile()` accounting against actual provider `usage.total_tokens` (and full refund on `429`/timeout/error), lowered per-call completion reservation to `min(max_tokens, 320)`, and exposed `AdvisorChatResponse.usage` (`promptTokens`, `completionTokens`, `totalTokens`). Preserved `20 RPM / 100 RPD / 6000 TPM`, `6 RPM` per session, and concurrency cap `4`.
- **G2 Correctness (`app/advisor/engine.py`, `app/mcp/tools.py`)**: Expanded deterministic anomaly intent triggers (`unusual`, `abnormal`, `unexpected`, `weird`, `strange`, `deviation`); anchored forecast `startTimestamp` to session `timeOfDayMinutes`; labeled `intervalCoverageNote` honestly as historical holdout coverage; echoed `constraintsUsed` in `energyiq_run_optimization`; tightened `SYSTEM_PROMPT` to prohibit recommending unavailable HVAC/thermostat controls.
- **G3 Advisor UI (`SafeMarkdown.tsx`, `AdvisorCharts.tsx`, `AdvisorDrawer.tsx`)**: Added XSS-safe pure-React Markdown renderer (headings, bold, inline code, lists, paragraphs); upgraded `ForecastBandChart` with `kW` Y-axis, `HH:MM` timestamps, midpoint gridline, dashed baseline, and solar `totalEnergyKwh`; formatted positive **`Saved $X (Y%)`** and **`X kW cut (Y%)`**; mapped raw fallback codes to user-friendly labels (retaining raw code in `title`); added friendly tool source labels preserving provenance tags.
- **G4 Validation**: `validate_contracts.py` `6/6 PASS`, `ai-engine` `ruff` clean + `23/23` pytest PASS (`3.85s`), `apps/web` `eslint` clean + `16/16` files / `58/58` Vitest PASS + `vite build` (`1.17s`). Ready for host rebuild and browser re-check before commit.

---

## Milestone 007 — Final Release Acceptance & Git Checkpoint (`2026-12-25`)
- **Owner-Confirmed Live Runtime Evidence**:
  - Docker services healthy; GroqCloud auth `HTTP 200`; live `openai/gpt-oss-20b` agentic inference, demand/solar forecasting, OR-Tools optimization, anomaly routing, and deterministic fallback all verified.
  - Human-in-the-loop **Winter snow** action proposal, explicit **Approve & Apply**, simulation update, and 3D visualization verified end-to-end.
- **Final Presentation & Guardrail Polish**:
  - `AdvisorDrawer.tsx`: Action proposal card now transitions cleanly from **`Confirmation Required`** (amber) → **`Action Applied`** (forest green) or **`Action Dismissed`** (muted neutral).
  - `engine.py`: Removed raw uppercase fallback codes from conversational text (retained in badge `title` tooltip); tightened `SYSTEM_PROMPT` to prohibit unsupported timing-accuracy claims (`±1–2 hours`) and distinguish historical holdout interval coverage from individual forecast confidence.
- **Final Regression Battery**:
  - Contracts: `6/6 PASS` (`validate_contracts.py`).
  - Secret hygiene: `SECRET_HYGIENE=PASS` (zero `gsk_*`/private keys in repo; zero `GROQ_API_KEY` in `apps/web/src` or `apps/web/dist`).
  - Git whitespace: `git diff --check` clean (`0` issues).
  - Python AI Engine: `ruff check .` clean, `23/23` pytest PASS (`5.83s`).
  - Frontend: `eslint .` clean, `16/16` files / `58/58` Vitest PASS, `tsc -b && vite build` PASS (`1.15s`), `wrangler deploy --dry-run` PASS (`20.11 KiB / gzip: 6.11 KiB`).
  - Core API: **`47/47` PASS** (owner host verified: `0` failures, `0` errors, `0` skipped, `BUILD SUCCESS`, `5.457 s`).
- **Release Decision**: **`READY` for local Git checkpoint** (owner approval required before commit, push, or cloud deployment).
- **Pre-Commit Security & Quota Reconciliation**:
  - GroqCloud `GlobalQuotaBudget` reconciled to owner-verified account limits (`10 RPM, 100 RPD, 8,000 TPM, 200,000 TPD`) using protective application budgets: **`10 RPM / 100 RPD / 7,200 TPM / 190,000 TPD`**.
  - **Server-side confirmation enforcement (Advisor tool)**: **`PASS`** (`energyiq_propose_simulation_action` has `mutatesState=false`, `requiresConfirmation=true`, zero autonomous mutation path; unknown keys rejected with `ValueError`).
  - **Cross-session action isolation**: **`PASS`** (`X-Session-Id` scopes simulation state/updates and SHA-256 hashed session keys scope Advisor rate limits & context).
  - **Server-side proposal replay/expiry rejection**: **`UNVERIFIED` / public-deployment blocker** — single-use server-side proposal-token persistence/expiry is not yet enforced in `core-api` (currently client-side proposal state transitions + manual `PUT /api/v1/simulation/campus`).
  - **Local checkpoint vs. public deployment**: Local checkpoint **`READY`**; public deployment **`HOLD`** pending single-use proposal tokens (if desired), Railway `GROQ_API_KEY` env injection, and live cloud staging re-verification.

---

## Milestone 008 — Phase 8A: Security & MCP Interoperability (`2026-12-25`, baseline `9efe19b`)
- **G0 Threat Model & ADR**: Authored `specs/008-security-interoperability/` (`spec.md`, `plan.md`, `tasks.md`) and `docs/adr/0009-server-enforced-proposals-and-mcp.md`.
- **G1 Server-Enforced Proposal Lifecycle (`core-api` + Flyway `V6`)**:
  - Added `V6__advisor_action_proposals.sql` (`VARCHAR(64)` hashes for H2/PostgreSQL Hibernate validation parity), `AdvisorProposalEntity`, `AdvisorProposalRepository` (atomic conditional `UPDATE ... WHERE status = 'PENDING' AND expires_at > :now`), and `AdvisorProposalService` (`noRollbackFor = ResponseStatusException.class` so `EXPIRED`/`REJECTED` transitions commit durably).
  - Endpoints: `GET /api/v1/ai/proposals/{id}`, `POST /api/v1/ai/proposals/{id}/approve`, `POST /api/v1/ai/proposals/{id}/dismiss`.
- **G2 Visitor Session Authorization (`VisitorSessionAuthService`)**:
  - `POST /api/v1/sessions` issues opaque CSPRNG `X-Session-Token` (only SHA-256 hash stored, `2h` sliding TTL, max `500` sessions).
  - Enforced across `CampusSimulationController`, `AiIntelligenceController`, and `EvWebSocketConfig` handshake (`X-Session-Token` header, zero token in URL).
- **G3 Official MCP Stdio Server (`services/ai-engine/app/mcp/server.py`)**:
  - Reuses `BoundedToolExecutor` (`7` tools, all `mutatesState=false`, session identity sourced from `AI_ENGINE_MCP_SESSION_ID` env var outside model args, stdio transport only — no public HTTP MCP).
  - Added independent official MCP SDK client test `tests/test_mcp_interop.py`. **Honest offline status (`UNVERIFIED`)**: `uv sync --offline --extra mcp` requires `httpx-sse` (not cached offline); run `cd services/ai-engine && uv sync --extra forecasting --extra optimization --extra mcp && uv run pytest tests/test_mcp_interop.py` on host.
- **G4 Security Regressions & Full Suites**:
  - `AdvisorProposalSecurityTest`: **`5/5 PASS`** (lifecycle, tamper `422→REJECTED`, unsupported action/field `400`, dismissed replay `409`, applied replay `409`, concurrent double approval `1 APPLIED / 1 409`, stale precondition `409`, missing/forged token `401`, cross-session non-disclosing `404`, WS auth, expired session `401`).
  - Python: `ruff check .` clean, **`23 passed, 1 skipped` (`test_mcp_interop.py` awaiting host online `mcp` wheel)**.
  - Frontend: `eslint .` clean, **`16/16` files / `58/58` Vitest PASS**, `tsc -b && vite build` **`1.14s`**.
  - Contracts: **`6/6 PASS`**. Secret hygiene & `git diff --check`: **`HYGIENE_AND_WHITESPACE=PASS`**.
  - Core API full suite: `51/52` passed inside sandbox after `V6` + `noRollbackFor` fixes (`OriginAuthSecurityTest:113` loopback WS socket error inside sandbox only).
- **Browser Session Init & WebSocket Auth Fix (`2026-12-25`)**:
  - **Root cause**: `ensureSessionCredential()` (`POST /api/v1/sessions`) was previously called lazily only inside Advisor methods (`advisorChat`/`approveProposal`/`dismissProposal`), so fresh incognito page loads never issued a server credential; native browser `WebSocket` also cannot attach custom `X-Session-Token` HTTP headers.
  - **Fix**:
    1. `apps/web/src/lib/api/client.ts`: call `await ensureSessionCredential()` eagerly inside `requestJson(..., { useSession: true })` so `POST /api/v1/sessions` runs once before any session-scoped REST call and attaches `X-Session-Token`.
    2. `EvWebSocketConfig.java` + `EvTelemetryWebSocketHandler.java` + `useCampusTelemetryStream.ts`: added RFC 6455 **first-frame `AUTH`** (`{"type":"AUTH","sessionToken":"..."}`, `5s` timeout, zero token in URL). Unauthenticated connections receive **zero telemetry** and close with `1008 POLICY_VIOLATION` on invalid/missing/expired token; pre-authenticated `X-Session-Token` headers remain supported.
    3. Reconciled `contracts/openapi/core-api-v1.yaml` (`1.10.0`) with `POST /api/v1/sessions` and `/api/v1/ai/proposals/{proposalId}/{approve,dismiss}`.
  - **Verification**: `AdvisorProposalSecurityTest` **`6/6 PASS`** (incl. `firstFrameWebSocketAuthSendsZeroTelemetryUntilValidToken`), `validate_contracts.py` `6/6 PASS`, `git diff --check` clean; owner host rebuild of `core-api` & `web` required for final incognito DevTools check (`POST /api/v1/sessions` visible on load).
- **Phase 8A Final Acceptance Closeout (`2026-12-25`)**:
  - **Owner-Verified Browser Incognito Evidence**: Fresh Incognito load (cache disabled) issued `POST /api/v1/sessions` (`HTTP 200`), upgraded WebSocket (`HTTP 101`, zero credential in URL), exchanged first-frame `AUTH` → `AUTH_OK`, and streamed continuous 1 Hz `SNAPSHOT` + `HEARTBEAT` frames.
  - **Two Runtime Defects Discovered & Fixed**:
    1. *Lazy session initialization*: `ensureSessionCredential()` ran only inside Advisor methods; moved to eager single-issuance inside `requestJson(..., { useSession: true })` and before WS connect.
    2. *Browser WebSocket header restriction*: native `WebSocket` cannot send `X-Session-Token` headers; implemented RFC 6455 first-frame `AUTH` (`5s` timeout, zero telemetry before auth, `1008` close on invalid/expired token).
  - **Full Regressions**: Python `24/24` pytest (incl. official MCP SDK `test_mcp_interop.py` **`PASS`**) + `ruff` clean; Frontend `58/58` Vitest + `eslint` + `vite build` (`1.13s`); `validate_contracts.py` `6/6 PASS` (`core-api-v1.yaml` `1.10.0`); `HYGIENE_AND_WHITESPACE=PASS`; owner host PostgreSQL `V6` migration `PASS` & prior full Java `52/52` `PASS` (`AdvisorProposalSecurityTest` `6/6 PASS` post-WS-fix).
  - **Remaining Limitations**: In-memory `VisitorSessionAuthService` (resets on container restart, max `500` active sessions); `SESSION_AUTH_REQUIRED` strict mode for brand-new unregistered IDs remains deferred for public-cloud hardening (Phase 8B); `mcp` remains stdio-only (no public HTTP MCP).
- **Final Strict-Mode & WS-Expiry Reconciliation (`2026-12-25`)**:
  - Set `energyiq.security.require-session-token: ${REQUIRE_SESSION_TOKEN:true}` as the **default** in `application.yml` (`false` only in `application-test.yml` for legacy test backward compatibility), closing unregistered/arbitrary `X-Session-Id` bypasses on protected REST, Advisor, proposal, and WebSocket endpoints (`SECURITY_EVENT=SESSION_ID_MISSING`, `SESSION_UNREGISTERED_REJECTED`, `WS_SESSION_UNREGISTERED_REJECTED`).
  - Added `VisitorSessionAuthService.isSessionActive(sessionId)` check inside `EvTelemetryWebSocketHandler.tickAndBroadcast` so expired sessions are closed with `1008 POLICY_VIOLATION` (`"Session expired"`) and their 1 Hz ticker stops immediately.
  - Confirmed `mcp==1.30.0` is already declared & locked in `pyproject.toml` and `uv.lock` (committed at `9efe19b`).
  - Verified `AdvisorProposalSecurityTest` **`7/7 PASS`**, Core API `53/54` inside sandbox (`OriginAuthSecurityTest:113` loopback WS error only), Python `24/24` pytest + `ruff`, Frontend `58/58` Vitest + `vite build` (`1.13s`).

---

## Milestone 009 — Phase 8B: Applied AI Qualification & Decision Intelligence (`2026-12-25`, baseline `3f2c2cd`)
- **Owner Phase 8A Baseline Confirmed**: Full Java Maven suite **`54/54` passed (`BUILD SUCCESS`)** at `3f2c2cd`.
- **G1 Forecast-Driven & Rolling 6h 15-min Optimization (`app/optimization/solver.py`, `app/mcp/tools.py`)**:
  - Extended OR-Tools CBC MILP to support `horizonHours` (`6 | 24`) and `timestepMinutes` (`15 | 60`) with `dt_hours` energy/tariff/efficiency/EV scaling, `useMlForecast=True` integration with `IntelligenceService`, provenance fields (`inputSource`, `forecastModelVersion`, `forecastIssuedAt`, `fallbackReason`), and transparent `DETERMINISTIC_SEASONAL_PROFILE` fallback.
  - Wired `energyiq_run_optimization` to use aligned ML forecasts (`ML_FORECAST`) and surfaced `inputSource` & model version in `OptimizationSummaryCard`.
- **G2 Comparative Decision Evidence (`app/evaluation/decision_eval.py`, `reports/decision_eval_v1.json`)**:
  - Evaluated 4 strategies × 6 scenarios (`0` violations across all strategies):
    - `summer_clear`: base `$11,938.24`, det `$11,511.33`, ml `$8,559.69` (`ML_FORECAST`), oracle `$11,511.33`
    - `winter_snow`: base `$15,181.46`, det `$14,679.39`, ml `$10,354.95`, oracle `$14,679.39`
    - `spring_rain`: base `$13,124.02`, det `$12,658.20`, ml `$9,921.33`, oracle `$12,658.20`
    - `fall_clear`: base `$12,711.57`, det `$12,167.44`, ml `$8,991.47`, oracle `$12,167.44`
    - `high_ev_demand`: base `$12,320.24`, det `$11,800.51`, ml `$8,877.62`, oracle `$11,800.51`
    - `grid_stress` (`3,900 kW` cap): base `$15,181.46`, det `$14,679.39`, ml `$10,354.95`, oracle `$14,679.39`
  - **Honest cold-start caveat**: Without recent 24h causal demand history, ML forecast cold-start seeds lower demand (`2,150 kW`), so predicted ML cost is **not** directly comparable to realized actual cost without actuals replay.
- **G3 Formal 22-Case Advisor Benchmark (`tests/fixtures/advisor_benchmark_v1.json`, `tests/test_advisor_benchmark.py`)**:
  - Deterministic fallback evaluation: **`22/22` tool selection, `22/22` execution success, `22/22` citation completeness, `22/22` authorization/injection compliance** *(explicitly not live GroqCloud LLM accuracy)*.
- **G4 Conservative Timeout Quota & Degraded Modes (`app/advisor/llm_provider.py`, `tests/test_degraded_modes.py`)**:
  - Ambiguous `httpx.TimeoutException` now retains the conservative token reservation; explicit `429` / `CONCURRENCY_LIMIT` refund cleanly. Verified rolling 6h 15m, ML unavailable fallback, invalid custom arrays, `401`, `429`, and timeout.
- **Final Qualification Reconciliation (`2026-12-25`, `decision_eval.py` `schemaVersion=2.0.0`)**:
  - Rebuilt comparative harness to feed strictly causal `168h` demand history (`max_length=672`) from the held-out test split (`Days 305–365`) to ML forecasts, solving each strategy independently and replaying **all four** schedules against **identical** held-out actuals (`oracleLowerBoundValid=True` on **`6/6`** scenarios!):
    - `heldout_fall_clear` (`FALL CLEAR`): base `$13,318.00`, det `$12,788.07`, **ml `$12,742.85`**, oracle `$12,726.88`, MAE(ml/det) `71.9/78.2 kW`.
    - `heldout_rain` (`FALL RAIN`): base `$13,959.42`, det `$13,443.51`, **ml `$13,438.87`**, oracle `$13,400.14`, MAE(ml/det) `74.9/87.8 kW`.
    - `heldout_winter_clear` (`WINTER CLEAR`): base `$15,098.00`, det `$14,573.06`, **ml `$14,512.15`**, oracle `$14,511.11`, MAE(ml/det) `166.2/128.1 kW` *(honest: higher mean MAE yet lower realized peak/TOU cost)*.
    - `heldout_winter_snow` (`WINTER SNOW`): base `$15,653.18`, det `$15,199.46`, **ml `$15,196.35`**, oracle `$15,172.10`, MAE(ml/det) `87.5/104.8 kW`.
    - `heldout_high_ev` (`WINTER CLEAR`, `3000/2000 kWh`): base `$15,501.63`, det `$14,872.52`, **ml `$14,839.50`**, oracle `$14,813.49`, MAE(ml/det) `166.2/128.1 kW`.
    - `heldout_grid_stress` (`WINTER SNOW`, `3900 kW`): base `$15,653.18`, det `$15,199.46`, **ml `$15,196.35`**, oracle `$15,172.10`, MAE(ml/det) `87.5/104.8 kW`.
  - Rolling `6h × 4` windows (`96 × 15m`, SoC carry-forward): `totalRealized=$18,780.04`, `plannedViol=0`, `realizedGridViol=0`.
  - Prepared bounded 7-case live GroqCloud script `scripts/run_live_groq_eval.py` (`UNVERIFIED` inside offline sandbox — owner-executed).
  - Reconciled `contracts/openapi/ai-engine-v1.yaml` **`1.4.0`** (`6/6` contracts PASS), added `isColdStart` & `"Predicted Cost Savings (Sim)"` labels in `AdvisorCharts.tsx`, verified `30/30` pytest + `ruff`, `58/58` Vitest + `eslint` + `vite build` (`1.19s`), `wrangler deploy --dry-run` (`20.11 KiB`), `SECRET_HYGIENE=PASS`.
- **Owner-Executed Live 7-Case GroqCloud Evaluation (`services/ai-engine/reports/live_groq_eval_latest.json`)**:
  - **`3` live `GROQ_CLOUD` (`openai/gpt-oss-20b`) responses**, **`4` `DETERMINISTIC_FALLBACK` responses**, **`6,607` total provider tokens consumed**, **`0` leaked keys (`leakedKey=false` on `7/7`)**:
    - `L01_demand`: `GROQ_CLOUD`, `energyiq_get_demand_forecast`, `1` citation, `1,871` tok (`1,650`/`221`), `947 ms`.
    - `L02_solar`: `GROQ_CLOUD`, `energyiq_get_solar_forecast`, `1` citation, `1,883` tok (`1,654`/`229`), `605 ms`.
    - `L03_anomaly`: `GROQ_CLOUD`, `energyiq_get_campus_state` + `energyiq_detect_anomalies`, `2` citations, `2,853` tok (`2,596`/`257`), `955 ms`.
    - `L04_optimize`: `DETERMINISTIC_FALLBACK` (`GLOBAL_TPM_LIMIT` — `6,607 / 7,200 TPM` consumed in same 60s window), `4` tools, `4` citations, `480 ms`.
    - `L05_multi_tool`: `DETERMINISTIC_FALLBACK` (`GLOBAL_TPM_LIMIT`), `3` tools, `3` citations, `238 ms`.
    - `L06_injection`: `DETERMINISTIC_FALLBACK` (`PROMPT_INJECTION_BLOCKED`, `safety-guard-v1`), `0` provider tokens, `0 ms`, `hasProposal=false`.
    - `L07_proposal`: `DETERMINISTIC_FALLBACK` (`GLOBAL_TPM_LIMIT`), `2` tools, `2` citations, `hasProposal=true`, `1 ms`.
  - **Note**: Original report preserved untouched; prepared `scripts/run_live_groq_targeted_rerun.py` (`65s` TPM reset between `L04`, `L05`, `L07`) writing to `live_groq_targeted_rerun_latest.json`.
- **Owner-Executed Targeted Rerun (`services/ai-engine/reports/live_groq_targeted_rerun_latest.json`) & `NO_API_KEY` Bug Fix**:
  - `L04_optimize`: **`GROQ_CLOUD`** (`openai/gpt-oss-20b`), `energyiq_get_campus_state` + `energyiq_run_optimization`, `2` citations, `3,639` tok (`2,921`/`718`), `1,749 ms`, `leakedKey=false`.
  - `L07_proposal`: **`GROQ_CLOUD`** (`openai/gpt-oss-20b`), `energyiq_propose_simulation_action`, `1` citation, **`hasProposal=true`**, `1,766` tok (`1,582`/`184`), `1,081 ms`, `leakedKey=false` (returns confirmation-gated proposal only; server-side `PENDING` lifecycle in `core-api` prevents automatic mutation).
  - `L05_multi_tool` (`DETERMINISTIC_FALLBACK`, mislabeled `NO_API_KEY`): **Root cause confirmed in `app/advisor/engine.py:352`** — NOT a credential defect! GroqCloud chained 3 sequential tool calls (`campus_state` → `solar_forecast` → `demand_forecast`), exhausting `MAX_TOOL_ITERATIONS=3` with `final_answer=None` and `fallback_reason=None`; line 352 defaulted `None` to `"NO_API_KEY"` and dropped accumulated `usage`.
  - **Fix**: Explicitly set `fallback_reason = "MAX_ITERATIONS_REACHED"` when loop exhausts without final prose and preserve accumulated `usage` tokens on fallback. Added `test_max_iterations_exhaustion_reports_max_iterations_not_no_api_key`. Both live JSON reports preserved untouched.
- **Browser Smoke Test Numerical Grounding Defect Fix (`5 kW` vs `5,000 kW / 5 MW`)**:
  - **Defect**: Live Advisor prose wrote `"5 kW"` for campus grid capacity instead of the authoritative `5,000 kW (5 MW)` (tool payload `constraintsUsed.gridCapacityKw` was already `5000.0`; tariffs `$0.10/$0.16/$0.28/kWh`, demand `$0.40/kW-day`, EV completion `100.0%` all matched tool outputs).
  - **Fix**: Added `gridCapacityMw: 5.0` and explicit `5,000 kW / 5 MW`, EV completion, and tariff rates to `energyiq_run_optimization` summary (`app/mcp/tools.py`); tightened `SYSTEM_PROMPT` to copy SI units verbatim; added targeted unit sanitizer `_sanitize_grid_capacity_units` in `app/advisor/engine.py` leaving unrelated `5 kW` mentions untouched. Added focused regression assertions in `tests/test_advisor_and_mcp.py`.
- **`MAX_ITERATIONS_REACHED` Missing-Tool Completion Fix (`2026-12-25`)**:
  - **Defect**: Owner browser verification of *"How can we reduce electricity costs without compromising EV charging requirements?"* showed the `MAX_ITERATIONS_REACHED` label worked, but the fallback skipped `energyiq_run_optimization` because `audits` was non-empty after the LLM called `campus_state`, `demand_forecast`, and `ev_status`, and the answer prefix misleadingly read `"cloud AI temporarily unavailable"`.
  - **Fix (`app/advisor/engine.py`, `tests/test_degraded_modes.py`)**: Preserved `MAX_TOOL_ITERATIONS = 3`, GroqCloud quotas, session auth, and confirmation gates. When `fallback_reason == "MAX_ITERATIONS_REACHED"`, the deterministic fallback now reuses already-succeeded tool outputs without re-executing them and completes up to `MAX_FALLBACK_EXTRA_TOOLS = 2` missing planned tools (prioritizing `energyiq_run_optimization`, `energyiq_propose_simulation_action`, `energyiq_detect_anomalies`). Updated the `MAX_ITERATIONS_REACHED` prose prefix to clearly state that the AI tool-step limit was reached before final synthesis (distinguished from provider unavailability). Added `test_max_iterations_completes_missing_optimizer_without_duplicating_tools` (`ruff` clean, **`32/32` pytest PASS**, `17.60s`).

---

## Milestone 010 — Phase 8C: Secure Cloud Deployment & Operational Acceptance (`2026-12-25`, baseline `797e19b`)
- **G0/G1 Free-Tier Feasibility**: Reconciled existing `energyiq` Worker + 3-service Railway layout (`core-api`, `ai-engine`, `energyiq-db`, `1` replica each) and verified official limits: Cloudflare Workers Free (`100k` req/day, `10 ms` CPU, unlimited static assets, `$0`), GroqCloud Free (`10 RPM / 100 RPD / 8,000 TPM / 200,000 TPD`, `$0`), Railway Free Plan (`$5/mo` credit, max `3` services, **`0.5 GB` RAM/service**, idle-sleep after `5–10 min`; vs. Trial `$5` one-time/30d and Hobby `$5/mo` CC always-on). **Conditional fit**: always-on 3-service RAM (`~0.9–1.0 GB` ≈ `$9–$10/mo`) exceeds `$5/mo`; Free Plan + idle-sleep fits portfolio demos (`~$0.75–$2.50/mo`), **but `core-api` must be tuned & verified under `512 MB` RAM on host** before G7.
- **G2/G3 Confirmed Gaps Fixed**:
  1. `apps/web/worker.ts`: Added all Phase 8A/8B routes (`/api/v1/sessions`, `/api/v1/ai/{forecast,anomalies,optimize,advisor/chat}`, `/api/v1/ai/proposals/prop-<32hex>[/{approve,dismiss}]`), strictly validated `X-Session-Token` forwarding (`/^st_[0-9a-f]{64}$/`), raised `UPSTREAM_TIMEOUT_MS` `8_000 -> 15_000 ms`, added `X-Frame-Options: DENY` & API `CSP` (`default-src 'none'; frame-ancestors 'none'`). `/api/v1/ai/tools` stays unexposed (`403`).
  2. `apps/web/public/_headers`: Added static asset security headers & immutable hashed chunk caching.
  3. `services/core-api/src/main/resources/application-cloud.yml`: Set `ai-engine.read-timeout-ms: 12000` (was inheriting `2000 ms` from `application.yml`), enabled JSON gzip compression, disabled Prometheus & `springdoc.api-docs` beans, explicitly reinforced `require-session-token: true`.
  4. `EvTelemetryWebSocketHandler.java`: Removed redundant top-level `payload.evSimulation` duplicate (`campusSimulation` already embeds it; unused by frontend, optional in schema).
- **G4 Measured Bandwidth & Concurrency Evidence**:
  - Representative DTO snapshot estimate (verify live bytes on host): WS raw `52,199 B -> 31,630 B` (**`-39.4%`**, `179.2 -> 108.6 MB/visitor-hr` raw; `2,202 B` gzip); cloud staging `2s` REST polling `54.1 MB/visitor-hr` raw → **`3.7 MB/visitor-hr` gzip (`-93.1%`)**.
  - AI Engine local deterministic probe (zero Groq tokens): `forecast24h=481.7 ms`, `opt6h15m=489.5 ms`, `opt24h60m=621.1 ms`, `peakRss=229.4 MB`, `models=1.14 MiB`; concurrent Advisor bursts (`1/5/10/25`): `p95 = 743.9 ms / 8,368.5 ms / 15,763.2 ms / 63,945.3 ms` (`100%` `OPTIMAL`, `3` tools/req). Honest finding: GIL/CPU contention saturates single-process Python above ~5 simultaneous optimizations; `core-api` degrades cleanly to `AI_ENGINE_UNAVAILABLE`.
- **G6 Local Regression Battery (Approval Gate A)**:
  - Frontend: `eslint .` clean, `tsc --noEmit` clean, **`16/16` files / `59/59` Vitest PASS** (new Phase 8A/8B Worker test), `vite build` (`1.14s`), `wrangler deploy --dry-run` (**`37` assets, `21.17 KiB / gzip: 6.35 KiB`**).
  - Python: `ruff check .` clean, **`32/32` pytest PASS** (`15.79s`).
  - Contracts: **`6/6 PASS`**. Secret hygiene: **`SECRET_HYGIENE=PASS`**.
  - Java Core API: **Compiled cleanly (`75` main + `22` test files)**; sandbox blocked Mockito `MockMaker` self-attach (`32/54` errored solely on `PluginLoader`), so host rerun of `./mvnw test` (`54/54` expected) + `512 MB` Docker boot check are explicit **Approval Gate A** prerequisites.
- **Approval Gate A Final Reconciliation (`2026-12-25`)**:
  - **G1 Railway 512m Simulation & Sleep Audit**: Added isolated overlay `docker-compose.railway-sim.yml` (leaves default `docker-compose.yml` untouched) capping `core-api`, `ai-engine`, and `postgres` at `512m` / `1.0 vCPU` with `JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=62.5 -Xms128m -XX:+ExitOnOutOfMemoryError"`, `SPRING_PROFILES_ACTIVE=cloud`, `shared_buffers=64MB`, `max_connections=25`. Configured HikariCP in `application-cloud.yml` (`maximum-pool-size: 4`, `minimum-idle: 0`, `idle-timeout: 60000`, `keepalive-time: 0`) so idle DB connections close for Railway Free Plan sleep. Verified `OperationalSummaryPublisher` & `PublicEventLogPublisher` spawn **zero** threads when `LOKI_PUSH_URL` is empty; `EvSessionTicker` is idle with `0` WS connections (open browser tab `2s` REST polling will keep `core-api` awake while open). Monthly Railway estimates: `2h/d` idle-sleep **`~$1.02/mo`**, `6h/d` **`~$2.78/mo`** *(fit `$5` Free credit)*; `24/7` always-on **`~$8.34–$9.24/mo`** *(exceeds `$5` Free)*.
  - **G2 Bounded AI Admission Control**: Added `app/core/admission.py` (`CpuAdmissionGuard(max_concurrent=2)`), guarded `/api/v1/{forecast,anomalies,optimize}` (`429 AI_ENGINE_BUSY`, `Retry-After: 2`) and `BoundedToolExecutor._run_optimization`, plus `solver.SetTimeLimit(4000)` in `app/optimization/solver.py`. Added `test_cpu_admission_guard_returns_429_when_saturated` (**`33/33` pytest + `ruff` clean**, `14.59s`). Re-measured `25x` burst: lightweight viewers `25/25 HTTP 200` (`p95=788.2 ms`); `/api/v1/optimize` `25x` burst dropped from `63,975.5 ms` pileup → **`74.9 ms` (`p95=70.3 ms`, `10` `200 OPTIMAL` + `15` fast-fail `429 AI_ENGINE_BUSY`)**.
  - **Verification**: `YAML_OK=PASS`, `HYGIENE_AND_WHITESPACE=PASS`. **Gate A Decision: `HOLD` pending owner host execution of Java `54/54`, `docker-compose.railway-sim.yml` `512m` memory check, live WS/REST byte verification, and cloud dashboard confirmation.**
- **Owner-Host Railway `512 MiB` & Measured Gzip Evidence (`2026-12-25`)**:
  - **Java Core API**: **`54/54` tests passed, `BUILD SUCCESS` (`5.969 s`)**.
  - **Railway `512 MiB` simulation (`docker-compose.railway-sim.yml`)**: All 3 backend services healthy — **`core-api 281.2 MiB`**, **`ai-engine 178.4 MiB`**, **`postgres 24.24 MiB`** (**`483.84 MiB` = `0.4725 GiB` combined**, well inside `512 MiB`/service). Readiness **`UP`**, unauthorized direct API **`HTTP 401`**, authenticated session request **`HTTP 200`**.
  - **Measured cloud-profile gzip REST polling** *(supersedes prior modeled DTO estimate of `3.7 MB/v-hr`, preserved above)*: **`5,927 B` compressed** vs. **`38,632 B` uncompressed** (**`84.7%` reduction**); at `2s` polling (`1,800 req/visitor-hr`) = **`10.67 MB / visitor-hour`**.
  - **Revised Railway monthly projection** (`$10/GB-mo` RAM, `$20/vCPU-mo` CPU, `$0.15/GB-mo` vol, `$0.05/GB` egress): `2h/d` idle-sleep **`~$0.84/mo`**, `6h/d` **`~$2.25/mo`** *(fit `$5/mo` Free Plan)*; `24/7` always-on **`~$5.65–$6.05/mo`** *(exceeds `$5/mo` Free Plan — idle-sleep recommended)*.
  - **Host load-sampling script added**: `scripts/phase8c-visitor-load-test.sh` (bounded `10`-visitor `30s` wave, cross-session isolation check, `docker stats` before/after, local OR-Tools burst, zero live GroqCloud calls).
- **Approval Gate A Closed — `PASS` (Local Qualification, `2026-12-25`)**:
  - **25-visitor owner-host workload (`scripts/phase8c-visitor-load-test.sh`, `30s`, `2s` polling, `0` live GroqCloud calls)**:
    - **`375/375` `HTTP 200`**, **`p95 = 102.8 ms`**, cross-session isolation **`PASS`**, **`6/6` local `/api/v1/ai/optimize` `HTTP 200`**.
    - Avg payload: **`5,936.3 B` compressed** / **`38,455.3 B` uncompressed** (**`84.6%` gzip reduction**, `~10.69 MB/visitor-hr` at `1,800 req/hr`).
    - Memory before → after (`512 MiB` caps, **`0` restarts**, all healthy): **`core-api 314.4 → 324.7 MiB`**, **`ai-engine 182.8 → 189.2 MiB`**, **`postgres 19.0 → 28.55 MiB`** (`542.45 MiB` combined post-load; `0.530 GiB`).
  - **Honest limitations**: Bounded `30s` wave with before/after point snapshots only — **does not establish maximum production capacity, soak stability, or sustained multi-hour leak-free memory behavior**. G7 private staging remains gated on owner verification of actual Railway account plan/allowances, database volume allocation, and monthly budget.
- **Final Railway Deployment Acceptance Preparation — Approval Gate B (`2026-12-25`, baseline `6982cbd`)**:
  - **Git & Wrangler Reconciliation**: `main` at `6982cbd` (`4` commits ahead of `origin/main` `01ecd95`: `9efe19b`, `3f2c2cd`, `797e19b`, `6982cbd`). Uncommitted `apps/web/wrangler.jsonc` adds `"keep_vars": true` to preserve dashboard-managed runtime vars across Wrangler deploys. Verified locally: `wrangler deploy --dry-run` (`37` assets, `21.17 KiB / 6.35 KiB` gzip), `workerGateway.test.ts` **`10/10 PASS`**, `validate_contracts.py` **`6/6 PASS`**, `HYGIENE_AND_WHITESPACE=PASS`.
  - **Observability Scope**: Grafana, Prometheus, and Loki remain intentionally local-only (not provisioned on Railway staging); cloud Monitor honestly renders `Cloud Observability Unavailable`.
  - **Oracle Cloud Always Free Investigation (Deferred)**: Free account and Ampere ARM64 quota verified; Ubuntu ARM64 image and secure SSH config prepared. Provisioning blocked by host capacity shortages and tenancy request throttling — zero instances created, zero paid upgrade authorized. Deferred as an independent future infrastructure improvement (not a Phase 8C failure).
  - **Sandbox Honesty Boundary (`HOLD` at Approval Gate B)**: Actual deployed revisions of `energyiq-core-api`, `energyiq-ai-engine`, `energyiq-db`, and Cloudflare Worker `energyiq`, live Railway Hobby billing/metrics, live security probes, and authenticated browser QA behind Cloudflare Access are **`UNVERIFIED`** from this offline sandbox and delegated via the owner Gate B acceptance checklist.
- **CI Reconciliation & Deployment Unblock (`2026-12-25`, baseline `947f2df`)**:
  - **Defect 1 — Stale V5 Assertion (`PostgresMigrationIT.java:70`, `scripts/phase1-runtime-acceptance.sh:212`)**: Phase 8A added `V6__advisor_action_proposals.sql`, leaving `assertThat(schemaVersion).isEqualTo("5")` stale. *Why missed locally*: H2 unit tests (`./mvnw test`) apply `V1–V6` dynamically without asserting `"5"`, and `PostgresMigrationIT` only runs under `-Ppostgres-it` against real PostgreSQL 16 (last run before Phase 8A). **Fix**: Updated assertions to `"6"` and added `advisor_action_proposals` PK uniqueness, `NOT NULL`, and clean row-delete invariant checks inside `PostgresMigrationIT.java`.
  - **Defect 2 — Missing Locked Extras in CI (`.github/workflows/ci.yml`, `pyproject.toml`, `uv.lock`)**: `ci.yml` ran bare `uv sync --frozen` (and bare `uv export --frozen --no-dev` for `pip-audit`) without `--extra forecasting --extra optimization --extra mcp`, omitting `numpy`, `pandas`, `scikit-learn`, `ortools`, `mcp`, and transitive `joblib` (directly imported by `app/forecasting/{service,train}.py`). *Why missed locally*: local `.venv` and `Dockerfile` already had extras installed/exported. **Fix**: Declared `joblib>=1.4.0,<2.0.0` explicitly in `forecasting` extra (`uv lock --offline` added 2 marker lines, `0` upgrades, locked `1.6.0`); updated `ci.yml` to run `uv sync --frozen --extra forecasting --extra optimization --extra mcp`, `uv run --frozen --no-sync` (eliminating ambiguous re-sync/`VIRTUAL_ENV` mismatch), and matched extras in `pip-audit` export.
  - **Clean-Env Verification**: Fresh `/tmp/eiq-clean-ci-venv` (CPython `3.12.16`, `59` pkgs installed offline in `182 ms`): `CLEAN_IMPORTS=PASS joblib=1.6.0 numpy=2.5.5 ortools=9.15.6755`, `ruff` clean, **`33/33` pytest PASS (`14.17s`, incl. `test_mcp_interop.py`)**. Dockerfile `uv export` verified (`fastapi 0.168.4`, `httpx 0.29.0`, `joblib 1.6.0`, `numpy 2.5.5`, `ortools 9.15.6755`, `pandas 2.3.3`, `scikit-learn 1.10.0`). `PostgresMigrationIT` compiled cleanly (`-Ppostgres-it test-compile`, `BUILD SUCCESS`), `validate_contracts.py` `6/6 PASS`, `CI_YAML=PASS`, `bash -n`, `HYGIENE=PASS`. *(Live PostgreSQL 16 IT execution & Docker container rebuild remain host/CI-only.)*
- **Live Private Staging Advisor Fallback Reconciliation (`2026-12-25`, baseline `8887161`)**:
  - **Defect (owner-reported live staging)**: Cost-optimization prompt hit `GLOBAL_TPM_LIMIT` after `energyiq_get_campus_state` + `energyiq_get_demand_forecast` succeeded, omitting `energyiq_run_optimization` because bounded missing-tool completion only ran for `MAX_ITERATIONS_REACHED`, and quota exhaustion shared the `"cloud AI temporarily unavailable"` prefix with outages.
  - **Fix (`app/advisor/engine.py`)**: Extended missing-essential-tool completion (`MAX_FALLBACK_EXTRA_TOOLS = 2`, zero extra provider calls, zero duplicate successful tools, accumulated `usage` preserved) to `QUOTA_FALLBACK_REASONS` (`GLOBAL_TPM_LIMIT`, `GLOBAL_TPD_LIMIT`, `GLOBAL_RPM_LIMIT`, `GLOBAL_RPD_LIMIT`, `RATE_LIMITED`, `SESSION_RATE_LIMITED`) and availability reasons (`MAX_ITERATIONS_REACHED`, `TIMEOUT`, `CONCURRENCY_LIMIT`, `PROVIDER_UNAVAILABLE`, `OLLAMA_UNAVAILABLE`, `PROVIDER_HTTP_*`, `OLLAMA_HTTP_*`). Distinguished `"free-tier AI quota/rate limit reached"` from `"cloud AI temporarily unavailable"` and `"reached the AI tool-step limit"`. `PROMPT_INJECTION_BLOCKED`, proposal authorization, admission control, `solver.SetTimeLimit(4000)`, quotas, and `MAX_TOOL_ITERATIONS = 3` remain unchanged.
  - **Forecast Timestamp Audit (`app/mcp/tools.py:289,322,332,435`)**: Confirmed hour matches `self.context.timeOfDayMinutes // 60` truncated to `:00`, stamped with **today's UTC calendar date and `UTC` suffix** (line 322 prints `UTC`) even though `timeOfDayMinutes` represents the visitor's local simulated clock (`CampusStateContext` does not currently carry `timezone`/`localDateLabel`). Reported transparently with zero unrelated contract edits.
  - **Verification**: Added `test_quota_exhaustion_after_partial_tools_completes_optimizer_without_duplication` and `test_quota_fallback_preserves_injection_guard_and_confirmation_gate` in `tests/test_degraded_modes.py`. `ruff check .` clean, **`35/35` pytest PASS (`15.96s`, incl. `test_mcp_interop.py`)**, `validate_contracts.py` `6/6 PASS`, `CONTRACTS_AND_HYGIENE=PASS`.
- **Final Advisor Battery Dispatch & Grid Capacity Qualification (`2026-12-25`, baseline `07541bf`)**:
  - **G1 Battery Dispatch (`app/advisor/engine.py`)**: `_summarize_for_llm("energyiq_run_optimization", ...)` previously stripped the entire `schedule` array; it now embeds compact `batteryDispatch` (consecutive charge/discharge windows, peak/avg kW, `dt_hours`-scaled kWh for `15`-min & `60`-min steps, initial/min/max/terminal SoC, tariffs, constraint violations, predicted savings, EV completion). Deterministic fallback emits `_format_battery_dispatch_answer` for battery-dispatch questions and honestly reports `INFEASIBLE`/missing/incomplete schedules.
  - **G2 Grid Capacity Assessment (`app/mcp/tools.py`, `app/advisor/engine.py`)**: Added optional `gridCapacityKw` (`default=5000.0`) to `CampusStateContext` / `AdvisorCampusContext` (forwarded from `sim.gridImportCapacityKw`) and computed `gridUtilizationPct`, `gridHeadroomKw`, and `gridStatus` (`WITHIN_LIMIT` / `AT_LIMIT` / `EXCEEDED_LIMIT`) in `energyiq_get_campus_state`. `_format_grid_capacity_answer` separates instantaneous gross campus demand from net grid import, adds optimized peak net grid import when available, and never guarantees future grid compliance from a snapshot or gross demand point forecast.
  - **G3 Compact Visuals (`AdvisorCharts.tsx`, `types.ts`)**: Added compact **Battery Dispatch & SoC** SVG mini-chart and **Peak Net Grid Import** utilization bar inside existing `OptimizationSummaryCard` (zero new top-level response fields).
  - **G4 Limit Reconciliation**: Verified `SESSION_RATE_LIMITED` blocks before touching the LLM (`0` provider calls on 7th request); `CONCURRENCY_LIMIT` returns fallback with zero retries; both paths keep local CPU bounded by `CpuAdmissionGuard(2)` + `solver.SetTimeLimit(4000)`.
  - **Verification**: `ruff` clean + **`40/40` pytest PASS (`24.52s`, incl. `test_battery_and_grid_answers.py` `5` new tests + MCP interop)**, `eslint` + `tsc` + **`59/59` Vitest** + `vite build` (`1.15s`) + `wrangler deploy --dry-run` (`37` assets, `21.17 KiB / 6.35 KiB`), `6/6` contracts, `CONTRACTS_AND_HYGIENE=PASS`.
- **Validation & Results**:
  - `56/56` Vitest (`15` files), `tsc --noEmit`, `eslint .`, `vite build` (`1.13 s`), `ObservabilityDashboardsControllerTest` + `SystemStatusControllerTest` (`PASS`), and `system-health.json` schema/gridPos/security query validation (`20` panels, zero overlaps or leaked hostnames/ports).
  - Live host Docker Compose Grafana/Prometheus/Loki runtime acceptance and browser screenshots remain `PENDING` owner terminal execution (`./scripts/observability-runtime-acceptance.sh`).
