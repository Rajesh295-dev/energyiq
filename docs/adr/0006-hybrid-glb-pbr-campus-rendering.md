# ADR-0006: Hybrid Blender GLB, Native Three.js PBR/IBL & Tiered Quality 3D Rendering

- **Status**: Accepted *(Phase 3A+ Modernization — supersedes [ADR-0004](0004-procedural-3d-campus-rendering.md) pure-procedural restriction)*
- **Date**: 2026-12-22
- **Applies To**: Campus Digital Twin 3D rendering (`apps/web`), asset authoring tooling (`tools/`), `/monitor` WebGL observability, and Phase M0–M3 visual modernization
- **Supersedes**: [ADR-0004](0004-procedural-3d-campus-rendering.md) *(only regarding `.glb`/PBR/IBL/post-processing exclusions; retains `frameloop="demand"`, synchronized accessible DOM layer, non-WebGL SVG 2D fallback, meter-scaled local coordinates, and single `SIMULATED` clock discipline)*
- **Preserves**: [ADR-0003](0003-websocket-protocol-and-contract-strategy.md) (`core-api` authoritative simulation + WebSocket frames) and [ADR-0005](0005-location-aware-session-environment.md) (visitor-local session environment + Open-Meteo sync)

## Context

Phase 2–3A established an interactive, deterministic, WCAG-accessible Gautam University twin using pure procedural TypeScript `BoxGeometry`/`CylinderGeometry` shapes with flat `CanvasTexture` albedo surfaces and direct `ambientLight`/`hemisphereLight`/`directionalLight` illumination. While functionally accurate, visual inspection against modern studio WebGL twins revealed concrete structural fidelity gaps:

1. **Primitive silhouettes**: Moving EVs, charger pedestals, canopies, and architectural details read as orthogonal blocks lacking wheel arches, windshields, structural bevels, and glazing mullions.
2. **Albedos without PBR micro-relief or reflections**: Missing `normalMap`/`roughnessMap`/`aoMap` channels and missing `scene.environment` IBL leave metals, car paint clearcoats, photovoltaic panels, and wet rain asphalt looking flat.
3. **Single-tier shadow & highlight clipping**: Close-up hubs show coarse shadow edges and unbloomed emissives without configurable graphics scaling for both flagship workstations (Apple M4 Pro) and low-power/headless clients.

## Decision

Adopt a **Hybrid Blender + Procedural Geometry + Native Three.js PBR/IBL Architecture** built incrementally starting with an isolated **Phase M0 (Governance & Measurement) + Phase M1 (EV Charging Hub & Solar Canopy Vertical Slice)**:

1. **Native Three.js First (Zero React-Wrapper Bloat)**:
   - Use built-in `three@0.188.0` modules (`GLTFLoader`, `DRACOLoader`, `KTX2Loader`, `MeshoptDecoder`, `Sky`, `PMREMGenerator`, and native `three/examples/jsm/postprocessing/*` `EffectComposer`/`RenderPass`/`UnrealBloomPass`/`OutputPass`/`SMAAPass`) instead of heavy React wrapper libraries (`@react-three/drei`, `postprocessing`), avoiding React 19 peer dependency conflicts and keeping bundle growth tightly bounded.
   - Stage static local WASM/JS decoders (`draco`, `basis`) from `node_modules/three/examples/jsm/libs/` into `apps/web/public/decoders/` for offline/CSP reliability with zero external CDN runtime dependencies.
2. **Reproducible Off-Bundle Blender Pipeline**:
   - Author sculpted hero models (`EV sedans/hatchbacks/compacts/SUVs`, dual L2/DCFC chargers, detailed solar parking canopies) via reproducible headless Blender Python scripts generating Meshopt/Draco + KTX2-compressed `.glb` assets in `apps/web/public/assets/models/` — keeping raw `.blend` scenes, high-res CC0 PBR downloads, and scratch artifacts strictly outside Git runtime bundles and mindful of workstation disk capacity (`37 GiB` free baseline).
   - Keep `catmull`-spline road ribbons ([roadNetwork.ts](../../apps/web/src/features/campus-twin/scene/roadNetwork.ts)) and 4-season phenological trees ([CampusVegetation.tsx](../../apps/web/src/features/campus-twin/scene/vegetation/CampusVegetation.tsx)) procedural so spline/physics parity with backend Java `EvSimulationEngine` remains exact, upgrading them with real PBR texture maps (`albedo`, `normal`, `roughness`, `ao`).
3. **Simulation-Driven Dynamic Sky & IBL**:
   - Drive Three.js procedural `Sky` + throttled `PMREMGenerator` `scene.environment` cubemap directly from existing backend `solarElevationDeg`, `solarAzimuthDeg`, and `WeatherCondition` — preserving the single authoritative clock.
4. **Unified Automatically Managed Rendering Pipeline (`Balanced` Day / `High` Night) + URL Benchmark Override**:
   - Eliminate user-facing graphics quality switches (`Low`/`Balanced`/`High` removed from UI); manage DPR (`[1, 2]` desktop / `[1, 1]` compact/software) and shadow size (`2048`/`1024`) internally via hardware capability probing, with an optional internal `?quality=low|balanced|high` URL query override strictly for M2 reproducible benchmark comparisons.
   - Maintain a single continuously mounted `EffectComposer` (`HalfFloatType` MSAA `RenderPass -> UnrealBloomPass -> OutputPass`) driven smoothly by `nightFactor`: **zero bloom (`enabled=false`, `exposure=1.00`) during Daytime** to match clean natural `Balanced` colors/contrast, smoothly interpolating during **Sunrise/Sunset** to **real HDR `UnrealBloomPass` (`strength=0.36`, `threshold=1.12`, `exposure=1.08`) at Nighttime** without rebuilding the renderer or introducing flicker.
5. **Cinematic Interruptible Camera + Monitor-Isolated Renderer Observability**:
   - Add smooth eased transitions across campus landmarks + `Follow EV` tracking in [CameraRig.tsx](../../apps/web/src/features/campus-twin/scene/CameraRig.tsx), immediately yieldable to user pointer drag and snapping instantly under `prefers-reduced-motion`.
   - Record FPS, frame time, `gl.info` draw calls/geometries/textures, asset load ms, and WebSocket latency strictly to the `/monitor` page rather than overlaying permanent telemetry HUDs onto the primary campus view.

## Consequences

- **Positive**: Studio-grade PBR materiality, genuine clearcoat reflections, contact grounding, sculpted EVs/chargers/canopies, controllable performance scaling across Apple M4 Pro and low-end devices, and full backward compatibility with all backend APIs, WebSockets, and `CampusFallback2D`.
- **Trade-offs**: Adds compressed `.glb` / KTX2 payload transfer and shader compile latency on first 3D mount, adds Blender + compression CLI authoring dependency (~`0.7–1.1 GB` workspace/tool disk impact, explicitly approved prior to installation), and requires strict `.dispose()` hygiene on preset changes.
- **Vertical Slice Gate**: Visual quality, asset licensing provenance (`docs/ASSETS_LICENSES.md`), before/after frame telemetry, and regression suites MUST be validated on M0 + M1 (`EV Hub + Solar Canopy`) before extending modernization to campus buildings (M2) or substation/BESS/full grounds (M3).
