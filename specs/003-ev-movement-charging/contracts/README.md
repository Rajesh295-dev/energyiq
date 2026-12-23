# Phase 3A Interface Contracts Index (Planned — Pending PG `V5` Gate)

> **Approval status**: PG `V5` acceptance complete; root `contracts/` files are **frozen for the clean Phase 2 Git checkpoint** and will be updated first when Phase 3A implementation begins (`T002`–`T004`). Single source of truth remains repository root `contracts/` (per [ADR-0003](../../../docs/adr/0003-websocket-protocol-and-contract-strategy.md)).

Once the owner provides passing PostgreSQL `V5` runtime acceptance evidence, the following additive, backward-compatible updates will be applied at repository root `contracts/` (single source of truth per [ADR-0003](../../../docs/adr/0003-websocket-protocol-and-contract-strategy.md)):

## 1. `contracts/data/campus-road-graph-v1.json` *(NEW)*

Canonical source for both Java (`services/core-api`) and TypeScript (`apps/web`):
- `schemaVersion`: `"1.0.0"`
- `nodes`: existing `ROAD_NODES` (`15` nodes)
- `segments`: existing `ROAD_SEGMENT_DEFS` (`8` spline segments with `tension: 0.45`, widths, lanes, speed limits, exact `[x, z]` control points)
- `routes`: existing `EV_ROUTES` (`6` named route definitions + `laneOffsetFactor`)
- `evHubs`: `ev-west-hub` (`16` bay coordinates/headings, `4` queue staging coordinates/headings) and `ev-south-hub` (`10` bay coordinates/headings, `4` queue staging coordinates/headings)

## 2. `contracts/openapi/core-api-v1.yaml` (`1.4.0` → `1.5.0`, Additive)

Preserves all existing Phase 1 + Phase 2 paths unchanged. Adds:
- **Additive optional fields on `CampusSimulationResponse`**:
  - `evSimulation` (`EvSimulationSnapshotDto`): `seed`, `isTestFixture`, `fixtureId`, `fixtureLabel`, `timeScale`, `totalChargingKw`, `totalActiveVehicles`, `hubs[]` (`EvHubStateDto`), `vehicles[]` (`EvVehicleStateDto`), `recentEvents[]` (`EvSimulationEventDto`), `evEnergyBalanceErrorKw`.
  - `bess-central-01` continues reporting seeded `50%` SoC (`0.0 kW`).
- **`GET /api/v1/simulation/ev`** (`X-Session-Id` optional; falls back to legacy deterministic evaluation): returns standalone `EvSimulationSnapshotDto` (`200`).
- **`POST /api/v1/simulation/ev/fixture`** (`X-Session-Id` required): initializes a clearly labeled deterministic test fixture inside the caller's session (`fixtureId`: `full-lifecycle-single | full-hub-queue | grid-headroom-clamp`, optional `seed`, `timeScale` `1..600`). Returns `CampusSimulationResponse` (`200`).
- **`POST /api/v1/simulation/ev/fixture/step`** (`X-Session-Id` required): advances an active test fixture session deterministically by `dtSeconds` (`1..600`). Returns `400` if session is not in fixture mode! Returns `CampusSimulationResponse` (`200`).

## 3. `contracts/schemas/ws-telemetry-v1.schema.json` (Reserved Draft → Active `1.0.0` / `1.1.0`)

Promotes the Phase 3 plain RFC 6455 JSON WebSocket frame contract to active use at endpoint `/ws/v1/simulation/campus?sessionId=<id>`:
- Preserves required envelope fields (`schemaVersion`, `eventType`, `runId`, `sequence`, `simulationTime`, `emittedAt`, `provenance: "SIMULATED"`, `unitSystem: "SI"`, `payload`).
- Extends `eventType` enum with `EV_EVENTS` (or embeds `evSimulation` + `recentEvents` cleanly inside `SNAPSHOT` payload so every frame stays self-contained for interpolation and sequence-gap recovery).
- Documents explicit `Origin` header check, `sessionId` regex validation, heartbeat (`HEARTBEAT` every `15 s`), and disconnect/reconnect REST resync rules.

## 4. Observability Contract Note (Essential Phase 3 Metrics → Phase 6 Qualification)

- `GET /actuator/prometheus` (restricted to local/private network; **not** publicly exposed in deployed environments) exposes low-cardinality `energyiq_ev_*` Micrometer gauges and counters defined in `research.md` Decision 11 (zero `sessionId`/`vehicleId`/`portId` tags). Prometheus server, Grafana dashboards, and alert rules land in Phase 6.
