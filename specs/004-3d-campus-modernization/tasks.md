---
description: "Phase M0 and Phase M1 vertical-slice implementation tasks"
---

# Tasks: Photorealistic 3D Campus Modernization (Phase M0 + M1)

**Input**: `specs/004-3d-campus-modernization/spec.md`, `specs/004-3d-campus-modernization/plan.md`, `docs/adr/0006-hybrid-glb-pbr-campus-rendering.md`

## Phase M0 — Governance, Quality Presets, Telemetry & Before Baselines

- [X] M0-T001 Create [ADR-0006](../../docs/adr/0006-hybrid-glb-pbr-campus-rendering.md) superseding ADR-0004's pure-procedural restriction and initialize `specs/004-3d-campus-modernization/` + [ASSETS_LICENSES.md](../../docs/ASSETS_LICENSES.md).
- [X] M0-T002 Capture untouched **BEFORE** baseline screenshots (`m0_before_ev_hub_a_day.png`) and record baseline JS/CSS bundle sizes (`1,075.99 kB` 3D chunk) & `gl.info` baseline telemetry (`1,157` calls, `388,598` tris, `820` geo / `22` tex, `63 MB` heap, Apple M4 Pro).
- [X] M0-T003 [P] Implement `apps/web/src/features/campus-twin/lib/graphicsQuality.ts` (`Low` | `Balanced` | `High` preset configs: DPR, shadow map size, shadow type, IBL size, bloom toggle, anisotropy, `localStorage` persistence, SwiftShader auto-detection).
- [X] M0-T004 [P] Implement `apps/web/src/features/campus-twin/lib/rendererMetrics.ts` + `RendererTelemetryProbe` inside `CampusCanvas.tsx` (FPS, frame time avg/p95 ms, `scene.onAfterRender` draw calls/triangles, geometries, textures, asset load ms, JS heap MB where available, WS status) and surface **3D Renderer & Performance Telemetry** on `apps/web/src/pages/MonitorPage.tsx`.
- [X] M0-T005 Stage offline Three.js `draco` (`752 KB`) and `basis` (`576 KB`) decoders from `apps/web/node_modules/three/examples/jsm/libs/` into `apps/web/public/decoders/` and build `apps/web/src/features/campus-twin/lib/assetLoader.ts` (`GLTFLoader` + `DRACOLoader` + `KTX2Loader` + `MeshoptDecoder` + disposable asset cache).
- [X] M0-T006 Report exact workstation storage requirements (`37 GiB` free baseline) and obtain explicit owner approval before installing isolated `.tools/blender-venv` (`bpy 4.3.0`, `638 MB`) + `.tools/gltf-transform` (`55 MB`).

## Phase M1 — EV Charging & Solar Canopy Vertical Slice

- [X] M1-T001 Implement calibrated procedural PBR atmospheric `EnvironmentRig.tsx` (gradient + directional solar halo sky dome + normalized `PMREMGenerator` IBL synchronized to `EnvironmentState` across Day, Dawn/Sunset, Night, Cloudy, Fog, Rain, Snow) inside `CampusCanvas.tsx`.
- [X] M1-T002 Implement `PostProcessingRig.tsx` (`three/examples/jsm/postprocessing/EffectComposer`, `RenderPass`, `UnrealBloomPass` with HDR threshold `1.18`, `SMAAPass`, `OutputPass`) mounted strictly in `High` quality while honoring `frameloop="demand"`.
- [X] M1-T003 Upgrade `CameraRig.tsx` and add compact `CameraPresetsBar.tsx` + `Follow EV` toggle + Graphics Quality switcher (`Low`/`Balanced`/`High`), supporting smooth cubic-eased transitions across `Overview`, `Entrance`, `EV Hub A`, `EV Hub B`, `Solar Canopy`, `Quad & Library`, `Battery`, `Substation` with instant user drag interruption and `prefers-reduced-motion` instant snap.
- [X] M1-T004 Write reproducible Blender authoring generator (`tools/blender/build_m1_vertical_slice.py`), bake & Meshopt-compress `.glb` assets (`compact-ev.glb`, `hatchback-ev.glb`, `sedan-ev.glb`, `suv-ev.glb`, `ev-charger-dual.glb`, `solar-canopy.glb` — **`336 KB` total**) into `apps/web/public/assets/models/`, and record provenance/licenses in `docs/ASSETS_LICENSES.md`.
- [X] M1-T005 Upgrade `CampusGrounds.tsx` + `materials.ts` with calibrated procedural heightfield PBR textures (`albedo`, `normal`, `roughness`) for asphalt roads, wet-rain sheen, snow coverage, curbs, and concrete pavers.
- [X] M1-T006 Integrate sculpted `.glb` EV models, dual L2/DCFC chargers, detailed solar parking canopies, and sculpted static canopy commuter cars in `EvVehiclesLayer.tsx` and `EnergyInfrastructure.tsx` with dynamic tinting (`vehicle.colorHex`), clearcoat glazing, ground contact shadow planes, HDR headlights/taillights, exact `EvChargingPort.status` LED mapping, and clean `solar-feeder-eva` routing.

## Validation Gate (Stop Before M2/M3)

- [X] M1-T007 Add unit/integration tests (`m0TelemetryAndQuality.test.ts`), run regression suite (`validate_contracts.py`, Java `./mvnw test`, Python `ruff`/`pytest`, Web `lint`/`typecheck`/`vitest run`/`build`).
- [X] M1-T008 Capture and verify **Before vs. After** screenshots (`m0_before_ev_hub_a_day.png` vs `m1_after_ev_hub_a_day.png`, `m1_after_spring_day_overview.png`), verify Day / Sunset / Night / Rain / Winter Snow visuals, record measured FPS (`60–61 fps`), frame times (`16.4–16.6 ms`), draw calls (`672–1,345`), triangles (`893k–1,020k`), asset load duration (`133.6–160.6 ms`), and `.glb` byte sizes (`336 KB`); STOP for owner approval before M2/M3.

## Phase M2 — Campus Architecture, Landscape & Draw-Call Optimization

- [X] M2-T001 Capture untouched M2 **BEFORE** baseline screenshots (`Overview`, `Administration Hall + Clock Tower`, `Library + Courtyard`, `Engineering + Science`, `Entrance Gateway`) + `/monitor` renderer diagnostics (`1,360` draw calls, `1,028,138` tris, `61 fps`).
- [X] M2-T002 Reconcile Spec Kit (`004-3d-campus-modernization`) & ADR-0006 with unified rendering + internal `?quality=low|balanced|high` URL benchmark override in `renderingConfig.ts`.
- [X] M2-T003 Fix timeline `Range.setEnd` `IndexSizeError` in `TwinControlsBar.tsx` (`select-none`, `onPointerUp`, drag-selection prevention) and verify zero console errors when dragging the 24h slider.
- [X] M2-T004 [P] Reduce overview draw calls from `1,360` toward `<= ~900` via GPU `InstancedMesh` consolidation for dual chargers, static canopy commuters, streetlights, bollards, zebra crosswalks, parking bay stripes, courtyard benches, and static road segments + LODs (`724` overview draw calls achieved).
- [X] M2-T005 [P] Author 9 Meshopt-compressed Blender GLBs (`tools/blender/build_m2_campus_architecture.py`): `admin-hall.glb`, `library.glb`, `engineering-hall.glb`, `science-complex.glb`, `research-lab.glb`, `residence-north.glb`, `residence-south.glb`, `sports-center.glb`, `entrance-gateway.glb` matching exact coordinates, dynamic clock hands, `BuildingWindowGrid` mullions, exterior sconces, and `solar-eng-roof`.
- [X] M2-T006 Upgrade 4-season botanical trees (`CampusVegetation.tsx` + `branchGeometry.ts` + `treeSpecs.ts`) with fuller natural leaf-cluster cards/crowns, subtle `!reducedMotion` wind sway, strictly weather-driven snow caps, Fall leaf scatter, and evergreen persistence.
- [X] M2-T007 Upgrade PBR seasonal lawn & courtyard/sidewalk/flowerbed landscape (`CampusGrounds.tsx` + `materials.ts`) with multi-layer lawn variation, curbs/shoulder borders, wet rain sheen, and selective snow accumulation without global grass blade sprawl.
- [X] M2-T008 Capture full **BEFORE vs AFTER** M2 validation suite (Overview, Admin+Clock, Library+Quad, Engineering+Science, Entrance Gate, Spring/Summer/Fall/Winter, Sunny/Rainy/Snowy/Night), benchmark `?quality=low|balanced|high` vs Default, and verify `CampusFallback2D` with WebGL disabled (`--disable-webgl`).
- [X] M2-T009 Reconcile `docs/ASSETS_LICENSES.md`, `docs/PROGRESS.md`, run full regression suite (`validate_contracts.py`, Java `./mvnw test`, Python `ruff`/`pytest`, Web `lint`/`typecheck`/`vitest run`/`build`), and STOP for owner review before M3 or Git commit.
