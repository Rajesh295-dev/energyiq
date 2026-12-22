# Data Model: Phase 2A — Lighting Zone Foundation & Vertical-Slice State

**Feature**: `002-campus-twin-lighting` (Phase 2A subset) | **Date**: 2026-12-22
**Migration**: Forward-only `services/core-api/src/main/resources/db/migration/V3__lighting_zone_foundation.sql`
*(Phase 1 `V1` and `V2` migrations remain completely unchanged.)*

## 1. Static Configuration Entity: `LightingZone` (`lighting_zone` — Immutable During Simulation)

Separates physical/scheduled lighting configuration from runtime simulation state (per `spec.md` FR-009).

| Field / Column | Type & Constraints | Purpose |
|---|---|---|
| `LightingZone.id` (`id`) | `VARCHAR(64)` PK, NOT NULL, lowercase slug (`LENGTH > 0 AND id = LOWER(id)`) | Canonical zone ID (e.g. `lzn-eng-interior`) |
| `LightingZone.campusId` (`campus_id`) | `VARCHAR(64)` FK → `campus(id)`, NOT NULL | Owner campus (`gautam-university`) |
| `LightingZone.assetId` (`asset_id`) | `VARCHAR(64)` FK → `energy_asset(id)`, NULLABLE | NOT NULL for `INTERIOR`/`EXTERIOR`; NULL for outdoor zones |
| `LightingZone.feederLinkId` (`feeder_link_id`) | `VARCHAR(64)` FK → `distribution_link(id)`, NOT NULL | Explicit electrical feeder association |
| `LightingZone.name` (`name`) | `VARCHAR(120)` NOT NULL | Human-readable display label |
| `LightingZone.zoneType` (`zone_type`) | `VARCHAR(24)` NOT NULL, enum `INTERIOR \| EXTERIOR \| STREETLIGHT \| PATHWAY \| PARKING_LOT \| COURTYARD` | Building vs. separately metered outdoor zone |
| `LightingZone.fixtureCount` (`fixture_count`) | `INTEGER` NOT NULL, `CHECK (fixture_count > 0)` | Equivalent LED luminaire-bank/fixture count |
| `LightingZone.fixtureRatedW` (`fixture_rated_w`) | `NUMERIC(8,2)` NOT NULL, `CHECK (fixture_rated_w > 0)` | Rated power per fixture (`W`) |
| `LightingZone.ratedPowerKw` (`rated_power_kw`) | `NUMERIC(10,3)` NOT NULL, `CHECK (rated_power_kw > 0 AND ABS(rated_power_kw - (fixture_count * fixture_rated_w / 1000.0)) <= 0.001)` | Total zone rated load (`kW`) |
| `LightingZone.defaultMode` (`default_mode`) | `VARCHAR(8)` NOT NULL, enum `AUTO \| ON \| OFF \| DIM` | Initial control mode on reset |
| `LightingZone.defaultDimPct` (`default_dim_pct`) | `NUMERIC(5,2)` NOT NULL, `BETWEEN 0 AND 100` | Default dim level (`%`) |
| `LightingZone.egressMinPct` (`egress_min_pct`) | `NUMERIC(5,2)` NOT NULL, `BETWEEN 0 AND 100` | Minimum closed-building `AUTO` safety/egress floor (`%`) |
| `LightingZone.scheduleProfile` (`schedule_profile`) | `VARCHAR(32)` NOT NULL | Key referencing documented schedule curve |
| `LightingZone.occupancyCoupled` (`occupancy_coupled`) | `BOOLEAN` NOT NULL | Whether `AUTO` scales with occupancy |
| `LightingZone.daylightResponsive` (`daylight_responsive`) | `BOOLEAN` NOT NULL | Whether `AUTO` responds to solar elevation / daylight |
| `LightingZone.duskElevationDeg` (`dusk_elevation_deg`) | `NUMERIC(4,1)` NOT NULL, DEFAULT `6.0` | Solar elevation (`deg`) triggering dusk activation |
| `LightingZone.weatherLuxThreshold` (`weather_lux_threshold`) | `NUMERIC(6,2)` NOT NULL, DEFAULT `0.35` | Reserved Phase 2B/3 overcast threshold |
| `LightingZone.provenance` (`provenance`) | `VARCHAR(32)` NOT NULL, provenance enum | Seed: `SIMULATED` |

**Table CHECK invariant**:
- `chk_lzn_asset_coupling`: `(zone_type IN ('INTERIOR','EXTERIOR') AND asset_id IS NOT NULL) OR (zone_type IN ('STREETLIGHT','PATHWAY','PARKING_LOT','COURTYARD') AND asset_id IS NULL)`

**Indexes**:
- `idx_lighting_zone_campus_type (campus_id, zone_type)`
- `idx_lighting_zone_asset (asset_id)`
- `idx_lighting_zone_feeder (feeder_link_id)`

### Canonical Seeded Rows in `V3` (`18` Static Rows — `ON CONFLICT DO NOTHING`)

- **14 Building Zones** (carved out of existing Phase 1 `ratedLoadKw`; `0.0 kW` double-counting across all 7 buildings):
  - `bld-engineering` *(Phase 2A vertical slice)*: `lzn-eng-interior` (`680 × 200 W = 136.000 kW`, `egress 10%`), `lzn-eng-exterior` (`85 × 200 W = 17.000 kW`, `egress 0%`); feeder `lnk-admin-eng`; non-lighting base **`697.000 kW`**.
  - `bld-science`: `lzn-sci-interior` (`544 × 200 W = 108.800 kW`), `lzn-sci-exterior` (`68 × 200 W = 13.600 kW`); feeder `lnk-eng-science`.
  - `bld-research-lab`: `lzn-res-lab-interior` (`644 × 200 W = 128.800 kW`, `egress 25%`), `lzn-res-lab-exterior` (`92 × 200 W = 18.400 kW`); feeder `lnk-sci-research`.
  - `bld-library`: `lzn-lib-interior` (`420 × 200 W = 84.000 kW`), `lzn-lib-exterior` (`63 × 200 W = 12.600 kW`); feeder `lnk-admin-library`.
  - `bld-admin`: `lzn-adm-interior` (`238 × 200 W = 47.600 kW`), `lzn-adm-exterior` (`42 × 200 W = 8.400 kW`); feeder `lnk-grid-admin`.
  - `bld-north-residence`: `lzn-nres-interior` (`390 × 200 W = 78.000 kW`, `egress 15%`), `lzn-nres-exterior` (`52 × 200 W = 10.400 kW`); feeder `lnk-lib-north-res`.
  - `bld-south-residence`: `lzn-sres-interior` (`345 × 200 W = 69.000 kW`, `egress 15%`), `lzn-sres-exterior` (`46 × 200 W = 9.200 kW`); feeder `lnk-lib-south-res`.
- **4 Outdoor Zones** (`55.440 kW` total independent metered load):
  - `lzn-campus-streets` *(Phase 2A vertical slice)*: `STREETLIGHT`, `lnk-grid-admin`, `120 × 200 W = 24.000 kW`.
  - `lzn-campus-pathways` *(Phase 2A vertical slice)*: `PATHWAY`, `lnk-admin-library`, `160 × 60 W = 9.600 kW`.
  - `lzn-campus-parking`: `PARKING_LOT`, `lnk-grid-ev-west`, `60 × 300 W = 18.000 kW`.
  - `lzn-campus-courtyard`: `COURTYARD`, `lnk-admin-eng`, `48 × 80 W = 3.840 kW`.

## 2. Dynamic Runtime State Entity: `SimulationRun` (`simulation_run`)

Holds active vertical-slice simulation clock and defaults (and extends cleanly to full Phase 3 runs).

| Field / Column | Type & Constraints | Purpose |
|---|---|---|
| `SimulationRun.id` (`id`) | `VARCHAR(64)` PK, NOT NULL, lowercase slug | Canonical Phase 2A singleton: `phase2a-vertical-slice` |
| `SimulationRun.campusId` (`campus_id`) | `VARCHAR(64)` FK → `campus(id)`, NOT NULL | `gautam-university` |
| `SimulationRun.scenarioId` (`scenario_id`) | `VARCHAR(64)` FK → `scenario_definition(id)`, NOT NULL | `normal-weekday` |
| `SimulationRun.randomSeed` (`random_seed`) | `BIGINT` NOT NULL | Deterministic seed (`1001`) |
| `SimulationRun.season` (`season`) | `VARCHAR(16)` NOT NULL, enum `SPRING \| SUMMER \| FALL \| WINTER` | Phase 2A default: `SPRING` |
| `SimulationRun.dayOfYear` (`day_of_year`) | `INTEGER` NOT NULL, `BETWEEN 1 AND 366` | Phase 2A default: `110` (Apr 20) |
| `SimulationRun.weatherCondition` (`weather_condition`) | `VARCHAR(24)` NOT NULL, enum `CLEAR \| PARTLY_CLOUDY \| OVERCAST \| RAIN \| SNOW` | Phase 2A default: `CLEAR` |
| `SimulationRun.timeOfDayMinutes` (`time_of_day_minutes`) | `INTEGER` NOT NULL, `BETWEEN 0 AND 1439` | Simulated clock (`600` = `10:00`) |
| `SimulationRun.campusLightingMode` (`campus_lighting_mode`) | `VARCHAR(8)` NOT NULL, enum `AUTO \| ON \| OFF` | Default slice lighting control (`AUTO`) |
| `SimulationRun.sequence` (`sequence`) | `BIGINT` NOT NULL, `>= 0` | Monotonic update sequence number |
| `SimulationRun.status` (`status`) | `VARCHAR(16)` NOT NULL, enum `RUNNING \| PAUSED \| COMPLETED \| RESET` | Phase 2A default: `PAUSED` |
| `SimulationRun.updatedAt` (`updated_at`) | `TIMESTAMP WITH TIME ZONE` NOT NULL | Last authoritative update |
| `SimulationRun.provenance` (`provenance`) | `VARCHAR(32)` NOT NULL, provenance enum | `SIMULATED` |

## 3. Dynamic Per-Zone State Entity: `LightingZoneState` (`lighting_zone_state`)

Persists active/overridden lighting state per `(run_id, zone_id)` cleanly separated from immutable `lighting_zone` rows. *(Phase 3 may append historical time-series snapshots via a dedicated history table or sequence key.)*

| Field / Column | Type & Constraints | Purpose |
|---|---|---|
| `LightingZoneState.runId` (`run_id`) | `VARCHAR(64)` FK → `simulation_run(id)`, PK part 1 | Active run (`phase2a-vertical-slice`) |
| `LightingZoneState.zoneId` (`zone_id`) | `VARCHAR(64)` FK → `lighting_zone(id)`, PK part 2 | Zone FK (4 slice rows in Phase 2A) |
| `LightingZoneState.overrideMode` (`override_mode`) | `VARCHAR(8)` NOT NULL, enum `AUTO \| ON \| OFF` | User override (`AUTO` = follow campus/schedule) |
| `LightingZoneState.isManualOverride` (`is_manual_override`) | `BOOLEAN` NOT NULL | `true` when user overrides zone or campus to `ON`/`OFF` |
| `LightingZoneState.effectiveMode` (`effective_mode`) | `VARCHAR(8)` NOT NULL, enum `AUTO \| ON \| OFF \| DIM` | Computed mode after campus/zone precedence |
| `LightingZoneState.activeDimPct` (`active_dim_pct`) | `NUMERIC(5,2)` NOT NULL, `BETWEEN 0 AND 100` | Actual simulated brightness (`%`) |
| `LightingZoneState.activePowerKw` (`active_power_kw`) | `NUMERIC(10,3)` NOT NULL, `>= 0` | `ROUND(rated_power_kw * active_dim_pct / 100.0, 3)` |
| `LightingZoneState.triggerReason` (`trigger_reason`) | `VARCHAR(32)` NOT NULL, enum `DAYLIGHT_SUFFICIENT \| DUSK_SCHEDULE \| OCCUPANCY_DAYLIGHT \| OCCUPANCY_EGRESS \| MANUAL_ON \| MANUAL_OFF` | Transparent reason driving state |
| `LightingZoneState.sequence` (`sequence`) | `BIGINT` NOT NULL, `>= 0` | Matches `simulation_run.sequence` |
| `LightingZoneState.simulationTimeLabel` (`simulation_time_label`) | `VARCHAR(5)` NOT NULL | `HH:MM` simulated clock |
| `LightingZoneState.updatedAt` (`updated_at`) | `TIMESTAMP WITH TIME ZONE` NOT NULL | Authoritative timestamp |
| `LightingZoneState.provenance` (`provenance`) | `VARCHAR(32)` NOT NULL, provenance enum | `SIMULATED` |

## 4. Transient API Snapshot DTO (`VerticalSliceLightingResponse`)

Returned by `GET/PUT /api/v1/simulation/lighting` and `POST /api/v1/simulation/lighting/reset`:
- Metadata: `schemaVersion` (`"1.1.0"`), `runId`, `sequence`, `provenance` (`SIMULATED`), `unitSystem` (`"SI"`), `isFictionalCampus` (`true`), `latitudeDeg` (`40.0`), `timezone` (`"America/New_York"`), `dayOfYear`, `season` (`SPRING`), `timeOfDayMinutes` (`0..1439`), `timeLabel` (`"HH:MM"`).
- Solar geometry: `solarElevationDeg`, `solarAzimuthDeg`, `sunriseMinutes`, `sunsetMinutes`, `isDaylight`, `daylightBand` (`NIGHT | DAWN | DAY | SUNSET`).
- Controls: `campusLightingMode` (`AUTO | ON | OFF`).
- Authoritative power breakdown (`kW`, zero double-counting):
  - `buildingId` (`"bld-engineering"`), `buildingRatedLoadKw` (`850.0`), `buildingNonLightingRatedKw` (`697.0`), `buildingSimulatedNonLightingKw`, `buildingInteriorLightingKw`, `buildingExteriorLightingKw`, `buildingTotalDemandKw`, `buildingLightingDoubleCountErrorKw` (`0.0`).
  - `outdoorSliceRatedKw` (`33.60`), `outdoorSliceLightingKw`, `sliceTotalDemandKw` (`buildingTotalDemandKw + outdoorSliceLightingKw`).
- `zones`: array of 4 `LightingZoneStateDto` items (`lzn-eng-interior`, `lzn-eng-exterior`, `lzn-campus-streets`, `lzn-campus-pathways`) with ratings, fixture counts, feeder link IDs, override status, effective mode, dim `%`, active `kW`, and trigger reason.
- `assumptions`: concise array of strings documenting synthetic `40.0° N` latitude, equivalent LED luminaire bank assumptions, weekday occupancy curve, and zero-double-counting carve-out.

## 5. Frontend Extensible Environment State (`apps/web/src/features/campus-twin/environment/types.ts`)

```ts
type Season = 'SPRING' | 'SUMMER' | 'FALL' | 'WINTER';
type WeatherCondition = 'CLEAR' | 'PARTLY_CLOUDY' | 'OVERCAST' | 'RAIN' | 'SNOW';
type DaylightBand = 'NIGHT' | 'DAWN' | 'DAY' | 'SUNSET';
```

## 6. Phase 2B + 2C Forward-Only Extension (`V4__campus_sports_center.sql`)

Preserves `V1`, `V2`, and `V3` untouched:
- Adds `'RECREATION'` to `energy_asset` `chk_asset_category`.
- Updates `bld-science` display name to `'Curie Science & Mathematics Complex'` (ID unchanged).
- Seeds **`bld-sports-center`** (`Sports & Recreation Center`, `RECREATION`, `220.00 kW` rated load, virtual `(810, 460)`), **`lnk-grid-sports`** (`grid-main-substation` → `bld-sports-center`, `MV_FEEDER`, `400.00 kW`, `0.0070` loss).
- Seeds 2 carved lighting zones (`0.0 kW` double-counting):
  - `lzn-sports-interior`: `INTERIOR`, `180 × 200 W = 36.000 kW`, `SPORTS_CENTER` (`06:00–23:00`), `egress 10%`, `lnk-grid-sports`.
  - `lzn-sports-exterior`: `EXTERIOR`, `40 × 200 W = 8.000 kW`, `DUSK_TO_DAWN`, `lnk-grid-sports`.
  - Non-lighting base = `176.000 kW` (`176 + 36 + 8 = 220.000 kW`).
- Adds `dim_override_pct NUMERIC(5,2)` (nullable, `CHECK BETWEEN 0 AND 100`) on `lighting_zone_state` for manual `DIM` persistence.
- **Counts after `V4`**: `1` campus, **`14`** assets (`10` categories), **`14`** feeder links, `7` scenarios, **`20`** static lighting zones (`16` building + `4` outdoor).
- **Capacity audit (zero silent grid upgrade)**: `4,350.00` (8 buildings) + `570.00` (2 EV hubs) + `55.44` (4 outdoor zones) = **`4,975.44 kW`** non-coincident max vs `grid-main-substation.max_import_kw = 5,000.00 kW` (**`24.56 kW` reserve headroom**).

### Transient Full-Campus Response DTO (`CampusSimulationResponse` — `core-api-v1.yaml` `1.2.0`)
Extends Phase 2A snapshot with `weatherCondition`, `outdoorTempC`, `activeTariffUsdPerKwh`, `estimatedHourlyCostUsd`, `campusRatedLoadKw`, `campusNonLightingKw`, `campusBuildingLightingKw`, `campusOutdoorLightingKw`, `campusTotalLightingKw`, `solarGenerationKw`, `evChargingKw`, `campusTotalDemandKw`, `netGridImportKw`, `netGridExportKw`, `gridImportCapacityKw` (`5000.0`), `gridCapacityMarginKw`, `campusDoubleCountErrorKw` (`0.0`), per-building `buildings[]` (`8` buildings with non-lighting, interior, exterior, total, connected feeders), `energyAssets[]` (`solar-eng-roof`, `solar-west-canopy`, `ev-west-hub`, `ev-south-hub`, `bess-central-01`, `grid-main-substation`), and all `20` `zones[]`.
