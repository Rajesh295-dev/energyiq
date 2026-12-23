# Research & Technical Decisions: Phase 3A — EV Movement & Charging Simulation

**Feature**: `003-ev-movement-charging` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Decision 1 — Single Canonical Road Graph Shared Between Java and TypeScript

- **Decision**: Extract the parametric road nodes, `CatmullRomCurve3` control points, widths, lane offsets, `EV_ROUTES`, hub bay coordinates, and queue staging slots from `apps/web/src/features/campus-twin/scene/roadNetwork.ts` into a single versioned data file: `contracts/data/campus-road-graph-v1.json`. Implement a tiny pure Java Catmull-Rom spline evaluator (`tension = 0.45`, matching `THREE.CatmullRomCurve3(..., 'catmullrom', 0.45)`) inside `services/core-api`, and have `roadNetwork.ts` load the exact same JSON definition.
- **Rationale**: Guarantees the backend is 100% authoritative for `(x, z, headingRad, segmentId)` while frontend vehicles render directly onto the exact existing asphalt ribbons with zero drift. A cross-language parity test verifies sampled positions match within `<= 0.05 m` on every `EV_ROUTES` leg.
- **Edge-case note found in Phase 2 audit**: `spur_ev_hub_a` currently starts at `[-18.8, 38.0]` (`1.2 m` north of `sw_canopy_east` `[-19, 39.2]` on `south_west_boulevard`) and `approach_south` ends at `[0, 36.2]` (`0.2 m` from `junction_south` `[0, 36]`). Rather than redesigning the road network visuals, the backend EV route interpolator will smoothly blend across any sub-`1.5 m` segment join using arc-length Hermite transition so vehicles turn seamlessly with zero positional teleporting.
- **Alternatives considered**: Duplicating coordinates manually in Java and TS (rejected: guaranteed drift); client-side pathfinding (rejected: violates backend authority and Constitution Principle III).

## Decision 2 — Real-Time Transport: Plain RFC 6455 WebSocket (`ADR-0003`)

- **Decision**: Add `spring-boot-starter-websocket` (parent-managed Spring Boot `3.4.5` version, zero broker, zero STOMP/SockJS) to `services/core-api/pom.xml` and expose a plain JSON WebSocket endpoint `/ws/v1/simulation/campus?sessionId=<id>`, implementing [ADR-0003](../../docs/adr/0003-websocket-protocol-and-contract-strategy.md) and activating `contracts/schemas/ws-telemetry-v1.schema.json`. Validate `Origin` explicitly against `energyiq.cors.allowed-origins` and validate `sessionId` against `^[a-zA-Z0-9_-]{8,64}$` before upgrade. Include automatic REST resync (`GET /api/v1/simulation/campus`) on connect, reconnect, or `sequence` gap, plus a bounded polling fallback (`2 s`) if a proxy/browser blocks WebSocket upgrade.
- **Rationale**: Matches approved stack (Spring Boot WebSocket) and `ADR-0003` directly; enables clean `1 Hz` authoritative push strictly while ≥1 client is connected to a session (with lightweight frontend interpolation between frames); zero Redis/Kafka/STOMP overhead.
- **Alternatives considered**: Polling-only (acceptable fallback only; misses first-class WS architecture in `ADR-0003`); STOMP + SockJS (rejected in `ADR-0003` as unnecessary framing overhead).

## Decision 3 — Idle-Zero Per-Session Ticker Lifecycle

- **Decision**: Use a single shared `ScheduledExecutorService` (daemon, 1–2 threads) scheduling a `1.0 s` fixed-delay tick ONLY for sessions that currently have `activeWsConnections > 0` (or when an explicit fixture step is called). On last WS disconnect for a session (plus a short `10 s` grace window for tab reload), immediately cancel that session's ticker task. Keep `MAX_SESSIONS = 1024`, `MAX_WS_CONNECTIONS_PER_SESSION = 4`, and `2 h` lazy TTL eviction matching `ADR-0005`.
- **Rationale**: Zero idle CPU when no visitors are connected (Constitution Principle VI); avoids spawning a thread per visitor; keeps session isolation airtight.
- **Alternatives considered**: Always-on global tick loop (rejected: wastes free-tier compute with zero visitors); browser-driven `POST /tick` loop (rejected: allows untrusted client clock tampering in live mode).

## Decision 4 — No Flyway `V6` Migration in Phase 3A (Preserve `V1`–`V5`)

- **Decision**: Do NOT add a `V6` Flyway migration in Phase 3A. Keep all `energy_asset` EV hub definitions (`ev-west-hub`: `16` ports, `350 kW`, `0.700` flex; `ev-south-hub`: `10` ports, `220 kW`, `0.650` flex) read-only from `V2`, and store dynamic per-visitor EV runtime state in bounded in-memory `SessionState` (matching `ADR-0005`). Legacy DB-singleton requests without `X-Session-Id` deterministically compute a snapshot at the persisted run's `(season, dayOfYear, timeOfDayMinutes, randomSeed)` without mutating `V1`–`V5` tables.
- **Rationale**: User request §8 explicitly states "Add a forward-only Flyway migration only if persistence requirements justify it. Never modify existing V1–V5 migrations." In-memory session state avoids high-frequency DB writes on `1 Hz` movement ticks, protects free-tier disk/DB IOPS, and keeps `V1`–`V5` untouched. Reserve `V6` for Phase 3B persistent historical runs / playback.
- **Alternatives considered**: Writing vehicle poses to PostgreSQL every second (rejected: unnecessary DB churn for transient visitor sessions).

## Decision 5 — Reconciling Legacy Synthetic EV Load (Zero Double-Counting)

- **Decision**: Remove `SeasonalProfileCalculator.computeEvDemandKw(...)` from the authoritative `CampusSimulationService.buildSnapshot(...)` path and replace it with `SUM(vehicle.chargingPowerKw)` strictly over vehicles in `CHARGING` state at each hub (`ev-west-hub`, `ev-south-hub`). On the frontend:
  1. Replace `parseEvHubStats` heuristic (`Math.round(kw / 19.2)` in `apps/web/src/features/campus-twin/lib/simMetrics.ts`) with authoritative backend `occupiedPorts`, `chargingPorts`, `waitingCount`, `totalPorts`, and `livePowerKw`.
  2. Update `apps/web/src/features/campus-twin/lib/energyActivity.ts` so the calculated 24h reference profile uses true hub rated limits (`350 kW` / `220 kW`, NOT hardcoded `307.2` / `192.0`) scaled by the documented time-of-day EV arrival envelope (clearly tagged `CALCULATED_PROFILE`) while pinning the live marker strictly to authoritative backend vehicle-charging `evChargingKw` (`RECORDED_SAMPLE`), ensuring zero double-counting.
- **Rationale**: Directly eliminates synthetic EV load mismatch discovered during baseline audit and guarantees `campusTotalDemandKw == buildingsNonLightingKw + buildingLightingKw + outdoorLightingKw + sum(chargingVehicles.chargingPowerKw)`.

## Decision 6 — Reconciling 3D Hub Visual Port Count (`16` and `10`) with Authoritative DB

- **Decision**: Baseline audit discovered `EnergyInfrastructure.tsx` draws `5` pedestals per hub with static box cars while `V2` defines **`16` ports (`ev-west-hub`)** and **`10` ports (`ev-south-hub`)**. Upgrade both charging plazas in place (same campus locations, preserving roads/trees/quad):
  - **EV Hub A (`ev-west-hub`, `[-24.5, 0, 16.5]`)**: 2 facing rows of 8 bays (`16` distinct bays, compact `1.45 m`-wide vehicle footprint inside `1.8 m` bay pitch with subtle dual-port charger pedestals on the center median, ~`14.8 m × 9.0 m` apron verified clear of `spur_ev_hub_a`, `bld-engineering`, and central quad). Wait: verify clearance against `[-22.5, 18.2]` (`spur_ev_hub_a` end) and `bld-engineering` east footprint during implementation!
  - **EV Hub B (`ev-south-hub`, `[29.0, 0, 14.5]`)**: 2 facing rows of 5 bays (`10` distinct bays along the existing `12.4 m` canopy width with center median dual-port pedestals).
  - Remove all hardcoded static box cars from EV Hub A and EV Hub B so **100%** of parked cars at chargers come strictly from authoritative `vehicles[]` state! (The 6 static parked commuter cars under `solar-west-canopy` represent non-EV / un-metered parking unless explicitly separate — wait, clarify in spec/plan: keep `solar-west-canopy` static non-EV parking distinct or replace visually with subtle muted sedans so nobody mistakes them for charging EVs.)
- **Rationale**: Strictly satisfies "Keep displayed occupied-port counts synchronized with actual simulation state" and "Vehicles parked at active charging ports."

## Decision 7 — Charging Physics, Real-Time Clock Honesty & Separately Labeled Test Fixture

- **Decision**:
  - **Charging model**: `L2_AC` (`19.2 kW` max, `0.92` eff.) and `DC_FAST` (`50.0 kW` max, `0.90` eff.) with realistic vehicle caps (`COMPACT_EV`, `SEDAN`, `HATCHBACK`, `SUV`; `58–92 kWh` batteries) and piecewise CC-CV taper (`100%` below `80%` SoC, linear down to `25%` at `100%` SoC). Hub transformer cap (`350 kW` / `220 kW`) and campus grid import headroom (`5,000 kW` minus non-EV net import) curtail proportionally when exceeded.
  - **Real-time live mode**: Strictly `1×` elapsed wall-clock (`dtSeconds = 1.0`) for charging progress and visitor-local clock sync. Vehicles arrive continuously via deterministic time-of-day Poisson-equivalent schedule (seeded PRNG keyed on `(seed, dayOfYear, minuteBucket)`). Initial snapshot populates varied valid states (`ARRIVING`/`EN_ROUTE`, `CHARGING` with realistic partial progress & elapsed start timestamps, `WAITING` during peak hours, `CHARGE_COMPLETE`/`DEPARTING`) so the campus is immediately alive on open without faking fast live charging!
  - **Separately labeled deterministic test fixture**: `POST /api/v1/simulation/ev/fixture` (scoped to caller `X-Session-Id`) initializes a small canonical fixture (e.g., `ev-demo-001` entering gate toward an open port, or optional `full-hub-queue` preset) and lets tests/acceptance drive deterministic steps via `POST /api/v1/simulation/ev/fixture/step` (`dtSeconds` bounded `1..600`) or an explicit fixture playback flag clearly surfaced as **`SIMULATED TEST FIXTURE · ACCELERATED`** in the UI—never conflated with normal `LIVE` visitor operation.

## Decision 8 — Lightweight Procedural 3D Vehicles & Reduced Motion

- **Decision**: Build a pure procedural Three.js vehicle component (`apps/web/src/features/campus-twin/scene/vehicles/EvVehiclesLayer.tsx` + `vehicleGeometry.ts`) with 4 distinct lightweight silhouettes (`COMPACT_EV`, `SEDAN`, `HATCHBACK`, `SUV`), muted architectural body palette (slate, sage, ceramic white, deep teal, warm sand, navy), sloped windshield/cabin glass, wheel wells/tires, subtle roof rails/hatch variation, and **emissive headlights + taillights** (plus subtle warm low-beam ground cone pools on asphalt) driven strictly by `nightFactor > 0.25 || ambientLuxProxy < 0.30` (never flickering randomly).
- **Performance**: On-demand R3F rendering (`frameloop="demand"`) calls `invalidate()` at ~`20–30 fps` ONLY while at least one vehicle has non-zero speed (`EN_ROUTE`, `ARRIVING`, `PARKING`, `DEPARTING`) and `!reducedMotion`. When `reducedMotion` is true, vehicles snap cleanly on each authoritative `1 Hz` snapshot with zero continuous frame loop.
- **No permanent label clutter**: Render compact status dot/hover ring or compact pill ONLY for the currently **selected** or **hovered** vehicle (plus subtle hub charging LEDs matching actual port status: idle slate/green, reserved amber, charging emerald, complete violet/cyan).

## Decision 9 — Preserving `open-webui`, Disk Headroom & Playwright Acceptance Plan

- **Decision**: Zero extra Docker/broker containers in Phase 3A (`docker-compose.yml` stays untouched). Remember `41 GiB` free disk headroom recorded in Phase 2A — check `df -h` before installing Playwright Chromium for recorded video demo, or use the built-in browser subagent + headless screenshot capture.

## Decision 10 — Compact Expandable Homepage Sidebar, `Live EV Activity` & Dedicated `Monitor` Page (`/monitor`)

- **Decision**: Preserve the approved warm ivory homepage layout, **`Operations`** page, and **`Assets`** page while tightening the right-hand sidebar (`AssetInspector.tsx`) into three clean, accessible, zero-duplication zones with contained scrolling (`lg:overflow-y-auto`, `min-h-0`):
  1. **Inline expandable activity rows**: Eliminate repeated asset names and duplicate status badges by integrating the contextual asset detail body directly inside the selected activity row (`aria-expanded` / `aria-controls`, keyboard operable). Preserve all existing lighting switches, `Show lighting modes`, asset selection, and camera focus behavior. When a non-primary asset (e.g., `Science & Math`, `Admin Hall`, `EV Hub B`, `Substation`, outdoor zone, or **selected EV vehicle**) is selected, expand it cleanly as one contextual row/item without duplicating its name/badge.
  2. **Compact `Campus · Energy Activity` card**: Retain on the homepage in compact form with the horizontal grid capacity utilization meter, current and available grid capacity (`kW`, `%`), and a miniature synchronized Demand/Solar/Grid trend graph (`CampusEnergyActivityPanel` `variant="compact"`, reconciled to `350`/`220 kW` EV caps and pinned live `evChargingKw`).
  3. **`Live EV Activity` card directly beneath**: `LiveEvActivityPanel.tsx` displays a compact **26-port status header** (`occupied/26`, `Hub A X/16`, `Hub B Y/10`, `waiting`) and **up to 4 active or recent vehicles** showing identifier (e.g., `EV-104`), destination (`EV Hub A` / `EV Hub B` / `Exit`), and lifecycle status chip (`ARRIVING`..`EXITED`), clickable to select and expand inline above.
  4. **Dedicated `Monitor` page (`/monitor`)**: Add **`Monitor`** tab (`Campus` | `Assets` | `Monitor` | `Operations`) hosting comprehensive analytics (`CampusEnergyActivityPanel` `variant="full"` with larger synchronized Demand/Solar/Grid trend graph, full asset load breakdown, and complete 26-port EV Hub A `16`/`350 kW` & EV Hub B `10`/`220 kW` status matrix). Zero unbuilt Phase 4–5 forecast/optimization controls.
- **Rationale**: Final owner-approved balance—preserves at-a-glance campus energy context AND live EV visibility without redundant card headers, clipping, or cramming full charts into a narrow sidebar.

## Decision 11 — Essential Phase 3 Observability Preserving Prometheus & Grafana Roadmap

- **Decision**: Add `micrometer-registry-prometheus` (Spring Boot `3.4.5` parent-managed, lightweight jar — zero extra containers in Phase 3A) alongside existing `spring-boot-starter-actuator`. Register low-cardinality `EvTelemetryMetrics` via Micrometer `MeterRegistry`:
  - Gauges: `energyiq_ev_active_sessions`, `energyiq_ev_ws_connections`, `energyiq_ev_active_tickers`, `energyiq_ev_vehicles{status}`, `energyiq_ev_ports{hub,state}`, `energyiq_ev_queue_depth{hub}`, `energyiq_ev_power_kw{hub}`.
  - Counters: `energyiq_ev_transitions_total{to}`, `energyiq_ev_invalid_transitions_total`, `energyiq_ev_curtailments_total{reason}`, `energyiq_ev_ws_frames_total{type}`, `energyiq_ev_ws_errors_total`.
  - **Strict cardinality rule**: Never tag by `sessionId`, `vehicleId`, or `portId` (prevents unbounded time-series memory growth).
  - **Security rule**: Do NOT expose `/actuator/prometheus` publicly in production profiles; limit to local/private networking (configured via env `MANAGEMENT_ENDPOINTS_WEB_EXPOSURE_INCLUDE`). Full Prometheus server, Grafana container, scrape configs, alert rules, and dashboards are **deferred to Phase 6 observability qualification**.
- **Rationale**: Directly honors the owner's approved Prometheus & Grafana roadmap while keeping Phase 3A lightweight, zero-broker, and disk-safe.
