# EnergyIQ — Project Progress Log

## Current Status Summary

- **Current Phase**: M2 & Phase 3A baseline committed (`fc556e3`); **Monitor Modernization & Grafana OSS Light-Theme Observability (`005-monitor-observability`, `ADR-0007`)** — **IMPLEMENTED & LOCALLY VERIFIED** *(awaiting owner review + host Docker Compose/PostgreSQL acceptance before commit or push)*
- **Initial Git Checkpoint**: `7cc2248` (`chore: establish EnergyIQ product specification and engineering foundation`)
- **Constitution**: `.specify/memory/constitution.md` **`v2.0.1`**
- **Phase 2–3 Specification**: [`specs/002-campus-twin-lighting/`](../specs/002-campus-twin-lighting/spec.md) (`Three.js` + `React Three Fiber v9`, `ADR-0004` superseding `ADR-0002`; Phase 2B+2C implemented in working tree on top of `eeb7bd6`).

## Milestone Ledger

| Milestone | Status | Evidence / Notes |
|---|---|---|
| Phase 0 — Governance & environment | `PASS` (Accepted) | Constitution `v2.0.1`, `.tools/node` (`v24.22.3` / `npm 11.19.1`), Temurin `21.0.13.1`, Python `3.12.16` (`uv 0.14.0`), Docker host-executed model. |
| Phase 1 Batch 1 — Contracts & repo skeleton (`T001`–`T008`) | `PASS` | Root `contracts/` (2 active OpenAPI + 3 reserved drafts), `.env.example`, `scripts/validate_contracts.py` (`5/5 PASS`), `scripts/validate_live_contracts.py` (`10/10 PASS` live). |
| Phase 1 Batch 2 — Scaffolds & Flyway (`T009`–`T016`) | `PASS` | Spring Boot `3.4.5` (`./mvnw`), FastAPI (`uv.lock`), React `19` / Vite `7.3.8` (`package-lock.json`), `V1`+`V2` migrations applied cleanly to PostgreSQL `16.16` (Flyway schema v`2`). |
| Phase 1 Batch 3 — Campus Model & Catalog (`T017`–`T026`) | `PASS` | `CampusSeedTest` (`2/2`), `CampusControllerTest` (`4/4`), Vitest catalog test (`2/2`); live counts verified (`1` campus, `13` assets, `13` feeders, `7` scenarios). |
| Phase 1 Batch 4 — Health & Degraded Mode (`T027`–`T032`) | `PASS` | `ai-engine` `pytest` (`4/4`) & `ruff` clean; `SystemStatusTest` (`3/3`); `SystemStatusPanel.test.tsx` (`1/1`); live degraded-mode full HTTP response `1026.7 ms` (`<= 3000 ms`) with `13/13` assets available. |
| Phase 1 Batch 5 — Docker Compose, PG IT & CI (`T033`–`T038`) | `PASS` (`41/41`) | Isolated `energyiq` Compose runtime accepted (`open-webui` unchanged); `PostgresMigrationIT` `1/1` passed on real PostgreSQL `16.16`; hosted GitHub Actions run `50988006272` (`eeb7bd6`) passed (`pip-audit`, Java/Maven + npm + Python `OSV-Scanner`, secret check). |
| Phase 1 Batch 6 — Polish & Handoff (`T039`–`T041`) | `PASS` | README diagram updated (`AI --> MCP` per ADR-0001) + concise verified evidence added; accessibility/reduced-motion/no-dead-controls reviewed; `npm audit` (`0` vulns), `pip-audit` (`0` vulns), secret scan clean. |
| Phase 2A — Immersive 3D Vertical Slice (`T001`–`T031`) | `PASS` (`31/31` accepted) | `ADR-0004` supersedes `ADR-0002`; `three@0.188.0` + `@react-three/fiber@9.8.2` (`0` vulns); owner-verified PG `16.16` `V3` IT (`Surefire 18/18`, `Failsafe 1/1`, Flyway v`3`, `18` zones, `0.0 kW` drift, DB cleaned); YAML `ON`/`OFF` quoting fix + `13/13` live contract checks & `20/20` assertions PASS. |
| Phase 2B + 2C — Full 14-Asset Campus & 4-Season Simulation (`T032`–`T038`) | `PASS` (Accepted) | `V4` (`bld-sports-center`, `14`/`14`/`7`, `20` zones, `4,975.44 / 5,000.00 kW` headroom), `V5` (`FOG`), `core-api-v1.yaml` `1.4.0`, `24/24` Java tests, `11/11` Vitest (`23/23` final), `4/4` pytest, `5/5` contracts, `DIST_CLEAN_OF_LOCALHOST`, seasonal & Library `-84.0 kW` browser QA (`0` console errors), and owner host PG 16 `V5` runtime acceptance PASS. |
| Weather Accuracy, 5-State Atmosphere & `°F` Default (`V5`) | `PASS` (Accepted) | Diagnosed `WMO 1` (`28%` cloud) mis-mapped as `Cloudy`; fixed `mapWmoCode(code, cloudCoverPct)` + real cloud/precip solar attenuation + `stale` cache flag + forward-only `V5` (`FOG`) + `°F` default (`°F`/`°C` local-only toggle) + matching weather icons. Owner-verified Docker live Open-Meteo probe returned `EXTERNAL_OPEN_METEO`, `CLEAR`, `weatherStale=false`, `outdoorTempC=4.9`. |
| Phase 3A — EV Movement, Charging & `Monitor` Page (`specs/003-ev-movement-charging/`) | `IMPLEMENTED` *(Owner Review + Host PG IT Pending)* | OpenAPI `1.5.0`, no-`V6`, 26 ports (`16`+`10`), plain WS (`ADR-0003`), `33/33` Java (incl. `WeatherSeasonalMatrixTest`), `29/29` Vitest (incl. Java/TS spline parity), `4/4` pytest, `6/6` contracts, `29` low-cardinality `energyiq_ev_*` metrics, Winter thermal saturation fix, browser QA + `full-lifecycle-single` & `full-hub-queue` fixture demos PASS (`0` console errors). |
| 3D Modernization Phase M0 + M1 Vertical Slice (`specs/004-3d-campus-modernization/`, `ADR-0006`) | `IMPLEMENTED` *(Owner Review Gate Before M2/M3)* | Hybrid Blender `bpy 4.3` + Meshopt `.glb` (`336 KB` across 6 models) + unified auto-managed rendering (natural `Balanced`-matched daytime w/ bloom bypassed + real HDR `UnrealBloomPass` nighttime + seamless sunrise/sunset blend, no quality selector UI) + heightfield PBR asphalt/pavers + cinematic interruptible camera + `/monitor` WebGL diagnostics (`60+ fps` on Apple M4 Pro, `0` console/network errors). |
| Monitor Modernization & Grafana OSS Light-Theme Observability (`005-monitor-observability`, `ADR-0007`) | `IMPLEMENTED` *(Owner Host Acceptance Pending)* | Optional `docker-compose.observability.yml` (ARM64 Prometheus `127.0.0.1:9090`, Grafana Light-Theme `127.0.0.1:3001` preserving `open-webui:3000`, `postgres-exporter-init` idempotent `pg_monitor` `INHERIT` role via stdin + UID-`65534` `0600` `PGPASSFILE` & passwordless `DATA_SOURCE_NAME`, `grafana-public-init` 32-hex public tokens), 7 dashboards (`3` public-safe with sanitized labels + `4` private admin-only), `ai-engine` `/metrics` (`5/5` pytest), `core-api` global-aggregate instrumentation & `/api/v1/system/dashboards` (`36/36` Surefire), full-width 5-tab `/monitor` (`37/37` Vitest), OpenAPI `1.6.0`, host acceptance script [observability-runtime-acceptance.sh](../scripts/observability-runtime-acceptance.sh). |
| Phases 3B–7 | `NOT STARTED` | Phase 3B historical playback/BESS dispatch, Phase 4 forecasting, Phase 5 OR-Tools/MCP, Phase 6 full reliability & OTel evaluation, Phase 7 deployment evaluation. |

## Phase 3A EV Movement, Charging & `Monitor` Verification Evidence (2026-12-22)

- **Baseline checkpoint**: Committed Phase 2 checkpoint **`743a248`**. Zero modifications to `V1`–`V5` Flyway migrations (`no-V6` approved).
- **Road-graph bug caught & resolved**: Trimmed `south_west_boulevard` (`startT`/`endT` at `sw_canopy_east`, `u=0.3165`) and `east_boulevard` (`se_evb_turn`, `u=0.6085`) in canonical `contracts/data/campus-road-graph-v1.json` (+2 byte-identical mirrors), eliminating `40.19 m` jump at intersection turnoffs; aligned `queueRouteProgresses` (`[0.97, 0.87, 0.77, 0.67]` Hub A / `[0.97, 0.89, 0.81, 0.73]` Hub B) for `>= 6.0 m` headway; updated `EN_ROUTE` queue-join logic in `EvSimulationEngine.java`.
- **Contracts & Schemas**:
  - `services/ai-engine/.venv/bin/python scripts/validate_contracts.py`: **`All 6 contract/data artifacts validated successfully.`** (`core-api-v1.yaml` `1.5.0`, `ai-engine-v1.yaml`, active `ws-telemetry-v1.schema.json`, `campus-road-graph-v1.json` + 2 mirrors, 2 reserved drafts).
  - `scripts/validate_live_contracts.py`: updated for OpenAPI `1.5.0` & `/api/v1/simulation/ev` (`EvSimulationSnapshotDto`), `py_compile` OK.
  - Direct isolated preview probe (`127.0.0.1:18082`): `/api/v1/simulation/campus` & `/api/v1/simulation/ev` **`PASS`** (`schemaVersion=1.5.0`, `totalPorts=26`, `occupied=10`, `evKw=185.7`, `evDrift=0.0`, `campusDrift=0.0`, `vehicles=14`), **`FIXTURE_SESSION_ISOLATION: PASS`**.
- **Observability (Micrometer / Prometheus)**: `/actuator/prometheus` exposed under `application-local.yml` only (`application.yml` defaults to `health,info`); emitted **`29`** `energyiq_ev_*` metric lines (`energyiq_ev_active_tickers=1.0` during WS session, `energyiq_ev_invalid_transitions_total=0.0`), **`HIGH_CARDINALITY_TAGS: NONE`** (zero `sessionId`/`vehicleId`/`portId` tags). Full Prometheus & Grafana stack remains Phase 6.
- **Automated Suites**:
  - Java `core-api` (Temurin 21, `./mvnw -B -o test`): **`33/33` PASS (`0` failures, `0` errors, `0` skipped, `4.867 s`)** — includes `WeatherSeasonalMatrixTest` (4-season controlled matrix + Winter monotonicity assertions), `CampusRoadGraphTest` (200-step `< 3.0 m` continuity across all 6 routes, golden parity `hubA_0.5=(-8.7313,34.5975)`, `hubB_0.5=(15.7861,36.8175)`), `EvSimulationEngineTest`, `EvChargingPhysicsTest`, `EvStateMachineTest`, `EvWebSocketAndSessionTest`.
  - Python `ai-engine`: `ruff check` clean, `pytest` **`4 passed`**.
  - Web `apps/web` (`.tools/node/bin`, `v24.22.3`): `eslint .` (`0`/`0`), `tsc --noEmit` (`0`), `vitest run` **`10/10` files, `29/29` tests PASS** incl. `roadGraphParity.test.ts` (Java/TS `< 0.05 m` spline parity) and `evTwinIntegration.test.tsx`.
  - Production build (`VITE_API_BASE_URL=https://api.energyiq.invalid`, `DIST_CLEAN_NO_LOCALHOST`, `953 ms`):
    - `dist/index.html`: `0.59 kB` (`0.37 kB` gzip)
    - `dist/assets/index-IqQJSRX3.css`: `38.56 kB` (`8.14 kB` gzip)
    - `dist/assets/index-Cb0wg3ys.js`: `391.27 kB` (`115.73 kB` gzip)
    - `dist/assets/CampusCanvas-D6sIUYw_.js`: `1,075.10 kB` (`286.05 kB` gzip)
- **Winter Grid Import & Sidebar Default State Verification (2026-12-22)**:
  - **Root causes confirmed & fixed (`SeasonalProfileCalculator.java` + `energyActivity.ts`)**: (1) Old `hvacFactor` formula clamped at `1.42` below `-1.92°C`, freezing Winter `00:00` (`FOG`/`OVERCAST`/`RAIN`/`SNOW` all `2,217.6 kW`) and Winter `08:00` (all 6 weathers `4,446.1 kW` total demand); (2) Old peak-building `loadRatio = shape * hvacLoadFactor * occBlend` clamped at `1.00`, flattening thermal variation on peak buildings. Fixed by widening `hvacFactor` headroom (`1.55`, `0.84 + deltaC * 0.013`) and decomposing non-lighting demand (`62%` occupancy process + `38%` normalized thermal share). Nighttime `0.0 kW` solar (`00:00`, Winter `18:00`) confirmed physically valid.
  - **Before vs. After Winter (`WeatherSeasonalMatrixTest`)**: Winter `00:00` `CLEAR → SNOW` Grid import `2,184.4 → 2,217.6 (frozen FOG..SNOW)` now **`2,294.9 → 2,340.4 kW`**; Winter `08:00` Total Demand `4,446.1 kW (frozen all 6)` now **`3,766.3 → 3,811.7 kW`** (Grid import `3,637.7 → 3,788.6 kW`); Winter `12:00` Grid import `2,756.2 → 3,573.0 kW`; Winter `18:00` Grid import `3,665.6 → 3,711.0 kW` (`0.0 kW` solar).
- **Browser QA & Deterministic Lifecycle Demo** (`127.0.0.1:5175` + isolated H2 `core-api` `127.0.0.1:18082`, `0` console errors, `0` failed requests):
  - **Live Campus Unified Sidebar (`1440×900`, host-verified `final_step_78.png`)**: Exact hierarchy verified — integrated top `Live campus activity` energy overview (`NORMAL`, `Demand 3,647 kW`, `Grid import 3,647 kW (73%)`, meter, `Available 1,353 kW · Cap 5,000 kW`, compact 24h graph) → **collapsed** `Buildings` (`8/8 OCC.` badge, dropdown hidden until expanded or 3D building clicked; mutually exclusive accordion) → collapsed `Solar array` & `Battery` → **expanded** `Live EV Activity` (`10/26 OCC.`, `On campus 14`, `Hub A 3/16`, `Hub B 7/10`, `264.9 kW`, 6 diverse active vehicles: `EN ROUTE`/`CHARGING`/`COMPLETE`/`DEPARTING`) → `Outdoor lighting (4) | Auto All | Reset` footer, `0` clipped controls. Browser Winter `12:00` verified `Sunny 3,279 kW` (`2,769 kW` grid) vs `Snowing 3,667 kW` (`3,575 kW` grid); Night `22:00` `2,952 kW` vs `2,997 kW` (`0 kW` solar).
  - **Header defect caught & fixed**: Initial `1440×900` single-row `min-[1420px]:flex-nowrap` clipped `Night` off the right edge; switched `App.tsx` to `min-[1560px]:flex-nowrap` and re-verified (`header` wraps cleanly to `88 px`, `Night` right edge `414.22 px` on both `/monitor` and `/`; host-verified `final_step_37.png`).
  - **`/monitor` & `/operations`**: Full 24h chart, `EV Hub A` (`16` ports) + `EV Hub B` (`10` ports) = **`26` port tiles**, `Active Vehicles`, `Recent EV Lifecycle Events`, 8-building breakdown (`Balance Reconciliation: 0.0 kW`), and preserved `Platform Operations`.
  - **`full-lifecycle-single` fixture demo**: Banner `SIMULATED TEST FIXTURE · ACCELERATED (full-lifecycle-single) · 10× fixture scale`; stepped `EV-DEMO` (`ev-demo-001`) through `ARRIVING` (`0/26`, `0.0 kW`) → `EN_ROUTE` → `PARKING` (`1/26`, `eva-15`, `0.0 kW`) → `CHARGING` (`1/26`, `eva-15`, **`50.0 kW`**) → `CHARGE_COMPLETE` (`80.0%`, `0.0 kW`) → `DEPARTING` (`0/26`, `0.0 kW`) → `EXITED` (`0/26`, `0.0 kW`).
  - **`full-hub-queue` fixture demo**: `26/26` occupied, `2 → 3` waiting after `+10s`, `29` unique vehicle IDs (zero double-booking); `Return to Live Campus` restored `SIMULATED · LIVE` (`10/26`, `185.7 kW`).
  - **Pending / Limitations (`UNVERIFIED`)**: (1) Host-executed Docker rebuild & PostgreSQL 16 `./scripts/phase1-runtime-acceptance.sh` re-run on Phase 3A code not yet executed by owner; (2) live browser clock was `17:33–17:36 ET` Winter dusk/night, so daytime sunlit 3D vehicle visuals were not separately screenshotted in this run; (3) no video recording produced (static PNG captures used).

## Recorded Verification Evidence (2026-12-22)

### Owner-Executed Local Runtime Acceptance (`./scripts/phase1-runtime-acceptance.sh`)
- **Overall result**: `ALL_PHASE1_LOCAL_RUNTIME_CHECKS=PASS`
- **Surefire (ordinary H2 suite)**: `9/9` passed (`0` failures, `0` errors, `0` skipped) — isolated from `-Dit.*` properties.
- **Failsafe (`PostgresMigrationIT`)**: `1/1` passed (`0` failures, `0` errors, `0` skipped) on real **PostgreSQL `16.16`**, Flyway schema version **`2`**, disposable DB cleaned successfully (`DROP DATABASE`).
- **Seeded counts**: `1` campus, `13` assets, `13` feeders, `7` scenarios.
- **Live active API contract validation** (`scripts/validate_live_contracts.py`): **`10/10`** endpoint contract checks passed **before and after** `core-api` restart (persistence & idempotency verified).
- **Degraded-mode resilience**: Full HTTP response (including body read) **`1026.7 ms`** (`<= 3000 ms` limit) with `overallStatus=DEGRADED`; **`13/13`** assets remained available during `ai-engine` failure; `ai-engine` and `core-api` recovered to `UP`.
- **Frontend & host protection**: `http://127.0.0.1:5173` availability passed; `open-webui` container identity, health, and start time remained unchanged.

### Previously Verified Non-Docker & Security Checks
- `scripts/validate_contracts.py`: `5/5 [PASS]` (2 active OpenAPI + 3 reserved future drafts).
- `services/ai-engine`: `uv sync` (`35` packages locked), `ruff check .` (`All checks passed!`), `pytest` (`4 passed`), `pip-audit` (`No known vulnerabilities found`).
- `apps/web` (`.tools/node/bin`, `v24.22.3` / `npm 11.19.1`): `npm audit --audit-level=high` (`0 vulnerabilities`), `eslint .` (`0` errors, `0` warnings), `tsc --noEmit` (`0` errors), `vitest run` (`2/2` files, `3/3` tests), `VITE_API_BASE_URL=https://api.energyiq.invalid npm run build` (`364ms`, `dist/` clean of localhost leaks).
- YAML syntax (`docker-compose.yml`, `docker-compose.db-host.yml`, `.github/workflows/ci.yml`): `PASS`.

## Hosted CI Acceptance (`T038` — 2026-12-22)

- **GitHub Actions Run**: `50988006272` on `Rajesh295-dev/energyiq` (baseline commit `eeb7bd6`) — **PASS**
- **Security checks verified**: Python runtime `pip-audit` (`success`), Java/Maven + npm + Python lockfile `OSV-Scanner` (`success`), lightweight secret pattern check (`success`).

## Phase 2A Vertical Slice Verification Evidence (2026-12-22)

- **Contracts**: `scripts/validate_contracts.py` (`core-api-v1.yaml` `1.1.0` + `ai-engine-v1.yaml` + 3 drafts): `5/5 [PASS]`.
- **Java (`core-api`, Temurin 21, H2 PG-mode)**: `18/18` Surefire tests PASS (`CampusSeedTest` `2`, `CampusControllerTest` `4`, `SystemStatusTest` `3`, `SolarGeometryCalculatorTest` `3`, `LightingDemandCalculatorTest` `3`, `SimulationLightingControllerTest` `3` incl. CORS preflight `PUT`/`POST`/`OPTIONS`).
- **Python (`ai-engine`)**: `ruff check .` clean, `pytest` `4 passed` (`0` regression).
- **Web (`apps/web`, Node `v24.22.3` via `.tools/node/bin`)**: `npm audit --audit-level=high` (`0 vulnerabilities`), `eslint .` (`0` errors/`0` warnings), `tsc --noEmit` (`0` errors), `vitest run` (`4/4` files, `7/7` tests), `vite build` (`890 ms`, `DIST_CLEAN_OF_LOCALHOST`).
- **Measured Production Bundle Sizes**:
  - `dist/index.html`: `0.59 kB` (`0.36 kB` gzip)
  - `dist/assets/index-*.css`: `20.54 kB` (`4.97 kB` gzip)
  - `dist/assets/index-*.js` (initial shell + `Assets` + `Operations`): `304.21 kB` (`92.26 kB` gzip)
  - `dist/assets/CampusCanvas-*.js` (lazy-loaded 3D chunk): `994.22 kB` (`264.90 kB` gzip)
- **Live Browser Visual Verification (isolated preview `127.0.0.1:5174` + H2 `core-api` `127.0.0.1:18081`)**: `0` console errors, `0` alerts, `1280×624` desktop / `375×420` mobile WebGL canvas; Day `12:00 AUTO` (`778.0 kW` hall = `689.6` base + `88.4` interior), Night `22:00 AUTO` (`295.5 kW` hall + `33.6 kW` outdoor = `329.1 kW` slice), Night `22:00 OFF` (`264.9 kW` base only, `0.0 kW` lighting).

## Phase 2B + 2C Verification Evidence (2026-12-22)

- **Contracts**: `scripts/validate_contracts.py` (`core-api-v1.yaml` `1.2.0` + `ai-engine-v1.yaml` + 3 drafts, incl. YAML bool-scalar guard): `5/5 [PASS]`.
- **Java (`core-api`, Temurin 21, H2 PG-mode)**: `21/21` Surefire tests PASS (`CampusControllerTest` `4`, `CampusSeedTest` `2`, `SystemStatusTest` `3`, `CampusSimulationTest` `3`, `LightingDemandCalculatorTest` `3`, `SimulationLightingControllerTest` `3`, `SolarGeometryCalculatorTest` `3`).
- **Python (`ai-engine`)**: `ruff check .` clean, `pytest` `4 passed` (`0` regression).
- **Web (`apps/web`, Node `v24.22.3` via `.tools/node/bin`)**: `npm audit --audit-level=high` (`0 vulnerabilities`), `eslint .` (`0`/`0`), `tsc --noEmit` (`0`), `vitest run` (`5/5` files, `10/10` tests incl. `roadNetwork.test.ts`), `vite build` (`DIST_CLEAN_OF_LOCALHOST`).
- **Measured Production Bundle Sizes (Reference UI Recreation)**:
  - `dist/index.html`: `0.59 kB` (`0.36 kB` gzip)
  - `dist/assets/index-D0oK3ybH.css`: `31.04 kB` (`6.88 kB` gzip)
  - `dist/assets/index-B-CV0dVn.js` (initial shell + `Assets` + `Operations`): `326.40 kB` (`98.79 kB` gzip)
  - `dist/assets/CampusCanvas-DhKGq174.js` (lazy-loaded 3D chunk): `1,035.43 kB` (`274.43 kB` gzip)
- **Reference UI `1920×1080` Visual Verification (`127.0.0.1:5175` + H2 `127.0.0.1:18082`, `0` console errors, `0` failed requests)**:
  - Full single-frame `1920×1080` fit (Header `50px` + Campus Canvas + Right `Live campus activity` panel `338px` + Bottom 24h timeline `65.5px`), zero page scroll, zero right-panel scrollbar, `13/13` floating labels with `0` overlaps, visible emerald Solar / violet Battery / amber Grid feeders, full unclipped `GAUTAM UNIVERSITY` gate, and Library toggle switch verified (`280.4 kW` → `225.8 kW` OFF → `309.8 kW` manual ON → `Auto` restored `280.4 kW`).
  - Final 2-line CSS cleanup after screenshot removed the duplicate custom `<svg>` chevron on `Season`/`Weather` selects and switched header wrap breakpoint to `min-[1420px]:flex-nowrap` for clean `1280px` wrapping on `/assets` and `/operations`.
- **Authoritative Masterplan Visual Verification (`127.0.0.1:5175` + H2 `127.0.0.1:18082`, `0` console errors, `0` failed requests)**:
  - Continuous `CatmullRomCurve3` 3D road network (`roadNetwork.ts` w/ EV route definitions & `sampleEvRoute`), CCW upward `+Y` ribbon/stripe winding fix, T-junction & 3 zebra crosswalks, East Blvd crosswalk, curved road-aligned streetlights (`lzn-campus-streets` verified `-24.0 kW` manual `OFF` at `22:00` and `WEATHER_LOW_LUX` auto `ON` in Winter Snow).
  - Ground-level `FeederRoutes.tsx` (emerald Solar, violet Battery, amber Grid) + bottom-right legend clear of Inspector; upright extruded classical pediments on Admin Hall & Library; Sports Center barrel-vault curved solar PV strips; Entrance gate at `(0, 52)` with pier-scoped selection rings (zero crosswalk overlap).
- **Measured Seasonal & Independent Lighting Browser QA (`127.0.0.1:5175` + H2 `127.0.0.1:18082`, `0` console errors, all `SIMULATED`)**:
  - `SPRING` Day (`12:00`, `AUTO`, `Clear`): Demand `2970.6 kW`, Light `373.8 kW`, Solar `1001.8 kW`, EV `305.2 kW`, Grid `1968.8 kW`, Tariff `\$0.150/kWh`, Cost `\$295.32/h`, Temp `14.9°C`, `13.4h` day / `61°` sun.
  - `SUMMER` Day (`12:00`, `AUTO`, `Clear`): Demand `3354.5 kW`, Light `373.8 kW`, Solar `1047.8 kW`, EV `256.4 kW`, Grid `2306.7 kW`, Tariff `\$0.165/kWh`, Cost `\$380.60/h`, Temp `27.8°C`, `15.0h` day / `73°` sun.
  - `FALL` Day (`12:00`, `AUTO`, `Clear`): Demand `3007.7 kW`, Light `373.8 kW`, Solar `856.6 kW`, EV `305.2 kW`, Grid `2151.1 kW`, Tariff `\$0.150/kWh`, Cost `\$322.67/h`, Temp `16.9°C`, `12.0h` day / `49°` sun.
  - `WINTER` Snow Day (`12:00`, `AUTO`, `Snow`): Demand `4235.8 kW`, Light `716.3 kW` (`WEATHER_LOW_LUX`), Solar `94.2 kW`, EV `329.6 kW`, Grid `4141.6 kW`, Tariff `\$0.158/kWh`, Cost `\$654.38/h`, Temp `-1.8°C`, `9.3h` day / `27°` sun.
  - `SPRING` Night (`22:00`, `AUTO`, `Clear`): Demand `2420.7 kW`, Light `578.1 kW`, Solar `0.0 kW`, EV `157.4 kW`, Grid `2420.7 kW`, Tariff `\$0.090/kWh`, Cost `\$217.87/h`.
  - Independent Library Interior `OFF` at `22:00`: `322.4 kW` → `238.4 kW` (exact `-84.0 kW` delta; neighboring buildings unchanged).
- **Accepted Phase 2A PG `16.16` `V3` Evidence**: `Surefire 18/18`, `Failsafe 1/1`, Flyway v`3`, `18` lighting zones, `0.0 kW` drift, disposable DB cleaned, YAML `ON`/`OFF` enum fix, `13/13` live contracts & `20/20` assertions PASS.

## Location-Aware Environmental Sync Evidence (`ADR-0005` — 2026-12-22)

- **Contracts**: `scripts/validate_contracts.py` (`core-api-v1.yaml` `1.3.0`): `5/5 [PASS]`.
- **Java (`core-api`, Temurin 21, H2 PG-mode)**: **`24/24`** Surefire tests PASS (`LocationEnvironmentTest` `3/3`: N/S hemisphere season inversion & solar azimuth, DST-aware `America/New_York` vs `Australia/Sydney`, concurrent `X-Session-Id` isolation, malformed header `400`, WMO mapping, `0.1°` rounding, fallback weather, observed-temp HVAC response).
- **Python (`ai-engine`)**: `ruff check .` clean, `pytest` `4 passed` (`0` regression).
- **Web (`apps/web`, Node `v24.22.3`)**: `eslint .` (`0`/`0`), `tsc --noEmit` (`0`), `vitest run` (`5/5` files, `11/11` tests), `vite build` (`917 ms`, `index-Dm1iO-F-.js` `101.26 kB` gzip, lazy `CampusCanvas-CaUAXLRF.js` `274.44 kB` gzip, `DIST_CLEAN_OF_LOCALHOST`).
- **Live Browser Verification (`1920×1080`, `127.0.0.1:5175` + H2 `127.0.0.1:18082`, `energyiq.weather.enabled=false`, `0` console errors, `0` failed requests)**:
  - Initial auto-sync (`New York, USA` / `ET` / `2026-12-22` / `Northern Hem.`): `SIMULATED · LIVE`, `Winter`, `Clear`, `2°C`, `12:34 ET`, Demand `3,860 kW`, Solar `499 kW`, Grid `3,361 kW`, Battery `50%`, single dropdown arrows on `Season` & `Weather`.
  - City switch to `Sydney, Australia` (`AET`, `2026-12-23`, `Southern Hem.`, `DST`): auto-flipped to `Summer`, `04:34 AET`, Solar `0 kW`, Demand `1,513 kW`, honest `Simulated fallback` notice in popover.
  - Manual `Fall` override → `SIMULATED · EXPLORE` (amber), `Explore scenario: 04:34 AET`, Demand `1,670 kW`, `Sync with My Environment` button restored `Winter` / `12:34 ET` / `SIMULATED · LIVE`.
- **Note**: Live outbound Open-Meteo HTTPS fetch was disabled during the initial `ADR-0005` sandbox preview (`energyiq.weather.enabled=false`); enabled and verified directly against `api.open-meteo.com` in the weather-accuracy pass below.

## Weather Accuracy, 5-State Atmosphere & Fahrenheit Default Evidence (2026-12-22)

- **Root cause confirmed via live Open-Meteo probe (`40.7, -74.0`)**:
  - `2026-12-22T17:30Z`: `{"temperature_2m":7.1,"weather_code":1,"cloud_cover":28,"precipitation":0.00}` — `WeatherProxyService.mapWmoCode(1)` previously mapped WMO `1` ("Mainly clear", `28%` cloud) to `PARTLY_CLOUDY` (`"Cloudy"`), lumped `WMO 45/48` (`FOG`) into `OVERCAST`, and omitted `cloud_cover`/`precipitation` attenuation. *(Timezone approximation maps `America/New_York` visitors to NYC unless a city or ~11 km geolocation is selected.)*
- **Forward-only schema & contracts**: `V5__add_fog_weather_condition.sql` (`V1`–`V4` untouched) expands `chk_simrun_weather` to allow `'FOG'`. `contracts/openapi/core-api-v1.yaml` bumped to `1.4.0` (+`FOG`, `weatherStale`, `cloudCoverPct`, `precipitationMm`, `wmoCode`); `scripts/validate_contracts.py` `5/5 [PASS]`.
- **Regression checks**: Java `core-api` Surefire **`24/24` PASS** (`LocationEnvironmentTest` covers `WMO 1` + `28%` → `CLEAR`, `WMO 45/48` → `FOG`, cloud attenuation delta, `stale == false`); `apps/web` `eslint` `0`/`0`, `tsc --noEmit` `0`, `vitest run` `5/5` files / `11/11` tests (`59°F`/`34°F` + `°F ↔ °C` toggle), `vite build` `927 ms` (`DIST_CLEAN_OF_LOCALHOST`; `index-CEv47TlG.js` `102.76 kB` gzip, lazy `CampusCanvas-BRHtiMrn.js` `274.93 kB` gzip). `scripts/phase1-runtime-acceptance.sh` & `scripts/validate_live_contracts.py` updated for `V5` / `1.4.0` / `24` tests (`bash -n` & `py_compile` OK).
- **Live Open-Meteo + 5-State Browser QA (`127.0.0.1:5175` + `core-api` `127.0.0.1:18082`, `energyiq.weather.enabled=true`, `0` console errors, `0/43` failed requests)**:
  - Live `Winter` + `Sunny` init (`New York, USA`): `SIMULATED · LIVE`, `Live weather` badge, `Open-Meteo live (WMO 0, 15% cloud, 0.0 mm precip)`, `Last updated: 12:47 PM`, clickable `Weather data by Open-Meteo.com` (`CC BY 4.0`). `°F ↔ °C` toggle switched `45°F` (`45.1°F`) ↔ `7°C` (`7.3°C`) and restored `°F`.
  - Observed states (`12:48 ET`, `Winter`, battery `50%`):
    - **Sunny** (`LIVE`): `45°F`, Demand `3,770 kW`, Solar `435 kW`, Grid `3,334 kW` (host-verified `final_step_16.png` after `Sync with My Environment`; zero snow, dormant trees).
    - **Cloudy** (`OVERCAST`, `EXPLORE`): `33°F`, Demand `4,223 kW`, Solar `147 kW`, Grid `4,076 kW` (visible puffy cloud clusters, diffuse sky).
    - **Foggy** (`FOG`, `EXPLORE`): `34°F`, Demand `4,217 kW`, Solar `205 kW`, Grid `4,012 kW` (low mist/fog banks enveloping campus rear).
    - **Rainy** (`RAIN`, `EXPLORE`): `31°F`, Demand `4,230 kW`, Solar `98 kW`, Grid `4,132 kW` (angled rain streaks, dark wet-sheen asphalt).
    - **Snowing** (`SNOW`, `EXPLORE`): `30°F`, Demand `4,234 kW`, Solar `88 kW`, Grid `4,146 kW` (snowflakes, snow-covered terrain/roofs/trees, plowed roads).
  - Note: Only `final_step_16.png` (`Winter` + `Sunny`) is host-verified via `BROWSER_HOST_FACTS`; intermediate `Cloudy`/`Foggy`/`Rainy`/`Snowing` screenshots were captured inside the browser subagent sandbox and visually inspected. Night-time weather rendering is implemented and tinted in `atmosphere.ts`/`WeatherEffects.tsx` (night weather screenshots not yet captured).

## 4-Season Procedural Vegetation Architecture Evidence (2026-12-22)

- **Architecture** (`apps/web/src/features/campus-twin/scene/vegetation/` — zero external assets, zero new deps, permanent tree IDs & positions):
  - `branchGeometry.ts`: Merged multi-level tapered branch skeletons (`oak`, `maple`, `elm`, `flowering`, `conifer` trunk + lower stubs), organic multi-lobe tufted foliage clusters, drooping 18-segment scalloped evergreen whorls, organic scalloped upper snow mantles (`buildConiferSnowCapGeometry`, eliminating striped cone rings), leaf quads, irregular ground drift patches, and spring flower clusters.
  - `treeSpecs.ts`: Deterministic species registry (`6` species across `deciduous`, `flowering`, `evergreen`), building/road/crosswalk clearance checks, staged autumn phenology (`green_gold`, `peak_color`, `thinning`, `sparse`, `bare`), spring leaf-out variety, pathway/entrance flowerbeds, foundation shrubs, and downwind-weighted fallen leaf litter.
  - `CampusVegetation.tsx`: Instanced renderer (~11 draw calls total; `leafClusterRef.count === 0` in Winter, `springFlowerRef.count === 0` outside Spring, `fallPatchRef`/`fallLeafRef`/`fallingLeafRef` `count === 0` outside Fall, `coniferSnowRef.count === 0` unless `snowCap`). `GautamEntrance.tsx` gate wing-wall planters switch per season (pink / green / russet / olive-green / snowy white). `materials.ts` uses feather-edged radial gradients in `createSeasonalLawnTexture` (`repeat 6×6`) eliminating circular tiling.
- **Verification**: `eslint .` (`0`/`0`), `tsc --noEmit` (`0`), `vitest run` **`6/6` files / `15/15` tests PASS** (incl. `vegetation.test.ts` `4/4`: tree determinism, `0` Winter deciduous leaves, `0` Summer blossoms/flowers, all 5 Fall stages + crosswalk-free leaf litter), `vite build` `924 ms` (`index-CGRnZxTU.js` `103.47 kB` gzip, lazy `CampusCanvas-CC5X05yk.js` `282.22 kB` gzip — **`+7.29 kB` gzip** over pre-vegetation baseline).
- **Two-Pass 5-State Browser Visual QA (`127.0.0.1:5175` + H2 `core-api` `127.0.0.1:18082`, `Day` / `12:00 ET`, `0` console errors, `0/41` failed requests)**:
  - **Spring — Sunny**: `2,971 kW` / Solar `995 kW` / Grid `1,976 kW` / `59°F` — fresh light-green canopies, pink & white flowering trees, pathway/entrance flowers, pink gate planters, smooth green lawn.
  - **Summer — Sunny**: `3,354 kW` / Solar `1,044 kW` / Grid `2,311 kW` / `82°F` — denser lush deep-green canopies, green gate planters, zero blossoms/flowers.
  - **Fall — Sunny**: `3,008 kW` / Solar `846 kW` / Grid `2,161 kW` / `62°F` — crimson/orange/amber/gold/green + thinning + bare trees, green evergreens, russet gate planters, clustered fallen leaves under trees/curbs/quad/walls, clear roads & crosswalks.
  - **Winter — Sunny**: `3,862 kW` / Solar `510 kW` / Grid `3,352 kW` / `35°F` — genuinely bare leafless branching trunks (zero brown spheres), green evergreens, olive/beige/golden-brown dormant grass, olive-green gate planters, zero snow, longer winter shadows.
  - **Winter — Snowing**: `4,236 kW` / Solar `92 kW` / Grid `4,144 kW` / `29°F` — bare branches, organic scalloped snow caps on evergreens (zebra rings removed), snowy white gate planters, falling snowflakes, plowed dark roads & crosswalks (**host-verified** `final_step_30.png`).

## Courtyard, Clock Tower & Shortened Entrance Refinements (2026-12-22)

- **Open central quadrangle**: Increased building separation (`MaterialsResearchLab` `z=-41.5`, `CentralLibrary` `z=-17.2`, `FoundersAdminHall` `z=23.6`), centered symmetrical open quad at `z=5.2` (circular ring, N–S axial, E–W cross, and diagonal X walkways, fountain, `8` wood-and-iron benches, seasonal flowerbeds), pushed quad trees to outer perimeter, and elevated default overview camera to `[-3, 72, 108] → [-3, 1.5, 5.0]`.
- **Administration Hall classical clock tower**: Added brick shaft + limestone trims + cream dial stage + 4 brass-bezeled clock faces with movable hour/minute hands (`lib/clockHands.ts`, synced directly to `pendingMinutes ?? sim?.timeOfDayMinutes`), octagonal belfry cupola, slate-verdigris spire, and gold finial. Nighttime dial illumination ties to existing `lzn-adm-exterior` (`0` double-counted load). Label anchored at `[0, 1.5, 30.2]` below the clock & portico; focus camera adjusted to `[15, 19.5, 52] → [0, 11.8, 23.6]` for full spire headroom.
- **Shortened foreground approach road**: Trimmed `approach_south` from `z=78` to `z=61` (`gate_approach_south` node + streetlights synced), keeping full `GAUTAM UNIVERSITY` gate, crosswalks, curved boulevard, parking/EV access, and `EV_ROUTES` intact; `solar-feeder-east` adjusted to `z=31.8` clear of Admin Hall steps; `CampusFallback2D.tsx` synced.
- **Bug fixed during QA**: Cleared stale `pendingMinutes` preview in `CampusPage.tsx` whenever authoritative `sim.timeOfDayMinutes` updates (fixes `Day`/`Night` presets leaving the old slider time visible).
- **Verification**: `eslint .` (`0`/`0`), `tsc --noEmit` (`0`), `vitest run` **`7/7` files / `19/19` tests PASS** (incl. `clockHands.test.ts` `4/4`: `12:00`, `13:45`, `10:15`, `16:45`, wrap-around), `vite build` `979 ms` (`CampusCanvas-C8aEf78_.js` `283.42 kB` gzip). Browser QA (`0` console errors, `0/41` failed requests): verified `10:15` (`3` / past `10`), `16:45` (`9` / between `4` & `5`), direct `10:15 → Night (22:00 ET)` illuminated clock face (**host-verified** `final_step_56.png`), elevated overview open courtyard, shortened entrance approach, and Fall/Winter vegetation preserved. *(Note: embedded browser webview rendered at `1280×800` layout despite `1920×1080` resize request.)*

- **Expanded open central courtyard framing (2026-12-22)**: Shifted `CentralLibrary` to `z=-21.2` and `MaterialsResearchLab` to `z=-42.2` (`FoundersAdminHall` preserved at `z=23.6` with clock tower & shortened approach road untouched), widening and deepening the quadrangle (`z=3.6`, `29.4 m` clear span, lawn `r=15.8`, ring `9.4–11.4`, benches `r=7.9`, outer flowering trees widened to `±18.0–18.6`). Added inner-loop crosswalk guard on curbside fall leaf litter (`treeSpecs.ts`), updated `solar-feeder-east`, `CampusFallback2D.tsx`, and overview camera to `[-19, 82, 114] → [-6.5, 1.5, 4.5]`. Verified `7/7` Vitest files / `19/19` tests, `eslint`/`tsc`/`vite build` (`CampusCanvas-LFwuzpE-.js` `283.42 kB` gzip), `0` console errors, `0/43` failed requests, **`13/13` labels** (incl. `Substation`), unobstructed blue courtyard fountain, full gate, and shortened approach road (**host-verified** `final_step_16.png`).

- **Straight-facing axis, 31 m courtyard & `Campus · Energy Activity` panel (2026-12-22)**: Centered camera straight along `x=0` (`[0, 90, 120] → [0, 1.5, 2.0]`), expanded open quadrangle (`CentralLibrary` `z=-22.8`, `MaterialsResearchLab` `z=-42.5`, quad `z=2.9`, `r=16.8`, ring `9.8–12.0`, N–S `31.4 m`, benches `r=8.4`), tightened clock tower spire (`y=19.62 m`) matching stately reference proportions, added zero-dep **Campus · Energy Activity** campus-wide grid utilization meter + compact 24h SVG Demand/Solar/Grid trend chart (`lib/energyActivity.ts`, `controls/CampusEnergyActivityPanel.tsx`, honest `Calculated 24h profile (SIMULATED) · N recorded samples` provenance, asset-specific utilization bars + seeded Battery disclaimer), and switched spacious sidebar padding to `min-[1440px]:` (defaulting lighting modes collapsed). Verified `eslint`/`tsc`/`vitest run` **`8/8` files / `23/23` tests PASS** (incl. `energyActivity.test.ts` `4/4`), `vite build` `939 ms` (`index-Hm7saH5A.js` `107.21 kB` gzip; lazy `CampusCanvas-JCcqTVrm.js` `283.38 kB` gzip), `0` console errors, `0/43` failed requests, `13/13` labels, **zero sidebar scrollbar** at `1280×800`, and responsive updates (`Spring 12:00` `40%` → `Winter 22:00` `62%`, Solar `0 kW`, `3` recorded samples; **host-verified** `final_step_32.png`).

## Owner-Verified Phase 2 PostgreSQL 16 `V5` & Live Open-Meteo Evidence (2026-12-22)

- **Host-executed runtime acceptance** (`./scripts/phase1-runtime-acceptance.sh`): Owner reported **`ALL_PHASE1_AND_PHASE2_V4_LOCAL_RUNTIME_CHECKS=PASS`** *(script banner/comments still printed `V4` during that run; corrected post-run to `V5` / OpenAPI `1.4.0` without changing any assertions).*
  - Asserted inside the executed script: `flywaySchemaVersion == "5"`, `1` campus, `14` assets, `14` links, `7` scenarios, `20` lighting zones, `4,975.44 <= 5,000.00 kW`, `0.0 kW` double-counting drift, `core-api-v1.yaml` `1.4.0`, `24/24` Surefire (H2 isolated), `1/1` Failsafe `PostgresMigrationIT`, `core-api` restart persistence, `ai-engine` degraded mode `<= 3000 ms`, and recovery.
- **Independent PostgreSQL inspection**: Owner confirmed all five Flyway migrations (`V1`–`V5`, including `V5__add_fog_weather_condition.sql`) applied cleanly.
- **Live Docker outbound Open-Meteo probe**: Owner confirmed `weatherSource="EXTERNAL_OPEN_METEO"`, `weatherCondition="CLEAR"`, `weatherStale=false`, `outdoorTempC=4.9`.
- **Existing workload protection**: Owner confirmed `open-webui` remained unchanged.
- *Provenance note*: Summary recorded verbatim from owner-provided verification output; raw script stdout, disposable IT DB name, and additional weather fields (`cloudCoverPct`, `precipitationMm`, `wmoCode`) were not pasted into this session.

## Phase M2: Campus Architecture, Vegetation & Draw-Call Modernization (2026-12-22)

- **Scope & Governance**: Reconciled `specs/004-3d-campus-modernization/` (`spec.md`, `plan.md`, `tasks.md`), `docs/adr/0006-hybrid-glb-pbr-campus-rendering.md`, and `docs/ASSETS_LICENSES.md` (`M2-T001`–`M2-T009`). Preserved unified auto-managed day/night rendering (`Balanced` Day / HDR `High` Night smooth interpolation) with zero visible UI quality selector, while adding internal `?quality=low|balanced|high` URL benchmark override in `apps/web/src/features/campus-twin/lib/renderingConfig.ts`.
- **9 Original Meshopt Architectural GLBs (`tools/blender/build_m2_campus_architecture.py`)**: Exported beveled, triplanar-UV-mapped `.glb` structures (`admin-hall.glb` `448 KB`, `library.glb` `445 KB`, `engineering-hall.glb` `72 KB`, `science-complex.glb` `727 KB`, `research-lab.glb` `207 KB`, `residence-north.glb` `318 KB`, `residence-south.glb` `364 KB`, `sports-center.glb` `120 KB`, `entrance-gateway.glb` `98 KB`; **total `15` `.glb` assets = `3.1 MB`** + `1.3 MB` offline decoders). Enhanced in Three.js via 4 shared procedural masonry/stone/slate/PV PBR texture sets (`architecturalMaterials.ts` + `materials.ts`) while preserving live `BuildingWindowGrid`, clock hands, exterior `SconceStrip`, `solar-eng-roof`, rooftop solar, and seasonal planters.
- **Vegetation, Landscape & Timeline Reliability**: Upgraded `CampusVegetation.tsx` + `branchGeometry.ts` with botanical alpha-tested leaf-sprig crown clusters, 24-segment scalloped conifer boughs, bark PBR normal/roughness maps, root contact-shadow decals, `!reducedMotion` GPU wind sway, selective close-up border grass tufts, winter bare deciduous preservation (no forced snow), and weather-driven snow caps. Added turf PBR maps, paver PBR courtyard walkways, and 8 curbed mulch flowerbeds (`CampusGrounds.tsx`). Fixed timeline slider `Range.setEnd` `IndexSizeError` in `TwinControlsBar.tsx` (`select-none`, `onPointerUp`, drag-selection guard).
- **Draw-Call Optimization (`1,360 -> 724`, `-46.8%`) & Benchmark Results (`1440×900`, M4 Pro)**:
  - **M2 BEFORE (`Overview`, `Spring / Sunny / 12:00`)**: `61 fps` (`16.5 ms` avg), **`1,360` draw calls**, `1,028,138 tris`, `657 geo / 50 tex`, `111.9 MB` heap.
  - **M2 AFTER (`Unified Adaptive`)**: `57–61 fps` (`16.5–17.7 ms` avg), **`724` draw calls** (`970,314 tris`, `297 geo / 83 tex`), `1010.2 ms` cold / `167.6–308.8 ms` warm 15-GLB load, `106.5 MB` heap, `0` console/timeline/network errors.
  - **URL Benchmark Tiers**: `?quality=low` (`60 fps`, `714` calls, `842,014 tris`, `124.3 MB`); `?quality=balanced` (`60 fps`, `724` calls, `970,754 tris`, `185.4 MB`); `?quality=high` (`61 fps`, `724` calls, `970,754 tris`, `122.7 MB`).
  - **WebGL-Disabled Fallback**: Verified headless Chromium (`--disable-webgl --disable-3d-apis`) renders `CampusFallback2D` cleanly (`2D Accessible Campus View active (WebGL unavailable)`).

## Remaining Pending Items

- **Phase 2 Git checkpoint**: Ready for owner review & commit using the staging plan (keeps `specs/003-ev-movement-charging/` separate from the Phase 2 checkpoint).
- **Phase 3A implementation** (`specs/003-ev-movement-charging/`): Begins after owner reviews/commits the Phase 2 Git checkpoint.
- **In-browser `requestAnimationFrame` FPS / frame-time trace**: **`UNVERIFIED`** (`webview_browser` does not support `page.evaluate()` rAF timing).
- **Playwright Chromium visual regression suite**: Visual inspection performed via built-in browser subagent screenshots; dedicated automated Playwright baseline + full Prometheus/Grafana observability qualification scheduled for Phase 6 (protecting disk headroom).
- **Original external prompt collection**: Not present in repository; `docs/PRODUCT.md` reflects the `2026-12-22` brief baseline plus the approved `002` campus/lighting additions.
