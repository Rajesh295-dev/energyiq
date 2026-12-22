# Feature Specification: Immersive Campus Twin, Visualization Modes & Dynamic Lighting

**Feature Branch**: `002-campus-twin-lighting` *(Phases 2–3 consolidated feature spec)*

**Created**: 2026-12-22

**Status**: Draft — Documentation Only *(Pending Phase 1 runtime acceptance and owner go-ahead before rendering ADR update, planning, or implementation)*

**Input**: Consolidated Phase 2–3 requirements for **EnergyIQ — Gautam University Energy Digital Twin**, delivering an immersive campus-first homepage (recognizable architectural buildings, branded fictional entrance, landscaped grounds, roads, courtyards, walkways, parking, and energy infrastructure), three visualization modes (**Campus View**, **Energy View**, **Analytics View**), dedicated **Assets** and **Operations** pages, four seasonal environments, independent weather and 24-hour day/night lighting, and backend-authoritative non-double-counted `lighting_zone` electrical loads.

## Rendering Architecture *(Approved Target for Phase 2 — ADR-0004 Pending Phase 2 Planning)*

**Owner-approved target architecture**: **Lightweight Procedural 3D using `Three.js` + `React Three
Fiber v9`** (lazy-loaded on the Campus Twin route), paired with a **synchronized accessible DOM
control/selection layer** and a **functional non-WebGL 2D fallback**. *ADR-0002 remains preserved
and will be formally superseded via **ADR-0004** during Phase 2 `/speckit-plan`. No packages are
installed and no code exists yet.*

### Approved 3D Craft & Verification Guardrails

- **No simplistic placeholder boxes**: Every building in the final campus MUST have a distinct
  architectural silhouette with meaningful rooflines, facades, windows, entrances, and surrounding
  landscaping, alongside a recognizable branded fictional **Gautam University** entrance with signage.
- **Camera & comfort**: Inviting initial perspective entering the campus; smooth bounded orbit,
  pan, zoom, building selection, **camera focus**, and **Reset View**. **No mandatory introductory
  animations** (immediately interactive; respects `prefers-reduced-motion`).
- **One authoritative simulation across all modes**: **Campus View**, **Energy View**, and
  **Analytics View** render the exact same backend-authoritative simulation state.
- **Lightweight engineering discipline**: Procedural TypeScript geometry + `InstancedMesh`, zero
  heavy external `.glb`/map-tile/texture assets, and zero unnecessary WebGL post-processing.
- **Measured verification (no estimated claims)**: Phase 2 MUST verify actual React 19 peer
  compatibility, built lazy-chunk bundle size, browser frame pacing, mobile usability, and rendered
  quality in real browsers before acceptance.
- **Early 3D vertical slice gate**: Build and **visually review** a vertical slice first—comprising
  the **university entrance**, **one representative building**, **surrounding landscaping**, and
  **working day/night lighting**—before extending the architecture across all remaining campus assets.

### Comparative Evaluation Summary *(Basis for Approval)*

| Dimension | Custom SVG 2.5D (ADR-0002 baseline) | Lightweight Procedural 3D (Three.js + R3F v9) |
|---|---|---|
| **Visual immersion & architectural distinction** | Fixed oblique diagram; cannot orbit or glide past a campus entrance; feels schematic rather than a place you enter. | Genuine perspective arrival framing the branded entrance & central quad; distinct architectural silhouettes (library dome/clerestory, glazed labs, solar canopies, BESS containers, substation); smooth bounded orbit/pan/zoom. |
| **Day/night, sun & shadow realism** | Hand-authored flat polygons & CSS color shifts; shadows cannot physically track solar elevation/azimuth across seasons. | Single directional sun driven directly by simulated `solarElevationDeg` / azimuth (`40.0° N`, `dayOfYear`), real rotating shadows, sky/fog shifts, emissive window grids & warm lamp pools driven by `activeDimPct` / `activePowerKw`. |
| **3 visualization modes** | Layer/CSS toggles work well for schematic Energy & Analytics overlays, weaker architectural presence in Campus View. | Crisp transitions: **Campus View** (architectural beauty), **Energy View** (desaturated buildings + directional feeder flow arcs/tubes), **Analytics View** (extruded/tinted backend consumption overlays + metric callouts). |
| **Browser & mobile performance** | Fast for 13 nodes; SVG DOM + blur/glow filters degrade quickly with hundreds of individual windows, `388` outdoor lamps, trees, and weather particles. | `InstancedMesh` batches windows, `388` outdoor fixtures, and foliage into a handful of draw calls (`dpr={[1, 2]}`, conservative shadow-map budget, optional low-power shadow toggle on mobile). Requires lazy-loading (~`150–220 kB` gzipped estimated; measure when implemented). |
| **Accessibility (WCAG 2.1 AA)** | Strongest natively via DOM `<g role="button">`, focus rings, and screen-reader tree. | WebGL `<canvas>` is opaque to assistive tech unless paired with a **synchronized accessible DOM layer** (keyboard asset selector, focus announcements, `aria-live` state summaries, and **2D non-WebGL schematic/table fallback**). |
| **Playwright / CI & zero-GPU resilience** | 100% deterministic pixel snapshots; zero WebGL risk. | Needs headless Chromium SwiftShader tolerance + WebGL error boundary falling back cleanly to the accessible 2D schematic view so core tests and low-end devices always work. |
| **Solo development effort (7–12 day budget)** | ~1–1.5 days for a crisp diagram; **high/fragile effort** to fake rotating seasonal shadows, entrance perspective, and 388 lamp glows in raw SVG. | ~2–2.5 days using **stylized low-poly procedural geometry in TypeScript** (NO Blender/`.glb` pipeline, NO external textures, NO heavy bloom/SSAO post-processing). |
| **React 19 compatibility** | Trivial. | `@react-three/fiber` v9 targets React 19 (verify exact lockfile peer compatibility only upon approved installation). |

*Selection recorded `2026-12-22`*: Lightweight Procedural 3D (`Three.js` + `React Three Fiber v9`) approved as target Phase 2 architecture; formal **ADR-0004** (preserving ADR-0002) scheduled during Phase 2 `/speckit-plan` once Phase 1 runtime acceptance completes.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Enter & Explore the Immersive Gautam University Campus (Priority: P1)

A visitor, facilities planner, or technical reviewer opens EnergyIQ and feels as if they are
entering fictional **Gautam University**—not opening a generic monitoring dashboard. The homepage
presents a recognizable campus with distinct architectural buildings, a branded fictional entrance
gateway, landscaped grounds, roads, courtyards, pedestrian pathways, parking lots, and functional
energy infrastructure, plus smooth navigation, zoom, pan, building inspection, **three
visualization modes** (**Campus View**, **Energy View**, **Analytics View**), and dedicated
**Assets** and **Operations** pages.

**Why this priority**: Makes EnergyIQ visually memorable and immediately legible as a campus-first
experience, while keeping dense tables and operational controls neatly organized on dedicated pages.

**Independent Test**: Load the homepage across desktop, tablet, and mobile viewports; confirm the
campus entrance, grounds, courtyards, roads, parking, all 13 assets, 13 feeders, and 4 outdoor
lighting zones render with smooth bounded navigation, working Campus/Energy/Analytics mode switching,
pointer + keyboard asset inspection, non-WebGL fallback usability, and clean navigation to Assets
and Operations pages.

**Acceptance Scenarios**:

1. **Given** a user opens EnergyIQ, **When** the homepage loads, **Then** an establishing camera
   perspective frames the branded fictional **Gautam University** entrance, central courtyard, and
   distinct architectural buildings alongside explicit `Fictional • SIM • Simulated` provenance,
   compact live energy balance, simulation clock, and **Reset View** control.
2. **Given** a user zooms, pans, or orbits within campus bounds and selects any building or energy
   asset (by click, tap, or synchronized keyboard selector), **When** the inspection drawer opens,
   **Then** it displays current power demand/generation (`kW`), lighting load and mode (`kW`,
   `Auto`/`On`/`Off`/`Dim` for lit buildings), battery SoC (`%`) where applicable, connected
   feeders, and explicit provenance/unit labels.
3. **Given** a user switches between **Campus View**, **Energy View**, and **Analytics View**,
   **When** each mode activates, **Then** **Campus View** foregrounds architecture, grounds, seasons,
   weather, and lighting; **Energy View** subdues buildings to spotlight solar, BESS, EV hubs,
   substation, feeders, and state-driven directional power flows; and **Analytics View** displays
   consumption/generation/lighting overlays sourced strictly from authoritative backend data
   *(predictive overlays hidden until Phase 4–5)*.
4. **Given** a user navigates between **Campus Twin**, **Assets**, and **Operations**, **When**
   each page renders, **Then** **Assets** displays filterable catalog/feeder/lighting-zone specs,
   **Operations** provides clock/season/weather/scenario/lighting controls and charts, and unbuilt
   Phase 4–5 controls remain hidden.

---

### User Story 2 - Control 24-Hour Clock, Seasons & Independent Weather (Priority: P1)

A facilities planner smoothly explores how time of day (**continuous 24-hour clock**, manual
selection, **Dawn / Day / Sunset / Night** presets, automatic progression), **seasons** (**Spring,
Summer, Fall, Winter**), and **independent weather** (`Clear`, `Partly Cloudy`, `Overcast`,
`Rain`, `Snow`) alter both the visual campus environment and underlying energy demand, daylight
duration, and solar generation.

**Why this priority**: Time, season, and weather are the physical drivers that tie visual
atmosphere directly to credible solar, HVAC, occupancy, and lighting behavior.

**Independent Test**: Switch independently through all 4 seasons, 4 time-of-day presets, and
weather states; confirm visual atmosphere updates distinctly, daylight hours shift realistically
between Summer and Winter, solar output responds to elevation and cloud cover, and UI contrast
remains readable throughout.

**Acceptance Scenarios**:

1. **Given** automatic progression is paused, **When** a user drags the 24-hour clock control or
   selects **Dawn**, **Day**, **Sunset**, or **Night**, **Then** the simulated timestamp, sky/ground
   palette, building shadows, daylight-driven lighting state, and live energy readouts update to
   match that exact simulated time.
2. **Given** the same clock time (`18:30`) and `Clear` weather, **When** the user toggles **Summer**
   versus **Winter**, **Then** Summer displays longer daylight and active cooling load whereas
   Winter displays an earlier sunset, dormant foliage, earlier automatic lighting activation, and
   different seasonal occupancy/heating-baseline demand.
3. **Given** daytime (`13:00`) in **Summer**, **When** the user changes weather independently from
   `Clear` to `Overcast` or `Rain`, **Then** visual weather cues update without resetting the season
   or clock, solar generation drops according to cloud attenuation, and `AUTO` outdoor/exterior
   lighting responds when ambient illuminance crosses its darkness threshold.
4. **Given** **Winter** is selected, **When** weather is set to `Snow`, **Then** snow accumulation
   and reduced solar output render cleanly; **When** a user selects `Snow` during **Summer**,
   **Then** the system either restricts incompatible season/weather selection with an accessible
   explanation or clearly tags it as an overridden synthetic stress state. *(Default: restrict
   `Snow` to `Winter` and late-`Fall`? See Assumptions—explicit clean rule!)*

---

### User Story 3 - Dynamic Campus Lighting & Authoritative Electrical Load (Priority: P1)

A facilities planner watches individually rendered **building windows**, **exterior facade lights**,
**streetlights**, **pedestrian pathway lights**, and **parking lot lights** respond truthfully to
simulated lighting state—and switches **Auto**, **On**, or **Off** globally or for individual
buildings/outdoor zones to immediately see the real impact on electricity demand (`kW`), cumulative
energy (`kWh`), battery dispatch, grid imports, and operating cost (`USD`).

**Why this priority**: Turns day/night lighting from cosmetic eye candy into a physically grounded,
auditable engineering feature that avoids double-counting demand.

**Independent Test**: Pause at `22:00` (Night, `Clear`) and compare **All Lights `ON`** versus
**All Lights `OFF`** (plus toggling one building e.g. `bld-library` individually); verify exact
backend `kW` delta equals the sum of active `lighting_zone` draws (matching zero double-counting),
cumulative `kWh`, grid import, battery discharge, and cost change proportionally, and only the lit
building/zone fixtures visually illuminate.

**Acceptance Scenarios**:

1. **Given** campus lighting is in **`AUTO`** mode during clear midday (`12:00`), **When**
   daylight exceeds the illuminance threshold, **Then** streetlights, pathway lights, parking lot
   lights, and exterior facade lights turn **OFF** (`0 kW`), while occupied academic/office/library
   buildings draw only their daylight-adjusted interior window fraction—matching dimmed/unlit
   visual rendering.
2. **Given** campus lighting is at **`22:00`** in **`AUTO`** mode, **When** occupancy and operating
   schedules differ across buildings (e.g., library open late, admin closed, residences active),
   **Then** exterior/street/pathway/parking lights illuminate while individual building windows show
   distinct occupancy-driven states matching each zone's actual backend power draw (`kW`).
3. **Given** a building's lighting mode is manually overridden from `AUTO` to **`OFF`** at night,
   **When** the simulation updates, **Then** that building's rendered windows and facade fixtures
   darken, its `lighting_kw` drops to `0`, its total `kW` decreases **solely by `lighting_kw`**
   (never affecting `non_lighting_base_kw`), and campus total demand, grid import, battery draw,
   and estimated operating cost drop accordingly—while all other buildings remain unchanged.
4. **Given** an existing building's Phase 1 peak rating (e.g., `bld-engineering` `850 kW`),
   **When** maximum non-lighting load and maximum lighting load occur simultaneously, **Then**
   their combined rated peak equals **`850 kW`** (strictly zero double-counting).

---

### User Story 4 - Real-Time Authoritative Simulation, Storage/Grid Balance & Recovery (Priority: P2)

A user runs a continuous deterministic simulation (play, pause, reset, playback speed, scenario
selection) over live real-time streaming, seeing physically consistent solar generation, battery
charging/discharging, grid import/export, directional energy flows, and tariff costs—with clean
degradation, reconnection, stale-data warnings, and reduced-motion behavior.

**Why this priority**: Completes the compelling interactive public-demo milestone (Phase 3) with
authoritative backend physics and reliable client behavior.

**Independent Test**: Run identical scenario + seed + lighting overrides twice and confirm
bit-for-bit reproducible trajectories, zero energy-balance error beyond numerical tolerance, all
physical limits respected, and graceful UI recovery when the live stream drops and reconnects.

**Acceptance Scenarios**:

1. **Given** identical scenario, seed, season, weather, start clock, and lighting mode settings,
   **When** the simulation executes twice, **Then** every timestep produces identical asset demand,
   lighting power, solar output, battery SoC, grid import/export, and operating cost.
2. **Given** excess midday solar in **Summer / Clear** with battery SoC below `socMaxPct`, **When**
   the simulation steps forward, **Then** rule-based battery dispatch absorbs surplus solar within
   `maxChargeKw` and `roundTripEfficiency` limits before exporting remaining power to the utility
   grid (capped at `maxExportKw`).
3. **Given** the live real-time connection drops or pauses unexpectedly, **When** updates stop
   arriving past the freshness threshold, **Then** the UI displays a clear **Disconnected / Stale**
   banner with reconnect state, freezes flow animations (no invented motion), and automatically
   resyncs to the authoritative snapshot upon reconnection.

---

### Edge Cases

- **Manual override vs. clock crossing sunset/sunrise**: Manually set `ON` or `OFF` lighting modes
  MUST persist across sunrise/sunset transitions until the user switches back to `AUTO` or resets.
- **Extreme weather + midday darkness**: Dense `Overcast` or `Rain` lowering ambient solar
  irradiance below the outdoor lighting threshold MUST turn `AUTO` outdoor/exterior lights on even
  during nominal daytime hours.
- **Unoccupied / closed building at night**: With `AUTO` mode, closed academic/admin buildings drop
  to minimal security egress lighting (explicitly documented fraction, e.g., `10%`) rather than
  full daytime/evening draw or falsely claiming `0%` safety lighting.
- **Empty/corrupt stream snapshot or out-of-order sequence number**: Client MUST reject invalid
  frames safely, display a non-crashing diagnostic indicator, and resync from the latest valid
  authoritative snapshot.
- **Zero-battery / full-battery boundary**: Battery MUST NEVER violate `[socMinPct, socMaxPct]`,
  `maxChargeKw`, `maxDischargeKw`, or ramp constraints during sudden campus lighting `ON` spikes.
- **WCAG contrast across all atmospheres**: Labels, icons, legend badges, focus rings, and drawer
  text MUST remain readable (target WCAG 2.1 AA contrast) in **Dawn, Daytime, Sunset, and Night**
  as well as **Winter Snow**.
- **Reduced motion (`prefers-reduced-motion: reduce`)**: Animated energy-flow pulses, falling
  rain/snow particles, and gradual sky/lamp cross-fades MUST stop or become near-instant; state
  changes remain clearly legible via shapes, strokes, labels, and contrast.
- **Responsive tablet & mobile viewports**: Campus scene stays usable (pan/scroll or responsive
  scale), controls collapse cleanly into accessible drawers/sections without clipping or overlap.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001 (Immersive Campus Experience)**: System MUST render an original interactive 3D campus
  scene for fictional **Gautam University** featuring a recognizable branded campus entrance with
  signage, individually distinguishable architectural buildings (meaningful rooflines, facades,
  windows, entrances, landscaping—no simplistic rectangular placeholder boxes in the final scene),
  paved roads, **courtyards**, pedestrian pathways, parking lots, all 13 canonical assets across
  9 categories, and 13 feeder links—with an inviting arrival camera, smooth bounded zoom/pan/orbit,
  building selection, **camera focus**, **Reset View**, no mandatory intro animations, zero heavy
  external `.glb`/tile assets, and zero unnecessary post-processing.
- **FR-001b (Three Visualization Modes — Single Truth)**: System MUST provide **Campus View**,
  **Energy View**, and **Analytics View** over the **exact same authoritative simulation state**
  (predictive overlays deferred to Phases 4–5).
- **FR-001c (Early Vertical Slice Gate)**: Phase 2 implementation MUST first deliver and visually
  review a vertical slice containing the university entrance, one representative building,
  landscaping, and working day/night lighting before constructing the remaining campus assets.
- **FR-002 (Dedicated Pages & No Dead Controls)**: System MUST provide dedicated **Campus Twin**
  (homepage), **Assets**, and **Operations** pages. Only implemented controls for active phases
  may appear; Phase 4–5 features remain hidden until built.
- **FR-003 (Continuous 24-Hour Clock & Presets)**: System MUST provide a continuous 24-hour
  simulated clock (`00:00`–`23:59`, plus `dayOfYear` / season) supporting manual time selection,
  **Dawn**, **Day**, **Sunset**, and **Night** presets, and automatic progression (play, pause,
  reset, speed multipliers).
- **FR-004 (Seasonal Environments)**: System MUST support **Spring**, **Summer**, **Fall**, and
  **Winter** environments, each visibly distinct and tied to deterministic seasonal daylight
  duration (sunrise/sunset times), solar peak geometry, foliage/ground cues, and building load /
  occupancy multipliers.
- **FR-005 (Independent Weather Controls)**: System MUST allow changing weather independently of
  season and clock (`Clear`, `Partly Cloudy`, `Overcast`, `Rain`, and `Snow` restricted to `Winter`
  with clear explanation when unavailable), affecting both scene atmosphere, solar irradiance
  attenuation, and `AUTO` illuminance-triggered lighting.
- **FR-006 (Dynamic Lighting Fixtures)**: System MUST individually render illuminated **building
  windows**, **exterior building facade lights**, **streetlights**, **pedestrian pathway lights**,
  **parking lot lights**, and **courtyard lights**. Fixture brightness/state MUST map directly to
  authoritative backend lighting zone state—no random or purely decorative animation.
- **FR-007 (Lighting Control Modes & Dimming)**: System MUST expose **`AUTO`**, **`ON`**, **`OFF`**,
  and **`DIM`** (with bounded `0–100%` target level) lighting controls both **campus-wide** and
  **individually per lit building / outdoor zone**, clearly indicating active mode and whether a
  manual override is in effect.
- **FR-008 (Automatic Lighting Logic)**: In `AUTO` mode, lighting output MUST respond
  deterministically to simulated seasonal sunrise/sunset (solar elevation), weather cloud
  attenuation, day-of-week/scenario occupancy, and building operating schedules (including minimal
  nighttime safety/egress load for closed buildings).
- **FR-009 (Dedicated `lighting_zone` Model & Non-Double-Counting)**: Future schema migration
  (`V3` — documented below, NOT created or executed yet) MUST introduce dedicated static
  `lighting_zone` configuration records **strictly separated from mutable runtime simulation state**:
  - Per-building interior and exterior lighting zones (`asset_id` NOT NULL) whose rated power
    (`fixture_count * fixture_rated_w / 1000`) is **carved out of** each building's existing Phase 1
    `ratedLoadKw` (`non_lighting_base_kw = ratedLoadKw - sum(building lighting_rated_kw)`), strictly
    preventing double-counting.
  - Separate metered outdoor zones (`STREETLIGHT`, `PATHWAY`, `PARKING_LOT`, `COURTYARD`;
    `asset_id` NULL) contributing independently to campus demand and energy balance with explicit
    `feeder_link_id` associations, fixture counts, and rated fixture power (`W`).
  - Static `lighting_zone` definitions MUST never be mutated by simulation ticks or user overrides;
    changing mode, dim percentage, active power (`kW`), energy (`kWh`), and cost (`USD`) reside
    solely in per-run simulation state records.
- **FR-010 (Authoritative Load, Energy & Cost Propagation)**: Switching or dimming any lighting
  zone (`AUTO`/`ON`/`OFF`/`DIM`) MUST recalculate authoritative backend zone-level and campus-level
  electricity demand (`kW`), cumulative energy (`kWh`), operating cost (`USD`), solar
  self-consumption/offset, battery charge/discharge requirement, grid import/export, and peak
  demand—propagating live to the map, asset drawer, and Operations charts.
- **FR-011 (Deterministic Physics & Conservation)**: Simulation MUST enforce reproducible seeded
  runs, explicit SI units (`kW`, `kWh`, `% SoC`, `USD/kWh`), non-negative loads/generation,
  battery SoC/efficiency/power/ramp limits, grid import/export bounds, feeder capacity flags, and
  power balance within explicitly documented numerical tolerance at every timestep.
- **FR-012 (Real-Time Streaming & Freshness)**: Authoritative state updates MUST stream to clients
  with monotonic sequence numbers, simulation timestamp, emission timestamp, and `SIMULATED`
  provenance, supporting smooth interpolation between snapshots, disconnect/reconnect recovery,
  stale-data detection, and invalid-snapshot rejection.
- **FR-013 (Synthetic Assumptions Documentation)**: All synthetic lighting power ratings, building
  operating schedules, occupancy curves, seasonal daylight latitude/declination formulas, weather
  attenuation factors, and TOU tariff rates MUST be documented clearly inside the repository and
  surfaced as `SIMULATED` assumptions in the UI.

### Non-Functional Requirements

- **NFR-001 (Data Honesty)**: Every metric, lighting indicator, chart, and snapshot MUST carry
  explicit `SIMULATED` provenance and state that Gautam University is fictional (including the
  mid-latitude `40.0° N` synthetic solar-geometry parameter).
- **NFR-002 (Accessibility)**: Target WCAG 2.1 AA across **all 4 times of day** and **all 4
  seasons**: semantic landmarks, full keyboard operation for map assets/pages/sliders/toggles,
  visible focus states, non-color-only state cues (pairing color with text/shape/dash), and
  `prefers-reduced-motion: reduce`.
- **NFR-003 (Responsive Design)**: Clean usability on desktop (`>= 1280px`), tablet (`768px`),
  and mobile (`390px`) with no clipped labels, overlapping controls, or trapped scroll.
- **NFR-004 (Performance & Cost)**: Campus scene and charts MUST remain smooth without requiring
  external paid APIs, map-tile subscriptions, or idle continuous server compute when no users or
  active runs are connected.
- **NFR-005 (Determinism & Testability)**: Automated tests MUST verify energy conservation, zero
  lighting double-counting, `ON`/`OFF`/`AUTO` demand deltas, seasonal sunrise/sunset shifts,
  battery/grid constraints, determinism across repeated runs, and UI state/accessibility checks.

### Key Entities & Proposed Future `V3` Data Model *(Documentation Only — Do Not Create `V3` Yet)*

Existing Phase 1 tables (`campus`, `energy_asset`, `distribution_link`, `scenario_definition`) and
migrations (`V1`, `V2`) remain **unchanged**—preserving every existing asset identifier, capacity,
and Phase 1 acceptance criterion.

#### 1. Static Configuration Table: `lighting_zone` *(Immutable During Simulation)*

| Column | Type / Constraint | Purpose |
|---|---|---|
| `id` | `VARCHAR(64)` PK, NOT NULL, lowercase slug | e.g., `lzn-eng-interior`, `lzn-campus-streets` |
| `campus_id` | `VARCHAR(64)` FK → `campus.id` NOT NULL | Owner campus (`gautam-university`) |
| `asset_id` | `VARCHAR(64)` FK → `energy_asset.id` NULL | NOT NULL for `INTERIOR`/`EXTERIOR`; NULL for outdoor zones |
| `feeder_link_id` | `VARCHAR(64)` FK → `distribution_link.id` NOT NULL | Explicit electrical feeder association |
| `name` | `VARCHAR(120)` NOT NULL | Human-readable label |
| `zone_type` | `VARCHAR(24)` NOT NULL CHECK (`IN ('INTERIOR','EXTERIOR','STREETLIGHT','PATHWAY','PARKING_LOT','COURTYARD')`) | Building vs. separately metered outdoor zone |
| `fixture_count` | `INTEGER` NOT NULL CHECK (`> 0`) | Luminaire or equivalent fixture-bank count |
| `fixture_rated_w` | `NUMERIC(8,2)` NOT NULL CHECK (`> 0`) | Rated power per fixture (`W`) |
| `rated_power_kw` | `NUMERIC(10,3)` NOT NULL CHECK (`> 0`) | Must equal `ROUND(fixture_count * fixture_rated_w / 1000.0, 3)` |
| `default_mode` | `VARCHAR(8)` NOT NULL CHECK (`IN ('AUTO','ON','OFF','DIM')`) | Default control mode at run start |
| `default_dim_pct` | `NUMERIC(5,2)` NOT NULL CHECK (`BETWEEN 0 AND 100`) | Default dimming level (`%`) when `DIM` |
| `egress_min_pct` | `NUMERIC(5,2)` NOT NULL CHECK (`BETWEEN 0 AND 100`) | Minimum safety/security floor (`%`) during closed `AUTO` hours |
| `schedule_profile` | `VARCHAR(32)` NOT NULL | Key referencing documented weekday/weekend/seasonal schedule curve |
| `occupancy_coupled` | `BOOLEAN` NOT NULL | Whether `AUTO` scales with building occupancy profile |
| `daylight_responsive` | `BOOLEAN` NOT NULL | Whether `AUTO` responds to solar elevation / weather illuminance |
| `dusk_elevation_deg` | `NUMERIC(4,1)` NOT NULL DEFAULT `6.0` | Solar elevation threshold (`deg`) triggering dusk activation |
| `weather_lux_threshold` | `NUMERIC(6,2)` NOT NULL DEFAULT `0.35` | Attenuated daytime solar factor triggering weather-driven lights |
| `provenance` | `VARCHAR(32)` NOT NULL CHECK (same enum as `campus.provenance`) | Seed: `SIMULATED` |

*Relational invariants (enforced in future `V3` CHECKs + PostgreSQL IT)*:
- `CHECK ((zone_type IN ('INTERIOR','EXTERIOR') AND asset_id IS NOT NULL) OR (zone_type IN ('STREETLIGHT','PATHWAY','PARKING_LOT','COURTYARD') AND asset_id IS NULL))`
- Index: `idx_lighting_zone_campus_type` on `(campus_id, zone_type)`; `idx_lighting_zone_asset` on `(asset_id)`; `idx_lighting_zone_feeder` on `(feeder_link_id)`.

#### 2. Dynamic Runtime State Table: `simulation_run` *(Mutable Run Lifecycle — Separated From Config)*

Tracks `id` (PK), `campus_id` (FK), `scenario_id` (FK), `random_seed`, `season` (`SPRING`/`SUMMER`/`FALL`/`WINTER`),
`day_of_year` (`1–366`), `weather_condition` (`CLEAR`/`PARTLY_CLOUDY`/`OVERCAST`/`RAIN`/`SNOW`),
`start_sim_time`, `speed_multiplier`, `status` (`RUNNING`/`PAUSED`/`COMPLETED`/`RESET`), `created_at`.

#### 3. Dynamic Per-Zone State & Metering Table: `lighting_zone_state` *(Per-Run / Per-Timestep)*

Tracks changing illumination, electrical draw, energy, and cost without mutating `lighting_zone`:
- Composite key / index: `(run_id, sequence, zone_id)` referencing `simulation_run(id)` and `lighting_zone(id)`.
- Control state: `effective_mode` (`AUTO`/`ON`/`OFF`/`DIM`), `is_manual_override` (`BOOLEAN`),
  `target_dim_pct` (`0–100%`), `active_dim_pct` (`0–100%`), `trigger_reason`
  (`DAYLIGHT_SUFFICIENT`, `DUSK_SCHEDULE`, `WEATHER_LOW_LUX`, `OCCUPANCY_EGRESS`, `MANUAL_ON`,
  `MANUAL_OFF`, `MANUAL_DIM`).
- Electrical & cost metering: `active_power_kw` (`>= 0`), `interval_energy_kwh` (`>= 0`),
  `cumulative_energy_kwh` (`>= 0`), `interval_cost_usd` (`>= 0`), `cumulative_cost_usd` (`>= 0`).
- Timestamp & honesty: `simulation_time` (`TIMESTAMP WITH TIME ZONE`), `provenance` (`SIMULATED`).

#### 4. Derived Non-Double-Counted Snapshot (`SimulationStateSnapshot` — Transient / WS Envelope)

Combines `nonLightingLoadKw`, `buildingLightingKw` (sum of `INTERIOR`/`EXTERIOR`),
`outdoorLightingKw` (sum of `STREETLIGHT`/`PATHWAY`/`PARKING_LOT`/`COURTYARD`), `totalSolarKw`,
`batteryPowerKw`, `batterySocPct`, `gridImportKw`, `gridExportKw`, `lineLossKw`,
`cumulativeEnergyKwh`, `cumulativeCostUsd`, `energyBalanceErrorKw`, plus per-asset, per-link, and
per-zone lighting snapshots (`SIMULATED`).

## Synthetic Lighting Ratings, Schedules & Environmental Assumptions

*All values below are documented **fictional/synthetic engineering reference assumptions** (`SIMULATED`), NOT measurements from any real university.*

### 1. Seasonal Solar & Weather Assumptions (`40.0° N` Fictional Mid-Latitude, `America/New_York`)

| Season | Representative Day | Approx. Sunrise / Sunset *(local standard solar)* | Daylight Duration | Cooling / Heating Load Factor *(baseline)* |
|---|---|---|---|---|
| **Spring** | Day `110` (Apr 20) | `~05:25` / `~18:40` | `~13.2 h` | `0.95×` |
| **Summer** | Day `172` (Jun 21) | `~04:35` / `~19:35` | `~15.0 h` | `1.18×` |
| **Fall** | Day `266` (Sep 23) | `~05:50` / `~18:00` | `~12.2 h` | `0.98×` |
| **Winter** | Day `355` (Dec 21) | `~07:15` / `~16:35` | `~9.3 h` | `1.12×` |

- **Weather Solar Attenuation**: `Clear` `1.00×`, `Partly Cloudy` `0.72×`, `Overcast` `0.30×`,
  `Rain` `0.20×`, `Snow` `0.18×` (`Snow` permitted in `Winter` only).
- **Outdoor `AUTO` Darkness Trigger**: Activates when simulated ambient illuminance proxy falls
  below threshold (solar elevation `<= 6°` civil twilight, **or** attenuated daylight drops below
  equivalent overcast-dusk threshold during daytime `Overcast`/`Rain`/`Snow`).

### 2. Building Lighting Share *(14 Zones — Carved Out of Phase 1 `ratedLoadKw`, ZERO Double-Counting)*

*Note: `200 W` represents a synthetic equivalent LED luminaire bank/circuit group (e.g., 4–5 LED
troffers or facade floodlights), giving clean exact arithmetic with `0.0 kW` rounding drift.*

| Asset ID | Feeder Link | Existing `ratedLoadKw` | Interior (`count × W = kW`) | Exterior (`count × W = kW`) | Non-Lighting Base (`kW`) | `AUTO` Schedule (Weekday) | Egress Min |
|---|---|---:|---:|---:|---:|---|---:|
| `bld-engineering` | `lnk-admin-eng` | `850.0` | `680 × 200 W = 136.0` (`16%`) | `85 × 200 W = 17.0` (`2%`) | `697.0` | `07:00–22:00` | `10%` |
| `bld-science` | `lnk-eng-science` | `680.0` | `544 × 200 W = 108.8` (`16%`) | `68 × 200 W = 13.6` (`2%`) | `557.6` | `07:00–21:00` | `10%` |
| `bld-research-lab` | `lnk-sci-research` | `920.0` | `644 × 200 W = 128.8` (`14%`) | `92 × 200 W = 18.4` (`2%`) | `772.8` | `06:00–23:00` *(24h lab core)* | `25%` |
| `bld-library` | `lnk-admin-library` | `420.0` | `420 × 200 W = 84.0` (`20%`) | `63 × 200 W = 12.6` (`3%`) | `323.4` | `08:00–00:00` | `10%` |
| `bld-admin` | `lnk-grid-admin` | `280.0` | `238 × 200 W = 47.6` (`17%`) | `42 × 200 W = 8.4` (`3%`) | `224.0` | `07:30–18:30` | `10%` |
| `bld-north-residence` | `lnk-lib-north-res` | `520.0` | `390 × 200 W = 78.0` (`15%`) | `52 × 200 W = 10.4` (`2%`) | `431.6` | `06–09`, `17–23:30` | `15%` |
| `bld-south-residence` | `lnk-lib-south-res` | `460.0` | `345 × 200 W = 69.0` (`15%`) | `46 × 200 W = 9.2` (`2%`) | `381.8` | `06–09`, `17–23:30` | `15%` |

*Check*: Every building satisfies `nonLightingBaseKw + interiorKw + exteriorKw == ratedLoadKw` exactly (`0.0 kW` double-counted).

### 3. Separate Metered Outdoor Campus Lighting Zones *(4 Zones — Independent Campus Demand)*

| Zone ID | Type | Feeder Link | Fixtures × Rated Power = `rated_power_kw` | `AUTO` Rule |
|---|---|---|---|---|
| `lzn-campus-streets` | `STREETLIGHT` | `lnk-grid-admin` | `120 × 200 W = 24.00 kW` | On below dusk / weather-lux threshold (`100%` night) |
| `lzn-campus-pathways` | `PATHWAY` | `lnk-admin-library` | `160 × 60 W = 9.60 kW` | On below threshold (`100%` active hrs, `65%` dim after `00:30`) |
| `lzn-campus-parking` | `PARKING_LOT` | `lnk-grid-ev-west` | `60 × 300 W = 18.00 kW` | On below threshold (`100%` active hrs, `50%` overnight security) |
| `lzn-campus-courtyard` | `COURTYARD` | `lnk-admin-eng` | `48 × 80 W = 3.84 kW` | On below threshold (`100%` evening social hrs, `40%` dim after `23:00`) |

*Total canonical `lighting_zone` records*: **`18`** (`14` building + `4` outdoor).
*Total outdoor lighting rated load*: **`55.44 kW`** (independently metered; total non-coincident
campus max = `4700.00 + 55.44 = 4755.44 kW`, safely below the `5000 kW` utility import limit).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: **100%** of the 13 seeded campus assets, 13 feeder links, **4** outdoor lighting
  zones, entrance gateway, courtyards, roads, walkways, and parking areas render with zero external
  tile or third-party `.glb` dependencies, smooth bounded camera navigation + **Reset View**, and
  **100%** of interactive assets reachable via pointer, keyboard, and non-WebGL fallback.
- **SC-002**: Users can switch cleanly between **Campus View**, **Energy View**, and **Analytics
  View** as well as **Campus Twin**, **Assets**, and **Operations** pages with **0** inert,
  stubbed, or misleading future-phase controls visible.
- **SC-003**: **Summer** vs. **Winter** simulated daylight duration differs by **>= 5 hours**
  (`~15.0 h` vs. `~9.3 h`), and `Overcast` / `Rain` weather reduces solar generation by **>= 65%**
  compared with `Clear` at identical solar elevation.
- **SC-004**: Across all 7 lit buildings, `nonLightingBaseKw + interiorKw + exteriorKw` equals
  the existing Phase 1 `ratedLoadKw` with **`0.0 kW` double-counting**, and total outdoor lighting
  (streets, pathways, parking lots, courtyard) adds exactly **`55.44 kW`** at full output (still
  within `5000 kW` grid import capacity).
- **SC-005**: Toggling or dimming **campus/zone lights (`AUTO`/`ON`/`OFF`/`DIM`)** at `22:00`
  produces an exact authoritative backend demand change matching the sum of controllable
  `lighting_zone` draws (within `0.01 kW`), measurably altering zone-level and campus grid import,
  battery draw, and cumulative operating cost (`USD`), while updating rendered windows, exterior
  fixtures, streetlights, pathways, parking lots, and courtyard lights to match.
- **SC-006**: Power-balance conservation error remains **`<= 0.01 kW`** at every simulated timestep,
  and battery SoC stays strictly inside **`[10%, 95%]`** across all scenarios and sudden lighting
  transitions.
- **SC-007**: Repeated executions with identical inputs and seed produce **100% identical**
  simulation trajectories (zero numeric drift).
- **SC-008**: Live stream disconnect freezes animations, surfaces a **Disconnected / Stale** state
  within **2 missed update intervals**, and recovers cleanly without manual page reload when
  connectivity returns.
- **SC-009**: Automated accessibility and visual checks report **0** critical contrast, landmark,
  label, focus, or overlap defects across **desktop/tablet/mobile**, **all 3 visualization modes**,
  **all 4 times of day**, **all 4 seasons**, **non-WebGL fallback**, and
  **`prefers-reduced-motion: reduce`**.

## Assumptions

- **Single fictional campus**: Gautam University remains one fictional campus at an explicitly
  labeled synthetic `40.0° N` latitude solely for realistic seasonal sunrise/sunset physics.
- **Weather/season compatibility**: `Snow` is available only in `Winter` to keep simulations
  physically coherent (documented clearly in the UI).
- **Phase 1 stays stable**: Dedicated `lighting_zone` rows and simulation run tables arrive via
  future Flyway migrations (`V3__...`) during Phase 2–3 implementation—zero retroactive edits to
  Phase 1 `V1`/`V2` migrations.
- **Rule-based battery dispatch in Phase 3**: Phase 3 uses deterministic, constraint-safe
  rule-based battery control (charge on surplus solar / low tariff, discharge on high load / peak
  tariff); mathematically optimal OR-Tools scheduling lands in Phase 5.
- **Weekend schedule scaling**: Weekend lighting schedules apply reduced occupancy multipliers to
  academic/admin buildings while keeping residences, research safety core, library hours, and
  outdoor safety lighting realistic.
- **Planning/tasks deferred**: `plan.md`, `data-model.md`, `contracts/`, and `tasks.md` for `002`
  will be generated via `/speckit-plan` and `/speckit-tasks` **after** Phase 1 runtime acceptance
  passes and the owner authorizes Phase 2.
