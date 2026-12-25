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
| `007` Phase 4A+4B+5A ML & OR-Tools | Working tree on `01ecd95` | [spec](../../specs/007-ai-intelligence/spec.md), [plan](../../specs/007-ai-intelligence/plan.md), [tasks](../../specs/007-ai-intelligence/tasks.md) | `services/ai-engine/app/forecasting/`, `services/ai-engine/app/optimization/solver.py`, `services/ai-engine/app/api/intelligence.py`, `services/ai-engine/Dockerfile`, `services/ai-engine/models/manifest.json`, `AiEngineClient.java`, `AiIntelligenceController.java` | `14/14` pytest + `ruff` clean, `6/6` contracts (`ai-engine-v1.yaml` `1.2.0`, `core-api-v1.yaml` `1.8.0`), `1.136 MB` artifacts (`7` `.joblib`), `5–8 ms` OR-Tools CBC (`0` violations across 4 seasons), `AiIntelligenceClientTest` + `SystemStatusTest` + `ScenarioTelemetryTransitionTest` PASS (`VERIFIED`) | *06 — Applied ML & OR-Tools Optimization* |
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

## 4. Applied ML & Optimization Evidence (Phases 4A, 4B & 5A — Final Qualification `2026-12-25`)

- **Dataset & Trusted Artifacts (`phase4-v1.0.0`, `SIMULATED`, `seed=42`)**:
  - `35,040` rows (`23,328` train / `5,856` val / `5,856` test), SHA-256 `c1623f582185e7381dd42eadddcfea3c3e11a6a1950db71e202df4a7dd2b4a57`, `max_energy_balance_drift_kw=0.0`, `negative_solar_count=0`, `nighttime_solar_nonzero_count=0`, `nan_feature_count=0`.
  - `7` `.joblib` artifacts (`1.136 MB` total, `179.8 MB` peak RSS at load); SHA-256 mismatch and `../` path traversal both rejected fail-closed (`available=False`).
- **24h Causal Rollout vs. Equivalent-Horizon Baselines (`53` daily origins / `5,088` steps)**:
  - `HGB`: `MAE 82.56 kW`, `RMSE 103.53 kW`, `69.9%` P10–P90 coverage (vs. `Seasonal-Naive t-24h`: `116.40` / `179.36`; `Persistence t_0`: `579.24` / `693.11`).
  - Horizon MAE (`HGB / SN-24h / Persist`): `1h: 127.96 / 77.11 / 74.14`, `6h: 128.08 / 76.58 / 79.87`, `12h: 55.60 / 157.30 / 855.11`, `24h: 128.63 / 80.92 / 80.92`.
  - Solar holdout (`phase4-v1.0.0` manifest): `HGB` `MAE 2.821 kW`, `RMSE 6.397 kW`, `92.4%` daytime coverage (vs. `SN-24h`: `40.403` / `94.993`, `Ridge`: `40.189` / `75.065`).
  - Anomaly detection (`IsolationForest` + `|z|>=3.5`, `60` synthetic faults): `57 TP`, `83 FP`, `3 FN` (`Precision 0.4071`, `Recall 0.95`, `F1 0.57`).
- **OR-Tools CBC MILP (`ortools==9.15.6755`, `OPTIMIZED_RECOMMENDATION`)**:
  - `SUMMER CLEAR`: `-$426.91`, `-225.78 kW` peak, `8 ms`, `0` violations.
  - `WINTER SNOW`: `-$502.07`, `-373.61 kW` peak, `6 ms`, `0` violations.
  - `SPRING RAIN`: `-$465.83`, `-282.99 kW` peak, `5 ms`, `0` violations.
  - `FALL CLEAR`: `-$544.13`, `-510.13 kW` peak, `5 ms`, `0` violations.
  - Fairness verified: `endSoc == initSoc` (`20%`, `50%`, `80%`), `maxRamp <= 250.0 kW/h`, `0` simultaneous charge/discharge, `0.00 kWh` Hub A off-window; `(1800, 1100)` baseline delivery `(1799.92, 1099.94)`. Extreme `(3500, 2200)` clipping limitation (`-177.05 kWh`) documented.
  - Infeasible handling verified: `evHubA_over_cap`, `evHubB_over_cap`, `grid_cap_too_tight` all return `INFEASIBLE` with `constraintViolations=0`.
  - Live host end-to-end (`POST http://127.0.0.1:8081/api/v1/ai/optimize` -> `ai-engine` container, `2026-12-25`): `SUMMER CLEAR` returned `OPTIMAL`, `solveTimeMs=19`, `constraintViolations=0`, `-$426.91`, `-225.78 kW` peak, `50.0% -> 50.0%` SoC, `evHubA=1800.0 kWh`, `evHubB=1100.0 kWh`.
- **Agentic AI & Advisor (Phases 5B + 5C, `2026-12-25`)**:
  - **Bounded MCP Tools**: `7` tools (`6` read-only + `1` confirmation-gated `energyiq_propose_simulation_action`), validated against `contracts/schemas/mcp-tools-v1.schema.json`, all `mutatesState=false`.
  - **Provider-Independent LLM**: `GroqCloudProvider` (`openai/gpt-oss-20b`, backend-only `GROQ_API_KEY`), `OllamaProvider` (optional local), `DeterministicFallbackProvider` (`NO_API_KEY`, `RATE_LIMITED`, `TIMEOUT`, `SESSION_RATE_LIMITED`, `PROVIDER_UNAVAILABLE`, `PROMPT_INJECTION_BLOCKED`).
  - **Security & Guardrails**: `MAX_TOOL_ITERATIONS=3`, `max_tokens<=700`, `6` req/60s per hashed session, global `GlobalQuotaBudget` (`20 RPM / 100 RPD / 6000 est TPM`), concurrency cap `4`, backend-only `GROQ_API_KEY` in `docker-compose.yml` (`ai-engine` only), server-side rejection of unknown action keys, prompt-injection tests PASS without credential leakage, unknown tool execution `DENIED`.
  - **Runtime Dependency Fix**: `httpx==0.29.0` moved to `[project] dependencies` in `pyproject.toml`, `uv.lock` synced, `Dockerfile` build-time import smoke check added. Host Docker runtime acceptance & no-key deterministic Advisor smoke test `PASS`.
  - **Contracts & Suites**: `validate_contracts.py` `6/6 PASS` (`ai-engine-v1.yaml` `1.3.0`, `core-api-v1.yaml` `1.9.0`), `ai-engine` `ruff` clean + `22/22` pytest PASS, `core-api` `46/47` sandbox (`1` known loopback WS error), `apps/web` `eslint` clean + `58/58` Vitest PASS + `vite build` (`1.17s`).
  - **Pending Owner Action**: Optional live `GROQ_API_KEY` smoke test via `.env` and final Git commit/push approval.
  - **Quality & Quota Fix (`2026-12-25`)**: Two-phase `GlobalQuotaBudget.reserve()`/`reconcile()` reconciled against Groq `usage.total_tokens` (refunds failed calls), expanded anomaly intent triggers (`unusual`/`abnormal`), session-anchored forecast timestamps + `intervalCoverageNote`, XSS-safe `SafeMarkdown.tsx`, positive savings/peak-cut formatting, friendly fallback/source labels. Verified: `6/6` contracts, `23/23` pytest + `ruff` clean, `58/58` Vitest + `eslint` + `vite build` (`1.17s`).
  - **Final Release Acceptance (`2026-12-25`)**: Owner verified live Docker + GroqCloud `HTTP 200` + `openai/gpt-oss-20b` + Winter snow approval→3D visualization + **full Java Maven suite `47/47` PASS (`0` failures, `0` errors, `0` skipped, `BUILD SUCCESS`, `5.457 s`)**. Polished proposal card states (`Action Applied`/`Action Dismissed`), removed raw fallback codes from prose, tightened `SYSTEM_PROMPT`. Quota budget reconciled to **`10 RPM / 100 RPD / 7,200 TPM / 190,000 TPD`** (owner limits: `10/100/8,000/200,000`). Confirmation enforcement: **`PASS`**; cross-session isolation: **`PASS`**; server-side single-use proposal replay/expiry rejection: **`UNVERIFIED`** (public-deployment gap). Final checks: `SECRET_HYGIENE=PASS`, `git diff --check` clean, `wrangler deploy --dry-run` PASS (`20.11 KiB`), `6/6` contracts, `23/23` pytest, `58/58` Vitest, `vite build` (`1.15s`), **`47/47` Core API host PASS**. **Local checkpoint: `READY` | Public deployment: `HOLD`.**

## 5. Phase 8A Security & MCP Interoperability Evidence (`2026-12-25`, baseline `9efe19b`)
- **Server-enforced proposal lifecycle (`V6`)**: `AdvisorProposalSecurityTest` **`5/5 PASS`** (tamper `422→REJECTED` persisted via `noRollbackFor`, replay `409`, concurrent double approval `1 APPLIED / 1 409`, stale `409`, cross-session non-disclosing `404`, unsupported action/field `400`).
- **Session authorization (`VisitorSessionAuthService`)**: `POST /api/v1/sessions` opaque CSPRNG `X-Session-Token` (SHA-256 hash stored only, `2h` TTL); enforced across REST simulation/Advisor/proposal routes and WS handshake header.
- **Official MCP stdio server (`app/mcp/server.py` + `tests/test_mcp_interop.py`)**: Implemented reusing `BoundedToolExecutor` (`7` tools, `mutatesState=false`, no HTTP transport). Live wire-protocol handshake is **`UNVERIFIED` inside offline sandbox** (`httpx-sse` missing from cache); run host `uv sync --extra mcp && uv run pytest tests/test_mcp_interop.py`.
- **Full Regressions**: `6/6` contracts, `HYGIENE_AND_WHITESPACE=PASS`, `23 passed / 1 skipped` pytest + `ruff`, `58/58` Vitest + `eslint` + `vite build` (`1.14s`), `AdvisorProposalSecurityTest` `5/5 PASS`.
- **Browser Session Init & First-Frame WS Auth Fix (`2026-12-25`)**: `requestJson` eagerly invokes `POST /api/v1/sessions` before first session-scoped call; browser WS sends first-frame `{"type":"AUTH","sessionToken":"..."}` (zero token in URL, zero telemetry before auth, `1008` close on invalid token). **Owner-verified Incognito**: `POST /api/v1/sessions` `HTTP 200` → WS `HTTP 101` → `AUTH_OK` → 1 Hz `SNAPSHOT` & `HEARTBEAT`. Strict default `REQUIRE_SESSION_TOKEN=true` closes unregistered/arbitrary `X-Session-Id` bypasses; `tickAndBroadcast` closes expired WS sessions (`1008`) & stops ticker; `mcp==1.30.0` locked in `pyproject.toml` + `uv.lock`. Verified `AdvisorProposalSecurityTest` **`7/7 PASS`**, Core API `53/54` sandbox, **Python `24/24` pytest (incl. official MCP SDK `test_mcp_interop.py` `PASS`)**, `58/58` Vitest + `vite build` (`1.13s`), `6/6` contracts (`core-api-v1.yaml` `1.10.0`), `HYGIENE_AND_WHITESPACE=PASS`. **Phase 8A Local Checkpoint: `READY`.**
