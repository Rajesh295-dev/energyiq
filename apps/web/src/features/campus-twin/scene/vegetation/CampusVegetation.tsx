import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Season } from '../../../../types/api';
import type { SeasonVisualPalette } from '../../environment/seasons';
import {
  isInDemoArchVizZone,
  loadCc0PbrBundle,
  loadDemoFoliageBundle,
  loadFoliageAtlasBundle,
  loadNormalizedGlbVariants,
  type Cc0PbrBundle,
  type FoliageAtlasBundle,
  type NormalizedGlbVariant,
} from '../../lib/pbrAssets';
import { resolveRenderDiagnosticSpec } from '../../lib/renderingConfig';
import type { RoadSampler } from './treeSpecs';
import {
  buildCampusShrubs,
  buildCampusTrees,
  buildFallLeafLitter,
  buildSpringFlowerbeds,
  resolveTreeFoliageState,
  type TreeInstance,
  type TreeSpecies,
} from './treeSpecs';
import {
  buildArchVizLeafClusterGeometry,
  buildConiferTrunkGeometry,
  buildCurvedGrassClumpGeometry,
  buildFlowerClusterGeometry,
  buildFloweringSkeletonGeometry,
  buildHeroConiferSnowWhorlGeometry,
  buildHeroConiferWhorlGeometry,
  buildHeroLeafClusterGeometry,
  buildHeroShrubGeometry,
  buildLeafPatchGeometry,
  buildLeafQuadGeometry,
  buildLodLeafClusterGeometry,
  buildMapleElmSkeletonGeometry,
  buildOakSkeletonGeometry,
} from './branchGeometry';
import {
  createBarkPbrMaps,
  createContactShadowTexture,
  createFoliageSprigTextures,
} from '../materials';

interface CampusVegetationProps {
  season: Season;
  dayOfYear: number;
  daylightFactor?: number;
  sunPosition?: [number, number, number];
  sunColor?: string;
  seasonPalette: SeasonVisualPalette;
  roadSampler: RoadSampler;
  reducedMotion: boolean;
  castFoliageShadow?: boolean;
}

interface ClusterAnchor {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
}

/**
 * Foliage tuft anchors aligned directly to the procedural branch tips of each tree archetype.
 * Ordered so taking a prefix subset (e.g. Fall `thinning`/`sparse`) exposes interior limbs naturally.
 */
const CLUSTER_ANCHORS: Record<Exclude<TreeSpecies, 'conifer'>, ReadonlyArray<ClusterAnchor>> = {
  oak: [
    { x: 1.55, y: 4.55, z: 0.72, sx: 1.48, sy: 1.05, sz: 1.38 },
    { x: -1.48, y: 4.72, z: -0.62, sx: 1.42, sy: 1.02, sz: 1.34 },
    { x: 0.12, y: 5.75, z: -0.25, sx: 1.44, sy: 1.02, sz: 1.38 },
    { x: -0.45, y: 4.6, z: 1.48, sx: 1.28, sy: 0.94, sz: 1.22 },
    { x: 0.85, y: 4.45, z: -1.52, sx: 1.32, sy: 0.96, sz: 1.26 },
    { x: -1.78, y: 4.18, z: 0.88, sx: 1.15, sy: 0.86, sz: 1.1 },
    { x: 1.25, y: 5.38, z: -0.82, sx: 1.18, sy: 0.88, sz: 1.15 },
  ],
  maple: [
    { x: 0.1, y: 6.25, z: 0.05, sx: 1.32, sy: 1.18, sz: 1.28 },
    { x: 1.15, y: 5.15, z: 0.88, sx: 1.24, sy: 1.02, sz: 1.18 },
    { x: -1.12, y: 5.22, z: -0.78, sx: 1.22, sy: 1.0, sz: 1.16 },
    { x: 0.96, y: 5.0, z: -1.04, sx: 1.16, sy: 0.96, sz: 1.14 },
    { x: -0.88, y: 4.88, z: 1.12, sx: 1.12, sy: 0.95, sz: 1.1 },
    { x: 0.02, y: 5.45, z: 1.15, sx: 1.05, sy: 0.92, sz: 1.02 },
  ],
  elm: [
    { x: -0.1, y: 6.95, z: 0.05, sx: 1.48, sy: 0.95, sz: 1.42 },
    { x: 1.52, y: 6.1, z: 0.72, sx: 1.26, sy: 0.86, sz: 1.22 },
    { x: -1.48, y: 6.15, z: -0.68, sx: 1.24, sy: 0.86, sz: 1.2 },
    { x: 0.65, y: 6.02, z: -1.48, sx: 1.18, sy: 0.82, sz: 1.15 },
    { x: -0.72, y: 5.95, z: 1.45, sx: 1.18, sy: 0.82, sz: 1.12 },
    { x: 1.28, y: 6.55, z: -0.58, sx: 1.08, sy: 0.78, sz: 1.04 },
  ],
  cherry: [
    { x: 1.28, y: 3.15, z: 0.68, sx: 1.24, sy: 0.72, sz: 1.18 },
    { x: -1.25, y: 3.22, z: -0.62, sx: 1.2, sy: 0.7, sz: 1.16 },
    { x: 0.08, y: 3.72, z: -0.12, sx: 1.26, sy: 0.72, sz: 1.2 },
    { x: -0.58, y: 2.98, z: 1.22, sx: 1.12, sy: 0.66, sz: 1.08 },
    { x: 0.72, y: 3.04, z: -1.24, sx: 1.1, sy: 0.66, sz: 1.06 },
  ],
  dogwood: [
    { x: 1.18, y: 3.05, z: 0.6, sx: 1.12, sy: 0.66, sz: 1.08 },
    { x: -1.16, y: 3.12, z: -0.55, sx: 1.08, sy: 0.64, sz: 1.05 },
    { x: 0.06, y: 3.58, z: -0.1, sx: 1.14, sy: 0.66, sz: 1.1 },
    { x: -0.5, y: 2.92, z: 1.1, sx: 1.0, sy: 0.6, sz: 0.98 },
    { x: 0.66, y: 2.96, z: -1.12, sx: 1.02, sy: 0.6, sz: 0.98 },
  ],
};

const DEMO_ARCHVIZ_EXTRA_ANCHORS: ReadonlyArray<ClusterAnchor> = [
  { x: 0.72, y: 5.55, z: 0.92, sx: 1.38, sy: 1.05, sz: 1.32 },
  { x: -0.78, y: 5.62, z: -0.88, sx: 1.36, sy: 1.05, sz: 1.30 },
  { x: 0.95, y: 4.90, z: -0.15, sx: 1.30, sy: 1.00, sz: 1.25 },
  { x: -0.92, y: 4.95, z: 0.22, sx: 1.30, sy: 1.00, sz: 1.25 },
  { x: 0.0, y: 6.18, z: 0.12, sx: 1.35, sy: 1.08, sz: 1.32 },
];

const DEMO_SPRING_DECIDUOUS_PALETTE = [
  '#5d923c',
  '#699d45',
  '#4f8233',
  '#73a54c',
  '#558a38',
];

const DEMO_SUMMER_DECIDUOUS_PALETTE = [
  '#40762b',
  '#4d8434',
  '#376725',
  '#588f3d',
  '#447b2f',
];

const DEMO_BLOSSOM_PINK_PALETTE = ['#e2abbd', '#d699ae', '#eed2dc', '#cd8aa2'];
const DEMO_BLOSSOM_WHITE_PALETTE = ['#f5f1ec', '#ede8e2', '#f7f4f0', '#efe8eb'];

const CONIFER_WHORLS: ReadonlyArray<{ y: number; rxz: number; ry: number; rotOffset: number }> = [
  { y: 1.85, rxz: 2.48, ry: 1.56, rotOffset: 0.0 },
  { y: 3.05, rxz: 2.12, ry: 1.48, rotOffset: 0.62 },
  { y: 4.20, rxz: 1.72, ry: 1.40, rotOffset: 1.24 },
  { y: 5.30, rxz: 1.32, ry: 1.30, rotOffset: 1.86 },
  { y: 6.32, rxz: 0.92, ry: 1.18, rotOffset: 2.48 },
  { y: 7.12, rxz: 0.56, ry: 0.96, rotOffset: 3.05 },
];

interface FallingLeafState {
  baseX: number;
  y: number;
  baseZ: number;
  fallSpeed: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  rotY: number;
  rotSpeed: number;
  scale: number;
  colorIdx: number;
}

function makeFallingLeaves(trees: ReadonlyArray<TreeInstance>): FallingLeafState[] {
  const sources = trees.filter((t) => t.category !== 'evergreen' && t.zone !== 'woodland');
  const out: FallingLeafState[] = [];
  let s = 5507;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  const count = 135;
  for (let i = 0; i < count; i += 1) {
    const src = sources[i % sources.length];
    out.push({
      baseX: src.x + (rand() - 0.5) * 6.5,
      y: 0.6 + rand() * 7.5,
      baseZ: src.z + (rand() - 0.5) * 6.5,
      fallSpeed: 0.72 + rand() * 0.65,
      swayAmp: 0.55 + rand() * 1.1,
      swayFreq: 0.9 + rand() * 1.1,
      phase: rand() * Math.PI * 2,
      rotY: rand() * Math.PI * 2,
      rotSpeed: (rand() - 0.5) * 2.6,
      scale: 0.42 + rand() * 0.28,
      colorIdx: Math.floor(rand() * 6),
    });
  }
  return out;
}

interface DemoGlbPlacement {
  x: number;
  y: number;
  z: number;
  rotY: number;
  sx: number;
  sy: number;
  sz: number;
  variantIdx: number;
  tintHex?: string;
}

function DemoVariantInstancedSet({
  variants,
  placements,
  colorBoost = [1, 1, 1],
  castShadow = true,
  receiveShadow = true,
}: {
  variants: NormalizedGlbVariant[];
  placements: DemoGlbPlacement[];
  colorBoost?: [number, number, number];
  castShadow?: boolean;
  receiveShadow?: boolean;
}) {
  const byVariant = useMemo(() => {
    if (variants.length === 0 || placements.length === 0) return [];
    const groups: DemoGlbPlacement[][] = variants.map(() => []);
    for (const p of placements) {
      groups[p.variantIdx % variants.length].push(p);
    }
    return groups;
  }, [variants, placements]);

  const clonedMats = useMemo(() => {
    return variants.map((v) =>
      v.parts.map((part) => {
        const src = Array.isArray(part.material) ? part.material[0] : part.material;
        const m = src.clone() as THREE.MeshStandardMaterial;
        const isWood = (m.name || '').toLowerCase().includes('bark');
        if (!isWood) {
          m.color.setRGB(colorBoost[0], colorBoost[1], colorBoost[2]);
          m.roughness = 0.84;
        } else {
          m.roughness = 0.92;
        }
        m.needsUpdate = true;
        return m;
      }),
    );
  }, [variants, colorBoost]);

  useEffect(() => {
    return () => {
      clonedMats.forEach((arr) => arr.forEach((m) => m.dispose()));
    };
  }, [clonedMats]);

  if (variants.length === 0 || placements.length === 0) return null;

  return (
    <>
      {variants.map((v, vIdx) => {
        const list = byVariant[vIdx];
        if (!list || list.length === 0) return null;
        return v.parts.map((part, pIdx) => (
          <VariantPartInstances
            key={`${v.name}-${pIdx}`}
            geometry={part.geometry}
            material={clonedMats[vIdx]?.[pIdx] ?? part.material}
            placements={list}
            castShadow={castShadow}
            receiveShadow={receiveShadow}
          />
        ));
      })}
    </>
  );
}

function VariantPartInstances({
  geometry,
  material,
  placements,
  castShadow,
  receiveShadow,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  placements: DemoGlbPlacement[];
  castShadow: boolean;
  receiveShadow: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    mesh.count = placements.length;
    placements.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(p.sx, p.sy, p.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (p.tintHex) {
        color.set(p.tintHex);
        mesh.setColorAt(i, color);
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [placements]);

  return (
    <instancedMesh
      ref={ref}
      args={[geometry, undefined, placements.length]}
      material={material}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
    />
  );
}

function placeTreeMatrix(
  target: THREE.Matrix4,
  tree: TreeInstance,
  dummy: THREE.Object3D,
) {
  dummy.position.set(tree.x, 0, tree.z);
  dummy.rotation.set(0, tree.rotY, 0);
  dummy.scale.set(
    tree.widthScale * tree.trunkThickness,
    tree.heightScale,
    tree.widthScale * tree.trunkThickness,
  );
  dummy.updateMatrix();
  target.copy(dummy.matrix);
}

/**
 * Complete 4-season instanced procedural campus vegetation:
 * - Permanent multi-level branching trunks (Oak, Maple, Elm, Cherry, Dogwood, Conifer)
 * - Seasonal tufted foliage clusters (0 count for deciduous/flowering in Winter!)
 * - Tiered feathery evergreens (always green; snow-dusted strictly when snowCap=true)
 * - Spring pathway/entrance flowers, seasonal shrubs, Fall leaf drifts + gentle falling leaves
 */
export function CampusVegetation({
  season,
  dayOfYear,
  daylightFactor = 1,
  sunPosition = [4.5, 75.4, 52.5],
  sunColor = '#ffd685',
  seasonPalette,
  roadSampler,
  reducedMotion,
  castFoliageShadow = true,
}: CampusVegetationProps) {
  const { gl, invalidate } = useThree();
  const diagSpec = useMemo(() => resolveRenderDiagnosticSpec(), []);

  const trees = useMemo(() => buildCampusTrees(), []);
  const flowerPoints = useMemo(() => buildSpringFlowerbeds(), []);
  const shrubPoints = useMemo(() => buildCampusShrubs(), []);
  const fallLitter = useMemo(() => buildFallLeafLitter(trees, roadSampler), [trees, roadSampler]);
  const fallingLeavesInit = useMemo(() => makeFallingLeaves(trees), [trees]);

  // Bucket permanent tree skeletons by archetype + LOD tier
  const buckets = useMemo(() => {
    const heroOak: TreeInstance[] = [];
    const heroMaple: TreeInstance[] = [];
    const heroElm: TreeInstance[] = [];
    const heroFlowering: TreeInstance[] = [];
    const woodDeciduous: TreeInstance[] = [];
    const conifers: TreeInstance[] = [];

    for (const t of trees) {
      if (t.category === 'evergreen') {
        conifers.push(t);
      } else if (t.zone === 'woodland') {
        woodDeciduous.push(t);
      } else if (t.species === 'oak') {
        heroOak.push(t);
      } else if (t.species === 'maple') {
        heroMaple.push(t);
      } else if (t.species === 'elm') {
        heroElm.push(t);
      } else {
        heroFlowering.push(t);
      }
    }
    return { heroOak, heroMaple, heroElm, heroFlowering, woodDeciduous, conifers };
  }, [trees]);

  // Shared procedural PBR bark & botanical leaf-sprig textures + ground contact discs
  const barkPbr = useMemo(() => createBarkPbrMaps(4), []);
  const foliageSprig = useMemo(() => createFoliageSprigTextures(), []);
  const rootShadowTex = useMemo(() => createContactShadowTexture(), []);
  const windUniformRef = useRef({ value: 0 });
  const daylightUniformRef = useRef({ value: daylightFactor });
  daylightUniformRef.current.value = daylightFactor;
  const sunDirUniformRef = useRef({ value: new THREE.Vector3(...sunPosition).normalize() });
  sunDirUniformRef.current.value.set(...sunPosition).normalize();
  const sunColUniformRef = useRef({ value: new THREE.Color(sunColor) });
  sunColUniformRef.current.value.set(sunColor);
  const [heroAssets, setHeroAssets] = useState<{
    bark: Cc0PbrBundle | null;
    oak: FoliageAtlasBundle | null;
    maple: FoliageAtlasBundle | null;
    broadleaf: FoliageAtlasBundle | null;
    blossom: FoliageAtlasBundle | null;
    conifer: FoliageAtlasBundle | null;
  }>({ bark: null, oak: null, maple: null, broadleaf: null, blossom: null, conifer: null });

  const [demoAssets, setDemoAssets] = useState<{
    oak: FoliageAtlasBundle | null;
    maple: FoliageAtlasBundle | null;
    broadleaf: FoliageAtlasBundle | null;
    blossom: FoliageAtlasBundle | null;
    conifer: FoliageAtlasBundle | null;
    shrubs: NormalizedGlbVariant[];
    grass: NormalizedGlbVariant[];
    pines: NormalizedGlbVariant[];
  }>({
    oak: null,
    maple: null,
    broadleaf: null,
    blossom: null,
    conifer: null,
    shrubs: [],
    grass: [],
    pines: [],
  });

  useEffect(() => {
    let cancelled = false;
    const isDemo = diagSpec.demoAreaUpgrades;
    Promise.allSettled([
      loadCc0PbrBundle('bark_brown_02', 1, 3, 4),
      loadFoliageAtlasBundle('oak', 4),
      loadFoliageAtlasBundle('maple', 4),
      loadFoliageAtlasBundle('broadleaf', 4),
      loadFoliageAtlasBundle('blossom', 4),
      loadFoliageAtlasBundle('conifer', 4),
      isDemo ? loadDemoFoliageBundle('oak', 4) : Promise.resolve(null),
      isDemo ? loadDemoFoliageBundle('maple', 4) : Promise.resolve(null),
      isDemo ? loadDemoFoliageBundle('broadleaf', 4) : Promise.resolve(null),
      isDemo ? loadDemoFoliageBundle('blossom', 4) : Promise.resolve(null),
      isDemo ? loadDemoFoliageBundle('conifer', 4) : Promise.resolve(null),
      isDemo ? loadNormalizedGlbVariants('/assets/demo_archviz/models/shrub_03_opt.glb', gl) : Promise.resolve([]),
      isDemo ? loadNormalizedGlbVariants('/assets/demo_archviz/models/grass_medium_02_opt.glb', gl) : Promise.resolve([]),
      isDemo ? loadNormalizedGlbVariants('/assets/demo_archviz/models/pine_opt.glb', gl) : Promise.resolve([]),
    ]).then(([bk, ok, mp, br, bl, cn, dok, dmp, dbr, dbl, dcn, dsh, dgr, dpi]) => {
      if (cancelled) return;
      setHeroAssets({
        bark: bk.status === 'fulfilled' ? bk.value : null,
        oak: ok.status === 'fulfilled' ? ok.value : null,
        maple: mp.status === 'fulfilled' ? mp.value : null,
        broadleaf: br.status === 'fulfilled' ? br.value : null,
        blossom: bl.status === 'fulfilled' ? bl.value : null,
        conifer: cn.status === 'fulfilled' ? cn.value : null,
      });
      if (isDemo) {
        setDemoAssets({
          oak: dok.status === 'fulfilled' ? dok.value : null,
          maple: dmp.status === 'fulfilled' ? dmp.value : null,
          broadleaf: dbr.status === 'fulfilled' ? dbr.value : null,
          blossom: dbl.status === 'fulfilled' ? dbl.value : null,
          conifer: dcn.status === 'fulfilled' ? dcn.value : null,
          shrubs: dsh.status === 'fulfilled' ? dsh.value : [],
          grass: dgr.status === 'fulfilled' ? dgr.value : [],
          pines: dpi.status === 'fulfilled' ? dpi.value : [],
        });
      }
      invalidate();
    });
    return () => {
      cancelled = true;
    };
  }, [invalidate, gl, diagSpec.demoAreaUpgrades]);

  useEffect(() => {
    return () => {
      barkPbr.dispose();
      foliageSprig.dispose();
      rootShadowTex.dispose();
    };
  }, [barkPbr, foliageSprig, rootShadowTex]);

  // Shared reusable procedural geometries (zero triangular cones or blobby shrub spheres campus-wide!)
  const geos = useMemo(() => {
    const rootDisc = new THREE.PlaneGeometry(1, 1);
    rootDisc.rotateX(-Math.PI / 2);
    return {
      heroOak: buildOakSkeletonGeometry(true),
      heroMaple: buildMapleElmSkeletonGeometry('maple', true),
      heroElm: buildMapleElmSkeletonGeometry('elm', true),
      heroFlowering: buildFloweringSkeletonGeometry(true),
      woodDeciduous: buildOakSkeletonGeometry(false),
      coniferTrunk: buildConiferTrunkGeometry(),
      heroConiferWhorl: buildHeroConiferWhorlGeometry(8, 0.36),
      lodConiferWhorl: buildHeroConiferWhorlGeometry(7, 0.42),
      coniferSnowWhorl: buildHeroConiferSnowWhorlGeometry(6),
      heroLeafCluster: buildHeroLeafClusterGeometry(),
      archVizLeafCluster: buildArchVizLeafClusterGeometry(),
      lodLeafCluster: buildLodLeafClusterGeometry(),
      heroShrub: buildHeroShrubGeometry(),
      flower: buildFlowerClusterGeometry(),
      leafPatch: buildLeafPatchGeometry(),
      leafQuad: buildLeafQuadGeometry(),
      curvedGrassClump: buildCurvedGrassClumpGeometry(),
      rootDisc,
    };
  }, []);

  const grassTuftPoints = useMemo(() => {
    const pts: Array<{ x: number; z: number; rotY: number; scale: number }> = [];
    let s = 6101;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    // 1. Central quad garden beds (8 rings)
    for (let i = 0; i < 8; i += 1) {
      const bedAng = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const bx = Math.cos(bedAng) * 14.2;
      const bz = 2.9 + Math.sin(bedAng) * 14.2;
      for (let k = 0; k < 28; k += 1) {
        const a = (k / 28) * Math.PI * 2 + (rand() - 0.5) * 0.28;
        const r = 1.42 + rand() * 0.45;
        pts.push({ x: bx + Math.cos(a) * r, z: bz + Math.sin(a) * r, rotY: rand() * Math.PI * 2, scale: 0.78 + rand() * 0.62 });
      }
    }
    // 2. Entrance gate piers, boulevard verges & visible foreground lawn drifts
    for (const px of [-9.8, 9.8]) {
      for (let j = 0; j < 44; j += 1) {
        const a = (j / 44) * Math.PI * 2 + (rand() - 0.5) * 0.2;
        pts.push({ x: px + Math.cos(a) * (1.2 + rand() * 2.8), z: 53.2 + Math.sin(a) * (0.9 + rand() * 2.2), rotY: rand() * Math.PI * 2, scale: 0.78 + rand() * 0.58 });
      }
    }
    for (const side of [-1, 1]) {
      for (let z = 41.5; z <= 59.5; z += 0.48) {
        pts.push({ x: side * (6.2 + rand() * 1.4), z: z + (rand() - 0.5) * 0.4, rotY: rand() * Math.PI * 2, scale: 0.72 + rand() * 0.56 });
        if (rand() > 0.35) {
          pts.push({ x: side * (7.8 + rand() * 8.5), z: z + (rand() - 0.5) * 0.9, rotY: rand() * Math.PI * 2, scale: 0.66 + rand() * 0.52 });
        }
      }
    }
    // 3. Founders Administration Hall, Library & Science lawn foundation borders
    for (let x = -11.6; x <= 11.6; x += 0.62) {
      if (Math.abs(x) < 3.4) continue;
      pts.push({ x: x + (rand() - 0.5) * 0.35, z: 29.8 + rand() * 1.1, rotY: rand() * Math.PI * 2, scale: 0.74 + rand() * 0.52 });
      pts.push({ x: x + (rand() - 0.5) * 0.35, z: 17.5 - rand() * 1.0, rotY: rand() * Math.PI * 2, scale: 0.72 + rand() * 0.48 });
    }
    for (let i = 0; i < 65; i += 1) {
      const x = -10.5 + rand() * 21.0;
      if (Math.abs(x) < 3.0) continue;
      pts.push({ x, z: -12.6 + rand() * 1.8, rotY: rand() * Math.PI * 2, scale: 0.7 + rand() * 0.45 });
    }
    // 4. Shrub-bed skirts across campus buildings
    for (const sp of shrubPoints) {
      if (rand() > 0.35) continue;
      for (let k = 0; k < 4; k += 1) {
        const a = rand() * Math.PI * 2;
        const r = 0.55 + rand() * 0.55;
        pts.push({ x: sp.x + Math.cos(a) * r, z: sp.z + Math.sin(a) * r, rotY: rand() * Math.PI * 2, scale: 0.65 + rand() * 0.48 });
      }
    }
    // 5. Natural soft grass drift clumps scattered organically across central quad turf & outer foreground lawns
    for (let i = 0; i < 520; i += 1) {
      const a = rand() * Math.PI * 2;
      const r = 6.2 + Math.sqrt(rand()) * 10.2;
      const gx = Math.cos(a) * r;
      const gz = 2.9 + Math.sin(a) * r;
      if (Math.abs(gx) < 2.2 || Math.abs(gz - 2.9) < 1.55) continue;
      if (r > 9.4 && r < 12.4) continue;
      pts.push({ x: gx, z: gz, rotY: rand() * Math.PI * 2, scale: 0.64 + rand() * 0.46 });
    }
    // 6. Soft lawn clumps along north research lab foreground & approach edge
    for (let i = 0; i < 220; i += 1) {
      const gx = -56 + rand() * 112;
      const gz = -56 + rand() * 20;
      if (Math.abs(gx - 4.5) < 13 && gz > -51 && gz < -34) continue;
      if (gx > -32 && gx < -12 && gz > -48 && gz < -34) continue;
      if (gx > 20 && gx < 40 && gz > -44 && gz < -30) continue;
      pts.push({ x: gx, z: gz, rotY: rand() * Math.PI * 2, scale: 0.72 + rand() * 0.56 });
    }
    return pts;
  }, [shrubPoints]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  const maxFoliageClusters = useMemo(
    () =>
      trees.reduce(
        (acc, t) =>
          acc +
          (t.category === 'evergreen'
            ? 0
            : CLUSTER_ANCHORS[t.species as Exclude<TreeSpecies, 'conifer'>].length +
              (diagSpec.demoAreaUpgrades && t.zone !== 'woodland' ? DEMO_ARCHVIZ_EXTRA_ANCHORS.length : 0)),
        0,
      ),
    [trees, diagSpec.demoAreaUpgrades],
  );
  const maxConiferWhorls = buckets.conifers.length * CONIFER_WHORLS.length;

  // Skeleton refs
  const oakRef = useRef<THREE.InstancedMesh>(null);
  const mapleRef = useRef<THREE.InstancedMesh>(null);
  const elmRef = useRef<THREE.InstancedMesh>(null);
  const flowerTreeRef = useRef<THREE.InstancedMesh>(null);
  const woodDecRef = useRef<THREE.InstancedMesh>(null);
  const coniferTrunkRef = useRef<THREE.InstancedMesh>(null);

  // Foliage & ground refs (100% photographic botanical cards campus-wide with inner/woodland LOD + Demo ArchViz layer)
  const heroOakLeafRef = useRef<THREE.InstancedMesh>(null);
  const heroMapleLeafRef = useRef<THREE.InstancedMesh>(null);
  const heroBroadleafRef = useRef<THREE.InstancedMesh>(null);
  const heroBlossomLeafRef = useRef<THREE.InstancedMesh>(null);
  const demoOakLeafRef = useRef<THREE.InstancedMesh>(null);
  const demoMapleLeafRef = useRef<THREE.InstancedMesh>(null);
  const demoBroadleafRef = useRef<THREE.InstancedMesh>(null);
  const demoBlossomLeafRef = useRef<THREE.InstancedMesh>(null);
  const woodOakLeafRef = useRef<THREE.InstancedMesh>(null);
  const woodMapleLeafRef = useRef<THREE.InstancedMesh>(null);
  const woodBroadleafRef = useRef<THREE.InstancedMesh>(null);
  const heroConiferWhorlRef = useRef<THREE.InstancedMesh>(null);
  const lodConiferWhorlRef = useRef<THREE.InstancedMesh>(null);
  const coniferSnowRef = useRef<THREE.InstancedMesh>(null);
  const heroShrubRef = useRef<THREE.InstancedMesh>(null);
  const springFlowerRef = useRef<THREE.InstancedMesh>(null);
  const fallPatchRef = useRef<THREE.InstancedMesh>(null);
  const fallLeafRef = useRef<THREE.InstancedMesh>(null);
  const fallingLeafRef = useRef<THREE.InstancedMesh>(null);
  const rootShadowRef = useRef<THREE.InstancedMesh>(null);
  const grassTuftRef = useRef<THREE.InstancedMesh>(null);

  // Split conifers strictly by distance tier (hero 8-card vs woodland 6-card) — ZERO cones anywhere!
  const isHeroConifer = (tr: TreeInstance) => tr.zone !== 'woodland';
  const heroConiferCount = useMemo(() => buckets.conifers.filter(isHeroConifer).length, [buckets.conifers]);
  const maxHeroConiferWhorls = heroConiferCount * CONIFER_WHORLS.length;
  const maxLodConiferWhorls = (buckets.conifers.length - heroConiferCount) * CONIFER_WHORLS.length;

  // 1. Place permanent wood skeletons + tree ground contact shadows
  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const mat = new THREE.Matrix4();
    const color = new THREE.Color();

    const applySkeleton = (mesh: THREE.InstancedMesh | null, list: TreeInstance[], usesCc0BarkAlbedo = false) => {
      if (!mesh) return;
      mesh.count = list.length;
      const baseBark = usesCc0BarkAlbedo ? '#dfd4c6' : seasonPalette.barkColor;
      list.forEach((tr, i) => {
        placeTreeMatrix(mat, tr, dummy);
        mesh.setMatrixAt(i, mat);
        color.set(baseBark).offsetHSL(0, 0, tr.lightJitter * 0.45);
        mesh.setColorAt(i, color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };

    const hasHeroBark = Boolean(heroAssets.bark);
    const replaceDemoPines = diagSpec.demoAreaUpgrades && demoAssets.pines.length > 0 && !seasonPalette.snowCap;
    const activeConifers = replaceDemoPines
      ? buckets.conifers.filter((tr) => tr.zone === 'woodland')
      : buckets.conifers;
    applySkeleton(oakRef.current, buckets.heroOak, hasHeroBark);
    applySkeleton(mapleRef.current, buckets.heroMaple, hasHeroBark);
    applySkeleton(elmRef.current, buckets.heroElm, hasHeroBark);
    applySkeleton(flowerTreeRef.current, buckets.heroFlowering, hasHeroBark);
    applySkeleton(woodDecRef.current, buckets.woodDeciduous, hasHeroBark);
    applySkeleton(coniferTrunkRef.current, activeConifers, hasHeroBark);

    const shadowMesh = rootShadowRef.current;
    if (shadowMesh) {
      shadowMesh.count = trees.length;
      trees.forEach((tr, i) => {
        const radius = (tr.category === 'evergreen' ? 4.8 : 5.8) * tr.widthScale;
        dummy.position.set(tr.x, 0.018, tr.z);
        dummy.rotation.set(0, tr.rotY, 0);
        dummy.scale.set(radius, 1, radius);
        dummy.updateMatrix();
        shadowMesh.setMatrixAt(i, dummy.matrix);
      });
      shadowMesh.instanceMatrix.needsUpdate = true;
    }
  }, [buckets, trees, seasonPalette.barkColor, seasonPalette.snowCap, heroAssets.bark, diagSpec.demoAreaUpgrades, demoAssets.pines.length]);

  // 2. Place evergreen conifer frond-card whorls campus-wide (distinct narrow spruce vs broad pine silhouettes!)
  useLayoutEffect(() => {
    const hwMesh = heroConiferWhorlRef.current;
    const lwMesh = lodConiferWhorlRef.current;
    const sMesh = coniferSnowRef.current;
    if (!hwMesh || !lwMesh || !sMesh) return;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let heroIdx = 0;
    let lodIdx = 0;
    let snowIdx = 0;

    const replaceDemoPines = diagSpec.demoAreaUpgrades && demoAssets.pines.length > 0 && !seasonPalette.snowCap;
    for (const tr of buckets.conifers) {
      if (replaceDemoPines && tr.zone !== 'woodland') continue;
      const hero = isHeroConifer(tr);
      // Varied natural species silhouettes: ~50% slender spruce, ~50% broader cedar/pine
      const isBroadPine = tr.fallStageSeed > 0.50;
      const pineSpread = isBroadPine ? 1.18 : 0.88;
      const leanX = (tr.springStageSeed - 0.5) * 0.06;
      const leanZ = (tr.fallStageSeed - 0.5) * 0.06;

      CONIFER_WHORLS.forEach((w, tier) => {
        const heightVar = isBroadPine ? 0.96 : 1.04;
        const y = w.y * tr.heightScale * heightVar;
        const tierTaper = isBroadPine && tier === 0 ? 0.92 : isBroadPine && tier >= 3 ? 1.16 : 1.0;
        const rxz = w.rxz * tr.widthScale * pineSpread * tierTaper * 1.14;
        const ry = w.ry * tr.heightScale * (isBroadPine ? 0.92 : 1.06);
        dummy.position.set(tr.x + leanX * y, y, tr.z + leanZ * y);
        dummy.rotation.set(leanX * 0.8, tr.rotY + w.rotOffset + tier * 0.42, leanZ * 0.8);
        dummy.scale.set(rxz, ry, rxz);
        dummy.updateMatrix();

        const baseHex = tier >= 4 ? seasonPalette.evergreenHighlight : seasonPalette.evergreenColor;
        const speciesHue = isBroadPine ? 0.018 : -0.014;
        const tierAO = (tier === 0 ? -0.03 : tier * 0.018);
        color.set(baseHex).offsetHSL(tr.hueJitter * 0.9 + speciesHue, -0.04, tr.lightJitter * 0.45 + tierAO);

        if (hero) {
          hwMesh.setMatrixAt(heroIdx, dummy.matrix);
          hwMesh.setColorAt(heroIdx, color);
          heroIdx += 1;
        } else {
          lwMesh.setMatrixAt(lodIdx, dummy.matrix);
          lwMesh.setColorAt(lodIdx, color);
          lodIdx += 1;
        }

        if (seasonPalette.snowCap) {
          dummy.position.set(tr.x + leanX * y, y + 0.06, tr.z + leanZ * y);
          dummy.scale.set(rxz * 0.94, ry * 0.90, rxz * 0.94);
          dummy.updateMatrix();
          sMesh.setMatrixAt(snowIdx, dummy.matrix);
          snowIdx += 1;
        }
      });
    }

    hwMesh.count = heroIdx;
    hwMesh.instanceMatrix.needsUpdate = true;
    if (hwMesh.instanceColor) hwMesh.instanceColor.needsUpdate = true;

    lwMesh.count = lodIdx;
    lwMesh.instanceMatrix.needsUpdate = true;
    if (lwMesh.instanceColor) lwMesh.instanceColor.needsUpdate = true;

    sMesh.count = seasonPalette.snowCap ? snowIdx : 0;
    sMesh.instanceMatrix.needsUpdate = true;
  }, [buckets.conifers, seasonPalette, diagSpec.demoAreaUpgrades, demoAssets.pines.length]);

  // 3. Place seasonal deciduous & flowering photographic foliage crowns campus-wide (strictly 0 in Winter!)
  useLayoutEffect(() => {
    const hOak = heroOakLeafRef.current;
    const hMap = heroMapleLeafRef.current;
    const hBrd = heroBroadleafRef.current;
    const hBls = heroBlossomLeafRef.current;
    const dOak = demoOakLeafRef.current;
    const dMap = demoMapleLeafRef.current;
    const dBrd = demoBroadleafRef.current;
    const dBls = demoBlossomLeafRef.current;
    const wOak = woodOakLeafRef.current;
    const wMap = woodMapleLeafRef.current;
    const wBrd = woodBroadleafRef.current;
    if (!hOak || !hMap || !hBrd || !hBls || !dOak || !dMap || !dBrd || !dBls || !wOak || !wMap || !wBrd) return;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const localVec = new THREE.Vector3();
    let hOakC = 0;
    let hMapC = 0;
    let hBrdC = 0;
    let hBlsC = 0;
    let dOakC = 0;
    let dMapC = 0;
    let dBrdC = 0;
    let dBlsC = 0;
    let wOakC = 0;
    let wMapC = 0;
    let wBrdC = 0;

    if (season !== 'WINTER') {
      const decPal = seasonPalette.deciduousPalette;
      const pinkPal = seasonPalette.blossomPinkPalette ?? decPal;
      const whitePal = seasonPalette.blossomWhitePalette ?? decPal;
      const remGreen = seasonPalette.fallRemainingGreens;

      for (const tr of trees) {
        if (tr.category === 'evergreen') continue;
        const st = resolveTreeFoliageState(tr, season, dayOfYear);
        if (!st.visible || st.clusterFraction <= 0) continue;

        const isDemo = diagSpec.demoAreaUpgrades && tr.zone !== 'woodland';
        const isWoodland = tr.zone === 'woodland';
        const baseAnchors = CLUSTER_ANCHORS[tr.species as Exclude<TreeSpecies, 'conifer'>];
        const anchors = isDemo ? [...baseAnchors, ...DEMO_ARCHVIZ_EXTRA_ANCHORS] : baseAnchors;
        const limit = isWoodland
          ? Math.max(1, Math.round(Math.min(6, anchors.length) * st.clusterFraction))
          : Math.max(1, Math.round(anchors.length * st.clusterFraction));

        const activeScale = isWoodland ? st.clusterScale * 1.24 : isDemo ? st.clusterScale * 1.12 : st.clusterScale;
        const cosR = Math.cos(tr.rotY);
        const sinR = Math.sin(tr.rotY);

        for (let aIdx = 0; aIdx < limit; aIdx += 1) {
          const a = anchors[aIdx];
          const yScale = isDemo && tr.category === 'flowering' && aIdx >= baseAnchors.length ? a.y * 0.64 : a.y;
          const wx = tr.x + (a.x * cosR + a.z * sinR) * tr.widthScale * tr.trunkThickness;
          const wz = tr.z + (-a.x * sinR + a.z * cosR) * tr.widthScale * tr.trunkThickness;
          const wy = yScale * tr.heightScale;

          localVec.set(wx, wy, wz);
          dummy.position.copy(localVec);
          dummy.rotation.set(
            ((tr.id + aIdx) % 3 - 1) * 0.12,
            tr.rotY + aIdx * 1.18,
            ((tr.id * 2 + aIdx) % 3 - 1) * 0.10,
          );
          dummy.scale.set(
            a.sx * tr.widthScale * activeScale * 1.06,
            a.sy * tr.heightScale * activeScale * 1.04,
            a.sz * tr.widthScale * activeScale * 1.06,
          );
          dummy.updateMatrix();

          let hex: string;
          if (st.isBlossom) {
            const pal = isDemo
              ? (tr.species === 'dogwood' ? DEMO_BLOSSOM_WHITE_PALETTE : DEMO_BLOSSOM_PINK_PALETTE)
              : (tr.species === 'dogwood' ? whitePal : pinkPal);
            hex = pal[(tr.id + aIdx) % pal.length];
          } else if (season === 'FALL') {
            if (st.fallStage === 'green_gold') {
              hex = aIdx % 3 === 0 ? decPal[3] : remGreen[(tr.id + aIdx) % remGreen.length];
            } else if (st.fallStage === 'peak_color') {
              if (tr.species === 'maple') hex = decPal[(tr.id + aIdx) % 3];
              else if (tr.species === 'elm') hex = decPal[2 + ((tr.id + aIdx) % 2)];
              else hex = decPal[1 + ((tr.id + aIdx) % 5)];
            } else {
              const lateIdx = [1, 2, 4, 5][(tr.id + aIdx) % 4];
              hex = decPal[lateIdx];
            }
          } else if (isDemo) {
            const demoPal = season === 'SUMMER' ? DEMO_SUMMER_DECIDUOUS_PALETTE : DEMO_SPRING_DECIDUOUS_PALETTE;
            hex = demoPal[(tr.id + aIdx) % demoPal.length];
          } else {
            hex = decPal[(tr.id + aIdx) % decPal.length];
          }

          color.set(hex).offsetHSL(tr.hueJitter * (isWoodland ? 1.55 : 1.15), isWoodland ? -0.04 : -0.02, tr.lightJitter * 0.45 + (aIdx === 2 ? 0.035 : -0.005));

          if (isDemo) {
            if (st.isBlossom) {
              dBls.setMatrixAt(dBlsC, dummy.matrix);
              dBls.setColorAt(dBlsC, color);
              dBlsC += 1;
            } else if (tr.species === 'maple') {
              dMap.setMatrixAt(dMapC, dummy.matrix);
              dMap.setColorAt(dMapC, color);
              dMapC += 1;
            } else if (tr.species === 'elm') {
              dBrd.setMatrixAt(dBrdC, dummy.matrix);
              dBrd.setColorAt(dBrdC, color);
              dBrdC += 1;
            } else {
              dOak.setMatrixAt(dOakC, dummy.matrix);
              dOak.setColorAt(dOakC, color);
              dOakC += 1;
            }
          } else if (st.isBlossom) {
            hBls.setMatrixAt(hBlsC, dummy.matrix);
            hBls.setColorAt(hBlsC, color);
            hBlsC += 1;
          } else if (isWoodland) {
            if (tr.species === 'maple') {
              wMap.setMatrixAt(wMapC, dummy.matrix);
              wMap.setColorAt(wMapC, color);
              wMapC += 1;
            } else if (tr.species === 'elm') {
              wBrd.setMatrixAt(wBrdC, dummy.matrix);
              wBrd.setColorAt(wBrdC, color);
              wBrdC += 1;
            } else {
              wOak.setMatrixAt(wOakC, dummy.matrix);
              wOak.setColorAt(wOakC, color);
              wOakC += 1;
            }
          } else if (tr.species === 'maple') {
            hMap.setMatrixAt(hMapC, dummy.matrix);
            hMap.setColorAt(hMapC, color);
            hMapC += 1;
          } else if (tr.species === 'elm') {
            hBrd.setMatrixAt(hBrdC, dummy.matrix);
            hBrd.setColorAt(hBrdC, color);
            hBrdC += 1;
          } else {
            hOak.setMatrixAt(hOakC, dummy.matrix);
            hOak.setColorAt(hOakC, color);
            hOakC += 1;
          }
        }
      }
    }

    for (const [m, c] of [
      [hOak, hOakC],
      [hMap, hMapC],
      [hBrd, hBrdC],
      [hBls, hBlsC],
      [dOak, dOakC],
      [dMap, dMapC],
      [dBrd, dBrdC],
      [dBls, dBlsC],
      [wOak, wOakC],
      [wMap, wMapC],
      [wBrd, wBrdC],
    ] as Array<[THREE.InstancedMesh, number]>) {
      m.count = c;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }, [trees, season, dayOfYear, seasonPalette, diagSpec.demoAreaUpgrades]);

  // 4. Permanent botanical alpha-cutout foundation shrubs campus-wide & Spring flowers
  useLayoutEffect(() => {
    const hShMesh = heroShrubRef.current;
    const replaceDemoShrubs = diagSpec.demoAreaUpgrades && demoAssets.shrubs.length > 0 && !seasonPalette.snowCap;
    if (hShMesh) {
      const dummy = new THREE.Object3D();
      const color = new THREE.Color();
      let sCount = 0;
      shrubPoints.forEach((p) => {
        if (replaceDemoShrubs) return;
        dummy.position.set(p.x, p.scaleY * 0.50, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.set(p.scaleX * 1.18, p.scaleY * 1.14, p.scaleZ * 1.18);
        dummy.updateMatrix();
        color.set(seasonPalette.shrubColors[p.toneIdx % seasonPalette.shrubColors.length]);
        hShMesh.setMatrixAt(sCount, dummy.matrix);
        hShMesh.setColorAt(sCount, color);
        sCount += 1;
      });
      hShMesh.count = sCount;
      hShMesh.instanceMatrix.needsUpdate = true;
      if (hShMesh.instanceColor) hShMesh.instanceColor.needsUpdate = true;
    }

    const flMesh = springFlowerRef.current;
    if (flMesh) {
      const colors = seasonPalette.flowerColors;
      if (season === 'SPRING' && colors) {
        const dummy = new THREE.Object3D();
        const color = new THREE.Color();
        let fCount = 0;
        flowerPoints.forEach((p) => {
          const isDemoPt = diagSpec.demoAreaUpgrades && isInDemoArchVizZone(p.x, p.z);
          if (isDemoPt && p.z > 52.0) return; // keep gate approach apron stone pavers completely clean
          const sc = isDemoPt ? p.scale * 0.46 : p.scale * 0.58;
          dummy.position.set(p.x, isDemoPt ? 0.048 : 0.042, p.z);
          dummy.rotation.set(0, p.rotY, 0);
          dummy.scale.set(sc, sc, sc);
          dummy.updateMatrix();
          flMesh.setMatrixAt(fCount, dummy.matrix);
          color.set(colors[p.colorIdx % colors.length]);
          flMesh.setColorAt(fCount, color);
          fCount += 1;
        });
        flMesh.count = fCount;
        flMesh.instanceMatrix.needsUpdate = true;
        if (flMesh.instanceColor) flMesh.instanceColor.needsUpdate = true;
      } else {
        flMesh.count = 0;
      }
    }
    const gtMesh = grassTuftRef.current;
    if (gtMesh) {
      if (seasonPalette.snowCap) {
        gtMesh.count = 0;
      } else {
        const dummy = new THREE.Object3D();
        const color = new THREE.Color();
        gtMesh.count = grassTuftPoints.length;
        grassTuftPoints.forEach((pt, i) => {
          dummy.position.set(pt.x, 0.02, pt.z);
          dummy.rotation.set(0, pt.rotY, 0);
          dummy.scale.set(pt.scale, pt.scale, pt.scale);
          dummy.updateMatrix();
          gtMesh.setMatrixAt(i, dummy.matrix);
          const grassHex =
            season === 'SUMMER'
              ? '#50783b'
              : season === 'SPRING'
                ? '#608644'
                : seasonPalette.lawnPatchA;
          color.set(grassHex).offsetHSL((i % 5) * 0.008 - 0.015, -0.05, (i % 3) * 0.025 - 0.025);
          gtMesh.setColorAt(i, color);
        });
        gtMesh.instanceMatrix.needsUpdate = true;
        if (gtMesh.instanceColor) gtMesh.instanceColor.needsUpdate = true;
      }
    }
  }, [season, seasonPalette, shrubPoints, flowerPoints, grassTuftPoints, diagSpec.demoAreaUpgrades, demoAssets.shrubs.length]);

  // 5. Fall ground leaf-drift patches & scattered individual fallen leaves
  useLayoutEffect(() => {
    const pMesh = fallPatchRef.current;
    const lMesh = fallLeafRef.current;
    const flColors = seasonPalette.fallenLeafColors;
    if (!pMesh || !lMesh) return;

    if (season === 'FALL' && flColors) {
      const dummy = new THREE.Object3D();
      const color = new THREE.Color();

      pMesh.count = fallLitter.patches.length;
      fallLitter.patches.forEach((p, i) => {
        dummy.position.set(p.x, 0.042 + (i % 4) * 0.004, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.set(p.scaleX, 1, p.scaleZ);
        dummy.updateMatrix();
        pMesh.setMatrixAt(i, dummy.matrix);
        color.set(flColors[p.colorIdx % flColors.length]).offsetHSL(0, -0.05, -0.04);
        pMesh.setColorAt(i, color);
      });
      pMesh.instanceMatrix.needsUpdate = true;
      if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;

      lMesh.count = fallLitter.leaves.length;
      fallLitter.leaves.forEach((lf, i) => {
        dummy.position.set(lf.x, lf.y, lf.z);
        dummy.rotation.set(lf.rotX, lf.rotY, lf.rotZ);
        dummy.scale.set(lf.scale, lf.scale, lf.scale);
        dummy.updateMatrix();
        lMesh.setMatrixAt(i, dummy.matrix);
        color.set(flColors[lf.colorIdx % flColors.length]);
        lMesh.setColorAt(i, color);
      });
      lMesh.instanceMatrix.needsUpdate = true;
      if (lMesh.instanceColor) lMesh.instanceColor.needsUpdate = true;
    } else {
      pMesh.count = 0;
      lMesh.count = 0;
    }
  }, [season, seasonPalette.fallenLeafColors, fallLitter]);

  // 6. Gently falling autumn leaves (frozen cleanly on prefers-reduced-motion)
  const fallingStateRef = useRef<FallingLeafState[]>([]);
  const accumRef = useRef(0);
  const dummyObjRef = useRef(new THREE.Object3D());

  useLayoutEffect(() => {
    const flMesh = fallingLeafRef.current;
    const flColors = seasonPalette.fallenLeafColors;
    if (!flMesh) return;

    fallingStateRef.current = fallingLeavesInit.map((l) => ({ ...l }));

    if (season === 'FALL' && flColors) {
      const dummy = dummyObjRef.current;
      const color = new THREE.Color();
      flMesh.count = fallingStateRef.current.length;
      fallingStateRef.current.forEach((lf, i) => {
        dummy.position.set(lf.baseX, lf.y, lf.baseZ);
        dummy.rotation.set(0.35, lf.rotY, 0.25);
        dummy.scale.set(lf.scale, lf.scale, lf.scale);
        dummy.updateMatrix();
        flMesh.setMatrixAt(i, dummy.matrix);
        color.set(flColors[lf.colorIdx % flColors.length]);
        flMesh.setColorAt(i, color);
      });
      flMesh.instanceMatrix.needsUpdate = true;
      if (flMesh.instanceColor) flMesh.instanceColor.needsUpdate = true;
    } else {
      flMesh.count = 0;
    }
  }, [season, seasonPalette.fallenLeafColors, fallingLeavesInit]);

  useFrame((state, delta) => {
    if (!reducedMotion) {
      windUniformRef.current.value = state.clock.elapsedTime;
    }
    if (season !== 'FALL' || reducedMotion || !fallingLeafRef.current) return;
    accumRef.current += delta;
    if (accumRef.current < 0.045) return;
    const dt = Math.min(accumRef.current, 0.09);
    accumRef.current = 0;

    const flMesh = fallingLeafRef.current;
    const dummy = dummyObjRef.current;
    const list = fallingStateRef.current;
    for (let i = 0; i < list.length; i += 1) {
      const lf = list[i];
      lf.y -= lf.fallSpeed * dt;
      lf.phase += lf.swayFreq * dt;
      lf.rotY += lf.rotSpeed * dt;
      if (lf.y < 0.12) {
        lf.y = 7.4 + (i % 5) * 0.35;
      }
      const x = lf.baseX + Math.sin(lf.phase) * lf.swayAmp;
      const z = lf.baseZ + Math.cos(lf.phase * 0.72) * lf.swayAmp * 0.65;
      dummy.position.set(x, lf.y, z);
      dummy.rotation.set(0.45 * Math.sin(lf.phase), lf.rotY, 0.38 * Math.cos(lf.phase));
      dummy.scale.set(lf.scale, lf.scale, lf.scale);
      dummy.updateMatrix();
      flMesh.setMatrixAt(i, dummy.matrix);
    }
    flMesh.instanceMatrix.needsUpdate = true;
    invalidate();
  });

  const attachFoliageShaders = (mat: THREE.MeshStandardMaterial, amp = 0.065, baseLift = 0.65, scatterLift = 0.0) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windUniformRef.current;
      shader.uniforms.uDaylight = daylightUniformRef.current;
      shader.uniforms.uSunDir = sunDirUniformRef.current;
      shader.uniforms.uSunTint = sunColUniformRef.current;
      shader.vertexShader =
        'uniform float uWindTime;\nvarying vec3 vFolWorldNormal;\n' +
        shader.vertexShader
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
             #ifdef USE_INSTANCING
               float swayPhase = instanceMatrix[3][0] * 0.27 + instanceMatrix[3][2] * 0.21;
               float tipWeight = max(0.0, (position.y + ${baseLift.toFixed(2)}) * 0.35);
               transformed.x += sin(uWindTime * 1.45 + swayPhase) * ${amp.toFixed(3)} * tipWeight;
               transformed.z += cos(uWindTime * 1.15 + swayPhase * 1.3) * ${(amp * 0.72).toFixed(3)} * tipWeight;
             #endif`,
          )
          .replace(
            '#include <worldpos_vertex>',
            `#include <worldpos_vertex>
             #ifdef USE_INSTANCING
               vFolWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
             #else
               vFolWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
             #endif`,
          );
      if (scatterLift > 0) {
        // Warm golden sunlit foliage translucency facing sun vs cool azure shade bounce on opposite side
        shader.fragmentShader =
          'uniform float uDaylight;\nuniform vec3 uSunDir;\nuniform vec3 uSunTint;\nvarying vec3 vFolWorldNormal;\n' +
          shader.fragmentShader.replace(
            '#include <lights_fragment_end>',
            `#include <lights_fragment_end>
             float sunFacing = clamp(dot(normalize(vFolWorldNormal), normalize(uSunDir)) * 0.5 + 0.5, 0.0, 1.0);
             float sunlitPeak = pow(sunFacing, 1.8);
             vec3 coolShadeBounce = diffuseColor.rgb * vec3(0.80, 0.98, 1.24) * (${(scatterLift * 0.85).toFixed(3)} * uDaylight);
             vec3 warmSunTransmission = diffuseColor.rgb * uSunTint * (${(scatterLift * 1.15).toFixed(3)} * sunlitPeak * uDaylight);
             reflectedLight.indirectDiffuse += coolShadeBounce + warmSunTransmission;`,
          );
      }
    };
  };

  const buildHeroMat = (bundle: FoliageAtlasBundle | null, alphaCut: number, amp: number, scatterLift = 0.14, normalStr = 1.0) => {
    const activeScatter = diagSpec.stripShaderTints ? 0.0 : scatterLift;
    const m = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: bundle?.map ?? foliageSprig.map,
      normalMap: bundle?.normalMap ?? foliageSprig.normalMap,
      normalScale: new THREE.Vector2(normalStr, normalStr),
      alphaTest: alphaCut,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.80,
      metalness: 0.02,
    });
    m.customProgramCacheKey = () => `hero-foliage-${bundle?.id ?? 'fallback'}-vc5-${activeScatter.toFixed(3)}`;
    attachFoliageShaders(m, amp, 0.55, activeScatter);
    return m;
  };

  const heroOakMat = useMemo(() => buildHeroMat(demoAssets.oak ?? heroAssets.oak, 0.42, 0.070, 0.19),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [demoAssets.oak, heroAssets.oak, foliageSprig]);
  const heroMapleMat = useMemo(() => buildHeroMat(demoAssets.maple ?? heroAssets.maple, 0.42, 0.070, 0.19),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [demoAssets.maple, heroAssets.maple, foliageSprig]);
  const heroBroadleafMat = useMemo(() => buildHeroMat(demoAssets.broadleaf ?? heroAssets.broadleaf, 0.42, 0.068, 0.19),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [demoAssets.broadleaf, heroAssets.broadleaf, foliageSprig]);
  const heroBlossomMat = useMemo(() => buildHeroMat(demoAssets.blossom ?? heroAssets.blossom, 0.40, 0.072, 0.20),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [demoAssets.blossom, heroAssets.blossom, foliageSprig]);
  const heroConiferMat = useMemo(() => buildHeroMat(demoAssets.conifer ?? heroAssets.conifer, 0.34, 0.040, 0.24),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [demoAssets.conifer, heroAssets.conifer, foliageSprig]);
  const demoOakMat = useMemo(() => buildHeroMat(demoAssets.oak ?? heroAssets.oak, 0.44, 0.068, 0.13, 1.25),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [demoAssets.oak, heroAssets.oak, foliageSprig]);
  const demoMapleMat = useMemo(() => buildHeroMat(demoAssets.maple ?? heroAssets.maple, 0.44, 0.068, 0.13, 1.25),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [demoAssets.maple, heroAssets.maple, foliageSprig]);
  const demoBroadleafMat = useMemo(() => buildHeroMat(demoAssets.broadleaf ?? heroAssets.broadleaf, 0.44, 0.066, 0.13, 1.25),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [demoAssets.broadleaf, heroAssets.broadleaf, foliageSprig]);
  const demoBlossomMat = useMemo(() => buildHeroMat(demoAssets.blossom ?? heroAssets.blossom, 0.42, 0.070, 0.14, 1.15),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [demoAssets.blossom, heroAssets.blossom, foliageSprig]);

  const demoPinePlacements = useMemo<DemoGlbPlacement[]>(() => {
    if (!diagSpec.demoAreaUpgrades || seasonPalette.snowCap) return [];
    return buckets.conifers
      .filter((tr) => tr.zone !== 'woodland')
      .map((tr) => ({
        x: tr.x,
        y: 0,
        z: tr.z,
        rotY: tr.rotY,
        sx: tr.widthScale * 4.2,
        sy: tr.heightScale * 7.8,
        sz: tr.widthScale * 4.2,
        variantIdx: tr.id,
        tintHex: '#84b072',
      }));
  }, [buckets.conifers, diagSpec.demoAreaUpgrades, seasonPalette.snowCap]);

  const demoShrubPlacements = useMemo<DemoGlbPlacement[]>(() => {
    if (!diagSpec.demoAreaUpgrades || seasonPalette.snowCap) return [];
    const shrubTint =
      season === 'FALL'
        ? '#ad7640'
        : season === 'SUMMER'
          ? '#5c8b46'
          : season === 'WINTER'
            ? '#52654e'
            : '#6d9852';
    return shrubPoints.map((p, idx) => ({
      x: p.x,
      y: 0.01,
      z: p.z,
      rotY: p.rotY,
      sx: p.scaleX * 1.48,
      sy: p.scaleY * 0.98,
      sz: p.scaleZ * 1.48,
      variantIdx: idx,
      tintHex: shrubTint,
    }));
  }, [shrubPoints, diagSpec.demoAreaUpgrades, seasonPalette.snowCap, season]);

  const demoGrassPlacements = useMemo<DemoGlbPlacement[]>(() => {
    if (!diagSpec.demoAreaUpgrades || seasonPalette.snowCap) return [];
    const out: DemoGlbPlacement[] = [];
    const grassTint =
      season === 'SUMMER'
        ? '#6a8e4e'
        : season === 'FALL'
          ? '#968a58'
          : season === 'WINTER'
            ? '#8c8360'
            : '#7a9e58';
    const campusTrees = trees.filter((tr) => tr.zone !== 'woodland');
    // Tucked naturally along campus building borders, entrance gate planters, quad beds & shade tree rings
    for (let i = 0; i < 280; i += 1) {
      const ang = (i * 2.399963) % (Math.PI * 2);
      const zonePick = i % 5;
      if (zonePick === 0) {
        const x = -11.2 + ((i * 7.3) % 22.4);
        if (Math.abs(x) < 3.8) continue;
        out.push({
          x,
          y: 0.01,
          z: 29.5 + (i % 4) * 0.28,
          rotY: ang,
          sx: 0.62,
          sy: 0.30 + (i % 3) * 0.05,
          sz: 0.62,
          variantIdx: i,
          tintHex: grassTint,
        });
      } else if (zonePick === 1) {
        const side = i % 2 === 0 ? -1 : 1;
        out.push({
          x: side * (7.2 + (i % 5) * 0.78),
          y: 0.01,
          z: 49.0 + ((i % 7) - 3) * 0.32,
          rotY: ang,
          sx: 0.60,
          sy: 0.28 + (i % 3) * 0.05,
          sz: 0.60,
          variantIdx: i,
          tintHex: grassTint,
        });
      } else if (zonePick === 2) {
        // Library & quad garden-bed soft edges
        const bedIdx = i % 8;
        const ba = (bedIdx / 8) * Math.PI * 2 + Math.PI / 8;
        const bx = Math.cos(ba) * 14.2 + Math.cos(ang) * (1.35 + (i % 3) * 0.16);
        const bz = 2.9 + Math.sin(ba) * 14.2 + Math.sin(ang) * (1.35 + (i % 3) * 0.16);
        out.push({
          x: bx,
          y: 0.01,
          z: bz,
          rotY: ang,
          sx: 0.56,
          sy: 0.28 + (i % 2) * 0.04,
          sz: 0.56,
          variantIdx: i,
          tintHex: grassTint,
        });
      } else if (zonePick === 3) {
        // Engineering East, Science East, Sports West & Residence south borders
        const pick = i % 4;
        const bx = pick === 0 ? -34.0 : pick === 1 ? -27.2 : pick === 2 ? 23.6 : -22.0 + ((i % 9) * 2.0);
        const bz = pick === 0 ? -5.0 + ((i % 7) * 1.9) : pick === 1 ? -26.5 + ((i % 6) * 1.6) : pick === 2 ? -14.0 + ((i % 6) * 1.9) : -34.0;
        out.push({
          x: bx,
          y: 0.01,
          z: bz,
          rotY: ang,
          sx: 0.60,
          sy: 0.30,
          sz: 0.60,
          variantIdx: i,
          tintHex: grassTint,
        });
      } else {
        const t = campusTrees[i % Math.max(1, campusTrees.length)];
        if (!t) continue;
        const r = 0.85 + (i % 4) * 0.32;
        out.push({
          x: t.x + Math.cos(ang) * r,
          y: 0.01,
          z: t.z + Math.sin(ang) * r,
          rotY: ang,
          sx: 0.58,
          sy: 0.28,
          sz: 0.58,
          variantIdx: i,
          tintHex: grassTint,
        });
      }
    }
    return out;
  }, [diagSpec.demoAreaUpgrades, seasonPalette.snowCap, season, trees]);
  const coniferSnowMat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      color: '#ecf2f8',
      map: heroAssets.conifer?.map ?? foliageSprig.map,
      alphaTest: 0.44,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0,
    });
    m.customProgramCacheKey = () => `conifer-snow-${heroAssets.conifer?.id ?? 'fallback'}`;
    attachFoliageShaders(m, 0.032, 0.55, 0.12);
    return m;
  }, [heroAssets.conifer, foliageSprig]);
  const heroBarkMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: heroAssets.bark?.map ?? null,
        normalMap: heroAssets.bark?.normalMap ?? barkPbr.normalMap,
        normalScale: new THREE.Vector2(1.25, 1.25),
        aoMap: heroAssets.bark?.armMap ?? null,
        aoMapIntensity: 0.65,
        roughnessMap: heroAssets.bark?.armMap ?? barkPbr.roughnessMap,
        roughness: 1.0,
      }),
    [heroAssets.bark, barkPbr],
  );
  const grassBladeMat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    attachFoliageShaders(m, 0.12, 0.02, 0.14);
    return m;
  }, []);

  useEffect(() => {
    return () => {
      heroOakMat.dispose();
      heroMapleMat.dispose();
      heroBroadleafMat.dispose();
      heroBlossomMat.dispose();
      heroConiferMat.dispose();
      demoOakMat.dispose();
      demoMapleMat.dispose();
      demoBroadleafMat.dispose();
      demoBlossomMat.dispose();
      coniferSnowMat.dispose();
      heroBarkMat.dispose();
      grassBladeMat.dispose();
    };
  }, [
    heroOakMat,
    heroMapleMat,
    heroBroadleafMat,
    heroBlossomMat,
    heroConiferMat,
    demoOakMat,
    demoMapleMat,
    demoBroadleafMat,
    demoBlossomMat,
    coniferSnowMat,
    heroBarkMat,
    grassBladeMat,
  ]);

  return (
    <group name="campus-vegetation">
      {/* Soft Ground Contact AO Beneath Campus Trees (reduced to avoid double-darkening cast shadows) */}
      <instancedMesh ref={rootShadowRef} args={[geos.rootDisc, undefined, trees.length]}>
        <meshBasicMaterial map={rootShadowTex} transparent opacity={0.22} depthWrite={false} />
      </instancedMesh>

      {/* Permanent Multi-Level Tree Skeletons (CC0 hardwood bark PBR campus-wide!) */}
      <instancedMesh ref={oakRef} args={[geos.heroOak, undefined, buckets.heroOak.length]} material={heroBarkMat} castShadow receiveShadow />
      <instancedMesh ref={mapleRef} args={[geos.heroMaple, undefined, buckets.heroMaple.length]} material={heroBarkMat} castShadow receiveShadow />
      <instancedMesh ref={elmRef} args={[geos.heroElm, undefined, buckets.heroElm.length]} material={heroBarkMat} castShadow receiveShadow />
      <instancedMesh ref={flowerTreeRef} args={[geos.heroFlowering, undefined, buckets.heroFlowering.length]} material={heroBarkMat} castShadow receiveShadow />
      <instancedMesh ref={woodDecRef} args={[geos.woodDeciduous, undefined, buckets.woodDeciduous.length]} material={heroBarkMat} castShadow receiveShadow />
      <instancedMesh ref={coniferTrunkRef} args={[geos.coniferTrunk, undefined, buckets.conifers.length]} material={heroBarkMat} castShadow receiveShadow />

      {/* Campus-Wide Radiating Needle-Frond Conifer Whorls (ZERO triangular cones anywhere!) */}
      <instancedMesh ref={heroConiferWhorlRef} args={[geos.heroConiferWhorl, undefined, Math.max(1, maxHeroConiferWhorls)]} material={heroConiferMat} castShadow={castFoliageShadow} receiveShadow />
      <instancedMesh ref={lodConiferWhorlRef} args={[geos.lodConiferWhorl, undefined, Math.max(1, maxLodConiferWhorls)]} material={heroConiferMat} castShadow={castFoliageShadow} receiveShadow />
      <instancedMesh ref={coniferSnowRef} args={[geos.coniferSnowWhorl, undefined, maxConiferWhorls]} material={coniferSnowMat} />

      {/* Campus-Wide Photographic Botanical Deciduous Crowns (strictly 0 in Winter!) */}
      <instancedMesh ref={heroOakLeafRef} args={[geos.heroLeafCluster, undefined, maxFoliageClusters]} material={heroOakMat} castShadow={castFoliageShadow} receiveShadow />
      <instancedMesh ref={heroMapleLeafRef} args={[geos.heroLeafCluster, undefined, maxFoliageClusters]} material={heroMapleMat} castShadow={castFoliageShadow} receiveShadow />
      <instancedMesh ref={heroBroadleafRef} args={[geos.heroLeafCluster, undefined, maxFoliageClusters]} material={heroBroadleafMat} castShadow={castFoliageShadow} receiveShadow />
      <instancedMesh ref={heroBlossomLeafRef} args={[geos.heroLeafCluster, undefined, maxFoliageClusters]} material={heroBlossomMat} castShadow={castFoliageShadow} receiveShadow />

      {/* Demonstration Area Upgraded High-Density Volumetric Botanical Crowns (strictly 0 in Winter!) */}
      <instancedMesh ref={demoOakLeafRef} args={[geos.archVizLeafCluster, undefined, maxFoliageClusters]} material={demoOakMat} castShadow={castFoliageShadow} receiveShadow />
      <instancedMesh ref={demoMapleLeafRef} args={[geos.archVizLeafCluster, undefined, maxFoliageClusters]} material={demoMapleMat} castShadow={castFoliageShadow} receiveShadow />
      <instancedMesh ref={demoBroadleafRef} args={[geos.archVizLeafCluster, undefined, maxFoliageClusters]} material={demoBroadleafMat} castShadow={castFoliageShadow} receiveShadow />
      <instancedMesh ref={demoBlossomLeafRef} args={[geos.archVizLeafCluster, undefined, maxFoliageClusters]} material={demoBlossomMat} castShadow={castFoliageShadow} receiveShadow />

      <instancedMesh ref={woodOakLeafRef} args={[geos.lodLeafCluster, undefined, maxFoliageClusters]} material={heroOakMat} castShadow={castFoliageShadow} receiveShadow />
      <instancedMesh ref={woodMapleLeafRef} args={[geos.lodLeafCluster, undefined, maxFoliageClusters]} material={heroMapleMat} castShadow={castFoliageShadow} receiveShadow />
      <instancedMesh ref={woodBroadleafRef} args={[geos.lodLeafCluster, undefined, maxFoliageClusters]} material={heroBroadleafMat} castShadow={castFoliageShadow} receiveShadow />

      {/* Campus-Wide Poly Haven 3D Botanical Pines, Shrubs & Grass Clumps */}
      <DemoVariantInstancedSet
        variants={demoAssets.pines}
        placements={demoPinePlacements}
        colorBoost={[0.72, 0.90, 0.66]}
        castShadow={castFoliageShadow}
        receiveShadow
      />
      <DemoVariantInstancedSet
        variants={demoAssets.shrubs}
        placements={demoShrubPlacements}
        colorBoost={[0.84, 0.96, 0.78]}
        castShadow={castFoliageShadow}
        receiveShadow
      />
      <DemoVariantInstancedSet
        variants={demoAssets.grass}
        placements={demoGrassPlacements}
        colorBoost={[0.86, 0.96, 0.78]}
        castShadow={false}
        receiveShadow
      />

      {/* Expanded Curved Wind-Animated Grass Clumps with Root-to-Tip AO (hidden in Winter snow) */}
      <instancedMesh ref={grassTuftRef} args={[geos.curvedGrassClump, undefined, Math.max(1, grassTuftPoints.length)]} material={grassBladeMat} />

      {/* Campus-Wide Botanical Alpha-Cutout Foundation Shrubs */}
      <instancedMesh ref={heroShrubRef} args={[geos.heroShrub, undefined, Math.max(1, shrubPoints.length)]} material={heroBroadleafMat} castShadow={castFoliageShadow} receiveShadow />

      {/* Spring Pathway & Entrance Botanical Flower Rosettes (count === 0 outside Spring) */}
      <instancedMesh ref={springFlowerRef} args={[geos.flower, undefined, flowerPoints.length]}>
        <meshStandardMaterial color="#ffffff" vertexColors side={THREE.DoubleSide} roughness={0.80} />
      </instancedMesh>

      {/* Fall Ground Leaf Drifts, Scattered Leaves & Gently Falling Leaves (count === 0 outside Fall) */}
      <instancedMesh ref={fallPatchRef} args={[geos.leafPatch, undefined, Math.max(1, fallLitter.patches.length)]} receiveShadow>
        <meshStandardMaterial color="#ffffff" roughness={0.92} polygonOffset polygonOffsetFactor={-1} />
      </instancedMesh>
      <instancedMesh ref={fallLeafRef} args={[geos.leafQuad, undefined, Math.max(1, fallLitter.leaves.length)]}>
        <meshStandardMaterial color="#ffffff" roughness={0.88} side={THREE.DoubleSide} />
      </instancedMesh>
      <instancedMesh ref={fallingLeafRef} args={[geos.leafQuad, undefined, fallingLeavesInit.length]}>
        <meshStandardMaterial color="#ffffff" roughness={0.86} side={THREE.DoubleSide} />
      </instancedMesh>
    </group>
  );
}
