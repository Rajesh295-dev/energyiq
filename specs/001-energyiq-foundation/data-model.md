# Phase 1 Data Model — Gautam University Foundation

**Feature**: `001-energyiq-foundation` | **Database**: PostgreSQL 16 (owned exclusively by
`services/core-api` via Flyway) | **Schema Version**: `v1`

Every constrained field below is the canonical source of truth cited by `tasks.md` using
`Entity.field` notation.

## 1. Conceptual ER Diagram

```mermaid
erDiagram
    CAMPUS ||--o{ ENERGY_ASSET : "contains"
    ENERGY_ASSET ||--o{ DISTRIBUTION_LINK : "source_of"
    ENERGY_ASSET ||--o{ DISTRIBUTION_LINK : "target_of"
    CAMPUS ||--o{ SCENARIO_DEFINITION : "configures"
```

*(Future Phases 2–3 reserve `simulation_run` and `asset_snapshot` tables; NOT migrated in Phase 1
to avoid unused schema overhead.)*

## 2. Canonical Entities & Constrained Fields

### `Campus` (table: `campus`)

| Field | Type / Constraint | Notes |
|---|---|---|
| `Campus.id` | `VARCHAR(64)` PK, NOT NULL, lowercase slug (`^[a-z0-9-]+$`) | Seed: `gautam-university` |
| `Campus.name` | `VARCHAR(120)` NOT NULL | Seed: `Gautam University` |
| `Campus.isFictional` | `BOOLEAN` NOT NULL DEFAULT `TRUE` | Column `is_fictional`; MUST be `TRUE` for fictional campus |
| `Campus.provenance` | `VARCHAR(32)` NOT NULL CHECK (`IN ('SIMULATED','HISTORICAL','PREDICTED','EXTERNAL','OPTIMIZED_RECOMMENDATION')`) | Seed: `SIMULATED` |
| `Campus.timezone` | `VARCHAR(64)` NOT NULL | Seed: `America/New_York` |
| `Campus.currencyCode` | `CHAR(3)` NOT NULL | Column `currency_code`; seed: `USD` |
| `Campus.canvasWidth` | `INTEGER` NOT NULL CHECK (`> 0`) | Column `canvas_width`; seed: `1000` |
| `Campus.canvasHeight` | `INTEGER` NOT NULL CHECK (`> 0`) | Column `canvas_height`; seed: `650` |
| `Campus.schemaVersion` | `VARCHAR(16)` NOT NULL | Column `schema_version`; seed: `1.0.0` |
| `Campus.createdAt` | `TIMESTAMPTZ` NOT NULL DEFAULT `NOW()` | Column `created_at` |

### `EnergyAsset` (table: `energy_asset`)

| Field | Type / Constraint | Notes |
|---|---|---|
| `EnergyAsset.id` | `VARCHAR(64)` PK, NOT NULL, lowercase slug (`^[a-z0-9-]+$`) | e.g., `bld-engineering`, `bess-central-01` |
| `EnergyAsset.campusId` | `VARCHAR(64)` FK → `campus.id` NOT NULL | Column `campus_id` |
| `EnergyAsset.name` | `VARCHAR(120)` NOT NULL | Display name |
| `EnergyAsset.category` | `VARCHAR(32)` NOT NULL CHECK (`IN ('ACADEMIC','RESIDENCE','LIBRARY','RESEARCH','ADMINISTRATIVE','SOLAR_PV','BATTERY_STORAGE','EV_CHARGING','UTILITY_GRID')`) | Covers all 9 required categories |
| `EnergyAsset.description` | `VARCHAR(400)` NOT NULL | Concise role description |
| `EnergyAsset.schematicX` | `NUMERIC(6,2)` NOT NULL CHECK (`>= 0 AND <= 1000`) | Column `schematic_x` (virtual grid, not GPS) |
| `EnergyAsset.schematicY` | `NUMERIC(6,2)` NOT NULL CHECK (`>= 0 AND <= 650`) | Column `schematic_y` (virtual grid, not GPS) |
| `EnergyAsset.ratedLoadKw` | `NUMERIC(10,2)` NULL CHECK (`>= 0`) | Column `rated_load_kw` (`kW`); buildings & EV |
| `EnergyAsset.ratedGenerationKw` | `NUMERIC(10,2)` NULL CHECK (`>= 0`) | Column `rated_generation_kw` (`kW`); solar PV |
| `EnergyAsset.energyCapacityKwh` | `NUMERIC(10,2)` NULL CHECK (`> 0`) | Column `energy_capacity_kwh` (`kWh`); BESS only |
| `EnergyAsset.maxChargeKw` | `NUMERIC(10,2)` NULL CHECK (`> 0`) | Column `max_charge_kw` (`kW`); BESS only |
| `EnergyAsset.maxDischargeKw` | `NUMERIC(10,2)` NULL CHECK (`> 0`) | Column `max_discharge_kw` (`kW`); BESS only |
| `EnergyAsset.socMinPct` | `NUMERIC(5,2)` NULL CHECK (`>= 0 AND < 100`) | Column `soc_min_pct` (`%`); BESS only |
| `EnergyAsset.socMaxPct` | `NUMERIC(5,2)` NULL CHECK (`> 0 AND <= 100`) | Column `soc_max_pct` (`%`); check `soc_max_pct > soc_min_pct` |
| `EnergyAsset.initialSocPct` | `NUMERIC(5,2)` NULL CHECK (`>= 0 AND <= 100`) | Column `initial_soc_pct` (`%`); BESS only, within `[soc_min_pct, soc_max_pct]` |
| `EnergyAsset.roundTripEfficiency` | `NUMERIC(4,3)` NULL CHECK (`> 0 AND <= 1`) | Column `round_trip_efficiency`; BESS only |
| `EnergyAsset.chargerCount` | `INTEGER` NULL CHECK (`> 0`) | Column `charger_count`; EV only |
| `EnergyAsset.flexibleLoadRatio` | `NUMERIC(4,3)` NULL CHECK (`>= 0 AND <= 1`) | Column `flexible_load_ratio`; EV/flexible assets |
| `EnergyAsset.maxImportKw` | `NUMERIC(10,2)` NULL CHECK (`> 0`) | Column `max_import_kw` (`kW`); utility grid only |
| `EnergyAsset.maxExportKw` | `NUMERIC(10,2)` NULL CHECK (`>= 0`) | Column `max_export_kw` (`kW`); utility grid only |
| `EnergyAsset.provenance` | `VARCHAR(32)` NOT NULL CHECK (same enum as `Campus.provenance`) | Seed: `SIMULATED` |
| `EnergyAsset.unitSystem` | `VARCHAR(16)` NOT NULL DEFAULT `'SI'` | Column `unit_system` |

Index: `idx_energy_asset_campus_category` on `(campus_id, category)`.

### `DistributionLink` (table: `distribution_link`)

| Field | Type / Constraint | Notes |
|---|---|---|
| `DistributionLink.id` | `VARCHAR(64)` PK, NOT NULL, lowercase slug (`^[a-z0-9-]+$`) | e.g., `lnk-grid-admin` |
| `DistributionLink.campusId` | `VARCHAR(64)` FK → `campus.id` NOT NULL | Column `campus_id` |
| `DistributionLink.sourceAssetId` | `VARCHAR(64)` FK → `energy_asset.id` NOT NULL | Column `source_asset_id` |
| `DistributionLink.targetAssetId` | `VARCHAR(64)` FK → `energy_asset.id` NOT NULL | Column `target_asset_id`; CHECK `source_asset_id <> target_asset_id` |
| `DistributionLink.tier` | `VARCHAR(32)` NOT NULL CHECK (`IN ('MV_FEEDER','LV_DISTRIBUTION','PV_INTERCONNECT')`) | Electrical tier label |
| `DistributionLink.capacityKw` | `NUMERIC(10,2)` NOT NULL CHECK (`> 0`) | Column `capacity_kw` (`kW`) |
| `DistributionLink.lineLossFactor` | `NUMERIC(5,4)` NOT NULL CHECK (`>= 0 AND < 0.2`) | Column `line_loss_factor` (fraction) |
| `DistributionLink.provenance` | `VARCHAR(32)` NOT NULL CHECK (same enum as `Campus.provenance`) | Seed: `SIMULATED` |

Unique constraint: `uq_link_source_target` on `(source_asset_id, target_asset_id)`.
Index: `idx_distribution_link_campus` on `(campus_id)`.

### `ScenarioDefinition` (table: `scenario_definition`)

| Field | Type / Constraint | Notes |
|---|---|---|
| `ScenarioDefinition.id` | `VARCHAR(64)` PK, NOT NULL, lowercase slug (`^[a-z0-9-]+$`) | e.g., `normal-weekday` |
| `ScenarioDefinition.campusId` | `VARCHAR(64)` FK → `campus.id` NOT NULL | Column `campus_id` |
| `ScenarioDefinition.name` | `VARCHAR(120)` NOT NULL | Human-readable label |
| `ScenarioDefinition.description` | `VARCHAR(400)` NOT NULL | Assumptions & behavior summary |
| `ScenarioDefinition.randomSeed` | `BIGINT` NOT NULL | Column `random_seed` (deterministic seed) |
| `ScenarioDefinition.timestepMinutes` | `INTEGER` NOT NULL CHECK (`IN (5, 15, 30, 60)`) | Column `timestep_minutes`; seed: `15` |
| `ScenarioDefinition.horizonHours` | `INTEGER` NOT NULL CHECK (`BETWEEN 1 AND 168`) | Column `horizon_hours`; seed: `24` |
| `ScenarioDefinition.loadMultiplier` | `NUMERIC(5,3)` NOT NULL CHECK (`> 0 AND <= 3`) | Column `load_multiplier` |
| `ScenarioDefinition.solarMultiplier` | `NUMERIC(5,3)` NOT NULL CHECK (`>= 0 AND <= 2`) | Column `solar_multiplier` |
| `ScenarioDefinition.evMultiplier` | `NUMERIC(5,3)` NOT NULL CHECK (`>= 0 AND <= 4`) | Column `ev_multiplier` |
| `ScenarioDefinition.tariffMultiplier` | `NUMERIC(5,3)` NOT NULL CHECK (`> 0 AND <= 5`) | Column `tariff_multiplier` |
| `ScenarioDefinition.optimizationEnabled` | `BOOLEAN` NOT NULL DEFAULT `FALSE` | Column `optimization_enabled` |
| `ScenarioDefinition.provenance` | `VARCHAR(32)` NOT NULL CHECK (same enum as `Campus.provenance`) | Seed: `SIMULATED` |

### Transient Read Model (Non-Persisted): `ServiceHealthSnapshot`

Returned by `GET /api/v1/system/status` (not stored in PostgreSQL):
- `ServiceHealthSnapshot.service`: `core-api` | `database` | `ai-engine`
- `ServiceHealthSnapshot.status`: `UP` | `DEGRADED` | `DOWN`
- `ServiceHealthSnapshot.latencyMs`: integer `>= 0`
- `ServiceHealthSnapshot.checkedAt`: ISO-8601 UTC timestamp
- `ServiceHealthSnapshot.message`: safe, secret-free diagnostic string

## 3. Canonical Seed Summary (`V2__seed_gautam_university.sql`)

All inserts use `ON CONFLICT DO NOTHING` for idempotency.

- **1 Campus**: `gautam-university` (`Gautam University`, fictional, `SIMULATED`, `1000 x 650`, `USD`).
- **13 Energy Assets** (all 9 categories; non-coincident max load `4700 kW` vs. `5000 kW` grid import; `1200 kW` solar PV; `2000 kWh / 500 kW` BESS):
  - `UTILITY_GRID` (1): `grid-main-substation` (`5000 kW` import / `2000 kW` export)
  - `BATTERY_STORAGE` (1): `bess-central-01` (`2000 kWh`, `±500 kW`, SoC `10–95%`, initial `50%`, η `0.90`)
  - `SOLAR_PV` (2): `solar-eng-roof` (`650 kW`), `solar-west-canopy` (`550 kW`)
  - `ACADEMIC` (2): `bld-engineering` (`850 kW`), `bld-science` (`680 kW`)
  - `RESEARCH` (1): `bld-research-lab` (`920 kW`)
  - `LIBRARY` (1): `bld-library` (`420 kW`)
  - `ADMINISTRATIVE` (1): `bld-admin` (`280 kW`)
  - `RESIDENCE` (2): `bld-north-residence` (`520 kW`), `bld-south-residence` (`460 kW`)
  - `EV_CHARGING` (2): `ev-west-hub` (`16` chargers, `350 kW`, flex `0.70`), `ev-south-hub` (`10` chargers, `220 kW`, flex `0.65`)
- **13 Distribution Links**: Single connected undirected graph spanning all 13 assets (PV links point `PV -> Building/EV`; grid feeds `bess-central-01`, `bld-admin`, and `ev-west-hub`).
- **7 Starter Scenarios** (all `15`-minute step, `24`-hour horizon, `SIMULATED`):
  `normal-weekday` (`1001`), `weekend-operation` (`1002`), `summer-heatwave` (`1003`),
  `high-ev-demand` (`1004`), `reduced-solar` (`1005`), `peak-pricing` (`1006`), and
  `optimized-battery` (`1007`, matching `peak-pricing` multipliers with `optimization_enabled=true`).

## 4. State Transitions & Domain Invariants (Verified in Phase 1 Tests)

- Every asset belongs to `gautam-university` and carries `provenance = SIMULATED`.
- All 9 asset categories appear at least once.
- Undirected BFS/DFS from `grid-main-substation` visits all 13 seeded assets (no isolated nodes).
- `socMaxPct > socMinPct` and `initialSocPct` lies within `[socMinPct, socMaxPct]` for BESS.
- Seed re-execution produces zero duplicate rows.
