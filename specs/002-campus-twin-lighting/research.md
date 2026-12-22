# Research & Design Decisions: Phase 2A — 3D Campus Vertical Slice

**Feature**: `002-campus-twin-lighting` (Phase 2A subset) | **Date**: 2026-12-22

## 1. Three.js + React Three Fiber v9 Compatibility & Helper Surface

- **Decision**: Install only `three`, `@types/three`, and `@react-three/fiber` (v9 line targeting React 19). Verify exact published versions and `peerDependencies` against React `^19.0.0` and Vite `7.3.8` using `npm view` (no lockfile guesses) immediately after hosted CI (`T038`) passes. Use Three.js's built-in `OrbitControls` (`three/examples/jsm/controls/OrbitControls.js`) via a small typed React hook/component rather than adding `@react-three/drei` unless a concrete gap appears during implementation.
- **Rationale**: Keeps the lazy-loaded bundle smaller, limits `npm audit` exposure, avoids React 19 peer conflicts common in multi-package helper ecosystems, and gives deterministic control over camera bounds, `Focus Building`, `Reset View`, and `prefers-reduced-motion` instant snapping.
- **Alternatives considered**:
  - `@react-three/drei`: Convenient wrappers (`OrbitControls`, `Environment`, `ContactShadows`), but pulls ~20+ transitive dependencies (`troika-three-text`, `maath`, `three-stdlib`, etc.) that inflate install size and risk peer/audit friction for a lightweight vertical slice.
  - Raw Three.js without R3F: Smaller bundle, but more imperative lifecycle/disposal boilerplate inside React 19 StrictMode; R3F v9 keeps scene hierarchy declarative and aligned with the owner-approved architecture.

## 2. Idle Power, Frame Pacing & Shadows

- **Decision**: Configure `<Canvas frameloop="demand" dpr={[1, 2]} shadows>` with a single shadow-casting `DirectionalLight` (sun/moon position derived directly from backend `solarElevationDeg` / `solarAzimuthDeg`). Invalidate frames only on OrbitControls change, hover/selection change, clock/lighting state change, or active camera-focus lerp. Scale shadow-map resolution (`2048` desktop, `1024` narrow/mobile viewport). Skip `EffectComposer`, bloom, SSAO, and HDR environment downloads.
- **Rationale**: Respects Constitution Principle VI (avoid unnecessary idle compute), stays cool on laptops/mobile, and eliminates post-processing artifacts and SwiftShader compile failures.
- **Alternatives considered**: Continuous `frameloop="always"` (wastes GPU/CPU on static architectural scenes); per-streetlight `PointLight` instances (expensive shader cost — use emissive fixture materials + subtle ground light pools, plus at most 1–2 low-cost local accent lights around the entrance arch / courtyard at night if profiling confirms smooth frame pacing).

## 3. Procedural Architectural Materials & Signage Texture

- **Decision**: Build modular TypeScript geometry builders (`entrance/`, `ramanEngineeringHall/`, `environment/`, `lighting/`) with shared PBR `MeshStandardMaterial` palette constants (limestone, warm brick/terracotta, brushed anodized aluminum, tinted architectural glass, matte asphalt, granite pavers, turf, bark, foliage). Generate **Gautam University** gateway signage and architectural emblem onto an offscreen HTML `<canvas>` converted to `THREE.CanvasTexture` (disposed on unmount), with zero external font/image/SVG network fetches.
- **Rationale**: Crisp, original fictional branding at arbitrary zoom with zero external assets, zero `.glb` downloads, and minimal disk footprint (`44 GiB` free / `90%` host utilization).
- **Alternatives considered**: `troika-three-text` / loaded `.woff` font geometry (adds transitive deps and large font files); external PNG/GLB textures (adds network/licensing/disk bloat).

## 4. Client Routing (`Campus`, `Assets`, `Operations`)

- **Decision**: Implement a lightweight ~40-line History API router (`useAppRoute`) supporting `/`, `/assets`, and `/operations` with `popstate` handling and fallback to `/` (matching existing `apps/web/nginx.conf` SPA fallback).
- **Rationale**: Zero extra runtime dependency for 3 static routes; preserves deep links, browser back/forward, and Vitest compatibility cleanly.
- **Alternatives considered**: `react-router-dom` v7 (unnecessary dependency weight for 3 top-level tabs).

## 5. Accessible DOM Sync & Non-WebGL 2D Fallback

- **Decision**: Pair the lazy-loaded R3F `<Canvas>` with:
  1. A **synchronized accessible DOM control layer** (semantic buttons for selecting `Gautam University Entrance` / `Raman Engineering Hall` / `Engineering Rooftop Solar Array`, `Focus Building`, `Reset View`, `Day` / `Night`, 24-hour clock slider, `Auto` / `On` / `Off`, and `aria-live="polite"` readout announcing authoritative `kW` changes).
  2. A **WebGL capability detector + React `ErrorBoundary` + `webglcontextlost` listener** rendering a functional **2D interactive SVG schematic fallback** of the vertical slice (gateway, road, courtyard, Raman Engineering Hall, solar array, streetlights/pathways) with identical selection and lighting-control state.
- **Rationale**: Ensures WCAG 2.1 AA operability for keyboard/screen-reader users, graceful degradation on blocked/failing GPUs, and reliable tests in `jsdom` (where WebGL is absent).

## 6. Database Schema Strategy (`V3`) & Zero Double-Counting

- **Decision**: Add forward-only `V3__lighting_zone_foundation.sql` preserving `V1` and `V2` untouched. Create immutable `lighting_zone` config table (seeding **all 18** canonical rows from `spec.md` with idempotent `ON CONFLICT DO NOTHING`), plus mutable `simulation_run` and `lighting_zone_state` tables. Use H2/PostgreSQL-portable `TIMESTAMP WITH TIME ZONE` and `CHECK (rated_power_kw > 0 AND ABS(rated_power_kw - (fixture_count * fixture_rated_w / 1000.0)) <= 0.001)`. Phase 2A's REST vertical-slice control endpoints operate explicitly on the **4 vertical-slice zones** (`lzn-eng-interior`, `lzn-eng-exterior`, `lzn-campus-streets`, `lzn-campus-pathways`) and `bld-engineering`, leaving the remaining 14 seeded static zones ready for Phase 2B/3 without rewriting `V3`.
- **Rationale**: Locks canonical non-double-counted math (`0.0 kW` drift) once in PostgreSQL while strictly bounding Phase 2A's UI/API scope to the vertical slice.
- **Alternatives considered**: Seeding only 4 rows in `V3` and adding a `V4` patch later (unnecessary migration churn); mutating `lighting_zone` directly on `ON`/`OFF` toggles (violates `spec.md` FR-009 static/dynamic separation).

## 7. Deterministic Solar Geometry (`40.0° N`) & Lighting Math

- **Decision**: Implement pure JavaScript-free Java domain calculators (`SolarGeometryCalculator.java`, `LightingDemandCalculator.java`) in `com.energyiq.core.simulation`:
  - Solar declination $\delta = 23.44^\circ \sin\!\left(\frac{360^\circ}{365}(d - 81)\right)$ at synthetic latitude $\phi = 40.0^\circ\text{ N}$ (`America/New_York` solar-time reference), computing exact elevation angle, azimuth angle, sunrise/sunset minutes, and civil-twilight flag (`elevation <= 6.0°`).
  - Default Phase 2A reference day: `dayOfYear = 110` (Spring, `~13.2 h` daylight; parameterized cleanly for future seasons).
  - Building non-lighting base load for `bld-engineering`: deterministic weekday occupancy factor in `[0.35, 1.00]` multiplied by `nonLightingBaseKw` (`697.0 kW`, strictly excluding `136.0 kW` interior + `17.0 kW` exterior = `153.0 kW` lighting). Changing lighting mode alters `lightingKw` **only** — zero coupling to `simulatedNonLightingKw`.
  - `AUTO` rules:
    - `lzn-eng-interior` (`136.0 kW`, `07:00–22:00` weekday): active schedule + low daylight (`elevation <= 12°`) = `100%`; active schedule + bright daylight = `65%` (daylight harvesting assumption); closed hours = `10%` egress minimum (`13.60 kW`).
    - `lzn-eng-exterior` (`17.0 kW`): `100%` when `elevation <= 6.0°`, else `0%`.
    - `lzn-campus-streets` (`24.0 kW`): `100%` when `elevation <= 6.0°`, else `0%`.
    - `lzn-campus-pathways` (`9.6 kW`): `100%` when `elevation <= 6.0°` (`00:30–sunrise` `65%` dim), else `0%`.
  - `ON` = `100%`, `OFF` = `0%`. Manual per-zone override persists across clock/sunrise/sunset transitions until switched back to `AUTO` or reset.
- **Rationale**: Pure, reproducible, unit-testable math with zero external weather/LLM calls, explicit synthetic assumptions, and exact zero double-counting.

## 8. Browser Screenshot & Performance Verification Strategy

- **Decision**: Check actual local disk headroom and available browser automation options before installing Playwright Chromium (remember: `44 GiB` free / `90%` host utilization). If Playwright + Chromium are not preinstalled, evaluate using either the built-in browser preview subagent or a single owner-approved local/host Chromium capture script to produce **actual Daytime and Nighttime PNG screenshots**, measure JS chunk sizes directly from `vite build` output (`raw` + `gzip`), and record actual runtime FPS/frame pacing from real hardware without guessing.
- **Rationale**: Strictly honors zero-fabrication and disk-headroom constraints while satisfying mandatory rendered visual inspection.
