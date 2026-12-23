# Implementation Plan: Photorealistic 3D Campus Modernization (Phase M0 + M1 + M2)

**Branch**: `004-3d-campus-modernization` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Summary

Deliver Phase M0 (governance, storage budget reporting, `/monitor` WebGL telemetry, BEFORE baselines), Phase M1 (EV charging hub + solar canopy vertical slice), and **Phase M2** (all 8 campus buildings + Entrance Gateway Blender GLBs, natural seasonal trees & landscape PBR upgrades, GPU instancing to target `<= ~900` overview draw calls, timeline `Range.setEnd` fix, `?quality=low|balanced|high` URL benchmark override, and WebGL-disabled fallback verification) without altering backend simulation physics, WebSocket contracts, or M3 BESS/substation assets.

## Technical Context

**Language/Version**: TypeScript `~5.8.2`, React `19.0.0`, Vite `7.3.8`, Node `v24.22.3` (`.tools/node/bin`); authoring scripts in Python (`3.12`/Blender `bpy`)  
**Primary Dependencies**: Existing `three@0.188.0`, `@react-three/fiber@9.8.2` (`three/examples/jsm/*` loaders, `Sky`, `PMREMGenerator`, `postprocessing/*`, static WASM decoders staged from `node_modules/three/examples/jsm/libs/`). Zero bloated React Three wrappers added. External Blender/`bpy` (`4.3.0`) + `@gltf-transform/cli` isolated under git-ignored `.tools/`.  
**Storage**: Static Meshopt-compressed `.glb` assets in `apps/web/public/assets/models/` and decoders in `apps/web/public/decoders/`; zero UI `localStorage` quality switches (internal `?quality=low|balanced|high` URL query override for M2 hardware benchmarks); zero database changes (`V1`–`V5` untouched).  
**Testing**: `eslint`, `tsc --noEmit`, `vitest run`, `vite build`, backend Java `./mvnw test` (`33/33`), Python `pytest`/`ruff`, Playwright/browser QA comparisons (`1440×900`).  
**Target Platform**: Modern WebGL2 desktop browsers (Apple M4 Pro `High` flagship target + integrated GPU `Balanced`/`Low`) with automatic `CampusFallback2D` SVG degradation.  
**Performance Goals**: Measure and record actual FPS, frame time, draw calls, triangle/geometry/texture counts, load ms, and compressed asset sizes across `Low`/`Balanced`/`High` (`High` target `>= 55–60 fps` on Apple M4 Pro; near-zero idle GPU compute under `frameloop="demand"`).  
**Constraints**: Preserve `campus-road-graph-v1.json` bay/lane coordinates, single backend clock, `< 15 MB` compressed runtime asset footprint (`<= 5 MB` M1 vertical slice), zero unapproved global tool installs or heavy asset downloads.

## Constitution Check

- **Principle I (Lightweight SDD)**: Consolidated single `004-3d-campus-modernization` spec/plan/tasks gated on M1 owner review before M2/M3. **PASS**
- **Principle II (Contract-First)**: Zero breaking REST/WS changes; `core-api-v1.yaml` and `ws-telemetry-v1.schema.json` unchanged. **PASS**
- **Principle III (Deterministic Simulation & Data Honesty)**: Rendering consumes `EnvironmentState`, `EvSimulationSnapshot`, and `zoneDims` strictly read-only; zero fake clocks. **PASS**
- **Principle V (Security, Accessibility & Testing)**: Offline decoders avoid third-party CDN leaks; `prefers-reduced-motion`, WCAG AA labels, and `CampusFallback2D` preserved; Playwright visual & regression checks required. **PASS**
- **Principle VI (Simplicity, Portability & Cost)**: Zero Kubernetes, zero paid APIs, strict `frameloop="demand"`, explicit disk/bundle budget enforcement. **PASS**
- **Approval Gate**: Owner must approve workstation storage impact before Blender/`bpy` installation or CC0 texture downloads. **ACTIVE GATE**

## Project Structure

```text
apps/web/
├── public/
│   ├── decoders/{basis,draco}/       # Local static Three.js decoders
│   └── assets/{models,textures}/     # Compressed .glb & 1K PBR maps (M1 slice)
├── src/
│   ├── features/campus-twin/
│   │   ├── lib/
│   │   │   ├── graphicsQuality.ts    # Low | Balanced | High preset store & caps
│   │   │   ├── rendererMetrics.ts    # Live FPS, frame ms, gl.info, asset timings
│   │   │   └── assetLoader.ts        # Shared GLTF/DRACO/KTX2/Meshopt cache + dispose
│   │   └── scene/
│   │       ├── EnvironmentRig.tsx    # Native Sky + PMREMGenerator dynamic IBL
│   │       ├── PostProcessingRig.tsx # On-demand selective HDR Bloom (High only)
│   │       ├── CameraRig.tsx         # Cinematic eased presets + Follow EV + drag cancel
│   │       ├── CameraPresetsBar.tsx  # Compact viewport camera jump / quality pill
│   │       ├── CampusGrounds.tsx     # PBR asphalt/curb/sidewalk + vegetation maps
│   │       ├── energy/EnergyInfrastructure.tsx # M1 Hub/Charger/Canopy GLB integration
│   │       └── vehicles/EvVehiclesLayer.tsx    # M1 Sculpted EV GLB instancing/rendering
│   └── pages/MonitorPage.tsx         # Hardware & WebGL Renderer Diagnostics card
tools/blender/                        # Reproducible Blender Python authoring scripts
docs/
├── adr/0006-hybrid-glb-pbr-campus-rendering.md
└── ASSETS_LICENSES.md                # Full third-party & generated asset provenance
```

## Complexity Tracking

- **Superseding ADR-0004 via ADR-0006**: Justified by explicit owner directive adopting hybrid Blender + native Three.js PBR/GLB architecture; kept bounded via native `three@0.188.0` modules (`0` React Three helper bloat), off-bundle raw authoring isolation, and strict M1 vertical-slice validation gate prior to M2/M3.
