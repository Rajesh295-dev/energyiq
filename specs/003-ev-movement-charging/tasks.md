---
description: "Dependency-ordered Phase 3A implementation tasks for EnergyIQ EV movement and charging simulation"
---

# Tasks: Phase 3A — Backend-Authoritative EV Movement & Charging Simulation

**Input**: Design documents from `/specs/003-ev-movement-charging/`
**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/README.md](./contracts/README.md), [quickstart.md](./quickstart.md)

**Scope Boundary**: **Phase 3A ONLY** — backend-authoritative EV 8-state lifecycle, road-graph routing, exclusive charging across **all 26 configured ports** (`ev-west-hub`: `16`/`350 kW`; `ev-south-hub`: `10`/`220 kW`), zero double-counting charging physics, approved **no-`V6`** in-memory session model, plain RFC 6455 WebSocket (`ADR-0003`) with idle-zero ticker, lightweight procedural 3D vehicles with night lights, **compact homepage sidebar** (inline expandable activity rows with zero repeated names/badges, compact **`Campus · Energy Activity`** meter/capacity/miniature trend graph, and **`Live EV Activity`** beneath showing up to `4` active/recent vehicles, with contained responsive scrolling), **dedicated `Monitor` page (`/monitor`)** with comprehensive analytics & larger charts, preserved **`Assets`** & **`Operations`** pages, **essential low-cardinality Micrometer/Prometheus instrumentation** (full Prometheus/Grafana qualification in Phase 6), 2D fallback parity, and a separately labeled deterministic test fixture. **Excluded**: student movement, dynamic `bess-central-01` dispatch, `V6` migration, Prometheus/Grafana containers (Phase 6), Phase 3B playback, ML forecasting (Phase 4), optimization/MCP (Phase 5), deployment (Phase 7), paid services, unrelated dependencies.

**Format**: `- [ ] [TaskID] [P?] [Story?] Description with file path`
- **[P]**: Parallelizable (different files, no dependencies on incomplete tasks).
- **[Story]**: Maps to user stories in `spec.md` (`[US1]` Movement & 3D vehicles, `[US2]` Charging physics & port exclusivity, `[US3]` `Live EV Activity`, `Monitor` page & inspection, `[US4]` Session isolation, WS, metrics & deterministic fixture).
- Constrained fields cite canonical definitions in `data-model.md` (`Entity.field`).

---

## Phase 1: Gate, Checkpoint & Contracts

**Purpose**: Record owner PostgreSQL 16 `V5` acceptance, complete the clean Phase 2 Git checkpoint before modifying Phase 3A code, and publish shared contracts + approved Spring Boot starters.

- [X] T001 Obtain owner-executed host PostgreSQL 16 `V5` runtime acceptance evidence, verify all 5 Flyway migrations & live Open-Meteo probe (`EXTERNAL_OPEN_METEO`, `CLEAR`, `weatherStale=false`, `4.9°C`), confirm `open-webui` unchanged, fix stale `V4` banners in `scripts/phase1-runtime-acceptance.sh` and `scripts/validate_live_contracts.py`, and finalize Phase 2 docs *(CLOSED 2026-12-22)*
- [X] T002 Owner reviews and commits the clean **Phase 2 Git checkpoint** (`743a248`), then switch `.specify/feature.json` to `specs/003-ev-movement-charging` *(COMPLETED 2026-12-22)*
- [X] T003 Extract canonical road graph, `EV_ROUTES`, all **26 configured bay coordinates/headings** (`16` EV Hub A + `10` EV Hub B), and `4` queue staging slots per hub into `contracts/data/campus-road-graph-v1.json` (depends on T002)
- [X] T004 [P] Extend `contracts/openapi/core-api-v1.yaml` (`1.4.0` → `1.5.0`, additive backward-compatible) with `evSimulation` on `CampusSimulationResponse`, `GET /api/v1/simulation/ev`, `POST /api/v1/simulation/ev/fixture`, and `POST /api/v1/simulation/ev/fixture/step` matching `contracts/README.md` (depends on T002, T003)
- [X] T005 [P] Promote `contracts/schemas/ws-telemetry-v1.schema.json` for active plain RFC 6455 WebSocket telemetry carrying `evSimulation` snapshots, `recentEvents`, `sequence`, `provenance: "SIMULATED"`, and heartbeat/error envelopes; update `scripts/validate_contracts.py` to validate `campus-road-graph-v1.json` and active WS schema (depends on T002, T003)
- [X] T006 [P] Add Spring Boot `3.4.5` parent-managed `spring-boot-starter-websocket` (zero broker/STOMP/SockJS) and `micrometer-registry-prometheus` (essential low-cardinality metrics preserving Phase 6 Prometheus/Grafana roadmap) to `services/core-api/pom.xml`; restrict `/actuator/prometheus` exposure to local/private networking via env config in `services/core-api/src/main/resources/application.yml` (depends on T002)

**Checkpoint**: Phase 2 checkpointed; single canonical road graph, contracts, and approved starters ready.

---

## Phase 2: Foundational Domain Models & Road-Graph Evaluator

**Purpose**: Shared pure Java/TS road geometry, lifecycle models, and API types required by all user stories.

- [X] T007 [P] Define pure records and enums in `services/core-api/src/main/java/com/energyiq/core/simulation/ev/EvModels.java` citing `data-model.md`: `EvVehicleState.vehicleId`, `EvVehicleState.displayLabel`, `EvVehicleState.category`, `EvVehicleState.modelName`, `EvVehicleState.colorHex`, `EvVehicleState.status`, `EvVehicleState.positionX`, `EvVehicleState.positionZ`, `EvVehicleState.headingRad`, `EvVehicleState.speedMps`, `EvVehicleState.routeId`, `EvVehicleState.routeProgress`, `EvVehicleState.destinationHubId`, `EvVehicleState.assignedPortId`, `EvVehicleState.queuePosition`, `EvVehicleState.batteryCapacityKwh`, `EvVehicleState.currentSocPct`, `EvVehicleState.targetSocPct`, `EvVehicleState.maxChargeRateKw`, `EvVehicleState.chargingPowerKw`, `EvVehicleState.energyDeliveredKwh`, `EvVehicleState.curtailmentReason`, `EvVehicleState.arrivedAt`, `EvVehicleState.chargingStartedAt`, `EvVehicleState.chargingEndedAt`, `EvVehicleState.headlightsOn`, `EvVehicleState.provenance`; `EvChargingPort.portId`, `EvChargingPort.hubId`, `EvChargingPort.chargerTier`, `EvChargingPort.maxPowerKw`, `EvChargingPort.efficiency`, `EvChargingPort.bayX`, `EvChargingPort.bayZ`, `EvChargingPort.bayHeadingRad`, `EvChargingPort.status`, `EvChargingPort.occupyingVehicleId`, `EvChargingPort.deliveredPowerKw`; `EvHubState.hubId`, `EvHubState.displayName`, `EvHubState.ratedPowerKw`, `EvHubState.totalPorts`, `EvHubState.occupiedPorts`, `EvHubState.chargingPorts`, `EvHubState.availablePorts`, `EvHubState.waitingCount`, `EvHubState.livePowerKw`, `EvHubState.flexibleLoadRatio`, `EvHubState.hubCurtailed`, `EvHubState.ports`, `EvHubState.queueVehicleIds`; `EvSimulationEvent.eventId`, `EvSimulationEvent.sequence`, `EvSimulationEvent.eventType`, `EvSimulationEvent.vehicleId`, `EvSimulationEvent.hubId`, `EvSimulationEvent.portId`, `EvSimulationEvent.summary`, `EvSimulationEvent.powerDeltaKw`, `EvSimulationEvent.occurredAt`, `EvSimulationEvent.provenance`; `EvScenarioFixture.isTestFixture`, `EvScenarioFixture.fixtureId`, `EvScenarioFixture.label`, `EvScenarioFixture.timeScale` (depends on T003, T004)
- [X] T008 [P] Implement pure `EvStateMachine.java` enforcing all valid and rejecting all invalid 8-state transitions (`ARRIVING`..`EXITED`) in `services/core-api/src/main/java/com/energyiq/core/simulation/ev/EvStateMachine.java` (depends on T007)
- [X] T009 [P] Implement pure Java `CampusRoadGraph.java` loading `contracts/data/campus-road-graph-v1.json` with `CatmullRomCurve3`-equivalent spline sampling (`tension = 0.45`), right-hand lane offsets, sub-`1.5 m` segment join smoothing, all 26 bay coordinates, and queue staging coordinates in `services/core-api/src/main/java/com/energyiq/core/simulation/ev/CampusRoadGraph.java` (depends on T003, T007)
- [X] T010 [P] Refactor `apps/web/src/features/campus-twin/scene/roadNetwork.ts` to consume `contracts/data/campus-road-graph-v1.json` directly while keeping exact visual ribbon/stripe/streetlight output unchanged (depends on T003)
- [X] T011 [P] Add additive EV simulation, hub, port, event, fixture, and WebSocket envelope types to `apps/web/src/types/api.ts` and API methods (`getEvSimulation`, `initEvFixture`, `stepEvFixture`) to `apps/web/src/lib/api/client.ts` (depends on T004, T005)

**Checkpoint**: Shared road graph, lifecycle rules, and typed REST/WS contracts ready for independent story execution.

---

## Phase 3: User Story 2 — Charging Physics, Port Exclusivity & Zero Double-Counting (Priority: P1)

**Goal**: Physically consistent battery charging, exclusive charger reservation across all 26 ports, FIFO queuing, alternate-hub reassignment, hub/grid capacity curtailment, and removal of legacy synthetic EV load.

**Independent Test (`US2`)**: Pure unit tests confirm `0.0 kW` for all non-`CHARGING` states, CC-CV taper above `80%`, `<= 0.01 kWh` battery conservation error, hub caps (`350 kW` / `220 kW`), campus grid cap (`5,000 kW`), zero double-booked ports across all 26 ports, deterministic replay, and `0.0 kW` double-counting error.

- [X] T012 [P] [US2] Write `EvStateMachineTest.java` (all legal & illegal 8-state transitions) and `CampusRoadGraphTest.java` (connected traversal, lane offset handedness, 26 bay coords, golden spline parity) under `services/core-api/src/test/java/com/energyiq/core/simulation/ev/` (depends on T008, T009)
- [X] T013 [P] [US2] Write `EvChargingPhysicsTest.java` covering `dtSeconds` kWh conservation (`<= 0.01 kWh`), AC/DC efficiencies (`0.92`/`0.90`), CC-CV taper, target-SoC clamp, `0.0 kW` non-charging invariant, hub limits (`350 kW` / `220 kW`), and grid headroom curtailment (`<= 5,000 kW`) in `services/core-api/src/test/java/com/energyiq/core/simulation/ev/EvChargingPhysicsTest.java` (depends on T007)
- [X] T014 [US2] Implement pure `EvChargingPhysics.java` enforcing `EvChargingPort.maxPowerKw`, `EvChargingPort.efficiency`, `EvVehicleState.maxChargeRateKw`, `EvVehicleState.batteryCapacityKwh`, `EvVehicleState.currentSocPct`, `EvVehicleState.targetSocPct`, `EvHubState.ratedPowerKw`, and campus grid import headroom (`5,000 kW`) in `services/core-api/src/main/java/com/energyiq/core/simulation/ev/EvChargingPhysics.java` (depends on T007, T013)
- [X] T015 [P] [US2] Write `EvSimulationEngineTest.java` verifying exclusive charger assignment across all 26 ports, same-tick race resolution, full-hub `WAITING` FIFO queuing, alternate-hub reassignment, completion & port release, bounded queue/fleet caps, deterministic replay, time-of-day arrival weighting, and `full-lifecycle-single` / `full-hub-queue` / `grid-headroom-clamp` fixtures in `services/core-api/src/test/java/com/energyiq/core/simulation/ev/EvSimulationEngineTest.java` (depends on T008, T009, T014)
- [X] T016 [US2] Implement pure deterministic `EvSimulationEngine.java` (seeded initialization in varied valid states, time-of-day arrival curves, lane-following progression, spacing/overlap avoidance, hub assignment, port exclusivity, FIFO queue promotion, release, `EvSimulationEvent` ring buffer, and fixture presets) in `services/core-api/src/main/java/com/energyiq/core/simulation/ev/EvSimulationEngine.java` (depends on T008, T009, T014, T015)
- [X] T017 [US2] Reconcile `CampusSimulationService.java` and `SeasonalProfileCalculator.java`: remove legacy `computeEvDemandKw` from authoritative snapshot calculation, source `evChargingKw` & EV hub `currentPowerKw` strictly from `EvSimulationEngine` (`SUM` of `CHARGING` vehicles), preserve `bess-central-01` at seeded `50%` SoC (`0.0 kW`), and add `EvSimulationDtos.java` + endpoints (`GET /api/v1/simulation/ev`, `POST /api/v1/simulation/ev/fixture`, `POST /api/v1/simulation/ev/fixture/step`) in `CampusSimulationController.java` (depends on T004, T016)

**Checkpoint**: Authoritative EV engine and REST API live with zero double-counting and full physical/exclusivity test coverage across all 26 ports.

---

## Phase 4: User Story 4 — Plain WebSocket Streaming, Idle-Zero Ticker, Session Isolation & Metrics (Priority: P1)

**Goal**: Real-time session-isolated WebSocket streaming (`ADR-0003`) with zero idle background compute, origin validation, reconnect/stale handling, REST resync fallback, and essential low-cardinality Micrometer/Prometheus metrics (preserving Phase 6 Prometheus/Grafana qualification).

**Independent Test (`US4`)**: Verify two concurrent `X-Session-Id` clients receive isolated snapshots/events, invalid origins/session IDs are rejected, disconnecting the last client cancels the session ticker immediately, sequence gaps trigger REST resync, Micrometer registers low-cardinality `energyiq_ev_*` meters without `sessionId`/`vehicleId`/`portId` tags, and `full-lifecycle-single` advances deterministically.

- [X] T018 [P] [US4] Implement `EvSessionTicker.java` (shared bounded daemon `ScheduledExecutorService`, `1.0 s` live tick ONLY when `activeConnections > 0`, immediate cancel on last disconnect after short reload grace) in `services/core-api/src/main/java/com/energyiq/core/simulation/ev/EvSessionTicker.java` (depends on T017)
- [X] T019 [P] [US4] Implement `EvTelemetryMetrics.java` (low-cardinality Micrometer gauges/counters for sessions, WS connections, active tickers, vehicles by lifecycle status, all **26** ports by hub/state, queue depth, hub kW, curtailments, and invalid transitions — zero `sessionId`/`vehicleId`/`portId` tags) in `services/core-api/src/main/java/com/energyiq/core/simulation/ev/EvTelemetryMetrics.java` (depends on T006, T007, T017)
- [X] T020 [US4] Implement `EvTelemetryWebSocketHandler.java` and `EvWebSocketConfig.java` (`/ws/v1/simulation/campus?sessionId=<id>`, strict origin validation matching `energyiq.cors.allowed-origins`, `sessionId` regex check, `MAX_WS_CONNECTIONS_PER_SESSION = 4`, `15 s` heartbeat, JSON matching `ws-telemetry-v1.schema.json`, updating `EvTelemetryMetrics`) in `services/core-api/src/main/java/com/energyiq/core/simulation/ev/` (depends on T005, T006, T018, T019)
- [X] T021 [P] [US4] Write `EvWebSocketAndSessionTest.java` and `EvTelemetryMetricsTest.java` verifying concurrent visitor session isolation, origin rejection, malformed `sessionId` rejection, idle-zero ticker stop on disconnect, fixture isolation & `400` on stepping non-fixture session, low-cardinality Micrometer tag hygiene, and backward compatibility of legacy no-session requests in `services/core-api/src/test/java/com/energyiq/core/simulation/ev/` (depends on T020)
- [X] T022 [P] [US4] Implement `apps/web/src/features/campus-twin/lib/useCampusTelemetryStream.ts` (plain `WebSocket` hook with exponential reconnect backoff, `> 4 s` stale detection, `sequence`-gap REST resync, clean unmount teardown, `LIVE`/`RECONNECTING`/`STALE`/`POLLING_FALLBACK` status, bounded `2 s` polling fallback) (depends on T011)
- [X] T023 [P] [US4] Create `apps/web/src/features/campus-twin/controls/EvFixtureBanner.tsx` showing an unmistakable `SIMULATED TEST FIXTURE · ACCELERATED` banner strictly when `evSimulation.isTestFixture === true` (hidden in normal live mode) (depends on T011)

**Checkpoint**: Live session-isolated transport, essential Prometheus-ready instrumentation, and fallback recovery verified end-to-end.

---

## Phase 5: User Story 1 — Procedural 3D Vehicles & Synchronized 26-Port Hub Bays (Priority: P1)

**Goal**: Bring Gautam University's roads and EV Hub A/B (**all 26 configured ports**) to life with lightweight original procedural 3D vehicles, nighttime headlights/taillights, smooth interpolation, accurate `16`/`10` bay geometry, and 2D fallback parity.

**Independent Test (`US1`)**: Open campus homepage in desktop, tablet, mobile, Day, Night, and non-WebGL 2D fallback; verify moving cars follow road lanes with smooth heading rotation, parked cars occupy exact bays matching backend counts across all 26 ports (zero static EV placeholders), headlights/taillights turn on at night/low lux, and `prefers-reduced-motion` suppresses interpolation loops.

- [X] T024 [P] [US1] Create lightweight pure procedural vehicle geometry builders (`COMPACT_EV`, `SEDAN`, `HATCHBACK`, `SUV` silhouettes, dark glass cabin, tires, subtle color palette, headlights & taillights + subtle low-beam asphalt pools) in `apps/web/src/features/campus-twin/scene/vehicles/vehicleGeometry.ts` (zero external `.glb`/textures) (depends on T010)
- [X] T025 [US1] Implement `EvVehiclesLayer.tsx` (interpolating `(x, z, headingRad)` smoothly between `1 Hz` authoritative snapshots, freezing cleanly when stale/disconnected or `reducedMotion`, illuminating headlights/taillights strictly from `headlightsOn`, rendering compact identifier ONLY on selected/hovered vehicle, pointer click selection) in `apps/web/src/features/campus-twin/scene/vehicles/EvVehiclesLayer.tsx` (depends on T011, T024)
- [X] T026 [P] [US1] Update `apps/web/src/features/campus-twin/scene/energy/EnergyInfrastructure.tsx` to preserve EV Hub A (`ev-west-hub`: `16` distinct bay slots, verified clear of `spur_ev_hub_a` & nearby buildings/quad) and EV Hub B (`ev-south-hub`: `10` distinct bay slots) — **all 26 ports rendered** — sync pedestal status LEDs strictly with `EvChargingPort.status`, and remove static hardcoded box cars from both EV hubs (depends on T003, T010)
- [X] T027 [US1] Mount `EvVehiclesLayer` inside `apps/web/src/features/campus-twin/scene/CampusCanvas.tsx` (driving `invalidate()` strictly while moving vehicles exist and `!reducedMotion` under `frameloop="demand"`) and add synchronized vehicle markers/headings/states to `apps/web/src/features/campus-twin/fallback/CampusFallback2D.tsx` (depends on T025, T026)

**Checkpoint**: Moving and parked vehicles render cleanly on roads, all 26 bays, and 2D fallback strictly from authoritative backend state.

---

## Phase 6: User Story 3 — Compact Expandable Sidebar, `Live EV Activity`, Dedicated `Monitor` Page & Energy Sync (Priority: P2)

**Goal**: Refine the homepage sidebar into inline expandable activity rows (eliminating repeated asset names & duplicate status badges while preserving lighting controls, selection, and camera focus), retain **`Campus · Energy Activity`** in compact form (horizontal meter, current/available grid capacity, miniature synchronized trend graph), place **`Live EV Activity`** directly beneath (up to `4` active or recent vehicles with identifiers, destinations, and lifecycle statuses), ensure contained responsive scrolling at smaller viewports, and house comprehensive analytics and larger charts on the dedicated **`Monitor`** page (`/monitor`) while preserving **`Assets`** and **`Operations`**.

**Independent Test (`US3`)**: On homepage across `1920×1080`, `1280×800`, tablet, and mobile viewports: verify inline accordion expansion shows contextual details **without repeating the asset name or status badge**, compact **`Campus · Energy Activity`** renders meter + current/available capacity + miniature synchronized trend graph, **`Live EV Activity`** shows up to `4` vehicles (identifier, destination, lifecycle status) directly beneath, smaller viewports scroll inside the sidebar without clipping, and clicking vehicles/hubs focuses and expands them inline. Navigate to **`Monitor`** (`/monitor`) and verify comprehensive analytics, larger synchronized 24-hour energy chart, and 26-port hub matrix stay strictly synchronized with homepage EV demand and header KPIs (zero unbuilt Phase 4–5 controls).

- [X] T028 [P] [US3] Update `apps/web/src/features/campus-twin/lib/simMetrics.ts` (replace `Math.round(kw / 19.2)` guess with authoritative `occupiedPorts`, `chargingPorts`, `waitingCount`, `totalPorts`, `livePowerKw`) and `apps/web/src/features/campus-twin/lib/energyActivity.ts` (use true `350`/`220 kW` hub ratings for calculated 24h profile curve while pinning live marker to authoritative `evChargingKw`, zero double-counting) (depends on T011)
- [X] T029 [P] [US3] Add `variant="integrated" | "compact" | "full"` to `apps/web/src/features/campus-twin/controls/CampusEnergyActivityPanel.tsx` (`integrated` directly under `Live campus activity` heading at top of sidebar; `full` for `/monitor`) and build unified expandable `apps/web/src/features/campus-twin/controls/LiveEvActivityPanel.tsx` (expanded by default: `On campus | Occupied | Waiting`, segmented 16-port Hub A & 10-port Hub B indicators, combined charging `kW`, up to `6` diverse active lifecycle vehicles, inline details, and `View all vehicles in Monitor` link) (depends on T028)
- [X] T030 [P] [US3] Add `'monitor'` route (`/monitor`) in `apps/web/src/app/useAppRoute.ts`, add **`Monitor`** nav tab (`Campus` | `Assets` | `Monitor` | `Operations`) in `apps/web/src/app/App.tsx` (keeping clean wrap below `1560px` so `1440×900` stays unclipped and preserving `Assets` & `Operations`), and create `apps/web/src/pages/MonitorPage.tsx` housing `CampusEnergyActivityPanel` (`variant="full"`), comprehensive asset demand breakdown, and live EV Hub A (`16` ports / `350 kW`) & EV Hub B (`10` ports / `220 kW`) port matrix (depends on T022, T028, T029)
- [X] T031 [US3] Refactor `apps/web/src/features/campus-twin/controls/AssetInspector.tsx` to match the unified Phase 3A sidebar hierarchy (`Live campus activity` integrated energy overview -> consolidated `Buildings` dropdown `All Buildings` + 8 buildings -> independent `Solar array` & `Battery` -> unified `Live EV Activity` -> `Outdoor lighting | Auto All | Reset`) with zero duplicate names/badges and contained `overflow-y-auto` scrolling (depends on T029)
- [X] T032 [US3] Wire `useCampusTelemetryStream`, `EvFixtureBanner`, selectable vehicle ID state, live hub floating badges (`EV Hub A: active/16`, `EV Hub B: active/10` + queue pill when `> 0`), feeder flow sync, and stale/reconnecting indicator in `apps/web/src/pages/CampusPage.tsx` (preserving all existing header/panel/timeline/season/weather/lighting/clock-tower/gate features untouched) (depends on T022, T023, T027, T030, T031)

**Checkpoint**: Homepage displays zero-duplication inline expandable rows + compact `Campus · Energy Activity` + `Live EV Activity` (up to 4 vehicles) with contained scrolling; dedicated `Monitor` page hosts comprehensive analytics, larger charts & 26-port hub matrix; `Operations` & `Assets` preserved; all state synced to authoritative EV simulation.

---

## Phase 7: Automated Tests, Real PG Verification & Browser Acceptance Demo

**Purpose**: Full verification, cross-language parity, uninterrupted browser full-lifecycle test-fixture demo, visual evidence, and owner review handoff (STOP before commit/push, Phase 3B, or Phase 6 Prometheus/Grafana stack).

- [X] T033 [P] Add `apps/web/src/features/campus-twin/__tests__/roadGraphParity.test.ts` (verifying JSON graph loading & golden spline sample parity against Java) and `evTwinIntegration.test.tsx` (vehicle rendering, 26-port occupancy sync, inline expandable activity rows with zero repeated asset name/badge duplication, compact homepage `Campus · Energy Activity` meter + capacity + miniature chart, `Live EV Activity` showing `<= 4` vehicles with ID/destination/status, contained sidebar scroll classes, `Monitor` route comprehensive analytics & larger charts, preserved `Operations` route, demand delta, zero double-counting, stale/reconnect handling, reduced-motion snap, 2D fallback parity) (depends on T032)
- [X] T034 Update `scripts/validate_live_contracts.py` for OpenAPI `1.5.0` / `evSimulation` checks (keeping all Phase 1–2 assertions intact), sync `DESIGN.md`, `docs/ROADMAP.md`, and `docs/PROGRESS.md` to reflect the reconciled homepage sidebar (`Campus · Energy Activity` compact + `Live EV Activity` + inline expandable rows) & `Monitor` page, and run full regression suite (`validate_contracts.py`, Java `./mvnw -B test`, Python `ruff`/`pytest`, web `lint`/`typecheck`/`test`/`build`, bundle size delta measurement) (depends on T033)
- [ ] T035 Verify real PostgreSQL 16 IT (`./scripts/phase1-runtime-acceptance.sh` on host Docker, confirming `V1`–`V5` untouched, zero regressions, and `/actuator/prometheus` low-cardinality metrics locally) *(OWNER HOST-EXECUTED — Prometheus verified locally on preview `18082`)* (depends on T034)
- [X] T036 Execute uninterrupted browser verification of (a) normal `LIVE` visitor mode (zero-duplication inline expandable rows, compact `Campus · Energy Activity` meter + capacity + miniature graph, `Live EV Activity` `<= 4` vehicles beneath, contained sidebar scrolling across desktop/tablet/mobile, **`Monitor`** page `/monitor` comprehensive analytics & larger charts, preserved **`Operations`** page, Day & Night headlights/taillights, 2D fallback, selection, zero permanent label clutter) and (b) separately labeled `full-lifecycle-single` + `full-hub-queue` deterministic test fixture showing entry → route → park → charge (+kW, occupancy +1) → complete (-kW, port released) → exit; capture screenshots and short demonstration recording if disk headroom permits *(PNG captures verified; video recording not produced)* (depends on T034)
- [X] T037 Update `docs/PROGRESS.md` and `specs/003-ev-movement-charging/tasks.md` with measured test/bundle/visual evidence and STOP for owner review (zero unapproved commits, pushes, deployment, or Phase 3B+ work) (depends on T035, T036)

---

## Dependencies & Execution Order

- **T001** (Owner PG `V5` acceptance + banner fixes) is **DONE (`2026-12-22`)**.
- **T002** (Owner review & commit of clean Phase 2 Git checkpoint) blocks all Phase 3A code edits (`T003`–`T037`).
- **T003 → T004/T005/T006 → T007–T011** establish canonical road graph, contracts, approved starters (`websocket` + `micrometer-registry-prometheus`), and foundational models.
- **US2 (`T012`–`T017`)** provides the authoritative EV physics & 26-port hub engine required by **US4 (`T018`–`T023`)**, **US1 (`T024`–`T027`)**, and **US3 (`T028`–`T032`)**.
- Frontend procedural vehicle geometry (`T024`), road graph refactor (`T010`), WS client (`T022`), fixture banner (`T023`), `LiveEvActivityPanel` (`T029`), `MonitorPage` (`T030`), and 26-bay upgrade (`T026`) can execute in parallel with backend tasks after Phase 2.
- **T033–T037** close Phase 3A with full automated + PostgreSQL + browser visual acceptance and stop for owner review.

## Notes

- Zero tasks modify `V1`–`V5` Flyway migrations (`no-V6` approved), redesign the approved campus, add student movement, dispatch `bess-central-01`, deploy Prometheus/Grafana containers (deferred to Phase 6), install external map/vehicle/traffic libraries, or touch `services/ai-engine/`.
- Never fabricate test results, screenshots, recordings, or charging metrics.
