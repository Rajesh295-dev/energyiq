# EnergyIQ Design System (`DESIGN.md`)

**Status**: Authoritative Phase 2–3A Visual Baseline *(Warm Ivory & Botanical Forest-Green System — Updated for Phase 3A EV Activity, Expandable Accordion & Dedicated `Monitor` Page)*

## 1. Visual Identity Direction

EnergyIQ — **Gautam University Campus Microgrid Digital Twin** — uses an **original, sunlit, calm, architectural-miniature identity** anchored in warm ivory surfaces, deep botanical forest-green branding, soft sage-green selection states, clean modern sans-serif typography with tabular numerals, and rounded panels/pills.

- **Design-tool policy**: Hallmark is intentionally excluded. Do not install Hallmark or search for replacement design-agent skills or extra AI design dependencies.
- **Conceptual inspiration**: [`rides.jurajmajerik.com/map`](https://rides.jurajmajerik.com/map) informs the backend-authoritative spatial simulation architecture (never copy branding, code, or design).

### Approved Reference Tokens (`apps/web/src/styles/index.css`)

| Token | Value | Role |
|---|---|---|
| `--eiq-bg` | `#f5f3ea` | Warm ivory global canvas background |
| `--eiq-surface` | `#fcfbf6` | Primary header, right panel, bottom timeline, floating labels |
| `--eiq-surface-card` | `#f1f4ec` | Selected building/asset detail card fill |
| `--eiq-border` | `#d9d6c8` | Warm hairline panel & divider borders |
| `--eiq-ink` / `--eiq-ink-muted` | `#1b241c` / `#525d52` | Primary & secondary WCAG AA text |
| `--eiq-accent` | `#145a32` | Active rounded nav tab, buttons, primary brand forest green |
| `--eiq-accent-bright` | `#1b7f37` | Timeline track fill, active toggle switches, leaf mark |
| `--eiq-accent-soft` | `#e2f1dc` | Selected row fill & soft pill accent |
| Semantic status chips | Green `#d8efcf/#17592a`, Violet `#e7dffa/#4d2cb3`, Amber `#faedd1/#96530a` | `OCCUPIED` / `GENERATING` / `LIGHTS ON` / `Battery` / `Grid` |
| Typography | `Inter`, `SF Pro Display`, system sans + `tabular-nums` | Clean modern sans-serif across UI & numeric KPIs |
| Energy feeders | Solar `#1ee69c`, Battery `#a78bfa`, Grid `#fbbf24` | Directional conduits & bottom-right legend |

### Layout Anatomy (Campus Homepage — `1920×1080` target)

1. **Single-row warm ivory header** *(wraps neatly to 2 compact rows below `1560px` to keep all controls unclipped at `1440×900` and `1280×800`)*: EnergyIQ green leaf logo, vertical divider, `Gautam University` / `Campus Microgrid Digital Twin`, rounded-full `Campus` / `Assets` / `Monitor` tabs *(legacy `/operations` redirects to `/monitor?tab=system-health`)*, `SIMULATED · LIVE` indicator (explicitly fictional/simulated, never real hardware) plus subtle non-`LIVE` stream status pill only when reconnecting/stale/polling, authoritative live KPIs (`Demand`, `Solar`, `Grid import`, `Battery %` + battery fill icon), rounded `Season` & `Weather` dropdown pills with matching weather icons (`Sunny`/`Clear`, `Partly Cloudy`, `Cloudy`, `Foggy`, `Rainy`, `Snowing`), **Fahrenheit (`°F`) default temperature readout** (with local-only `°F`/`°C` preference toggle in the Environment popover; backend/API/DB remain Celsius), and `Day` / `Night` segmented toggle pill.
2. **Side-by-side main workspace**: Rounded bordered 3D campus viewport (left, flex-1, straight-facing symmetrical axis `[0, 90, 120] → [0, 1.5, 2.0]` centered on `GAUTAM UNIVERSITY` gate with shortened foreground approach road, Administration Hall classical clock tower with live synchronized hour/minute hands & spire, widened `31 m` open central quadrangle with symmetrical intersecting walkways/fountain/8 benches/flowerbeds, Library portico & dome, **26 dynamic EV charging bays** [`EV Hub A` `16` + `EV Hub B` `10`], lightweight procedural 3D vehicles with dusk/night headlights & taillights, `13/13` floating asset/hub badges, animated directional feeder conduits, compact bottom-right feeder legend) + compact responsive `Live campus activity` panel (right, `306–332px`, contained `overflow-y-auto` scrolling at smaller viewports) in exact vertical order:
   - **Integrated top energy overview**: `Live campus activity` heading with pulse icon + operating status pill (`NORMAL` / `ELEVATED` / `CRITICAL` / `EXPORTING`), prominent `Demand` & `Grid import`, horizontal grid utilization meter, `Available` & `Cap`, and compact 24h Demand/Solar/Grid trend graph with synchronized cursor (`Campus · Energy Activity` card lives in full scale on `/monitor`).
   - **Consolidated `Buildings` section** (`collapsed` by default, retaining the occupancy badge e.g. `8/8 OCC.`, mutually exclusive with `Solar array` and `Battery`): expanding `Buildings` (or clicking a campus building) reveals the `All Buildings` + 8 campus buildings dropdown (`Administration Hall`, `Engineering Hall`, `Science & Mathematics Complex`, `Research Laboratory`, `Library`, `Residence Hall North`, `Residence Hall South`, `Sports Center`) showing authoritative aggregate metrics by default and bidirectional 3D-synced individual lighting controls beneath when a building is chosen (zero duplicate building names/badges, zero bulk lighting mutations).
   - **Independent expandable `Solar array` & `Battery`** sections (collapsed by default).
   - **Unified expandable `Live EV Activity`** section (expanded by default): `On campus | Occupied | Waiting` counts, `EV Hub A` (`16`) & `EV Hub B` (`10`) segmented port occupancy bars, `Combined charging demand`, diverse list of up to `6` active lifecycle vehicles (clickable to inspect & focus), and `View all vehicles in Monitor` navigation link.
   - **Preserved footer**: `Outdoor lighting (4) | Auto All | Reset`. Dedicated **`Monitor`** page (`/monitor`) hosts the full-scale `Campus · Energy Activity` chart, 26-port hub matrices, active fleet table, lifecycle events, and 8-building breakdown.
3. **Full-width 24-hour bottom timeline**: Clock badge (`Live campus: HH:MM` in green or `Explore scenario: HH:MM` in amber) + timezone/hemisphere/DST metadata, progress track with circular thumb, `00:00`–`24:00` 3-hour markers, compact **Location & Weather popover** (10 global cities spanning N/S hemispheres, optional ~11 km geolocation, CC BY 4.0 `Open-Meteo` attribution or fallback badge), and `Sync with My Environment` / `Return to Live Campus`. **Zero Play, Pause, Resume, or simulation speed controls.**

### Location-Aware Environmental Sync & Provenance Honesty (`ADR-0005`)

- Default visitor sessions initialize automatically from browser IANA timezone (`Intl.DateTimeFormat().resolvedOptions().timeZone`) with zero permission prompts, advancing naturally every minute while in `LIVE` mode.
- **External weather inputs** (`EXTERNAL_OPEN_METEO`, `Weather data by Open-Meteo.com` CC BY 4.0) are distinguished explicitly from **Simulated fallback** (`SIMULATED_FALLBACK`) and **Manual explore** (`MANUAL_SCENARIO`); campus energy loads, lighting kW, PV output, and tariffs always remain `SIMULATED`.
### Seasonal Vegetation Architecture & Realism Baseline

Every season must be **immediately identifiable without reading the season selector**, preserving permanent tree IDs, locations, species, roads, crosswalks, buildings, and lighting across transitions while separating permanent trunk/branch skeletons (`oak`, `maple`, `elm`, `cherry`, `dogwood`, `conifer`) from seasonal foliage (`InstancedMesh`, zero external `.glb` assets, `prefers-reduced-motion` honored for falling leaves):

- **Spring**: Fresh light-green foliage at varied leaf-out stages, distinct **pink** (`cherry`) and **white** (`dogwood`) flowering trees, spring flowerbeds along entrance piers/pathways/courtyard/building entries, pink gate planters, healthy green lawns (soft radial-gradient procedural turf, zero tiling circles).
- **Summer**: Full, dense, species-varied deep green deciduous canopies, healthy green evergreens, rich mature green lawns and clipped green gate planters, **zero** spring blossoms or pathway flowerbeds.
- **Fall**: Multi-stage autumn transition driven by deterministic per-tree phenology (`green_gold`, `peak_color` in crimson/burnt-orange/amber/gold, `thinning` exposing real branches, `sparse` wisps, and `bare` leafless deciduous trees), preserved green evergreens, russet gate planters, **non-uniform fallen leaf drifts** clustered under trees/curbs/sidewalks/building walls/quad (excluding asphalt travel lanes and zebra crosswalks), and gently falling leaves (frozen when `prefers-reduced-motion: reduce`).
- **Winter**: **Zero** deciduous or flowering foliage (`leafClusterRef.count === 0`) — genuinely leafless multi-level trunks, main limbs, secondary branches, and fine twigs casting long low-angle winter shadows; green evergreens; zero blossoms/flowers; muted olive, beige, and golden-brown dormant turf and olive-green gate planters when `Sunny` (**snow-free**). Under `SNOW`, snow-covered ground/roofs/white gate planters, falling snowflakes, plowed dark roads/crosswalks, and organic scalloped top snow mantles on evergreen boughs (no horizontal striped rings).
- **Weather Independence**: `CLEAR`, `PARTLY_CLOUDY`, `OVERCAST`, `FOG`, `RAIN` (wet glossy roads + rain streaks), and `SNOW` modify atmospheric lighting, precipitation, and ground wetness independently without replacing the active season's defining vegetation structure.

## 2. Core Visual Principles

1. **Map-first digital twin**: The interactive campus/microgrid topology is the primary workspace;
   controls, telemetry, and analytical drawers support the map rather than burying it.
2. **Strong information hierarchy**: Primary operational state (balance, alerts, provenance, clock)
   reads immediately; secondary diagnostics and optimization comparisons appear cleanly on demand.
3. **Engineering-oriented language**: Use concise technical labels, explicit physical units (`kW`,
   `MW`, `kWh`, `MWh`, `% SoC`, `$`), tabular numerals for live/numeric readouts, and clear axes.
4. **Restrained, meaningful color**: Reserve chromatic intensity for energy types, flow direction,
   provenance markers, and genuine operational alerts—never decoration.
5. **High density without clutter**: Use crisp alignment, hairline dividers, and consistent spacing
   so dense engineering data stays scannable.
6. **Responsive layouts**: Support desktop, tablet, and mobile viewports intentionally (reflowed
   panels/drawers rather than shrunk desktop grids).
7. **Accessible by default**: Target WCAG 2.1 AA contrast, semantic landmarks, keyboard navigation,
   visible focus rings, and non-color-only state encoding (pair color with iconography, line style,
   or text labels).
8. **State-driven motion & reduced motion**: Animations must reflect actual simulation state and
   honor `prefers-reduced-motion`.

## 3. Anti-Patterns to Avoid

Do not introduce:

- Generic AI-generated SaaS dashboard aesthetics.
- Excessive rounded cards, bloated padding, or nested box-on-box layouts.
- Unnecessary gradients or excessive glassmorphism.
- Decorative badges or non-functional chrome/widgets.
- Random, idle, or decorative animations decoupled from simulation state.
- Artificial metrics, placeholder filler statistics, or misleading "live" indicators.

## 4. Target Digital Twin Experience *(Phases 2–5 — Not Yet Implemented)*

These capabilities guide layout and visual planning for Phases 2–5:

- **Immersive map-first campus homepage (primary page)**: Entering EnergyIQ should feel like
  arriving at and exploring **Gautam University**—not opening a generic monitoring dashboard.
  Features recognizable, visually distinct architectural buildings, a branded **fictional campus
  entrance gateway**, landscaped grounds, paved roads, **courtyards**, pedestrian pathways, parking
  lots, solar PV arrays, containerized battery storage (BESS) with SoC indicator, EV charging
  canopies, utility substation, and electrical feeder infrastructure—zero external map tiles, zero
  external `.glb` blobs, zero copied assets.
- **Immersive camera & navigation**: Establishing perspective framing the campus entrance and
  central quad; smooth bounded pan, zoom, and orbit (or 2D pan/zoom fallback); click/tap and
  keyboard building/asset inspection; and one-click **Reset View**.
- **Three visualization modes (Campus Twin page)**:
  1. **Campus View** — immersive architectural, seasonal, weather, and day/night lighting view with
     minimal UI chrome.
  2. **Energy View** — restrained/desaturated architecture foregrounding solar, BESS, EV hubs,
     substation, feeders, and simulation-driven directional energy flows.
  3. **Analytics View** — backend-driven consumption, generation, and lighting-load overlays
     (with predictive overlays appearing only once Phase 4–5 land).
- **Dedicated secondary pages**:
  - **Assets**: Structured filterable inventory of all assets, ratings, feeders, and `lighting_zone`
    specs (evolving the Phase 1 catalog view).
  - **Operations**: Continuous 24-hour simulation clock, manual scrubber, dawn/day/sunset/night
    presets, season & weather selectors, scenario execution, campus & per-building/zone lighting
    controls (`Auto` / `On` / `Off` / `Dim`), playback controls, and Apache ECharts analytical views.
- **Seasonal & atmospheric environments**: Visually distinct **Spring** (fresh greens/blossoms),
  **Summer** (warm foliage/high-sun shadows), **Fall** (amber/russet canopy), and **Winter**
  (dormant trees/muted frost or snow when weather = `Snow`) palettes combined cleanly with
  independent **weather** overlays (`Clear`/`Sunny`, `Partly Cloudy`, `Overcast`/`Cloudy`, `Fog`/`Foggy`, `Rain`, `Snow`).
- **Continuous day/night & dynamic lighting**: Smooth dawn, daytime, sunset, and nighttime tonal
  shifts driven by simulated solar elevation/azimuth while keeping UI chrome, labels, focus rings,
  and text at **WCAG 2.1 AA contrast**. Individually rendered **building windows**, **exterior
  facade fixtures**, **streetlights**, **pedestrian pathway lights**, **parking lot lights**, and
  **courtyard lights** illuminate **strictly from actual authoritative simulated lighting state**
  (`effectiveMode`, `activeDimPct`, `activePowerKw`)—zero random twinkling.
- **Real-time energy & decision views**: Simulation-state-driven directional energy flows, historical
  playback scrubbing, demand/generation forecasts (ECharts), baseline-vs-optimized comparisons, and
  grounded AI explanations (shown only once each phase lands).

## 5. Data Provenance & Honesty Taxonomy

Every chart, KPI, map layer, tooltip, export, and explanation panel must clearly label its source
category using distinct text labels plus secondary visual cues (e.g., line dash pattern, marker
shape, or restrained tint—never color alone):

| Category | Meaning | Visual Cue Direction *(finalize in Phase 2)* |
|---|---|---|
| **Simulated** | Generated by EnergyIQ's deterministic simulation engine | Explicit `SIM` / `Simulated` badge; solid live-state stroke |
| **Historical** | Recorded/archived past simulation or reference series | `Historical` label; neutral muted solid line/series |
| **Predicted** | Model-forecasted future values (with horizon/uncertainty) | `Forecast` label; dashed line with shaded interval band |
| **Externally Sourced** | Public/reference external dataset (weather, tariff, etc.) | `External` label with source attribution and timestamp |
| **Optimized Recommendation** | Solver-computed dispatch or allocation proposal | `Optimized` label; distinct comparative overlay vs. baseline |

Animations MUST strictly follow actual simulation ticks and energy values; the UI must never
invent independent particle speeds, directions, or operational numbers.

## 6. Preliminary Visual System & Technology Notes

- **Analytical charts**: Apache ECharts (time series, forecasts with uncertainty bands, baseline vs.
  optimized dispatch stacks, anomaly highlights).
- **Digital twin canvas (approved target — ADR-0004 during Phase 2 planning)**: **Lightweight
  procedural 3D** (`Three.js` + `React Three Fiber v9`, lazy-loaded, `InstancedMesh` windows/trees/
  lamps, distinct rooflines/facades/entrances—no simplistic rectangular placeholders in the final
  experience, no mandatory intro animations, no heavy external `.glb`/tile assets, no unnecessary
  post-processing), paired with a **synchronized accessible DOM layer** and **functional non-WebGL
  2D fallback**. Validate first via an **early 3D vertical slice** (university entrance + one
  representative building + landscaping + working day/night lighting) before extending to all
  assets. *ADR-0002 remains preserved until Phase 2 `/speckit-plan` writes ADR-0004; no packages
  installed yet.*
- **Styling & data fetching**: Tailwind CSS (or equivalent maintainable tokenized system) and
  TanStack Query where beneficial; avoid hardcoded one-off visual styles once Phase 2 tokens lock.
- **Typography direction** *(to finalize in Phase 2)*: Crisp geometric/humanist sans for UI paired
  with a tabular-numeral monospaced or `font-variant-numeric: tabular-nums` face for metrics and
  timestamps.
- **Surface & accent direction** *(to finalize in Phase 2)*: Cohesive neutral structural canvas
  with restrained semantic energy accents (solar, storage, EV load, grid import/export, fault/alert)
  verified for WCAG 2.1 AA contrast.

## 7. Visual Validation Requirements

Frontend milestones are not complete until automated and visual checks cover:

- Playwright end-to-end browser tests across primary user workflows.
- Visual regression screenshot baselines at desktop, tablet, and mobile viewports.
- Responsive layout inspection (no clipping, overlap, or trapped scroll regions).
- Accessibility validation (contrast, keyboard navigation, focus states, ARIA/semantic roles).
- Explicit UI state coverage:
  - **Loading** states
  - **Empty** states
  - **Error** states
  - **Stale-data** states (clear age/out-of-date warning)
  - **Disconnected WebSocket** states (clear offline/reconnecting indicator; no fake live motion)
  - **Reduced-motion** behavior (`prefers-reduced-motion: reduce` — suppresses animated flow pulses,
    weather particles, and continuous transition fades; state changes remain legible instantaneously)
- **Environmental & mode visual matrix (Phase 2–3)**: Screenshot and contrast verification across
  **Campus View / Energy View / Analytics View**, **Dawn / Daytime / Sunset / Nighttime**,
  **Spring / Summer / Fall / Winter**, representative **weather** states (`Clear`, `Overcast`, `Fog`,
  `Rain`, `Snow`), **lighting modes** (`Auto`, `On`, `Off`, `Dim`), and **accessible non-WebGL
  fallback** proving illumination and overlays match backend simulation state.

## Monitor Modernization & Grafana OSS Light-Theme Integration (`005-monitor-observability`, 2026-12-23)

- **Grafana OSS as primary analytics UI**: Operational metrics, multi-series history, and alerting live in
  provisioned **Grafana OSS Light-Theme** dashboards (`GF_USERS_DEFAULT_THEME=light`, backed by
  Prometheus OSS) rather than duplicate React system charts or PromQL proxies (`ADR-0007`).
- **Full-width 5-tab `/monitor` workspace (`max-w-[1680px]`, `~95%` width)**:
  - **Live Twin & EV** *(default)*: Preserves warm ivory/forest-green styling, session energy card,
    `Campus · Energy Activity` (`variant="full"`), interactive 26-port Hub A/B matrices, searchable &
    filterable vehicle table (`ID`/`model`, `status`, `hub`), **"Follow in 3D Campus"** cross-route
    camera navigation, recent lifecycle events, 8-building table, and QA fixtures.
  - **Campus Energy · EV Operations · System Health (Grafana)**: Embed selected public-safe dashboards
    via deterministic read-only `/public-dashboards/<32-hex>?kiosk&theme=light` URLs when Grafana
    is reachable, and show an honest Compose overlay notice when offline (`GF_AUTH_ANONYMOUS_ENABLED=false`
    and internal JVM/Python/PostgreSQL/Simulation dashboards remain strictly admin-only). `System Health`
    also hosts the live `System Readiness` panel (`/api/v1/system/status` for `core-api`, `database`,
    and `ai-engine` degraded-mode visibility), preserving legacy `/operations` readiness via redirect
    to `/monitor?tab=system-health`.
  - **3D Renderer**: Dedicated tab for browser-local WebGL frame timings, draw calls, geometry/texture
    counts, GLB load ms, and JS heap diagnostics (`monitor-renderer-diagnostics`).
