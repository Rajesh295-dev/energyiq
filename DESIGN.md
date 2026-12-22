# EnergyIQ Design System (`DESIGN.md`)

**Status**: Preliminary Baseline (Phase 0) — *Detailed design tokens, typography scales, and
component specifications will be authored during Phase 2 (Frontend and Digital Twin).*

## 1. Visual Identity Direction

EnergyIQ is an intelligent energy monitoring, simulation, and optimization platform. Its visual
identity must feel **original, calm, precise, and engineering-oriented**—closer to a modern grid
control surface or technical telemetry instrument than a generic SaaS marketing dashboard.

- **Design-tool policy**: Hallmark is intentionally excluded. Do not install Hallmark or search
  for replacement design-agent skills or extra AI design dependencies.
- **Conceptual inspiration**: [`rides.jurajmajerik.com/map`](https://rides.jurajmajerik.com/map)
  serves solely as inspiration for an interactive, map-first, engineering-driven spatial simulation
  canvas. Do **not** reproduce its branding, source code, layout geometry, or visual styling.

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
  independent **weather** overlays (`Clear`, `Partly Cloudy`, `Overcast`, `Rain`, `Snow`).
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
  **Spring / Summer / Fall / Winter**, representative **weather** states (`Clear`, `Overcast`,
  `Rain`, `Snow`), **lighting modes** (`Auto`, `On`, `Off`, `Dim`), and **accessible non-WebGL
  fallback** proving illumination and overlays match backend simulation state.
