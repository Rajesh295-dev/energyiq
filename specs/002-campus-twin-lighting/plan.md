# Implementation Plan: Phase 2A — Immersive 3D Campus Foundation & Vertical Slice

**Branch**: `002-campus-twin-lighting` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)
**ADR**: [ADR-0004](../../docs/adr/0004-procedural-3d-campus-rendering.md) *(supersedes [ADR-0002](../../docs/adr/0002-campus-map-rendering-svg.md))*

## Summary

Deliver EnergyIQ's first **polished 3D vertical slice** establishing the visual, architectural, performance, accessibility, and backend-authoritative lighting standards for **Gautam University**—without constructing the remaining 11 campus assets yet:

1. **Homepage Transformation**: Default `/` becomes **Campus** (immersive lazy-loaded 3D scene occupying most of the viewport). Existing catalog/scenarios move to `/assets`; service health/readiness moves to `/operations`. Compact navigation; zero dead Forecast/Optimization/Analytics/Season/Weather controls.
2. **3D Vertical Slice (`Three.js` + `@react-three/fiber` v9)**: Branded fictional **Gautam University entrance** with signage, **`bld-engineering` (Raman Engineering Hall)** with articulated multi-floor facade/roofline/windows/entrance/`solar-eng-roof` rooftop PV array, surrounding roads, curbs, walkway, courtyard, trees, streetlights, and pathway bollards (`InstancedMesh`, zero external `.glb`/tiles, zero post-processing, `frameloop="demand"`). Bounded orbit/pan/zoom, click + keyboard selection, smooth camera focus, `Reset View`, **no forced intro animation**, `prefers-reduced-motion`, and a **functional non-WebGL 2D SVG fallback**.
3. **Minimal Backend-Authoritative Day/Night Lighting Slice**: Forward-only Flyway **`V3__lighting_zone_foundation.sql`** (preserving `V1`/`V2` and all canonical asset IDs), pure deterministic solar geometry (`40.0° N` synthetic mid-latitude) + lighting calculator (`AUTO`/`ON`/`OFF`, zero double-counting: `697.0 + 136.0 + 17.0 = 850.0 kW`), additive `core-api-v1.yaml` `1.1.0` endpoints (`/api/v1/lighting/zones`, `/api/v1/simulation/lighting`, `/api/v1/simulation/lighting/reset`).
4. **Extensible Environment Layer**: Cleanly typed `Season`/`WeatherCondition`/`DaylightBand` resolvers ready for Phase 2B without rewriting the renderer (only functional Day/Night/Clock/Auto/On/Off controls rendered in Phase 2A).

## Technical Context

**Language/Version**: TypeScript `~5.8.2` (React `^19.0.0`, Vite `7.3.8`, Node `v24.22.3` via `.tools/node/bin`); Java `21.0.13.1` LTS (Temurin, Spring Boot `3.4.5`, `./mvnw`); Python `3.12.16` (unchanged `ai-engine`)

**Primary Dependencies**: Existing stack + **new frontend deps (installed ONLY after hosted CI `T038` passes & `npm view` peer verification)**: `three`, `@types/three`, `@react-three/fiber` (v9 line). Direct Three.js `OrbitControls` preferred over `@react-three/drei` to minimize bundle/audit footprint. Zero new Java/Python runtime deps required.

**Storage**: PostgreSQL 16 (authoritative; Flyway `V1`–`V3`) + H2 PostgreSQL-mode (`test` scope only for fast unit tests)

**Testing**: JUnit 5 / Spring Boot Test (`Surefire`), `PostgresMigrationIT` (`Failsafe` on real PostgreSQL 16), Vitest + React Testing Library (`jsdom`), `scripts/validate_contracts.py` + `validate_live_contracts.py`, `ruff`/`pytest` regression, **real rendered Day & Night screenshots** (browser/Playwright inspection, disk headroom verified before any Chromium install)

**Target Platform**: Modern desktop & mobile browsers (WebGL2/WebGL1 + non-WebGL 2D fallback); local Docker Compose (`energyiq` project, `open-webui:3000` untouched); Vercel (`apps/web`) & Railway (`core-api`, `ai-engine`, PostgreSQL) target

**Performance Goals**: Lazy-loaded 3D chunk isolated from initial shell; `frameloop="demand"` (near-zero idle GPU/CPU); actual bundle KB (raw + gzip) and desktop/mobile frame pacing **measured after build** (zero guessed claims)

**Constraints**: Strict vertical-slice boundary (entrance + `bld-engineering` + `solar-eng-roof` + immediate context only); zero fake live telemetry; `0.0 kW` lighting double-counting; `44 GiB` free / `90%` host disk headroom; zero global installs; hosted CI `T038` gate precedes any code/dependency installs

**Scale/Scope**: 18 static `lighting_zone` rows seeded in `V3` (4 active in Phase 2A UI/API: `lzn-eng-interior`, `lzn-eng-exterior`, `lzn-campus-streets`, `lzn-campus-pathways`), 1 entrance gateway, 1 detailed building (`bld-engineering` + `solar-eng-roof`), 3 SPA routes (`Campus`, `Assets`, `Operations`)

## Constitution Check

*Pre-design & Post-design Gate — Constitution v2.0.1*

| Principle | Status | Evidence / Alignment |
|---|---|---|
| **I. Lightweight SDD** | PASS | Consolidated inside `specs/002-campus-twin-lighting/`; single ADR-0004; vertical slice stops before Phase 2B. |
| **II. Modular Monorepo & Contract-First** | PASS | Additive minor `core-api-v1.yaml` (`1.1.0`) authored before backend/UI implementation; all 6 Phase 1 paths preserved backwards-compatible; `contracts/` remains single source of truth. |
| **III. Deterministic Simulation & Data Honesty** | PASS | Pure deterministic solar (`40.0° N` synthetic) & lighting calculators; explicit `kW`/`W`/`%` units; `SIMULATED` provenance + fictional university notice; `nonLightingBaseKw + lightingKw == ratedLoadKw` (`0.0 kW` drift). |
| **IV. Applied AI & Optimization** | PASS | Core vertical slice works independently with zero LLM/AI dependency (`ai-engine` untouched; degraded mode preserved). |
| **V. Security, Accessibility & Testing** | PASS | Strict validation on `PUT /api/v1/simulation/lighting` (`0..1439`, valid slice zone IDs); synchronized DOM controls + non-WebGL 2D fallback + `prefers-reduced-motion`; H2 + real PG 16 `V3` tests; zero fabricated results. |
| **VI. Simplicity, Portability & Cost** | PASS | Zero new infra/brokers/services; `frameloop="demand"` minimizes compute; zero external map tiles/paid assets; minimal History API router; no `@react-three/drei` bloat by default. |
| **VII. Original Visual Craft** | PASS | Original procedural architectural geometry (no plain boxes, no generic SaaS cards, no Hallmark, no copied `rides` code/assets); early vertical-slice visual review gate; Day/Night rendered screenshot inspection. |

**Gate Violations**: None.

## Project Structure

### Documentation (this feature)

```text
specs/002-campus-twin-lighting/
├── spec.md              # Frozen Phase 2–3 master spec (preserved untouched)
├── checklists/
│   └── requirements.md
├── plan.md              # This file (Phase 2A Vertical Slice plan)
├── research.md          # Phase 0 research & technical trade-offs
├── data-model.md        # V3 lighting_zone, simulation_run, lighting_zone_state & DTOs
├── contracts/
│   └── README.md        # Index for additive core-api-v1.yaml (1.1.0) endpoints
├── quickstart.md        # CI gate + build/test/bundle/visual validation guide
└── tasks.md             # Dependency-ordered Phase 2A tasks (generated via /speckit-tasks)
```

### Source Code (repository root — Phase 2A Additions/Updates Only)

```text
contracts/openapi/
└── core-api-v1.yaml                          # Additive 1.1.0 lighting & solar endpoints

services/core-api/src/main/
├── resources/db/migration/
│   └── V3__lighting_zone_foundation.sql      # Static 18 zones + simulation_run + lighting_zone_state
└── java/com/energyiq/core/
    ├── lighting/                             # Static LightingZone entity/repo, DTOs, query service/controller
    └── simulation/
        ├── SolarGeometryCalculator.java      # Pure 40.0° N declination/elevation/azimuth/sunrise/sunset
        ├── LightingDemandCalculator.java     # Pure AUTO/ON/OFF, egress min, zero double-counting math
        ├── SimulationRunEntity.java          # Mutable vertical-slice clock & campus mode
        ├── LightingZoneStateEntity.java      # Mutable per-zone state & override
        ├── SimulationLightingService.java    # Transactional get/update/reset orchestrator
        ├── SimulationLightingController.java # GET/PUT /api/v1/simulation/lighting, POST .../reset
        └── SimulationDtos.java               # Validated request/response records

services/core-api/src/test/java/com/energyiq/core/
├── simulation/
│   ├── SolarGeometryCalculatorTest.java      # Seasonal daylight duration, elevation, sunset/sunrise
│   ├── LightingDemandCalculatorTest.java     # Zero double-counting, ON/OFF/AUTO deltas, overrides
│   └── SimulationLightingControllerTest.java # WebMVC validation (400s), reset, provenance, units
└── campus/PostgresMigrationIT.java           # Updated to assert Flyway v3, 18 zones & CHECK constraints

apps/web/src/
├── app/
│   ├── App.tsx                               # Compact top nav (Campus | Assets | Operations) + route switch
│   └── useAppRoute.ts                        # Minimal History API router (/, /assets, /operations)
├── types/
│   └── api.ts                                # Additive lighting & simulation DTO types
├── lib/api/
│   └── client.ts                             # Additive getLightingZones, get/update/reset simulation lighting
├── pages/
│   ├── CampusPage.tsx                        # Default /: lazy-loaded 3D twin + edge controls + inspector
│   ├── AssetsPage.tsx                        # /assets: Phase 1 catalog, filters, scenarios + Eng Hall lighting spec
│   └── OperationsPage.tsx                    # /operations: Phase 1 SystemStatusPanel + readiness info
└── features/campus-twin/
    ├── environment/
    │   ├── types.ts                          # Extensible Season/Weather/DaylightBand interfaces
    │   └── atmosphere.ts                     # Deterministic sky/fog/sun/ambient palette resolvers
    ├── scene/
    │   ├── CampusCanvas.tsx                  # R3F <Canvas frameloop="demand">, lights, shadows, ErrorBoundary
    │   ├── CameraRig.tsx                     # Direct Three.js OrbitControls, bounds, Focus, Reset View, reduced-motion
    │   ├── GautamEntrance.tsx                # Arch gateway, masonry piers, CanvasTexture signage, plaza
    │   ├── RamanEngineeringHall.tsx          # Multi-floor building, recessed windows (InstancedMesh), roof PV & sconces
    │   ├── CampusGrounds.tsx                 # Approach road, curbs, walkway, courtyard, instanced trees/lamps/bollards
    │   └── materials.ts                      # Shared procedural PBR palette + clean disposal helpers
    ├── fallback/
    │   └── CampusFallback2D.tsx              # Functional accessible 2D SVG schematic when WebGL unavailable
    ├── controls/
    │   ├── TwinControlsBar.tsx               # Day/Night, 24h slider, Auto/On/Off, Focus, Reset View
    │   └── AssetInspector.tsx                # Synchronized accessible DOM selector + kW/lighting readout
    └── __tests__/
        ├── CampusTwin.test.tsx               # Nav, Day/Night, Auto/On/Off demand delta, selection, fallback
        └── atmosphere.test.ts                # Atmosphere resolver continuity & reduced-motion helpers
```

**Structure Decision**: Keeps all Phase 2A rendering code isolated under `apps/web/src/features/campus-twin/` (cleanly lazy-loaded) and all lighting/simulation logic under `services/core-api/src/main/java/com/energyiq/core/{lighting,simulation}/`, leaving `services/ai-engine/` untouched and preserving every Phase 1 feature test and endpoint.

## Phase 2A Stop Boundary (Strict)

- **Included**: Entrance gateway + `bld-engineering` (Raman Engineering Hall + `solar-eng-roof`) + surrounding approach road/walkway/courtyard/trees/streetlights/pathway bollards + Day/Night/24h Clock/Auto/On/Off + backend `V3` lighting state + `Assets`/`Operations` pages + non-WebGL fallback + rendered screenshots + measured bundle/perf/a11y report.
- **Explicitly Deferred to Phase 2B / Phase 3**: Remaining 11 campus assets (other 6 buildings, West Solar Canopy, BESS, EV hubs, substation, parking lot & courtyard lighting rendering), Campus/Energy/Analytics view mode switcher UI, seasonal/weather UI controls & particles, WebSocket live streaming, battery/grid/tariff dispatch loop, historical playback.

## Phase 2B + 2C Consolidated Extension *(Authorized Pending Host PG `V3` Closeout)*

After `scripts/phase1-runtime-acceptance.sh` passes on real PostgreSQL 16 (`flyway_v=3`, `18` `lighting_zone` rows, `18` Surefire tests, restart persistence, `open-webui` unchanged), execute the consolidated **Phase 2B + 2C** milestone:

1. **Forward-Only `V4__campus_sports_center.sql`** (`V1`–`V3` untouched):
   - Add `'RECREATION'` to `chk_asset_category`.
   - Rename `bld-science` display name to `Curie Science & Mathematics Complex` (ID preserved).
   - Add `bld-sports-center` (`Sports & Recreation Center`, `220.00 kW`), dedicated feeder `lnk-grid-sports` (`grid-main-substation -> bld-sports-center`, `MV_FEEDER`, `400.00 kW`), and carved lighting zones `lzn-sports-interior` (`36.000 kW`) + `lzn-sports-exterior` (`8.000 kW`), leaving `176.000 kW` non-lighting base (`0.0 kW` double-counting).
   - Validate non-coincident campus max: `4,350.00` (8 buildings) + `570.00` (2 EV hubs) + `55.44` (4 outdoor zones) = **`4,975.44 kW < 5,000.00 kW`** (`24.56 kW` reserve; zero grid capacity increase).
   - Add nullable `dim_override_pct` on `lighting_zone_state` for manual dimming (`0–100%`).
2. **Full-Campus 20-Zone Lighting & 4-Season Energy Engine** (`core-api-v1.yaml` `1.2.0` additive):
   - Extend `SeasonalProfileCalculator` (`SPRING`/`SUMMER`/`FALL`/`WINTER` diurnal temp, HVAC load factor, occupancy curve, sunrise/sunset, TOU tariff `$0.09/$0.15/$0.26 per kWh`), solar PV generation (`1,200 kW` peak × elevation × weather attenuation), EV hub profiles, and independent 20-zone `AUTO`/`ON`/`OFF`/`DIM` control with zero cross-building bleed.
   - Endpoints: `GET /api/v1/simulation/campus`, `PUT /api/v1/simulation/campus`, `POST /api/v1/simulation/campus/reset` (keeping all Phase 1 + Phase 2A paths backwards-compatible).
3. **Complete 14-Asset Procedural 3D Campus Masterplan** (`apps/web/src/features/campus-twin/`):
   - Coherent walkable campus layout eliminating empty lawn: Entrance, Admin clock cupola, Engineering Hall, Curie Science skybridge complex, Materials Research Lab sawtooth roof, Library rotunda/dome, North & South pitched-roof Residences, Sports & Recreation Center barrel-vault gymnasium, `solar-eng-roof`, `solar-west-canopy`, `ev-west-hub`, `ev-south-hub`, `bess-central-01`, `grid-main-substation`, central quadrangle, roads, parking, athletic court plaza, gardens, and all outdoor lights (`InstancedMesh`).
   - Elevated full-campus default camera framing + smooth Focus/Overview/Reset + compact asset jump selector.
   - Visible **top-right Season selector** (`Spring`, `Summer`, `Fall`, `Winter`), independent weather selector (`Snow` restricted to `Winter` with explanation), `Day`/`Night`/24h clock, `Auto`/`On`/`Off`/`Dim`, unobtrusive campus summary (`kW`, `USD/kWh`, `USD/h`, `°C`, `SIMULATED`), and context-sensitive right inspector.
   - 4-season visual foliage/ground/snow + weather cloud/rain/snow layers (`prefers-reduced-motion` pauses particles).
4. **Validation Matrix**: Real PostgreSQL 16 `V4` migration IT, full regression suites, actual measured FPS/chunk sizes, and inspected rendered screenshots across **Spring / Summer / Fall / Winter** at **Day and Night** plus independent lighting & mobile checks.

## Complexity Tracking

No constitution violations. Adoption of `Three.js` + `@react-three/fiber` v9 is formally justified in [ADR-0004](../../docs/adr/0004-procedural-3d-campus-rendering.md) (with `@react-three/drei` intentionally excluded unless proven necessary).
