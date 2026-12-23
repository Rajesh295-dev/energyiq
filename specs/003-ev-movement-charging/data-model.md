# Data Model: Phase 3A — EV Movement & Charging Simulation

**Feature**: `003-ev-movement-charging` | **Date**: 2026-12-22
**Persistence Strategy**: **Zero new Flyway migration (`V1`–`V5` untouched)**. Static hub definitions remain read-only from `V2` (`energy_asset`: `ev-west-hub`, `ev-south-hub`). Dynamic per-visitor EV runtime state resides in bounded in-memory `SessionState` (`MAX_SESSIONS = 1024`, `2 h` TTL eviction, extending [ADR-0005](../../docs/adr/0005-location-aware-session-environment.md)).

## 1. EV Lifecycle State Machine (`EvLifecycleStatus`)

Exact 8-state enum:

```text
ARRIVING -> EN_ROUTE -> PARKING -> CHARGING -> CHARGE_COMPLETE -> DEPARTING -> EXITED
                   \-> WAITING -> PARKING -/
                   \-> EN_ROUTE (reassignment when preferred hub fills)
```

| From | Allowed `To` States | Guard / Rule |
|---|---|---|
| `ARRIVING` | `EN_ROUTE` | Vehicle spawned at main entrance approach (`gate_approach_south`) with assigned destination hub & route. |
| `EN_ROUTE` | `PARKING`, `WAITING`, `EN_ROUTE` | `PARKING`: reached hub apron AND holds exclusive reservation on one free port. `WAITING`: preferred hub full & queue slot reserved (alternate hub full/ineligible). `EN_ROUTE`: redirected deterministically to alternate hub before parking. |
| `WAITING` | `PARKING`, `DEPARTING` | `PARKING`: promoted from head of FIFO queue when a port is released and exclusively reserved for this vehicle. `DEPARTING`: bounded safety abandonment (only in fixture/timeout edge case; `0 kW`). |
| `PARKING` | `CHARGING`, `CHARGE_COMPLETE` | Reached exact bay pose on assigned port; if `currentSocPct < targetSocPct` → `CHARGING`, else → `CHARGE_COMPLETE` (`0 kW`). |
| `CHARGING` | `CHARGE_COMPLETE` | `currentSocPct >= targetSocPct - 0.01` (snapped to `targetSocPct`) or max dwell reached; sets `chargingPowerKw = 0.0`, `chargingEndedAt`. |
| `CHARGE_COMPLETE` | `DEPARTING` | Brief realistic unplug grace period (`20 s` live / `2 s` in fixture); releases exclusive port reservation (`occupied -> available`) and begins exit route. |
| `DEPARTING` | `EXITED` | Reached `gate_approach_south` exit boundary (`progress >= 1.0`). |
| `EXITED` | *(terminal — none)* | Pruned from active list after bounded retention (`10 s`) while retaining its `EXITED` event in the event ring buffer. |

All transitions NOT in the table above MUST throw `IllegalStateException` (rejected without mutating state).

## 2. Canonical Entities & Constrained Fields

### `EvVehicleState` (Runtime Session Record / API & WS DTO)

| Field | Type / Constraint | Notes |
|---|---|---|
| `EvVehicleState.vehicleId` | `String`, pattern `^ev-[a-z0-9-]{3,32}$`, unique per session | e.g., `ev-104`, `ev-demo-001` |
| `EvVehicleState.displayLabel` | `String`, `1..24` chars | Compact code e.g. `EV-104` (only shown on select/hover, never permanently cluttered) |
| `EvVehicleState.category` | Enum `COMPACT_EV \| SEDAN \| HATCHBACK \| SUV` | Maps to procedural 3D silhouette & specs |
| `EvVehicleState.modelName` | `String`, `1..40` chars | Fictional generic model label (e.g., `Meridian Sedan 75`) — no real trademarks |
| `EvVehicleState.colorHex` | `String`, regex `^#[0-9a-fA-F]{6}$` | Deterministic muted palette pick |
| `EvVehicleState.status` | Enum `EvLifecycleStatus` (`8` states above) | Authoritative current state |
| `EvVehicleState.positionX` | `double`, finite, world meters (`[-85, 85]`) | Exact X coordinate in 3D campus space |
| `EvVehicleState.positionZ` | `double`, finite, world meters (`[-65, 70]`) | Exact Z coordinate in 3D campus space |
| `EvVehicleState.headingRad` | `double`, finite, `[-π, π]` | `atan2(tx, tz)` smooth travel/bay orientation |
| `EvVehicleState.speedMps` | `double`, `>= 0.0`, `<= 10.0` | `0.0` while `WAITING`, `PARKING` settled, `CHARGING`, `CHARGE_COMPLETE`, `EXITED` |
| `EvVehicleState.routeId` | Enum `EvRouteId` (`entrance_to_ev_hub_a \| entrance_to_ev_hub_b \| ev_hub_a_to_exit \| ev_hub_b_to_exit \| entrance_to_solar_canopy \| campus_loop_cw`) | Matches `contracts/data/campus-road-graph-v1.json` |
| `EvVehicleState.routeProgress` | `double`, `[0.0, 1.0]` | Normalized arc-length progress along current route |
| `EvVehicleState.destinationHubId` | `String`, enum `ev-west-hub \| ev-south-hub` | Preserves `V2` asset IDs |
| `EvVehicleState.assignedPortId` | `String \| null`, pattern `^ev[ab]-(0[1-9]\|1[0-6])$` | Exclusive; at most ONE active vehicle may hold any `assignedPortId` |
| `EvVehicleState.queuePosition` | `Integer \| null`, `>= 1`, `<= 4` | Non-null ONLY when `status == WAITING` |
| `EvVehicleState.batteryCapacityKwh` | `BigDecimal`, `> 0`, `<= 200.0` | `58` / `64` / `75` / `92` kWh by category |
| `EvVehicleState.currentSocPct` | `BigDecimal`, `[0.00, 100.00]` | Advances strictly from power × `dt` × efficiency / capacity |
| `EvVehicleState.targetSocPct` | `BigDecimal`, `(0.00, 100.00]`, `>= initialSocPct` | Typical `80%–95%` |
| `EvVehicleState.maxChargeRateKw` | `BigDecimal`, `> 0`, `<= 50.0` | Vehicle-side acceptance cap |
| `EvVehicleState.chargingPowerKw` | `BigDecimal`, `>= 0.000`, `<= 50.000` | MUST be `0.000` whenever `status != CHARGING` |
| `EvVehicleState.energyDeliveredKwh` | `BigDecimal`, `>= 0.000` | Cumulative energy stored inside battery this visit |
| `EvVehicleState.curtailmentReason` | Enum `NONE \| TAPER_HIGH_SOC \| HUB_CAPACITY_LIMIT \| GRID_CAPACITY_LIMIT \| VEHICLE_LIMIT` | Explains power < charger rated max |
| `EvVehicleState.arrivedAt` | ISO-8601 UTC `Instant` | Authoritative arrival timestamp |
| `EvVehicleState.chargingStartedAt` | ISO-8601 UTC `Instant \| null` | Set on entry to `CHARGING` |
| `EvVehicleState.chargingEndedAt` | ISO-8601 UTC `Instant \| null` | Set on entry to `CHARGE_COMPLETE` |
| `EvVehicleState.headlightsOn` | `boolean` | Derived strictly from `ambientLuxProxy < 0.30 || solarElevationDeg <= 6.0` for moving/active cars |
| `EvVehicleState.provenance` | Enum `Provenance` (`SIMULATED`) | Constant `SIMULATED` |

### `EvChargingPort` (16 at EV Hub A, 10 at EV Hub B)

| Field | Type / Constraint | Notes |
|---|---|---|
| `EvChargingPort.portId` | `String`, PK within session | `eva-01`..`eva-16`, `evb-01`..`evb-10` |
| `EvChargingPort.hubId` | Enum `ev-west-hub \| ev-south-hub` | Matches `V2` asset ID |
| `EvChargingPort.chargerTier` | Enum `L2_AC \| DC_FAST` | Hub A: 14 L2 + 2 DC; Hub B: 8 L2 + 2 DC |
| `EvChargingPort.maxPowerKw` | `BigDecimal`, `19.200` (L2) or `50.000` (DC) | Individual charger limit |
| `EvChargingPort.efficiency` | `BigDecimal`, `0.920` (L2) or `0.900` (DC) | Charging efficiency `(0, 1]` |
| `EvChargingPort.bayX` | `double`, finite | Exact 3D parking slot X |
| `EvChargingPort.bayZ` | `double`, finite | Exact 3D parking slot Z |
| `EvChargingPort.bayHeadingRad` | `double`, finite | Parked car heading facing pedestal |
| `EvChargingPort.status` | Enum `AVAILABLE \| RESERVED \| CHARGING \| COMPLETE` | Synchronized strictly with occupying vehicle |
| `EvChargingPort.occupyingVehicleId` | `String \| null` | Unique across all ports in session; NULL iff `AVAILABLE` |
| `EvChargingPort.deliveredPowerKw` | `BigDecimal`, `>= 0.000` | Matches occupying vehicle `chargingPowerKw` when `CHARGING`, else `0.000` |

### `EvHubState` (Aggregated Snapshot for EV Hub A & EV Hub B)

| Field | Type / Constraint | Notes |
|---|---|---|
| `EvHubState.hubId` | Enum `ev-west-hub \| ev-south-hub` | Preserves `V2` ID |
| `EvHubState.displayName` | `String` | `EV Hub A` / `EV Hub B` |
| `EvHubState.ratedPowerKw` | `BigDecimal` (`350.000` / `220.000`) | Preserved from `V2` `energy_asset.rated_load_kw` |
| `EvHubState.totalPorts` | `int` (`16` / `10`) | Preserved from `V2` `energy_asset.charger_count` |
| `EvHubState.occupiedPorts` | `int`, `[0, totalPorts]` | Count of ports with `occupyingVehicleId != null` (`RESERVED \| CHARGING \| COMPLETE`) |
| `EvHubState.chargingPorts` | `int`, `[0, occupiedPorts]` | Count of ports in `CHARGING` |
| `EvHubState.availablePorts` | `int`, `totalPorts - occupiedPorts` | Exact conservation invariant |
| `EvHubState.waitingCount` | `int`, `[0, 4]` | Exact count of `WAITING` vehicles targeting this hub |
| `EvHubState.livePowerKw` | `BigDecimal`, `[0.000, ratedPowerKw]` | Exact `SUM(port.deliveredPowerKw)` |
| `EvHubState.flexibleLoadRatio` | `BigDecimal` (`0.700` / `0.650`) | Preserved from `V2` |
| `EvHubState.hubCurtailed` | `boolean` | `true` when raw request exceeded `ratedPowerKw` |
| `EvHubState.ports` | `List<EvChargingPort>` | Length == `totalPorts` |
| `EvHubState.queueVehicleIds` | `List<String>` | Ordered FIFO (`length == waitingCount`) |

### `EvSimulationEvent` (Bounded Ring Buffer, `max 40` Events Per Session)

| Field | Type / Constraint | Notes |
|---|---|---|
| `EvSimulationEvent.eventId` | `String`, monotonic per session (`evt-<seq>-<n>`) | Stable React key |
| `EvSimulationEvent.sequence` | `long`, `>= 0` | Snapshot sequence when emitted |
| `EvSimulationEvent.eventType` | Enum `VEHICLE_ARRIVING \| VEHICLE_EN_ROUTE \| VEHICLE_QUEUED \| VEHICLE_REASSIGNED \| PORT_RESERVED \| CHARGING_STARTED \| CHARGING_CURTAILED \| CHARGE_COMPLETE \| PORT_RELEASED \| VEHICLE_DEPARTING \| VEHICLE_EXITED` | Grounded real transitions only |
| `EvSimulationEvent.vehicleId` | `String` | Related vehicle ID |
| `EvSimulationEvent.hubId` | `String \| null` | Related hub ID |
| `EvSimulationEvent.portId` | `String \| null` | Related port ID |
| `EvSimulationEvent.summary` | `String`, `<= 140` chars | Human-readable message for activity panel |
| `EvSimulationEvent.powerDeltaKw` | `BigDecimal \| null` | Signed kW change on start/complete/curtail |
| `EvSimulationEvent.occurredAt` | ISO-8601 UTC `Instant` | Authoritative backend timestamp |
| `EvSimulationEvent.provenance` | Enum `Provenance` (`SIMULATED`) | Always `SIMULATED` |

### `EvScenarioFixture` (Test/Acceptance-Only Session Flag)

| Field | Type / Constraint | Notes |
|---|---|---|
| `EvScenarioFixture.isTestFixture` | `boolean` | `false` for all normal visitor sessions |
| `EvScenarioFixture.fixtureId` | `String \| null` | e.g., `full-lifecycle-single`, `full-hub-queue`, `grid-headroom-clamp` |
| `EvScenarioFixture.label` | `String \| null` | e.g., `SIMULATED TEST FIXTURE · ACCELERATED` |
| `EvScenarioFixture.timeScale` | `double`, `[1.0, 600.0]` | Strictly `1.0` whenever `isTestFixture == false` |

## 3. Energy Conservation & Integrity Invariants

1. **Port exclusivity**: For all pairs of vehicles $v_1 \ne v_2$ with non-null `assignedPortId`, $v_1.\text{assignedPortId} \ne v_2.\text{assignedPortId}$.
2. **Occupied count parity**: `hub.occupiedPorts == hub.ports.filter(occupied).size == vehicles.filter(v => v.destinationHubId == hub.hubId && v.assignedPortId != null).size`.
3. **Zero ghost load**: If `v.status != CHARGING`, `v.chargingPowerKw == 0.000`.
4. **Exact campus EV sum**: `campusSim.evChargingKw == SUM(hub.livePowerKw) == SUM(v.chargingPowerKw)`.
5. **Zero double-counting**: `campusTotalDemandKw == campusBuildingNonLightingKw + campusBuildingLightingKw + campusOutdoorLightingKw + evChargingKw` (`campusDoubleCountErrorKw == 0.000`).
6. **Hub & grid caps**: `ev-west-hub.livePowerKw <= 350.000`, `ev-south-hub.livePowerKw <= 220.000`, `netGridImportKw <= 5000.000`.
7. **Battery conservation**: Per step, `|ΔsocPct/100 * capacityKwh - chargingPowerKw * (dtSec/3600) * efficiency| <= 0.01 kWh` (except exact clamp at `targetSocPct`).
8. **Stationary campus battery unchanged**: `bess-central-01` remains `50%` SoC, `0.000 kW` power.
