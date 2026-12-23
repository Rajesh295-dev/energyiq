# Implementation Plan: Phase 3A — Backend-Authoritative EV Movement & Charging Simulation

**Branch**: `003-ev-movement-charging` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)
**ADRs**: [ADR-0001](../../docs/adr/0001-monorepo-and-service-boundaries.md), [ADR-0003](../../docs/adr/0003-websocket-protocol-and-contract-strategy.md), [ADR-0004](../../docs/adr/0004-procedural-3d-campus-rendering.md), [ADR-0005](../../docs/adr/0005-location-aware-session-environment.md)

## Summary

Deliver Phase 3A strictly on top of the approved Phase 2 Gautam University campus once owner PostgreSQL 16 `V5` runtime acceptance passes:

1. **Single Canonical Road Graph** (`contracts/data/campus-road-graph-v1.json`): Share exact curved `CatmullRomCurve3` control points, lane offsets, `EV_ROUTES`, `16`/`10` hub bay positions, and FIFO queue staging slots between Java (`core-api`) and TypeScript (`apps/web`).
2. **Backend-Authoritative EV Engine** (`services/core-api/src/main/java/com/energyiq/core/simulation/ev/`): Pure deterministic 8-state lifecycle machine (`ARRIVING → EN_ROUTE → WAITING → PARKING → CHARGING → CHARGE_COMPLETE → DEPARTING → EXITED`), exclusive port reservation, FIFO queuing, alternate-hub reassignment, physically consistent CC-CV charging physics with hub (`350 kW` / `220 kW`) and campus grid (`5,000 kW`) curtailment, legacy synthetic EV demand removal (zero double-counting), realistic visitor-local arrival curves, bounded operational event ring buffer, and a separately labeled deterministic test fixture mode.
3. **Plain WebSocket Streaming (`ADR-0003`)**: Add `spring-boot-starter-websocket` (no STOMP/SockJS/broker) with origin & `sessionId` validation, idle-zero `1 Hz` per-session ticker (starts only with ≥1 connected client, stops immediately on last disconnect), heartbeat, reconnect backoff, and REST snapshot resync fallback.
4. **Compact Expandable Homepage Sidebar, `Live EV Activity`, Dedicated `Monitor` Page & 2D Fallback**: Lightweight original procedural 3D vehicles (4 distinct silhouettes + muted colors + dusk/night headlights & taillights), smooth client-side interpolation (`frameloop="demand"`, `prefers-reduced-motion` snap), updated EV Hub A (`16` ports) & EV Hub B (`10` ports) bays removing static placeholder cars (**26 total configured ports**), **inline expandable activity rows** eliminating repeated asset names/badges (preserving lighting controls, selection & camera focus), **compact `Campus · Energy Activity`** retained on homepage (horizontal utilization meter, current/available capacity, miniature synchronized trend graph), **`LiveEvActivityPanel` beneath** displaying up to `4` active or recent vehicles (identifier, destination, lifecycle status), contained responsive sidebar scrolling, new **`Monitor` page (`/monitor`)** with comprehensive analytics, larger charts & 26-port hub matrix, preserved **`Assets`** & **`Operations`** pages, synchronized header/feeder KPIs, and synchronized 2D SVG fallback vehicles.
5. **Essential Observability Instrumentation (Prometheus/Grafana Roadmap)**: Add lightweight `micrometer-registry-prometheus` (Spring Boot `3.4.5` parent-managed) with low-cardinality `energyiq_ev_*` gauges/counters behind existing Spring Boot Actuator (`/actuator/prometheus` internal/local-only). Full Prometheus & Grafana container deployment, dashboards, and alert qualification stay in Phase 6.

## Technical Context

**Language/Version**: Java `21.0.13.1` LTS (Temurin, Spring Boot `3.4.5`, `./mvnw`); TypeScript `~5.8.2` (React `^19.0.0`, Vite `7.3.8`, Node `v24.22.3` via `.tools/node/bin`); Python `3.12.16` (unchanged `ai-engine`)

**Primary Dependencies**: Existing stack + **two approved lightweight Spring Boot `3.4.5` parent-managed starters**: `spring-boot-starter-websocket` (plain RFC 6455 JSON per `ADR-0003`, zero broker/STOMP/SockJS) and `micrometer-registry-prometheus` (essential low-cardinality metrics for the approved Prometheus/Grafana Phase 6 roadmap). **Zero new npm or Python dependencies** and **zero extra Docker containers** in Phase 3A.

**Storage**: PostgreSQL 16 (unchanged `V1`–`V5`; **zero `V6` migration**); dynamic per-visitor EV runtime state stored in bounded in-memory `SessionState` (`MAX_SESSIONS = 1024`, `2 h` lazy TTL eviction).

**Testing**: JUnit 5 / Spring Boot Test (`Surefire`), existing `PostgresMigrationIT` (`Failsafe` on real PostgreSQL 16, `V1`–`V5` untouched), Vitest + React Testing Library, `scripts/validate_contracts.py` + `validate_live_contracts.py`, `ruff`/`pytest` regression, and uninterrupted browser acceptance demo using the clearly labeled deterministic test fixture (with screenshots + recording if supported).

**Target Platform**: Modern desktop/tablet/mobile browsers (WebGL2/WebGL1 + accessible 2D SVG fallback); local Docker Compose (`energyiq` project, `open-webui:3000` untouched); Vercel + Railway target (no deployment in Phase 3A).

**Performance Goals**: `1 Hz` authoritative WS frame per connected session (`~4–12 kB` JSON payload), `~20–30 fps` interpolated render strictly while vehicles are moving and `!reducedMotion`, near-zero idle CPU with 0 connected visitors, compact procedural vehicle bundle delta (`< 15 kB` gzip target — measure after build).

**Constraints**: Owner-reviewed clean **Phase 2 Git checkpoint** precedes Phase 3A code edits; `0` modifications to `V1`–`V5` (approved no-`V6` model); `0` double-counting; `0` port overlaps across all **26** ports (`16` + `10`); `bess-central-01` stays seeded at `50%` SoC (`0.0 kW`); realistic `1×` visitor-local live clock; approved campus layout preserved intact; `41 GiB` free host disk headroom; zero deployment, paid services, or Phase 3B implementation.

**Scale/Scope**: `2` EV hubs (`ev-west-hub`: `16` ports / `350 kW`; `ev-south-hub`: `10` ports / `220 kW`), `4` queue staging slots per hub (`8` max queued), max `40` active vehicles per session, `40`-event bounded activity ring buffer, `MAX_SESSIONS = 1024`, `MAX_WS_CONNECTIONS_PER_SESSION = 4`.

## Constitution Check

*Pre-implementation Gate — Constitution v2.0.1*

| Principle | Status | Alignment / Evidence |
|---|---|---|
| **I. Lightweight SDD** | PASS | Consolidated `specs/003-ev-movement-charging/` covering Phase 3A only; zero unrelated Phase 3B–7 scope creep. |
| **II. Modular Monorepo & Contract-First** | PASS | Canonical `contracts/data/campus-road-graph-v1.json`, additive `core-api-v1.yaml` `1.5.0`, and active `ws-telemetry-v1.schema.json` authored before cross-service code. |
| **III. Deterministic Simulation & Data Honesty** | PASS | Pure deterministic state machine & CC-CV physics; explicit `kW`/`kWh`/`%` units; `SIMULATED` provenance; legacy synthetic EV load removed (`0.0 kW` double-counting); realistic `1×` clock; fixture explicitly labeled `SIMULATED TEST FIXTURE · ACCELERATED`. |
| **IV. Applied AI & Optimization** | PASS | Zero LLM/paid-API dependency; `ai-engine` untouched and degraded mode preserved. |
| **V. Security, Accessibility & Testing** | PASS | Origin-restricted WS handshake + `sessionId` regex + bounded queues/sessions/step inputs + internal-only `/actuator/prometheus` (low cardinality); `aria-expanded` accordion rows, contained responsive scrolling, keyboard vehicle selection, `Monitor` route, 2D fallback, `prefers-reduced-motion`; 12 explicit test categories + PG `V5` IT. |
| **VI. Simplicity, Portability & Cost** | PASS | Zero new containers/brokers/Redis/DB migrations (`no-V6` approved); idle-zero ticker stops immediately when last visitor disconnects; zero external map/asset APIs; Prometheus/Grafana containers wait for Phase 6. |
| **VII. Original Visual Craft** | PASS | Original lightweight procedural vehicles + preserved warm ivory/botanical homepage; zero permanent label clutter; no Hallmark or copied `rides` code/design. |

**Gate Violations**: None.

## Project Structure

### Documentation (this feature)

```text
specs/003-ev-movement-charging/
├── spec.md
├── checklists/
│   └── requirements.md
├── research.md
├── data-model.md
├── contracts/
│   └── README.md
├── plan.md              # This file
├── quickstart.md
└── tasks.md
```

### Planned Source Code Additions/Updates *(ONLY After Owner Confirms Phase 2 Git Checkpoint)*

```text
contracts/
├── data/campus-road-graph-v1.json                    # Shared road splines, EV_ROUTES, hub bays & queue slots
├── openapi/core-api-v1.yaml                          # Additive 1.4.0 -> 1.5.0
└── schemas/ws-telemetry-v1.schema.json               # Activated Phase 3 plain WS envelope + EV payload

services/core-api/
├── pom.xml                                           # + spring-boot-starter-websocket, micrometer-registry-prometheus
├── src/main/java/com/energyiq/core/simulation/
│   ├── CampusSimulationService.java                  # Replace computeEvDemandKw with EvSimulationEngine; wire WS/fixture
│   ├── CampusSimulationController.java               # + GET /ev, POST /ev/fixture, POST /ev/fixture/step
│   ├── CampusSimulationDtos.java                     # + additive evSimulation field
│   ├── SeasonalProfileCalculator.java                # Deprecate/remove legacy computeEvDemandKw from authoritative path
│   └── ev/
│       ├── EvModels.java                             # Records & enums (8 states, 26 ports, hubs, events, fixture)
│       ├── EvStateMachine.java                       # Pure transition allow-list validator
│       ├── CampusRoadGraph.java                      # Pure Java loader + Catmull-Rom (tension 0.45) sampler + join smoothing
│       ├── EvChargingPhysics.java                    # Pure L2/DC efficiency, CC-CV taper, hub & grid cap curtailment
│       ├── EvSimulationEngine.java                   # Pure deterministic seeded fleet init, routing, queuing, tick, fixtures
│       ├── EvTelemetryMetrics.java                   # Low-cardinality Micrometer gauges/counters (Prometheus Phase 6 ready)
│       ├── EvSimulationDtos.java                     # REST/WS validated request/response DTOs
│       ├── EvWebSocketConfig.java                    # Origin-restricted RFC 6455 /ws/v1/simulation/campus
│       ├── EvTelemetryWebSocketHandler.java          # Session-scoped connection registry + heartbeat + error handling
│       └── EvSessionTicker.java                      # Idle-zero shared ScheduledExecutorService (stops on last disconnect)
└── src/test/java/com/energyiq/core/simulation/ev/
    ├── EvStateMachineTest.java                       # All valid & invalid transitions
    ├── CampusRoadGraphTest.java                      # Connected routes, lane offsets, bay coords, spline parity
    ├── EvChargingPhysicsTest.java                    # kWh conservation, taper, hub/grid caps, 0 kW non-charging
    ├── EvSimulationEngineTest.java                   # Exclusivity, queuing, reassignment, replay determinism, fixture cycle
    ├── EvTelemetryMetricsTest.java                   # Low-cardinality meter registration & updates (no sessionId/vehicleId tags)
    └── EvWebSocketAndSessionTest.java                # Concurrent session isolation, origin guard, idle-zero ticker, resync

apps/web/src/
├── app/
│   ├── useAppRoute.ts                                # + 'monitor' route (/monitor)
│   └── App.tsx                                       # + Monitor nav tab (Campus | Assets | Monitor | Operations) + shared stream state
├── types/api.ts                                      # Additive EV & WS envelope types
├── lib/api/client.ts                                 # + getEvSimulation, initEvFixture, stepEvFixture
├── features/campus-twin/
│   ├── lib/
│   │   ├── useCampusTelemetryStream.ts               # Plain WS client w/ backoff, heartbeat/stale, gap resync, polling fallback
│   │   ├── simMetrics.ts                             # Authoritative EV hub counts (remove kw/19.2 guess)
│   │   └── energyActivity.ts                         # Reconcile 24h EV curve w/ 350/220 kW caps & pin live EV kw
│   ├── scene/
│   │   ├── roadNetwork.ts                            # Load canonical contracts/data/campus-road-graph-v1.json
│   │   ├── energy/EnergyInfrastructure.tsx           # Upgrade Hub A (16 bays) & Hub B (10 bays); remove static EV box cars
│   │   ├── CampusCanvas.tsx                          # Mount EvVehiclesLayer; pass interpolated pose + nighttime lux flag
│   │   └── vehicles/
│   │       ├── vehicleGeometry.ts                    # Pure procedural 4-variant car meshes + wheel/cabin/light geometry
│   │       └── EvVehiclesLayer.tsx                   # Smooth snapshot interpolation, lane/heading, headlights/taillights, selection
│   ├── controls/
│   │   ├── CampusEnergyActivityPanel.tsx             # Supports `variant="compact"` (homepage) & `variant="full"` (Monitor page)
│   │   ├── LiveEvActivityPanel.tsx                   # Compact 26-port header + up to 4 active/recent vehicles (ID, destination, status)
│   │   ├── AssetInspector.tsx                        # Inline expandable accordion rows (no duplicate name/badge) + compact energy + Live EV Activity; contained scroll
│   │   └── EvFixtureBanner.tsx                       # Visible banner ONLY when isTestFixture == true
│   ├── fallback/CampusFallback2D.tsx                 # Synchronized 2D vehicle markers, headings, hub counts & selection
│   └── __tests__/
│       ├── roadGraphParity.test.ts                   # JSON graph + route sample parity vs golden fixtures
│       └── evTwinIntegration.test.tsx                # Vehicles, inline accordion (no dup labels), compact energy + 4-vehicle Live EV Activity, Monitor page, stale/reconnect, reduced-motion
└── pages/
    ├── CampusPage.tsx                                # Wire live WS stream, vehicle selection, compact sidebar, header/feeder sync
    └── MonitorPage.tsx                               # Dedicated /monitor page: full-size utilization meter, larger 24h chart & 26-port EV hub matrix
```

## Phase 3A Stop Boundary

Stop immediately after Phase 3A verification and owner review handoff. Do NOT begin student movement, dynamic `bess-central-01` dispatch, Phase 3B DB playback persistence, Phase 4 ML forecasting, Phase 5 OR-Tools/MCP, or Phase 7 deployment. Do NOT commit or push without owner approval.

## Complexity Tracking

No constitution violations. Two approved lightweight Spring Boot `3.4.5` parent-managed starters: `spring-boot-starter-websocket` (implements approved [ADR-0003](../../docs/adr/0003-websocket-protocol-and-contract-strategy.md)) and `micrometer-registry-prometheus` (essential low-cardinality instrumentation preserving the approved Prometheus/Grafana Phase 6 roadmap). Zero new containers, brokers, databases, npm packages, or Flyway migrations (`no-V6` approved).
