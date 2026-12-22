---
description: "Dependency-ordered Phase 2A Vertical Slice implementation tasks for EnergyIQ"
---

# Tasks: EnergyIQ Phase 2A — Immersive 3D Campus Vertical Slice

**Input**: Design documents from `/specs/002-campus-twin-lighting/`
**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/README.md](./contracts/README.md), [quickstart.md](./quickstart.md), [ADR-0004](../../docs/adr/0004-procedural-3d-campus-rendering.md)

**Scope Boundary**: **Phase 2A vertical slice ONLY** — Gautam University entrance, `bld-engineering` (Raman Engineering Hall + `solar-eng-roof` rooftop PV), immediate grounds/courtyard/trees/streetlights/pathways, Day/Night + 24h clock + `AUTO`/`ON`/`OFF` lighting backed by `V3`, `Campus`/`Assets`/`Operations` pages, non-WebGL 2D fallback, rendered Day/Night screenshots, and measured bundle/perf/a11y evidence. Remaining 11 campus assets, seasonal/weather UI controls, Energy/Analytics mode switchers, and WebSocket streaming (`US4`) remain deferred to Phase 2B / Phase 3.

**Format**: `- [ ] [TaskID] [P?] [Story?] Description with file path`
- **[P]**: Parallelizable (different files, no dependencies on incomplete tasks).
- **[Story]**: Maps task to user stories in `spec.md` (`[US1]` Campus exploration & pages, `[US2]` 24h clock & solar atmosphere, `[US3]` Authoritative lighting load & fixtures).
- Constrained fields cite canonical definitions in `data-model.md` (`Entity.field`).

---

## Phase 1: Gate, Contracts & Verified Dependencies

**Purpose**: Verify Phase 1 hosted CI gate (`T038`), extend `core-api-v1.yaml` contract (`1.1.0`), and install verified project-local 3D dependencies only after CI passes.

- [X] T001 Confirm hosted GitHub Actions CI & Maven `osv-scanner` (`T038`) passed via owner-supplied `gh run list` / `gh run view` output, then update `specs/001-energyiq-foundation/tasks.md` and `docs/PROGRESS.md` *(VERIFIED PASS: run `50988006272` on `eeb7bd6`)*
- [X] T002 [P] Extend `contracts/openapi/core-api-v1.yaml` (`1.0.0` → `1.1.0`, additive backwards-compatible) with `GET /api/v1/lighting/zones`, `GET /api/v1/simulation/lighting`, `PUT /api/v1/simulation/lighting`, and `POST /api/v1/simulation/lighting/reset` matching `specs/002-campus-twin-lighting/contracts/README.md` (depends on T001)
- [X] T003 [P] Check disk headroom (`df -h`), verify React `^19.0.0` + Vite `7.3.8` peer compatibility for `three`, `@types/three`, and `@react-three/fiber` v9 via `npm view`, install only reviewed project-local packages via `.tools/node/bin` updating `apps/web/package.json` and `apps/web/package-lock.json`, and run `npm audit --audit-level=high` (depends on T001) *(installed `three@0.188.0`, `@react-three/fiber@9.8.2`, `@types/three@0.188.0`; `41 GiB` free; `0 vulnerabilities`)*

---

## Phase 2: Foundational Schema, Navigation Shell & Environment Layer

**Purpose**: Blocking persistence schema (`V3`), API types/client, SPA route shell preserving Phase 1 views, and extensible environment types/palettes.

- [X] T004 Create forward-only migration `services/core-api/src/main/resources/db/migration/V3__lighting_zone_foundation.sql` preserving `V1`/`V2` untouched and seeding all 18 static `lighting_zone` rows (`ON CONFLICT DO NOTHING`) plus mutable `simulation_run` and `lighting_zone_state` tables with constraints citing `data-model.md`: `LightingZone.id`, `LightingZone.campusId`, `LightingZone.assetId`, `LightingZone.feederLinkId`, `LightingZone.name`, `LightingZone.zoneType`, `LightingZone.fixtureCount`, `LightingZone.fixtureRatedW`, `LightingZone.ratedPowerKw`, `LightingZone.defaultMode`, `LightingZone.defaultDimPct`, `LightingZone.egressMinPct`, `LightingZone.scheduleProfile`, `LightingZone.occupancyCoupled`, `LightingZone.daylightResponsive`, `LightingZone.duskElevationDeg`, `LightingZone.weatherLuxThreshold`, `LightingZone.provenance`; `SimulationRun.id`, `SimulationRun.campusId`, `SimulationRun.scenarioId`, `SimulationRun.randomSeed`, `SimulationRun.season`, `SimulationRun.dayOfYear`, `SimulationRun.weatherCondition`, `SimulationRun.timeOfDayMinutes`, `SimulationRun.campusLightingMode`, `SimulationRun.sequence`, `SimulationRun.status`, `SimulationRun.updatedAt`, `SimulationRun.provenance`; `LightingZoneState.runId`, `LightingZoneState.zoneId`, `LightingZoneState.overrideMode`, `LightingZoneState.isManualOverride`, `LightingZoneState.effectiveMode`, `LightingZoneState.activeDimPct`, `LightingZoneState.activePowerKw`, `LightingZoneState.triggerReason`, `LightingZoneState.sequence`, `LightingZoneState.simulationTimeLabel`, `LightingZoneState.updatedAt`, `LightingZoneState.provenance` (depends on T002)
- [X] T005 [P] Add `LightingZone` JPA entity, repository, DTOs, query service, and `GET /api/v1/lighting/zones` controller under `services/core-api/src/main/java/com/energyiq/core/lighting/` mapping all `LightingZone.*` fields cited from `data-model.md` (depends on T004)
- [X] T006 [P] Add `apps/web/src/types/api.ts` and `apps/web/src/lib/api/client.ts` additive types/methods (`getLightingZones`, `getSimulationLighting`, `updateSimulationLighting`, `resetSimulationLighting`) matching `contracts/openapi/core-api-v1.yaml` `1.1.0` (depends on T002, T003)
- [X] T007 [P] Implement lightweight History API router `apps/web/src/app/useAppRoute.ts`, move Phase 1 views into `apps/web/src/pages/AssetsPage.tsx` and `apps/web/src/pages/OperationsPage.tsx`, and update `apps/web/src/app/App.tsx` with compact navigation (`Campus` default `/`, `Assets` `/assets`, `Operations` `/operations`) and zero unfinished Forecast/Optimization/Analytics controls (depends on T003)
- [X] T008 [P] Create extensible environment interfaces (`Season`, `WeatherCondition`, `DaylightBand`, `EnvironmentState`) and deterministic day/dawn/sunset/night atmosphere palette resolvers in `apps/web/src/features/campus-twin/environment/types.ts` and `apps/web/src/features/campus-twin/environment/atmosphere.ts` (depends on T003)

**Checkpoint**: `V3` schema & static zone catalog ready; SPA routes preserve Phase 1 functionality; environment architecture extensible for Phase 2B.

---

## Phase 3: User Story 2 — Solar Geometry & 24-Hour Clock Engine (Priority: P1)

**Goal**: Provide deterministic backend solar elevation/azimuth, sunrise/sunset, and daylight-band calculation (`40.0° N` synthetic reference) driving the 24-hour simulation clock (`Day` / `Night` / continuous slider).

**Independent Test (`US2`)**: Verify `SolarGeometryCalculatorTest` confirms Summer (`~15.0 h`) vs. Winter (`~9.3 h`) daylight difference `>= 5 h`, Spring `dayOfYear=110` (`~13.2 h`), deterministic elevation/azimuth angles, and `atmosphere.test.ts` confirms distinct Day/Dawn/Sunset/Night palettes.

- [X] T009 [P] [US2] Write deterministic unit tests verifying synthetic `40.0° N` sunrise/sunset, seasonal daylight shift (`>= 5 h`), solar elevation/azimuth, and daylight bands in `services/core-api/src/test/java/com/energyiq/core/simulation/SolarGeometryCalculatorTest.java`
- [X] T010 [P] [US2] Write unit tests for sky/sun/fog/ambient palette progression across Night, Dawn, Day, and Sunset in `apps/web/src/features/campus-twin/__tests__/atmosphere.test.ts` (depends on T008)
- [X] T011 [US2] Implement pure deterministic `SolarGeometryCalculator.java` in `services/core-api/src/main/java/com/energyiq/core/simulation/SolarGeometryCalculator.java` (zero Spring/DB deps) (depends on T009)

---

## Phase 4: User Story 3 — Authoritative Campus Lighting State & Electrical Load (Priority: P1)

**Goal**: Persist and compute deterministic vertical-slice lighting state (`lzn-eng-interior`, `lzn-eng-exterior`, `lzn-campus-streets`, `lzn-campus-pathways`) with explicit SI units (`kW`, `W`, `%`) and strictly **`0.0 kW` double-counting** against `bld-engineering` (`850.0 kW`).

**Independent Test (`US3`)**: At `22:00`, switching `AUTO` → `ON` → `OFF` updates `activeDimPct` and `activePowerKw` strictly for lighting zones (`nonLightingBaseKw` invariant), manual overrides persist across clock transitions, invalid inputs return `400` `ErrorResponse`, and `PostgresMigrationIT` proves `V3` constraints on real PostgreSQL 16.

- [X] T012 [P] [US3] Write unit tests verifying `0.0 kW` double-counting (`697.0 + 136.0 + 17.0 == 850.0 kW`), `AUTO`/`ON`/`OFF` demand deltas, closed-building `10%` egress minimum, and manual override persistence across sunrise/sunset in `services/core-api/src/test/java/com/energyiq/core/simulation/LightingDemandCalculatorTest.java`
- [X] T013 [P] [US3] Write WebMVC contract/validation tests for `GET /api/v1/lighting/zones`, `GET/PUT /api/v1/simulation/lighting` (`400` on out-of-range clock or unknown zone ID), and `POST /api/v1/simulation/lighting/reset` in `services/core-api/src/test/java/com/energyiq/core/simulation/SimulationLightingControllerTest.java`
- [X] T014 [US3] Implement pure deterministic `LightingDemandCalculator.java` in `services/core-api/src/main/java/com/energyiq/core/simulation/LightingDemandCalculator.java` (depends on T011, T012)
- [X] T015 [US3] Create `SimulationRunEntity.java`, `LightingZoneStateEntity.java`, repositories, and `SimulationDtos.java` under `services/core-api/src/main/java/com/energyiq/core/simulation/` mapping all `SimulationRun.*` and `LightingZoneState.*` fields cited in `data-model.md` (depends on T004)
- [X] T016 [US3] Implement transactional `SimulationLightingService.java` and `SimulationLightingController.java` under `services/core-api/src/main/java/com/energyiq/core/simulation/` implementing `contracts/openapi/core-api-v1.yaml` `1.1.0` (depends on T005, T013, T014, T015)
- [X] T017 [US3] Update `services/core-api/src/test/java/com/energyiq/core/campus/PostgresMigrationIT.java` to assert Flyway schema version `3`, `18` `lighting_zone` rows, `bld-engineering` zero double-counting, invalid `zone_type`/`asset_id` CHECK rejection, and `rated_power_kw` formula CHECK rejection on real PostgreSQL 16 *(code updated; host PG 16 execution pending in T031)* (depends on T004, T016)
- [X] T018 [P] [US3] Display `bld-engineering` lighting-zone carve-out summary (`697.0 kW` base + `136.0 kW` interior + `17.0 kW` exterior = `850.0 kW`, `SIMULATED`) cleanly on `apps/web/src/pages/AssetsPage.tsx` (depends on T006, T007)

---

## Phase 5: User Story 1 — Immersive 3D Campus Vertical Slice & Accessible Twin UI (Priority: P1 🎯 MVP)

**Goal**: Build the lazy-loaded procedural 3D Gautam University vertical slice with recognizable entrance signage, articulated Raman Engineering Hall + rooftop solar PV, instanced context (trees, streetlights, pathway bollards, courtyard), bounded orbit/pan/zoom/focus/`Reset View`, synchronized DOM controls, and functional non-WebGL 2D SVG fallback.

**Independent Test (`US1`)**: Open `/` desktop (`1280×720`) & mobile (`390×844`); verify immediate interactive entrance perspective (no forced intro), smooth selection/focus/`Reset View`, Day (`12:00`) vs. Night (`22:00`, `AUTO` vs. `OFF`) lighting parity between 3D windows/lamps and backend `kW` readouts, keyboard-only operation, `prefers-reduced-motion`, and non-WebGL fallback usability.

- [X] T019 [P] [US1] Create shared procedural PBR material palette and `CanvasTexture` signage/disposal utilities in `apps/web/src/features/campus-twin/scene/materials.ts` (zero external images/fonts) (depends on T003)
- [X] T020 [P] [US1] Build **Gautam University Entrance** (architectural gateway arch, masonry piers, procedural `GAUTAM UNIVERSITY` signage, arrival plaza pavers, bollards) in `apps/web/src/features/campus-twin/scene/GautamEntrance.tsx` (depends on T019)
- [X] T021 [P] [US1] Build **`bld-engineering` (Raman Engineering Hall)** (plinth, double-height glazed entrance canopy, 3-floor articulated masonry/fin facade, `InstancedMesh` individual windows mapped to `lzn-eng-interior.activeDimPct`, cornice/mechanical penthouse/skylight, exterior sconces mapped to `lzn-eng-exterior.activeDimPct`, and south-tilted `solar-eng-roof` rooftop PV array) in `apps/web/src/features/campus-twin/scene/RamanEngineeringHall.tsx` (depends on T019)
- [X] T022 [P] [US1] Build **Campus Grounds & Outdoor Lighting** (approach road + lane markings, curbs, pedestrian promenade, landscaped courtyard with seating wall & specimen tree, `InstancedMesh` deciduous trees, streetlights mapped to `lzn-campus-streets.activeDimPct`, and pathway bollards mapped to `lzn-campus-pathways.activeDimPct`) in `apps/web/src/features/campus-twin/scene/CampusGrounds.tsx` (depends on T019)
- [X] T023 [P] [US1] Build direct Three.js `OrbitControls` rig (`CameraRig.tsx`) with inviting entrance arrival framing, bounded orbit/pan/zoom, smooth `Focus Building` lerp (instant jump when `prefers-reduced-motion: reduce`), `Reset View`, and **no forced intro animation** in `apps/web/src/features/campus-twin/scene/CameraRig.tsx` (depends on T003)
- [X] T024 [US1] Assemble lazy-loaded `CampusCanvas.tsx` (`<Canvas frameloop="demand" dpr={[1, 2]} shadows>`, single solar-vector directional light + sky/ambient/hemisphere driven by `atmosphere.ts`, `ErrorBoundary`, `webglcontextlost` fallback trigger) in `apps/web/src/features/campus-twin/scene/CampusCanvas.tsx` (depends on T008, T020, T021, T022, T023)
- [X] T025 [P] [US1] Build functional **non-WebGL 2D SVG fallback** (`CampusFallback2D.tsx`) showing gateway, road, courtyard, Raman Engineering Hall, `solar-eng-roof`, streetlights/pathways, day/night atmosphere, and identical selection/lighting-state bindings in `apps/web/src/features/campus-twin/fallback/CampusFallback2D.tsx` (depends on T008)
- [X] T026 [P] [US1] Build synchronized accessible DOM controls (`TwinControlsBar.tsx`: `Day`, `Night`, 24h clock slider, `Auto`/`On`/`Off`, `Focus Building`, `Reset View`) and `AssetInspector.tsx` (keyboard asset selector, per-zone `AUTO`/`ON`/`OFF` override, explicit `kW` / `%` / `SIMULATED` readouts, `aria-live="polite"`) in `apps/web/src/features/campus-twin/controls/` (depends on T006)
- [X] T027 [US1] Wire lazy-loaded `CampusCanvas` + `CampusFallback2D` + `TwinControlsBar` + `AssetInspector` into `apps/web/src/pages/CampusPage.tsx` (default `/` homepage occupying primary viewport) and register routes in `apps/web/src/app/App.tsx` (depends on T007, T024, T025, T026)
- [X] T028 [US1] Add Vitest + RTL regression suite in `apps/web/src/features/campus-twin/__tests__/CampusTwin.test.tsx` covering `Campus`/`Assets`/`Operations` navigation, absence of unbuilt controls, `Day`/`Night` + `Auto`/`On`/`Off` backend delta updates, building selection/focus/`Reset View`, `prefers-reduced-motion`, and non-WebGL 2D fallback (depends on T027)

---

## Phase 6: Verification, Visual Inspection & Owner Review Handoff

**Purpose**: Measure real bundle sizes, run full regression suites, capture & visually inspect actual Day/Night rendered screenshots, and stop for owner visual review before Phase 2B.

- [X] T029 Run full validation suite (`validate_contracts.py`, Java `./mvnw test`, Python `ruff`/`pytest`, web `lint`/`typecheck`/`test`/`build`), record **actual** lazy-chunk sizes (raw + gzip), and verify `npm audit --audit-level=high` (depends on T016, T017, T018, T028)
- [X] T030 Capture and visually inspect **actual rendered screenshots** of Day (`12:00`, `AUTO`) and Night (`22:00`, `AUTO` and `OFF`), desktop (`1280×720`) and mobile (`390×844`), plus non-WebGL fallback; fix any visual/contrast/proportion defects and re-verify *(fixed CORS `PUT`/`POST`/`OPTIONS`, `<Canvas>` `150px` collapse, daytime glazing tint, grass striping, arrival framing, compact inspector, Focus Hall angle; 0 console errors)* (depends on T029)
- [X] T031 Run/prepare owner-executed real PostgreSQL 16 `PostgresMigrationIT` (`V3`) + live `validate_live_contracts.py` check (`open-webui:3000` preserved), update `docs/PROGRESS.md`, and deliver the 15-section Phase 2A report *(VERIFIED PASS: PG `16.16`, Flyway v`3`, Surefire `18/18`, Failsafe `1/1`, `18` zones, `0.0` drift, DB cleaned, YAML `ON`/`OFF` fixed & `13/13` live endpoints + `20/20` assertions PASS)* (depends on T030)

---

## Phase 7: Phase 2B + 2C — Complete 14-Asset Campus, 20-Zone Lighting & 4-Season Simulation *(Gated on T031 PASS)*

- [X] T032 Extend `contracts/openapi/core-api-v1.yaml` (`1.1.0` → `1.2.0`) with `RECREATION` category, `DIM` override mode, `GET/PUT /api/v1/simulation/campus`, and `POST /api/v1/simulation/campus/reset` *(quoted `"AUTO"`, `"ON"`, `"OFF"`, `"DIM"`; `validate_contracts.py` `5/5 [PASS]` incl. YAML bool-scalar guard)* (depends on T031)
- [X] T033 Create forward-only `services/core-api/src/main/resources/db/migration/V4__campus_sports_center.sql` (`bld-sports-center`, `lnk-grid-sports`, `lzn-sports-interior`/`exterior`, `bld-science` rename, `dim_override_pct` column, `RECREATION` check constraint; `4,975.44 / 5,000.00 kW` headroom) and update `AssetCategory`, `CampusSeedTest`, `PostgresMigrationIT` (`V4`, `14` assets, `14` links, `20` zones) *(code & H2 tests PASS; host PG 16 `V4` execution pending in T038)* (depends on T032)
- [X] T034 Implement `SeasonalProfileCalculator.java` & full-campus 20-zone simulation (`CampusSimulationService`, `CampusSimulationController`, `AUTO`/`ON`/`OFF`/`DIM`, `Snow` restricted to `WINTER`, solar PV + weather lux + TOU tariff `USD/kWh` + `USD/h`, unit & WebMVC tests) *(`21/21` Surefire PASS)* (depends on T033)
- [X] T035 Expand procedural 3D campus masterplan (`apps/web/src/features/campus-twin/scene/buildings/` + `energy/` + `environment/`) with all 8 distinct buildings (Admin clock cupola, Engineering Hall, Curie Science skybridge, Materials Research Lab, Library rotunda dome, North & South pitched-roof Residences, Sports Center barrel-vault gym), `solar-west-canopy`, `ev-west-hub`, `ev-south-hub`, `bess-central-01`, `grid-main-substation`, connected roads/quad/parking/courtyard/athletic plaza, 4-season foliage/ground/snow, and weather overlays (`prefers-reduced-motion` safe) (depends on T032)
- [X] T036 Upgrade `CameraRig.tsx`, `CampusPage.tsx`, `TwinControlsBar.tsx`, `AssetInspector.tsx`, and `CampusFallback2D.tsx` with elevated full-campus overview camera, top-right **Season selector**, weather selector, `AUTO`/`ON`/`OFF`/`DIM` controls (campus-wide + independent per building/outdoor zone), asset jump selector, campus summary bar (`kW`, `USD/kWh`, `USD/h`, `°C`, `SIMULATED`), and context-sensitive right inspector (depends on T034, T035)
- [X] T037 Update `AssetsPage.tsx`, `validate_contracts.py`, `validate_live_contracts.py`, and `scripts/phase1-runtime-acceptance.sh` for `V4` (`14` assets, `14` links, `20` zones, `21` Surefire tests); run full backend/frontend/AI regression suites, Vitest seasonal/independent-lighting tests, and Vite bundle measurement *(`index 95.10 kB` gzip, lazy `CampusCanvas 269.19 kB` gzip, `DIST_CLEAN_OF_LOCALHOST`)* (depends on T036)
- [X] T038 Capture & inspect actual rendered screenshots across **Spring, Summer, Fall, Winter** (Day & Night), independent lighting toggles, mobile (`390×844`), and non-WebGL fallback; record measured performance & seasonal energy comparison table; STOP for owner visual/functional acceptance *(CLOSED 2026-12-22: owner-verified PG 16 `V5` runtime acceptance PASS + live Open-Meteo `EXTERNAL_OPEN_METEO` / `CLEAR` / `4.9°C` / `weatherStale=false`; `open-webui` unchanged; `rAF` FPS & automated Playwright baseline tracked in Phase 6)* (depends on T037)
- [X] T039 Location-aware, session-isolated environmental sync (`ADR-0005`, OpenAPI `1.3.0`): `LocationCatalog`, `WeatherProxyService` (Open-Meteo CC BY 4.0, `0.1°` privacy rounding, `256`-entry `15m` cache, graceful fallback), hemisphere/DST-aware `SolarGeometryCalculator.computeAtLocation` & `SeasonalProfileCalculator.resolveSeasonForLocation`, per-tab `X-Session-Id` isolation, auto local-clock progression, optional ~11 km geolocation & 10-city popover, `Explore scenario` / `Sync with My Environment`, `24/24` Java Surefire tests + frontend regression tests *(verified in browser & owner Docker live Open-Meteo probe)*
- [X] T040 Weather accuracy (`V5__add_fog_weather_condition.sql`, OpenAPI `1.4.0`, `°F` default + `°F`/`°C` toggle, 5-state atmosphere, stale cache flag), 4-season procedural vegetation (`vegetation/`), courtyard/clock-tower/shortened-entrance refinements, straight-facing axis + `Campus · Energy Activity` panel (`8/8` Vitest files / `23/23` tests, `24/24` Java Surefire, `5/5` contracts), and `V5` banner reconciliation in acceptance scripts *(accepted for Phase 2 Git checkpoint)*

---

## Dependencies & Execution Order

- **T001 (`T038` hosted CI gate)** blocks ALL package installs and application code (`T002`–`T031`).
- **T002 → T004 → T005/T015 → T016 → T017** (backend vertical slice) runs cleanly in parallel with **T003 → T006/T007/T008 → T019–T023 → T024/T025/T026 → T027 → T028** (frontend 3D vertical slice).
- **T029 → T030 → T031** close Phase 2A and **STOP** for owner visual review.

## Notes

- Zero tasks construct the remaining 11 campus buildings, add seasonal/weather UI controls, add Forecast/Optimization/Analytics controls, or touch `services/ai-engine/`.
- Zero tasks install `@react-three/drei`, Hallmark, AWS/Terraform, Kafka/Redis/Kubernetes, or external `.glb`/map-tile assets.
- Never claim `T038`, screenshots, FPS, bundle sizes, or PostgreSQL `V3` IT passed without concrete recorded evidence.
