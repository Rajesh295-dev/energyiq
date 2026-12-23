# Feature Specification: Photorealistic 3D Campus Modernization (Phase M0 + M1 + M2)

**Feature Branch**: `004-3d-campus-modernization`  
**Created**: 2026-12-22  
**Status**: Approved Scope (Phase M0 + M1 Complete; Phase M2 Active Implementation)  
**Supersedes / Updates**: Visual pipeline rules in `ADR-0004` via [ADR-0006](../../docs/adr/0006-hybrid-glb-pbr-campus-rendering.md)

## Overview

Transform the EnergyIQ Gautam University digital twin into an immersive, semi-photorealistic architectural visualization while keeping 100% of existing energy simulation physics, WebSocket telemetry, road routing, and accessibility intact. Modernization executes in controlled phases:
- **Phase M0**: Governance, benchmark presets, renderer observability on `/monitor`, and BEFORE baselines (`COMPLETE`).
- **Phase M1**: Vertical slice upgrading EV Hub A/B chargers, Solar Parking Canopy, sculpted EVs, and PBR asphalt (`COMPLETE & ACCEPTED`).
- **Phase M2**: Campus Architecture & Landscape Modernization — 8 distinct Blender-authored architectural `.glb` buildings, detailed Entrance Gateway, realistic multi-species trees and seasonal landscape (curbs, walkways, flowerbeds, turf PBR), instanced draw-call optimization (`<= ~900` overview draw calls target), timeline `Range.setEnd` fix, and WebGL-disabled `CampusFallback2D` verification. Phase **M3** (substation/BESS/full-grounds polish) remains deferred until M2 owner sign-off.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Unified Auto-Managed Rendering, Benchmark Overrides & Monitor Telemetry (Phase M0 + M2, Priority: P1)

Visitors experience a single automatically managed PBR rendering pipeline (preserving natural Balanced daytime colors/contrast and warm High HDR bloom at night via smooth dawn/sunset interpolation without any user-facing quality selector), while reviewers can pass `?quality=low|balanced|high` in the URL for internal M2 benchmark comparisons and inspect live WebGL telemetry (`FPS`, frame time, draw calls, triangle/geometry/texture counts, asset load duration, memory where supported, and WebSocket latency) on `/monitor`.

**Independent Test**: Verify zero UI quality selector exists in the default canvas chrome; verify `?quality=low`, `?quality=balanced`, and `?quality=high` adjust internal DPR/shadow/anisotropy/MSAA caps cleanly for M2 benchmark measurements; inspect live `/monitor` telemetry with zero console errors.

### User Story 2 - Photorealistic EV Charging & Solar Canopy Vertical Slice (Phase M1, Priority: P1)

Opening Campus View immediately showcases studio-grade PBR rendering across the M1 vertical slice: sculpted electric vehicles (`COMPACT_EV`, `HATCHBACK`, `SEDAN`, `SUV`) with clearcoat paint, wheel wells, glass windshields, and active headlights/taillights; structural solar parking canopies with photovoltaic glass reflections and beveled trusses; multi-part L2/DCFC charging stations with crisp status LEDs; PBR asphalt/curbs/sidewalks; contact grounding; and dynamic atmospheric sky/IBL lighting synchronized seamlessly across Day, Sunset, Night, Rain, and Snow without introducing a second clock.

**Independent Test**: Inspect before/after screenshots at identical camera coordinates across `overview`, `ev-west-hub`, and `solar-west-canopy` in Day (`12:00`), Sunset, Night (`22:00`), Rain, and Winter Snow; verify `0` console/WebGL errors, accurate port LED sync across all 26 bays, continuous EV motion, and measured FPS/frame-time/draw-call/asset-size deltas across `Low`/`Balanced`/`High`.

### User Story 3 - Cinematic Interruptible Camera Navigation & Preserved Fallback (Phase M1, Priority: P1)

Visitors can glide smoothly between campus landmarks (`Campus Overview`, `University Entrance`, `Academic Buildings`, `Solar Canopy`, `EV Hub A`, `EV Hub B`, `Battery Bank`, `Substation`) or optionally follow a moving EV, interrupt any camera transition instantaneously with mouse drag/wheel/touch, return to Overview at any time, and fall back seamlessly to `CampusFallback2D` or `prefers-reduced-motion` instant transitions.

**Independent Test**: Trigger camera preset transitions, interrupt mid-flight with pointer drag, verify immediate handoff to user OrbitControls, toggle `Follow EV`, test `Overview` reset, verify `prefers-reduced-motion` instant snap, and validate non-WebGL `CampusFallback2D` parity.

### User Story 4 - Sculpted Campus Architecture & Entrance Gateway (Phase M2, Priority: P1)

All eight Gautam University buildings (`Administration Hall`, `Library`, `Engineering Hall`, `Science & Mathematics Complex`, `Research Laboratory`, `Residence Hall North`, `Residence Hall South`, `Sports Center`) and the foreground `Gautam University` Entrance Gateway render as distinct, detailed, Blender-authored Meshopt-compressed `.glb` models with physically based brick, limestone, glass, metal, and roof materials while retaining exact coordinates, synchronized `BuildingWindowGrid` interior illumination, independent exterior lighting, synchronized 4-dial clock tower hands, and rooftop solar clearances.

**Independent Test**: Inspect before/after screenshots across `Overview`, `Administration Hall`, `Library`, `Engineering & Science`, and `Entrance Gateway`; confirm accurate building identities, clock sync, interior/exterior light toggles, and zero feeder or label drift.

### User Story 5 - Realistic Botanical Vegetation, Seasonal Landscape & Draw-Call Optimization (Phase M2, Priority: P1)

Trees, shrubs, flowerbeds, lawns, courtyard pavers, and road/sidewalk transitions exhibit natural organic variation across Spring, Summer, Fall, and Winter (with Winter bare deciduous canopies without forced snow, strictly weather-driven snow accumulation, persistent evergreens, subtle wind sway respecting `prefers-reduced-motion`, and wet rain pavement sheen), while aggressive GPU instancing of chargers, commuter cars, streetlights, bollards, crosswalks, and building GLB consolidation keep overview draw calls near or below `900`.

**Independent Test**: Capture 4-season and weather (`CLEAR`/`RAIN`/`SNOW`/`NIGHT`) views; measure `/monitor` draw calls (`<= ~900` target), FPS, frame time, and memory vs BEFORE baseline; drag the 24-hour timeline with `0` `Range.setEnd` console errors; verify `CampusFallback2D` when WebGL is disabled.

## Functional Requirements

- **FR-001 (ADR & Governance Traceability)**: Publish [ADR-0006](../../docs/adr/0006-hybrid-glb-pbr-campus-rendering.md) documenting the hybrid Blender + procedural geometry + native Three.js PBR/IBL pipeline and asset license ledger ([ASSETS_LICENSES.md](../../docs/ASSETS_LICENSES.md)).
- **FR-002 (Unified Auto-Managed Pipeline & URL Benchmark Override)**: Keep the UI free of manual graphics quality switches (`Unified Adaptive` / `Unified Compact` auto-detection with continuous day/night `EffectComposer` blending) while supporting an optional `?quality=low|balanced|high` URL query override for internal M2 hardware/scaling benchmarks.
- **FR-003 (Observability Separation)**: Collect FPS, frame render time (ms), `gl.info` draw calls / triangles / geometries / textures, asset load ms, JS heap MB (when exposed by browser), and WebSocket status/latency via a lightweight store surfaced strictly on `/monitor` (not permanent homepage HUD clutter).
- **FR-004 (Native Three.js PBR/Sky/IBL)**: Implement Three.js `Sky` + `PMREMGenerator` environment lighting driven exclusively by backend solar elevation/azimuth and weather, plus calibrated PBR surface maps (`albedo`, `normal`, `roughness`, `ao`) on vertical-slice roads, curbs, pavement, and vegetation.
- **FR-005 (Sculpted Compressed GLB Assets)**: Integrate native Three.js `GLTFLoader` + `DRACOLoader` + `MeshoptDecoder` + `KTX2Loader` using repo-staged static decoders (`apps/web/public/decoders/`) and Blender-authored `.glb` models (`4` EV silhouettes, L2/DCFC chargers, solar canopy) aligned strictly to `campus-road-graph-v1.json` bay/lane coordinates. Raw `.blend`/source texture archives remain excluded from the runtime bundle, with disk storage reported before tool installation/large downloads.
- **FR-006 (Cinematic Camera Rig)**: Provide eased, interruptible landmark preset transitions, optional `Follow Selected EV`, non-intrusive preset switcher pill, instant `Overview` return, and `prefers-reduced-motion` compliance.
- **FR-007 (Zero Simulation / UI Regression)**: Preserve all 8 EV lifecycle states, 26 ports, energy balance (`0.0 kW` drift), WebSocket stream, `Monitor`, `Assets`, `Operations`, homepage sidebar hierarchy, and accessible 2D fallback.

- **FR-008 (Distinct M2 Architectural GLBs & Gateway)**: Author 9 original Meshopt-compressed `.glb` structures (`admin-hall.glb`, `library.glb`, `engineering-hall.glb`, `science-complex.glb`, `research-lab.glb`, `residence-north.glb`, `residence-south.glb`, `sports-center.glb`, `entrance-gateway.glb`) aligned 1:1 to masterplan footprints/rotations/scales while preserving dynamic `BuildingWindowGrid` layers, clock hands, sconce strips, and `solar-eng-roof` geometry.
- **FR-009 (Instancing, Vegetation Realism & Timeline Reliability)**: Instance repeated chargers, commuters, streetlights, bollards, crosswalks, and benches; refine botanical tree canopies, PBR seasonal lawns, garden beds, and courtyard walkways; add subtle wind sway (`!reducedMotion`); eliminate text-selection `Range.setEnd` errors in `TwinControlsBar.tsx`.

## Success Criteria

- **SC-001**: Measurable before/after visual upgrade confirmed across M1 vertical slice and M2 categories (`overview`, `Administration Hall + clock tower`, `Library + courtyard`, `Engineering + Science`, `Entrance Gateway`, `Spring`/`Summer`/`Fall`/`Winter`, and `Sunny`/`Rain`/`Snow`/`Night`).
- **SC-002**: `0` regressions across `validate_contracts.py`, Java `./mvnw test`, Python `pytest`/`ruff`, Web `lint`/`typecheck`/`vitest`/`build`, `0` timeline `Range.setEnd` or WebGL errors across benchmark modes, and verified `CampusFallback2D` rendering when WebGL is disabled.
- **SC-003**: Real measured performance telemetry (FPS, frame ms, draw calls `<= ~900` overview objective, triangles, geometries, textures, asset load ms, bundle & `.glb` byte sizes, memory) recorded and reported honestly without unverified claims; GPU resources properly disposed on unmount.
- **SC-004**: Complete license & provenance documentation (`docs/ASSETS_LICENSES.md`) covering every model, texture, HDRI, and decoder.
