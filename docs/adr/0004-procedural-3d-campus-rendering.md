# ADR-0004: Lightweight Procedural 3D Rendering for Gautam University Campus Twin

- **Status**: Accepted (Phase 2A Vertical Slice — supersedes [ADR-0002](0002-campus-map-rendering-svg.md))
- **Date**: 2026-12-22
- **Applies To**: Phase 2 campus digital twin rendering (`apps/web`), accessible fallback, and Phase 2–3 environmental lighting architecture
- **Supersedes**: [ADR-0002](0002-campus-map-rendering-svg.md) *(preserved intact; SVG 2D retained as non-WebGL fallback)*
- **Note on ADR-0003**: [ADR-0003](0003-websocket-protocol-and-contract-strategy.md) (plain typed WebSocket JSON frames and root `contracts/` source of truth) remains **unchanged and active**.

## Context

EnergyIQ's product direction evolved during specification freeze (`specs/002-campus-twin-lighting/spec.md`): visitors opening the homepage should feel like they are **entering and exploring fictional Gautam University**, not reading a flat schematic diagram. The twin must support:

- An architecturally recognizable **Gautam University** entrance with signage.
- Individually distinguishable multi-floor buildings (rooflines, facades, recessed windows, entrances, rooftop equipment/solar, landscaping) rather than flat polygons or plain boxes.
- Dynamic **24-hour day/night** illumination with directional sunlight, rotating shadows driven by simulated solar elevation/azimuth (`40.0° N` synthetic mid-latitude), individually lit windows, facade lights, streetlights, and pathway lights driven strictly by backend-authoritative `lighting_zone` state.
- Smooth bounded orbit, pan, zoom, building selection, camera focus, and `Reset View`—without forced introductory animations.
- Three visualization modes (**Campus View**, **Energy View**, **Analytics View**) over one authoritative simulation state, plus an extensible environment architecture for 4 seasons and independent weather.
- Strong accessibility (WCAG 2.1 AA), mobile usability, reduced-motion respect, and zero heavy external `.glb`/map-tile/paid API dependencies.

ADR-0002 chose custom interactive SVG 2.5D for ~13 static nodes. Reproducing perspective arrival framing, physically rotating seasonal shadows, hundreds of individually controlled windows, `388` outdoor lamps, and 3D depth across Campus/Energy/Analytics modes in raw SVG would be fragile, high-effort, and DOM-heavy.

## Decision

Adopt **Lightweight Procedural 3D using `Three.js` + `@react-three/fiber` v9** (React 19 compatible, exact lockfile versions verified from the npm registry before installation), **lazy-loaded** exclusively on the `Campus` route:

1. **Pure procedural TypeScript geometry & `InstancedMesh`**: Construct architectural buildings, entrance gateway, roads, curbs, walkways, trees, solar panels, streetlights, and windows procedurally in TypeScript. Batch repetitive elements via `InstancedMesh` to keep draw calls low. Exclude Blender/`.glb` downloads, external map-tile services, and heavy post-processing (`EffectComposer`, bloom, SSAO).
2. **Minimal dependency surface**: Prefer `three` (`OrbitControls` from `three/examples/jsm/controls/OrbitControls.js` or a tiny R3F wrapper) directly alongside `@react-three/fiber` v9 rather than pulling in bloated helper suites unless verified necessary, minimal, and React 19 + Vite 7 compatible.
3. **On-demand rendering (`frameloop="demand"`)**: Invalidate frames only during pointer orbit/pan/zoom, smooth camera focus interpolation, hover/selection updates, or authoritative simulation/lighting changes—avoiding unnecessary idle GPU/CPU compute (Constitution Principle VI).
4. **Synchronized accessible DOM layer**: Because WebGL `<canvas>` is opaque to assistive technologies, pair every 3D interactive asset and lighting zone with synchronized HTML/DOM controls (landmark navigation, keyboard focus/selection, `aria-pressed`, `aria-live` state summaries, `Focus Building`, `Reset View`, and explicit SI-unit readouts).
5. **Functional non-WebGL 2D fallback**: Wrap the lazy-loaded 3D viewport in a React `ErrorBoundary` plus WebGL context-loss / capability check that falls back cleanly to a **functional interactive 2D SVG schematic** exposing identical asset selection, day/night indicator, and authoritative lighting controls (retaining the core strength of ADR-0002).
6. **Early 3D vertical-slice gate (Phase 2A)**: Build and visually review **only** the **Gautam University entrance**, **`bld-engineering` (Raman Engineering Hall + `solar-eng-roof` rooftop context)**, surrounding roads/walkways/courtyard/trees/streetlights/pathways, and working day/night + backend-authoritative lighting before constructing the remaining campus assets (Phase 2B).
7. **Extensible environment layer**: Isolate `EnvironmentState` (`timeOfDayMinutes`, `dayOfYear`, `season`, `weather`, solar vectors) and palette/lighting resolvers so Spring/Summer/Fall/Winter and Clear/Partly Cloudy/Overcast/Rain/Snow plug in during Phase 2B without replacing the renderer. Hide unfinished controls in Phase 2A.
8. **Zero fake real-world coordinates**: Retain virtual campus coordinates (`schematicX`, `schematicY` in `V2` DB) and meter-scaled local 3D world coordinates (`1 unit = 1 m`) rather than fictional GPS locations. Document the synthetic `40.0° N` solar-geometry parameter explicitly as `SIMULATED`.

## Alternatives Considered

- **Custom SVG 2.5D (ADR-0002)**: Excellent native DOM accessibility and deterministic pixels for flat schematics, but cannot deliver genuine arrival perspective, rotating directional shadows across time/season, or performant lighting across hundreds of windows and `388` outdoor lamps without brittle manual polygon projection. Retained as the **non-WebGL 2D fallback**.
- **MapLibre GL JS**: Designed for real-world geographic basemaps and tile servers. Unsuitable for fictional Gautam University (external tile dependency, network/attribution overhead, misleading real-world coordinates).
- **Pre-authored `.glb`/Blender asset pipeline**: Adds heavy binary downloads, asset-versioning overhead, slower load times, and tight disk impact (`44 GiB` free / `90%` host utilization) compared to lightweight procedural TypeScript builders.
- **Post-processing pipeline (UnrealBloom / SSAO / HDR environment maps)**: Hurts mobile frame rates, increases bundle size and shader compilation risk under software WebGL (SwiftShader), and risks generic glowing SaaS aesthetics.

## Consequences

- **Positive**: Immersive arrival perspective, true solar-elevation shadows, fast `InstancedMesh` batching, dynamic emissive window/lamp control mapped directly to backend `lighting_zone` state, zero external network/tile/asset dependencies, and idle CPU/GPU savings via `frameloop="demand"`.
- **Trade-offs**: Adds a lazy-loaded WebGL JavaScript chunk (measured—not estimated—after production build in Phase 2A), requires WebGL context-loss handling and software-rendered headless browser verification, and requires explicit synchronized DOM controls for WCAG 2.1 AA compliance.
- **Verification Obligation**: Phase 2A cannot pass on estimates alone. Actual React 19 peer compatibility, built lazy-chunk size (raw + gzip), frame pacing, desktop/mobile screenshots (Day and Night), keyboard/a11y checks, `prefers-reduced-motion`, and non-WebGL fallback MUST be measured and visually inspected before extending the architecture to the rest of Gautam University.
- **Reversibility**: Scene modules live strictly under `apps/web/src/features/campus-twin/`, decoupled from backend contracts and `Assets`/`Operations` routes; `core-api` and `lighting_zone` remain renderer-agnostic.
