import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Season } from '../../../../types/api';
import type { SeasonVisualPalette } from '../../environment/seasons';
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
  buildConiferSnowCapGeometry,
  buildConiferTierGeometry,
  buildConiferTrunkGeometry,
  buildFlowerClusterGeometry,
  buildFloweringSkeletonGeometry,
  buildGrassTuftGeometry,
  buildLeafClusterGeometry,
  buildLeafPatchGeometry,
  buildLeafQuadGeometry,
  buildMapleElmSkeletonGeometry,
  buildOakSkeletonGeometry,
  buildShrubClusterGeometry,
} from './branchGeometry';
import {
  createBarkPbrMaps,
  createContactShadowTexture,
  createFoliageSprigTextures,
} from '../materials';

interface CampusVegetationProps {
  season: Season;
  dayOfYear: number;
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

const CONIFER_WHORLS: ReadonlyArray<{ y: number; rxz: number; ry: number; rotOffset: number }> = [
  { y: 2.25, rxz: 2.28, ry: 1.48, rotOffset: 0.0 },
  { y: 3.65, rxz: 1.84, ry: 1.38, rotOffset: 0.55 },
  { y: 4.95, rxz: 1.38, ry: 1.28, rotOffset: 1.1 },
  { y: 6.18, rxz: 0.92, ry: 1.18, rotOffset: 1.65 },
  { y: 7.22, rxz: 0.52, ry: 0.96, rotOffset: 2.2 },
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
  seasonPalette,
  roadSampler,
  reducedMotion,
  castFoliageShadow = true,
}: CampusVegetationProps) {
  const { invalidate } = useThree();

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

  useEffect(() => {
    return () => {
      barkPbr.dispose();
      foliageSprig.dispose();
      rootShadowTex.dispose();
    };
  }, [barkPbr, foliageSprig, rootShadowTex]);

  // Shared reusable procedural geometries (disposed cleanly on unmount)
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
      coniferTier: buildConiferTierGeometry(),
      coniferSnowCap: buildConiferSnowCapGeometry(),
      leafCluster: buildLeafClusterGeometry(),
      shrub: buildShrubClusterGeometry(),
      flower: buildFlowerClusterGeometry(),
      leafPatch: buildLeafPatchGeometry(),
      leafQuad: buildLeafQuadGeometry(),
      grassTuft: buildGrassTuftGeometry(),
      rootDisc,
    };
  }, []);

  const grassTuftPoints = useMemo(() => {
    const pts: Array<{ x: number; z: number; rotY: number; scale: number }> = [];
    // Selective border ornamental tufts strictly around the 8 quad garden beds & entrance piers
    for (let i = 0; i < 8; i += 1) {
      const bedAng = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const bx = Math.cos(bedAng) * 14.2;
      const bz = 2.9 + Math.sin(bedAng) * 14.2;
      for (let k = 0; k < 10; k += 1) {
        const a = (k / 10) * Math.PI * 2 + i * 0.4;
        const r = 1.48 + (k % 3) * 0.12;
        pts.push({
          x: bx + Math.cos(a) * r,
          z: bz + Math.sin(a) * r,
          rotY: a,
          scale: 0.72 + (k % 4) * 0.08,
        });
      }
    }
    for (const px of [-9.8, 9.8]) {
      for (let j = 0; j < 8; j += 1) {
        const a = (j / 8) * Math.PI * 2;
        pts.push({
          x: px + Math.cos(a) * 1.45,
          z: 53.5 + Math.sin(a) * 1.05,
          rotY: a,
          scale: 0.68 + (j % 3) * 0.1,
        });
      }
    }
    return pts;
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  const maxFoliageClusters = useMemo(
    () =>
      trees.reduce(
        (acc, t) => acc + (t.category === 'evergreen' ? 0 : CLUSTER_ANCHORS[t.species as Exclude<TreeSpecies, 'conifer'>].length),
        0,
      ),
    [trees],
  );
  const maxConiferWhorls = buckets.conifers.length * CONIFER_WHORLS.length;

  // Skeleton refs
  const oakRef = useRef<THREE.InstancedMesh>(null);
  const mapleRef = useRef<THREE.InstancedMesh>(null);
  const elmRef = useRef<THREE.InstancedMesh>(null);
  const flowerTreeRef = useRef<THREE.InstancedMesh>(null);
  const woodDecRef = useRef<THREE.InstancedMesh>(null);
  const coniferTrunkRef = useRef<THREE.InstancedMesh>(null);

  // Foliage & ground refs
  const leafClusterRef = useRef<THREE.InstancedMesh>(null);
  const coniferWhorlRef = useRef<THREE.InstancedMesh>(null);
  const coniferSnowRef = useRef<THREE.InstancedMesh>(null);
  const shrubRef = useRef<THREE.InstancedMesh>(null);
  const springFlowerRef = useRef<THREE.InstancedMesh>(null);
  const fallPatchRef = useRef<THREE.InstancedMesh>(null);
  const fallLeafRef = useRef<THREE.InstancedMesh>(null);
  const fallingLeafRef = useRef<THREE.InstancedMesh>(null);
  const rootShadowRef = useRef<THREE.InstancedMesh>(null);
  const grassTuftRef = useRef<THREE.InstancedMesh>(null);

  // 1. Place permanent wood skeletons + tree ground contact shadows
  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const mat = new THREE.Matrix4();
    const color = new THREE.Color();

    const applySkeleton = (mesh: THREE.InstancedMesh | null, list: TreeInstance[]) => {
      if (!mesh) return;
      mesh.count = list.length;
      list.forEach((tr, i) => {
        placeTreeMatrix(mat, tr, dummy);
        mesh.setMatrixAt(i, mat);
        color.set(seasonPalette.barkColor).offsetHSL(0, 0, tr.lightJitter * 0.45);
        mesh.setColorAt(i, color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };

    applySkeleton(oakRef.current, buckets.heroOak);
    applySkeleton(mapleRef.current, buckets.heroMaple);
    applySkeleton(elmRef.current, buckets.heroElm);
    applySkeleton(flowerTreeRef.current, buckets.heroFlowering);
    applySkeleton(woodDecRef.current, buckets.woodDeciduous);
    applySkeleton(coniferTrunkRef.current, buckets.conifers);

    const shadowMesh = rootShadowRef.current;
    if (shadowMesh) {
      shadowMesh.count = trees.length;
      trees.forEach((tr, i) => {
        const radius = (tr.category === 'evergreen' ? 4.2 : 5.2) * tr.widthScale;
        dummy.position.set(tr.x, 0.016, tr.z);
        dummy.rotation.set(0, tr.rotY, 0);
        dummy.scale.set(radius, 1, radius);
        dummy.updateMatrix();
        shadowMesh.setMatrixAt(i, dummy.matrix);
      });
      shadowMesh.instanceMatrix.needsUpdate = true;
    }
  }, [buckets, trees, seasonPalette.barkColor]);

  // 2. Place evergreen conifer whorls & snow dusting (evergreens stay green all 4 seasons)
  useLayoutEffect(() => {
    const wMesh = coniferWhorlRef.current;
    const sMesh = coniferSnowRef.current;
    if (!wMesh || !sMesh) return;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let idx = 0;

    for (const tr of buckets.conifers) {
      CONIFER_WHORLS.forEach((w, tier) => {
        const y = w.y * tr.heightScale;
        const rxz = w.rxz * tr.widthScale;
        const ry = w.ry * tr.heightScale;
        dummy.position.set(tr.x, y, tr.z);
        dummy.rotation.set(0, tr.rotY + w.rotOffset, 0);
        dummy.scale.set(rxz, ry, rxz);
        dummy.updateMatrix();
        wMesh.setMatrixAt(idx, dummy.matrix);

        // Lighter sun-catching tips on upper whorls
        const baseHex = tier >= 3 ? seasonPalette.evergreenHighlight : seasonPalette.evergreenColor;
        color.set(baseHex).offsetHSL(tr.hueJitter * 0.5, 0, tr.lightJitter * 0.35 + tier * 0.012);
        wMesh.setColorAt(idx, color);

        if (seasonPalette.snowCap) {
          dummy.position.set(tr.x, y, tr.z);
          dummy.scale.set(rxz, ry, rxz);
          dummy.updateMatrix();
          sMesh.setMatrixAt(idx, dummy.matrix);
        }
        idx += 1;
      });
    }

    wMesh.count = idx;
    wMesh.instanceMatrix.needsUpdate = true;
    if (wMesh.instanceColor) wMesh.instanceColor.needsUpdate = true;

    sMesh.count = seasonPalette.snowCap ? idx : 0;
    sMesh.instanceMatrix.needsUpdate = true;
  }, [buckets.conifers, seasonPalette]);

  // 3. Place seasonal deciduous & flowering foliage tufts (count = 0 in Winter!)
  useLayoutEffect(() => {
    const fMesh = leafClusterRef.current;
    if (!fMesh) return;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const localVec = new THREE.Vector3();
    let count = 0;

    if (season !== 'WINTER') {
      const decPal = seasonPalette.deciduousPalette;
      const pinkPal = seasonPalette.blossomPinkPalette ?? decPal;
      const whitePal = seasonPalette.blossomWhitePalette ?? decPal;
      const remGreen = seasonPalette.fallRemainingGreens;

      for (const tr of trees) {
        if (tr.category === 'evergreen') continue;
        const st = resolveTreeFoliageState(tr, season, dayOfYear);
        if (!st.visible || st.clusterFraction <= 0) continue;

        const anchors = CLUSTER_ANCHORS[tr.species as Exclude<TreeSpecies, 'conifer'>];
        const limit =
          tr.zone === 'woodland'
            ? Math.max(1, Math.round(Math.min(4, anchors.length) * st.clusterFraction))
            : Math.max(1, Math.round(anchors.length * st.clusterFraction));

        const activeScale = tr.zone === 'woodland' ? st.clusterScale * 1.18 : st.clusterScale;
        const cosR = Math.cos(tr.rotY);
        const sinR = Math.sin(tr.rotY);

        for (let aIdx = 0; aIdx < limit; aIdx += 1) {
          const a = anchors[aIdx];
          // Rotate cluster anchor to match permanent tree trunk rotation
          const wx = tr.x + (a.x * cosR + a.z * sinR) * tr.widthScale * tr.trunkThickness;
          const wz = tr.z + (-a.x * sinR + a.z * cosR) * tr.widthScale * tr.trunkThickness;
          const wy = a.y * tr.heightScale;

          localVec.set(wx, wy, wz);
          dummy.position.copy(localVec);
          dummy.rotation.set(
            ((tr.id + aIdx) % 3 - 1) * 0.08,
            tr.rotY + aIdx * 1.15,
            ((tr.id * 2 + aIdx) % 3 - 1) * 0.07,
          );
          dummy.scale.set(
            a.sx * tr.widthScale * activeScale,
            a.sy * tr.heightScale * activeScale,
            a.sz * tr.widthScale * activeScale,
          );
          dummy.updateMatrix();
          fMesh.setMatrixAt(count, dummy.matrix);

          let hex: string;
          if (st.isBlossom) {
            const pal = tr.species === 'dogwood' ? whitePal : pinkPal;
            hex = pal[(tr.id + aIdx) % pal.length];
          } else if (season === 'FALL') {
            if (st.fallStage === 'green_gold') {
              // Mix remaining green with first touches of gold/amber
              hex = aIdx % 3 === 0 ? decPal[3] : remGreen[(tr.id + aIdx) % remGreen.length];
            } else if (st.fallStage === 'peak_color') {
              // Rich species tint: maples lean crimson/orange, oaks russet/amber, elms golden yellow
              if (tr.species === 'maple') hex = decPal[(tr.id + aIdx) % 3];
              else if (tr.species === 'elm') hex = decPal[2 + ((tr.id + aIdx) % 2)];
              else hex = decPal[1 + ((tr.id + aIdx) % 5)];
            } else {
              // Thinning & sparse late-autumn wisps skew amber/russet/brown-gold
              const lateIdx = [1, 2, 4, 5][(tr.id + aIdx) % 4];
              hex = decPal[lateIdx];
            }
          } else {
            // Spring varied light greens or Summer rich mature species greens
            hex = decPal[(tr.id + aIdx) % decPal.length];
          }

          color.set(hex).offsetHSL(tr.hueJitter, 0, tr.lightJitter * 0.4 + (aIdx === 2 ? 0.03 : 0));
          fMesh.setColorAt(count, color);
          count += 1;
        }
      }
    }

    fMesh.count = count;
    fMesh.instanceMatrix.needsUpdate = true;
    if (fMesh.instanceColor) fMesh.instanceColor.needsUpdate = true;
  }, [trees, season, dayOfYear, seasonPalette]);

  // 4. Permanent foundation shrubs & Spring pathway/entrance flowers
  useLayoutEffect(() => {
    const shMesh = shrubRef.current;
    if (shMesh) {
      const dummy = new THREE.Object3D();
      const color = new THREE.Color();
      shMesh.count = shrubPoints.length;
      shrubPoints.forEach((p, i) => {
        dummy.position.set(p.x, p.scaleY * 0.42, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.set(p.scaleX, p.scaleY, p.scaleZ);
        dummy.updateMatrix();
        shMesh.setMatrixAt(i, dummy.matrix);
        color.set(seasonPalette.shrubColors[p.toneIdx % seasonPalette.shrubColors.length]);
        shMesh.setColorAt(i, color);
      });
      shMesh.instanceMatrix.needsUpdate = true;
      if (shMesh.instanceColor) shMesh.instanceColor.needsUpdate = true;
    }

    const flMesh = springFlowerRef.current;
    if (flMesh) {
      const colors = seasonPalette.flowerColors;
      if (season === 'SPRING' && colors) {
        const dummy = new THREE.Object3D();
        const color = new THREE.Color();
        flMesh.count = flowerPoints.length;
        flowerPoints.forEach((p, i) => {
          dummy.position.set(p.x, 0.03, p.z);
          dummy.rotation.set(0, p.rotY, 0);
          dummy.scale.set(p.scale, p.scale, p.scale);
          dummy.updateMatrix();
          flMesh.setMatrixAt(i, dummy.matrix);
          color.set(colors[p.colorIdx % colors.length]);
          flMesh.setColorAt(i, color);
        });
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
          color.set(seasonPalette.lawnPatchA).offsetHSL((i % 5) * 0.008 - 0.015, 0, (i % 3) * 0.03 - 0.03);
          gtMesh.setColorAt(i, color);
        });
        gtMesh.instanceMatrix.needsUpdate = true;
        if (gtMesh.instanceColor) gtMesh.instanceColor.needsUpdate = true;
      }
    }
  }, [season, seasonPalette, shrubPoints, flowerPoints, grassTuftPoints]);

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

  const leafMat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: foliageSprig.map,
      normalMap: foliageSprig.normalMap,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.84,
      metalness: 0.02,
    });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windUniformRef.current;
      shader.vertexShader =
        'uniform float uWindTime;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           #ifdef USE_INSTANCING
             float swayPhase = instanceMatrix[3][0] * 0.27 + instanceMatrix[3][2] * 0.21;
             float tipWeight = max(0.0, (position.y + 0.65) * 0.35);
             transformed.x += sin(uWindTime * 1.45 + swayPhase) * 0.065 * tipWeight;
             transformed.z += cos(uWindTime * 1.15 + swayPhase * 1.3) * 0.045 * tipWeight;
           #endif`,
        );
    };
    return m;
  }, [foliageSprig]);

  useEffect(() => () => leafMat.dispose(), [leafMat]);

  return (
    <group name="campus-vegetation">
      {/* Ground Root Contact Shadows Beneath Campus Trees */}
      <instancedMesh ref={rootShadowRef} args={[geos.rootDisc, undefined, trees.length]}>
        <meshBasicMaterial map={rootShadowTex} transparent opacity={0.44} depthWrite={false} />
      </instancedMesh>

      {/* Permanent Multi-Level Tree Skeletons (Visible in ALL 4 Seasons; Bare in Winter!) */}
      <instancedMesh ref={oakRef} args={[geos.heroOak, undefined, buckets.heroOak.length]} castShadow receiveShadow>
        <meshStandardMaterial color="#ffffff" normalMap={barkPbr.normalMap} roughnessMap={barkPbr.roughnessMap} roughness={0.92} />
      </instancedMesh>
      <instancedMesh ref={mapleRef} args={[geos.heroMaple, undefined, buckets.heroMaple.length]} castShadow receiveShadow>
        <meshStandardMaterial color="#ffffff" normalMap={barkPbr.normalMap} roughnessMap={barkPbr.roughnessMap} roughness={0.92} />
      </instancedMesh>
      <instancedMesh ref={elmRef} args={[geos.heroElm, undefined, buckets.heroElm.length]} castShadow receiveShadow>
        <meshStandardMaterial color="#ffffff" normalMap={barkPbr.normalMap} roughnessMap={barkPbr.roughnessMap} roughness={0.92} />
      </instancedMesh>
      <instancedMesh ref={flowerTreeRef} args={[geos.heroFlowering, undefined, buckets.heroFlowering.length]} castShadow receiveShadow>
        <meshStandardMaterial color="#ffffff" normalMap={barkPbr.normalMap} roughnessMap={barkPbr.roughnessMap} roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={woodDecRef} args={[geos.woodDeciduous, undefined, buckets.woodDeciduous.length]} castShadow receiveShadow>
        <meshStandardMaterial color="#ffffff" normalMap={barkPbr.normalMap} roughnessMap={barkPbr.roughnessMap} roughness={0.93} />
      </instancedMesh>
      <instancedMesh ref={coniferTrunkRef} args={[geos.coniferTrunk, undefined, buckets.conifers.length]} castShadow receiveShadow>
        <meshStandardMaterial color="#ffffff" normalMap={barkPbr.normalMap} roughnessMap={barkPbr.roughnessMap} roughness={0.94} />
      </instancedMesh>

      {/* Tiered Feathery Evergreen Conifer Whorls (+ optional Snow Dusting strictly when SNOW) */}
      <instancedMesh ref={coniferWhorlRef} args={[geos.coniferTier, undefined, maxConiferWhorls]} castShadow={castFoliageShadow} receiveShadow>
        <meshStandardMaterial color="#ffffff" normalMap={foliageSprig.normalMap} roughness={0.86} />
      </instancedMesh>
      <instancedMesh ref={coniferSnowRef} args={[geos.coniferSnowCap, undefined, maxConiferWhorls]}>
        <meshStandardMaterial color="#edf3f9" roughness={0.92} side={THREE.DoubleSide} />
      </instancedMesh>

      {/* Seasonal Botanical Deciduous & Flowering Foliage Crowns (count === 0 in Winter!) */}
      <instancedMesh ref={leafClusterRef} args={[geos.leafCluster, leafMat, maxFoliageClusters]} castShadow={castFoliageShadow} receiveShadow />

      {/* Selective Close-Up Lawn Border Grass Tufts */}
      <instancedMesh ref={grassTuftRef} args={[geos.grassTuft, undefined, grassTuftPoints.length]}>
        <meshStandardMaterial color="#ffffff" roughness={0.88} />
      </instancedMesh>

      {/* Permanent Foundation & Walkway Shrubs */}
      <instancedMesh ref={shrubRef} args={[geos.shrub, undefined, shrubPoints.length]} castShadow={castFoliageShadow} receiveShadow>
        <meshStandardMaterial color="#ffffff" roughness={0.88} />
      </instancedMesh>

      {/* Spring Pathway & Entrance Flowers (count === 0 outside Spring) */}
      <instancedMesh ref={springFlowerRef} args={[geos.flower, undefined, flowerPoints.length]}>
        <meshStandardMaterial color="#ffffff" roughness={0.82} />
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
