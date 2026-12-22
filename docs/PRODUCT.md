# EnergyIQ — Product Specification Baseline

**Application Title**: EnergyIQ — Gautam University Energy Digital Twin
**Status**: Reconciled Baseline (awaiting owner review prior to Phase 1 implementation)
**Source Baseline**: Consolidated product brief provided `2026-12-22`. *Note: No separate original EnergyIQ prompt collection files exist in the repository or are accessible in this session; if the owner provides additional prompt files later, reconcile deltas into this document and affected phase specs.*

## 1. Product Vision & Identity

EnergyIQ is an original, interactive campus energy digital twin demonstrating senior-level
full-stack engineering, real-time distributed systems, applied machine learning, constrained
optimization, and bounded AI-assisted workflows—scoped as a **recruiter-ready flagship portfolio
product** rather than a commercial enterprise platform.

**Gautam University is a fictional university.** EnergyIQ must never represent simulated campus
operations, synthetic telemetry, or forecasts as real-world physical measurements.

A first-time visitor should understand the campus energy system visually—generation, storage,
consumption, EV load, and grid exchange—before reading documentation.

## 2. Core User Questions

EnergyIQ helps a university facilities planner answer:

1. When will campus electricity demand peak?
2. Which buildings consume the most energy?
3. How much demand can on-site solar generation offset?
4. When should campus batteries charge or discharge?
5. How do weather, occupancy, and EV charging affect demand?
6. What operational decisions could reduce electricity costs and peak demand?
7. What measurable difference did an optimized decision make versus a baseline?

## 3. Core Product Capabilities

### A. Interactive Campus Digital Twin (2.5D Experience & Dedicated Pages)
An original, fictional **Gautam University** 2.5D campus serving as the primary map-first workspace,
paired with dedicated **Assets** and **Operations** pages:
- **2.5D campus map (primary view)**: Architectural oblique/isometric-style campus scene displaying
  academic buildings, student residences, university library, research facilities, administrative
  buildings, solar PV installations, battery energy storage systems (BESS), EV charging stations,
  utility grid interconnection, and electrical distribution connections.
- **Seasonal & atmospheric environments**: Visually distinct **Spring, Summer, Fall, and Winter**
  themes alongside **Dawn, Daytime, Sunset, and Nighttime** lighting transitions and independent
  **weather** conditions (`Clear`, `Partly Cloudy`, `Overcast`, `Rain`, `Snow`).
- **Dynamic campus lighting**: Individually rendered illuminated building windows, exterior facade
  lighting, streetlights, pedestrian pathway lights, parking lot lights, and courtyard lights
  driven strictly by actual simulated lighting state—never decorative random animation.
- **Dedicated navigation pages** (Phase 2+): **Campus Twin** (map-first interactive scene),
  **Assets** (filterable catalog, feeder topology, ratings, lighting-zone metadata), and
  **Operations** (24-hour clock, time-of-day presets, season/weather/scenario controls, campus &
  per-building lighting controls, live energy balance, and time-series playback).

### B. Deterministic Energy Simulation & Dynamic Lighting Load
An authoritative backend simulation with explicit SI units (`kW`, `kWh`, `MW`, `MWh`, `% SoC`,
currency/tariff units), continuous 24-hour simulation clock (manual time selection, dawn/day/sunset/
night presets, automatic progression, pause/resume/reset/speed), physical constraints, conservation
rules, and deterministic random seeds:
- Building electricity demand driven by seasonal occupancy, HVAC/temperature, and time-of-day
  profiles—with **lighting load decomposed cleanly out of existing building `ratedLoadKw`** (zero
  double-counting: `total_building_kw = non_lighting_base_kw + lighting_kw`).
- Dedicated `lighting_zone` records (future `V3` migration — **config separated from runtime
  state**): per-building interior/exterior lighting zones plus separate metered outdoor zones
  (**streetlights**, **pedestrian pathways**, **parking lots**, and **courtyards**) with fixture
  counts, rated fixture wattage, explicit feeder associations, occupancy/operating schedules, and
  zone-level energy/cost tracking. Modes: **Auto**, **On**, **Off**, and **Dim** globally and per
  building/zone; **Auto** responds to simulated seasonal sunrise/sunset, weather cloud cover,
  occupancy, and operating schedules.
- Switching lighting modes alters authoritative backend electricity demand, cumulative energy
  (`kWh`), grid import/export, battery dispatch requirements, and estimated operating costs.
- Weather- and season-dependent solar generation (`dayOfYear` solar elevation + cloud attenuation).
- Battery state of charge (SoC), round-trip efficiency, charge/discharge power, and ramp limits.
- EV charging demand (including flexible load metadata for Phase 5 optimization).
- Grid electricity import and export, time-of-use tariffs, peak demand, and estimated operating cost.
- Target scenarios: normal weekday, weekend operation, summer heatwave, high EV charging demand,
  reduced solar generation, peak electricity pricing, and optimized battery operation.

### C. Real-Time Visualization
- Directional energy-flow animation driven strictly by authoritative simulation snapshots (never
  decorative random motion).
- Live campus demand, solar generation, battery SoC, building consumption, and grid import/export.
- Time-series charts, scenario comparison, simulation clock, and connection/freshness indicators.
- WebSocket streaming with smooth snapshot interpolation, disconnect/reconnect recovery, stale-data
  and invalid-snapshot handling, and `prefers-reduced-motion` support.

### D. Data Engineering & Applied AI
- Evaluate candidate public datasets strictly after reviewing licensing, relevance, availability,
  and quality: **Building Data Genome Project 2**, **DOE building energy load profiles**, **EIA
  electricity data**, **Open-Meteo weather observations**, and public electricity tariff schedules.
- Measurable ML capabilities with time-aware train/evaluation splits (zero temporal leakage):
  short-term campus demand forecasting, solar forecasting where justified, demand anomaly detection,
  baseline model comparison, and reproducible metrics (`MAE`, `RMSE`, or justified equivalents).
- Never invent model accuracy, training outputs, or real-world measurements.

### E. Energy Optimization
- Constrained optimization (OR-Tools) for battery charge/discharge scheduling, peak-demand
  reduction, electricity cost reduction, solar utilization, and flexible EV charging where
  appropriate.
- Equivalent-input comparisons between baseline and optimized scenarios reporting measurable deltas,
  assumptions, constraints, constraint-violation counts (target `0`), and solve time.
- Recommendations MUST satisfy all physical simulation constraints.

### F. Bounded Agentic AI & MCP
- Scoped assistant capable of explaining campus energy conditions, retrieving simulation state and
  forecasts, comparing scenarios, explaining anomalies, requesting optimization analysis, explaining
  recommendation assumptions, and proposing approved simulation actions.
- Strictly scoped MCP tools with schema validation; model-generated tool arguments treated as
  untrusted input.
- Clear separation between deterministic application services and LLM orchestration.
- Never controls physical infrastructure or silently mutates simulation state.
- Core application works fully without paid LLM subscriptions or API keys (evaluate local Ollama
  and provider-independent LLM integration where appropriate).

## 4. Data Provenance & Honesty Taxonomy

Every visible metric, series, map indicator, API payload, WebSocket frame, export, and MCP
response MUST classify data honestly into one of five categories (paired with non-color visual cues
per `DESIGN.md`):

| Provenance | Definition |
|---|---|
| `SIMULATED` | Produced by EnergyIQ's deterministic simulation engine |
| `HISTORICAL` | Archived/recorded past simulation or reference series |
| `PREDICTED` | Model-generated forecast over a future horizon |
| `EXTERNAL` | Public reference dataset (weather, tariff, benchmark load) with source attribution |
| `OPTIMIZED_RECOMMENDATION` | Solver-computed dispatch or allocation proposal vs. baseline |

## 5. Non-Goals & Explicit Exclusions

- Not a live SCADA, BMS, or physical utility telemetry integration.
- No control of real-world hardware or electrical infrastructure.
- Not a multi-tenant commercial SaaS platform (no enterprise SSO/IAM federation, billing, or RBAC
  suites).
- No Kubernetes, Kafka/distributed message brokers, Redis, vector databases, or unnecessary
  microservices without demonstrated requirement and accepted ADR.
- No AWS or Terraform mandatory delivery gates for initial release (deferred).
- No Hallmark or external design-agent skills/dependencies.
- No placeholder/non-functional UI controls—hide unbuilt controls until implemented.
- No fabricated metrics, screenshots, telemetry, or test passes.
