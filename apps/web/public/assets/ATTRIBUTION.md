# Third-Party 3D Assets & License Attribution

All externally sourced assets bundled in EnergyIQ (`apps/web/public/assets/`) are strictly **CC0 1.0 Universal (Public Domain)** from **Poly Haven** (`https://polyhaven.com`) and **ambientCG** (`https://ambientcg.com`), downsampled/compressed locally, and served locally with **zero external runtime CDNs**.

## Production HDRI Environment Maps (`hdri/*.hdr`, 512×256 linear RGBE, soft-knee normalized)

| Local file | Source & Asset ID | License | Intended lighting state |
| :--- | :--- | :--- | :--- |
| `hdri/clear_day.hdr` | Poly Haven `kloofendal_43d_clear_puresky` (`https://polyhaven.com/a/kloofendal_43d_clear_puresky`) | CC0 1.0 | Spring / Summer clear daylight |
| `hdri/golden_hour.hdr` | Poly Haven `venice_sunset` (`https://polyhaven.com/a/venice_sunset`) | CC0 1.0 | Sunrise / Sunset / Golden hour |
| `hdri/overcast_rain.hdr` | Poly Haven `overcast_soil_puresky` (`https://polyhaven.com/a/overcast_soil_puresky`) | CC0 1.0 | Overcast / Fog / Rain |
| `hdri/winter_snow.hdr` | Poly Haven `snowy_park_01` (`https://polyhaven.com/a/snowy_park_01`) | CC0 1.0 | Winter snow daylight |
| `hdri/night_clear.hdr` | Poly Haven `satara_night_no_lamps` (`https://polyhaven.com/a/satara_night_no_lamps`) | CC0 1.0 | Clear night sky reflections |

## Production PBR Texture Sets (`textures/<id>/{albedo,normal,arm}.webp`)

Packed `arm.webp` follows glTF ORM convention: `R = Ambient Occlusion`, `G = Roughness`, `B = Metalness`.

| Local folder | Source & Asset ID | License | Runtime status / Usage |
| :--- | :--- | :--- | :--- |
| `textures/red_brick/` | Poly Haven `red_brick` (`https://polyhaven.com/a/red_brick`) | CC0 1.0 | Active — campus brick facades |
| `textures/sandstone_blocks_05/` | Poly Haven `sandstone_blocks_05` (`https://polyhaven.com/a/sandstone_blocks_05`) | CC0 1.0 | Active — limestone & portico stone |
| `textures/roof_slates_03/` | Poly Haven `roof_slates_03` (`https://polyhaven.com/a/roof_slates_03`) | CC0 1.0 | Active — slate roofs |
| `textures/asphalt_02/` | Poly Haven `asphalt_02` (`https://polyhaven.com/a/asphalt_02`) | CC0 1.0 | Active — campus roads & secondary access road |
| `textures/concrete_floor_02/` | Poly Haven `concrete_floor_02` (`https://polyhaven.com/a/concrete_floor_02`) | CC0 1.0 | Active — sidewalks & quad plaza pavers |
| `textures/campus_lawn/` | ambientCG `Grass004` (`https://ambientcg.com/view?id=Grass004`) | CC0 1.0 | Active — campus-wide PBR lawn terrain (`512×512` WebP) |
| `textures/bark_brown_02/` | Poly Haven `bark_brown_02` (`https://polyhaven.com/a/bark_brown_02`) | CC0 1.0 | Active — hardwood & conifer bark |
| `textures/forest_floor/` | Poly Haven `forest_floor` (`https://polyhaven.com/a/forest_floor`) | CC0 1.0 | Active — mulch & planting beds |
| `textures/snow_02/` | Poly Haven `snow_02` (`https://polyhaven.com/a/snow_02`) | CC0 1.0 | Active — winter snow normal/roughness surface |
| `textures/leafy_grass/` | Poly Haven `leafy_grass` (`https://polyhaven.com/a/leafy_grass`) | CC0 1.0 | **Unused at runtime** (type-only in `pbrAssets.ts:20`; retained pending cleanup approval) |

## Production Botanical Foliage Atlases (`textures/foliage/foliage_*{,_n}.webp`)

All foliage sprig atlases are composed from **ambientCG CC0 1.0** real photographed leaf/branch scans (neutralized luminance + rotated tangent-space normal maps, `512×512` RGBA WebP with edge RGB bleed to eliminate mipmap halos, tinted dynamically per season via `instanceColor`):

| Local file | Source & Asset ID | License | Usage |
| :--- | :--- | :--- | :--- |
| `foliage_oak{,_n}.webp` | ambientCG `LeafSet016` (`https://ambientcg.com/view?id=LeafSet016`) | CC0 1.0 | Campus-wide oak crowns & shrubs |
| `foliage_maple{,_n}.webp` | ambientCG `LeafSet010` (`https://ambientcg.com/view?id=LeafSet010`) | CC0 1.0 | Campus-wide maple crowns |
| `foliage_broadleaf{,_n}.webp` | ambientCG `LeafSet024` (`https://ambientcg.com/view?id=LeafSet024`) | CC0 1.0 | Campus-wide elm & woodland broadleaf crowns |
| `foliage_blossom{,_n}.webp` | ambientCG `LeafSet024` (lightened petal spray) | CC0 1.0 | Spring cherry & dogwood blooms |
| `foliage_conifer{,_n}.webp` | ambientCG `LeafSet019` (`https://ambientcg.com/view?id=LeafSet019`) | CC0 1.0 | Campus-wide evergreen spruce/pine needle whorls |

## Active Architectural Visualization Assets (`demo_archviz/`, `2.7 MB`)

Actively loaded by `GautamEntrance.tsx` (`shrub_03_opt.glb`), `SurroundingLandscape.tsx` (`demo_archviz/foliage/`), and demonstration-area mode (`isDemo` in `pbrAssets.ts`, `CampusGrounds.tsx`, `EnvironmentRig.tsx`, `CampusVegetation.tsx`, `architecturalMaterials.ts`):

| Local path | Source & Asset ID | License | Usage / Notes |
| :--- | :--- | :--- | :--- |
| `demo_archviz/hdri/daylight_archviz.hdr` | Poly Haven `kloofendal_48d_partly_cloudy_puresky` (`https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky`) | CC0 1.0 | Soft-knee normalized `512×256` RGBE daylight sky with meadow bounce |
| `demo_archviz/grass_005/` | ambientCG `Grass005` (`https://ambientcg.com/view?id=Grass005`) | CC0 1.0 | Demo-area primary lawn PBR set (`512×512` WebP) |
| `demo_archviz/grass_001/` | ambientCG `Grass001` (`https://ambientcg.com/view?id=Grass001`) | CC0 1.0 | Demo-area secondary lawn PBR set (`512×512` WebP) |
| `demo_archviz/concrete_034/` | ambientCG `Concrete034` (`https://ambientcg.com/view?id=Concrete034`) | CC0 1.0 | Demo-area sidewalk concrete PBR set |
| `demo_archviz/concrete_046/` | ambientCG `Concrete046` (`https://ambientcg.com/view?id=Concrete046`) | CC0 1.0 | Demo-area architectural stone/trim PBR set |
| `demo_archviz/bricks_051/` | ambientCG `Bricks051` (`https://ambientcg.com/view?id=Bricks051`) | CC0 1.0 | Demo-area red brick PBR set |
| `demo_archviz/paving_092/` | ambientCG `PavingStones092` (`https://ambientcg.com/view?id=PavingStones092`) | CC0 1.0 | Demo-area plaza paving PBR set |
| `demo_archviz/foliage/foliage_*{,_n}.webp` | ambientCG `LeafSet016`, `LeafSet010`, `LeafSet024`, `LeafSet019` | CC0 1.0 | **Redundant with `textures/foliage/`** (re-packed luminous variant loaded by `SurroundingLandscape.tsx` and demo mode) |
| `demo_archviz/models/shrub_03_opt.glb` | Poly Haven `shrub_03` (`https://polyhaven.com/a/shrub_03`) | CC0 1.0 | Active — entrance & campus border shrubs (optimized/decimated) |
| `demo_archviz/models/grass_medium_02_opt.glb` | Poly Haven `grass_medium_02` (`https://polyhaven.com/a/grass_medium_02`) | CC0 1.0 | Active in demo mode — foreground grass clumps |
| `demo_archviz/models/pine_opt.glb` | Poly Haven `pine_sapling_small` (`https://polyhaven.com/a/pine_sapling_small`) | CC0 1.0 | Active in demo mode — conifer saplings |

## Original Project-Generated Assets

- `models/*.glb` (`15` Meshopt GLBs, `3.1 MB`, **all 15 actively referenced**): Original EnergyIQ Blender Python procedural models (`tools/blender/`).
- `case-study/*.webp` (`8` screenshots, `1.3 MB`): Original EnergyIQ application screenshots for `/engineering` (*Inside EnergyIQ*).

## Unused / Redundant Asset Audit (No Files Deleted)

- `textures/leafy_grass/` — declared in `pbrAssets.ts` type union only; never fetched at runtime.
- `demo_archviz/foliage/` — dense/luminous duplicate of `textures/foliage/` built from the same ambientCG `LeafSet*` scans; used by `SurroundingLandscape.tsx` (`loadDemoFoliageBundle`). Consolidating into one atlas directory is a safe future size optimization.

## Poly Haven Model Evaluation (Why Raw `.glb` Trees Were Not Bundled)

Evaluated via `https://api.polyhaven.com/files/<id>` (`1k` glTF):
- `tree_small_02`: `100.97 MB` includes (exceeds web digital-twin asset budget; lacks dynamic Winter bare-branch separation).
- `pine_sapling_small`: `21.88 MB` includes raw (only the heavily optimized `pine_opt.glb` subset is used in `demo_archviz/`).
- `grass_medium_01`: `3.04 MB` includes (excessive payload for simple border tufts).
- `shrub_02`: `1.96 MB` includes (excessive payload for single shrub archetype).
