# EnergyIQ — 3D Assets & Tooling License & Provenance Ledger

Tracks every runtime decoder, 3D model, texture pipeline, and authoring tool used for `apps/web/public/assets/` and `apps/web/public/decoders/`. Zero `CC-BY-NC`, GPL runtime bundles, or trademarked commercial vehicle designs are included.

## Runtime Bundled Libraries / Decoders (`apps/web/public/decoders/`)

| Asset / Component | Target Path | Source & Version | License | Notes |
|---|---|---|---|---|
| Draco 3D Geometry Decoder | `apps/web/public/decoders/draco/` (`752 KB`) | Bundled inside `three@0.188.0` (`examples/jsm/libs/draco/gltf/`) | Apache-2.0 (`google/draco`) | Local offline WASM/JS decoder; zero CDN fetch. |
| Basis Universal / KTX2 Transcoder | `apps/web/public/decoders/basis/` (`576 KB`) | Bundled inside `three@0.188.0` (`examples/jsm/libs/basis/`) | Apache-2.0 (`BinomialLLC/basis_universal`) | Local offline WASM/JS GPU texture transcoder. |
| Meshopt Decoder | Bundled via `three/examples/jsm/libs/meshopt_decoder.module.js` (`~32 KB`) | `three@0.188.0` (`meshoptimizer`) | MIT | Active runtime decompressor for all M1 Meshopt `.glb` files. |

## Vertical Slice Sculpted `.glb` Models (`apps/web/public/assets/models/` — `336 KB` Total)

| Asset ID | Target Path & Compressed Size | Compression | License & Author | Reproducible Authoring Source |
|---|---|---|---|---|
| `compact-ev` | `apps/web/public/assets/models/compact-ev.glb` (`66 KB`) | Meshopt (`EXT_meshopt_compression`) | Original EnergyIQ (Apache-2.0) | `tools/blender/build_m1_vertical_slice.py` (`bpy 4.3.0`) |
| `hatchback-ev` | `apps/web/public/assets/models/hatchback-ev.glb` (`66 KB`) | Meshopt (`EXT_meshopt_compression`) | Original EnergyIQ (Apache-2.0) | `tools/blender/build_m1_vertical_slice.py` (`bpy 4.3.0`) |
| `sedan-ev` | `apps/web/public/assets/models/sedan-ev.glb` (`65 KB`) | Meshopt (`EXT_meshopt_compression`) | Original EnergyIQ (Apache-2.0) | `tools/blender/build_m1_vertical_slice.py` (`bpy 4.3.0`) |
| `suv-ev` | `apps/web/public/assets/models/suv-ev.glb` (`66 KB`) | Meshopt (`EXT_meshopt_compression`) | Original EnergyIQ (Apache-2.0) | `tools/blender/build_m1_vertical_slice.py` (`bpy 4.3.0`) |
| `ev-charger-dual` | `apps/web/public/assets/models/ev-charger-dual.glb` (`22 KB`) | Meshopt (`EXT_meshopt_compression`) | Original EnergyIQ (Apache-2.0) | `tools/blender/build_m1_vertical_slice.py` (`bpy 4.3.0`) |
| `solar-canopy` | `apps/web/public/assets/models/solar-canopy.glb` (`37 KB`) | Meshopt (`EXT_meshopt_compression`) | Original EnergyIQ (Apache-2.0) | `tools/blender/build_m1_vertical_slice.py` (`bpy 4.3.0`) |

## Phase M2 Campus Architecture & Gateway `.glb` Models (`apps/web/public/assets/models/`)

| Asset ID | Target Path & Compressed Size | Compression | License & Author | Reproducible Authoring Source |
|---|---|---|---|---|
| `admin-hall` | `apps/web/public/assets/models/admin-hall.glb` (`448 KB`) | Meshopt (`EXT_meshopt_compression`) | Original EnergyIQ (Apache-2.0) | `tools/blender/build_m2_campus_architecture.py` (`bpy 4.3.0`) |
| `library` | `apps/web/public/assets/models/library.glb` (`445 KB`) | Meshopt (`EXT_meshopt_compression`) | Original EnergyIQ (Apache-2.0) | `tools/blender/build_m2_campus_architecture.py` (`bpy 4.3.0`) |
| `engineering-hall` | `apps/web/public/assets/models/engineering-hall.glb` (`72 KB`) | Meshopt (`EXT_meshopt_compression`) | Original EnergyIQ (Apache-2.0) | `tools/blender/build_m2_campus_architecture.py` (`bpy 4.3.0`) |
| `science-complex` | `apps/web/public/assets/models/science-complex.glb` (`727 KB`) | Meshopt (`EXT_meshopt_compression`) | Original EnergyIQ (Apache-2.0) | `tools/blender/build_m2_campus_architecture.py` (`bpy 4.3.0`) |
| `research-lab` | `apps/web/public/assets/models/research-lab.glb` (`207 KB`) | Meshopt (`EXT_meshopt_compression`) | Original EnergyIQ (Apache-2.0) | `tools/blender/build_m2_campus_architecture.py` (`bpy 4.3.0`) |
| `residence-north` | `apps/web/public/assets/models/residence-north.glb` (`318 KB`) | Meshopt (`EXT_meshopt_compression`) | Original EnergyIQ (Apache-2.0) | `tools/blender/build_m2_campus_architecture.py` (`bpy 4.3.0`) |
| `residence-south` | `apps/web/public/assets/models/residence-south.glb` (`364 KB`) | Meshopt (`EXT_meshopt_compression`) | Original EnergyIQ (Apache-2.0) | `tools/blender/build_m2_campus_architecture.py` (`bpy 4.3.0`) |
| `sports-center` | `apps/web/public/assets/models/sports-center.glb` (`120 KB`) | Meshopt (`EXT_meshopt_compression`) | Original EnergyIQ (Apache-2.0) | `tools/blender/build_m2_campus_architecture.py` (`bpy 4.3.0`) |
| `entrance-gateway` | `apps/web/public/assets/models/entrance-gateway.glb` (`98 KB`) | Meshopt (`EXT_meshopt_compression`) | Original EnergyIQ (Apache-2.0) | `tools/blender/build_m2_campus_architecture.py` (`bpy 4.3.0`) |

## Procedural PBR Texture Maps & Off-Bundle Authoring Tools

- **Procedural PBR Heightfield Maps** (`apps/web/src/features/campus-twin/scene/materials.ts`): Original deterministic Canvas heightfield-convolved `Albedo` + `Normal` + `Roughness` sets (`createAsphaltPbrMaps`, `createConcretePaverPbrMaps`, `createSolarPanelPbrMaps`, `createBrickPbrMaps`, `createLimestonePbrMaps`, `createSlateRoofPbrMaps`, `createTurfPbrMaps`, `createBarkPbrMaps`, `createGardenMulchPbrMaps`, `createFoliageSprigTextures`, `createContactShadowTexture`), Apache-2.0 EnergyIQ authored.
- **Git-Ignored Off-Bundle Authoring Tools** (owner-approved under `.tools/`):
  - `.tools/blender-venv/` (`bpy==4.3.0`, Python 3.11, `638 MB` — GPL authoring tool; exported `.glb` data outputs remain free of GPL contagion).
  - `.tools/gltf-transform/` (`@gltf-transform/cli`, `55 MB` — MIT optimization CLI).
