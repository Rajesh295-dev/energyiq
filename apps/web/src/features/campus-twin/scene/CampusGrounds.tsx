import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Season } from '../../../types/api';
import type { SeasonVisualPalette } from '../environment/seasons';
import {
  ARCHITECTURAL_COLORS,
  createAsphaltPbrMaps,
  createConcretePaverPbrMaps,
  createGardenMulchPbrMaps,
  createLightPoolTexture,
  createSeasonalLawnTexture,
  createTurfPbrMaps,
} from './materials';
import { InstancedPrimitives, type InstancedPlacement } from './lib/sceneInstancing';
import { mergeStaticGeometries } from './lib/geometryMerge';
import type { CampusSelectionId } from './CampusMasterplan';
import {
  buildDashedStripeGeometry,
  buildRibbonGeometry,
  buildRoadNetwork,
  sampleRoadStreetlights,
} from './roadNetwork';
import { CampusVegetation } from './vegetation/CampusVegetation';
import { createRoadSampler } from './vegetation/treeSpecs';

interface CampusGroundsProps {
  season: Season;
  dayOfYear: number;
  streetDimPct: number;
  pathwayDimPct: number;
  courtyardDimPct: number;
  seasonPalette: SeasonVisualPalette;
  isRain: boolean;
  anisotropy?: number;
  detailTier?: 'low' | 'balanced' | 'high';
  reducedMotion: boolean;
  onSelectZone: (id: CampusSelectionId) => void;
}

export function CampusGrounds({
  season,
  dayOfYear,
  streetDimPct,
  pathwayDimPct,
  courtyardDimPct,
  seasonPalette,
  isRain,
  anisotropy = 8,
  detailTier = 'high',
  reducedMotion,
  onSelectZone,
}: CampusGroundsProps) {
  const streetFactor = Math.max(0, Math.min(1, streetDimPct / 100));
  const pathFactor = Math.max(0, Math.min(1, pathwayDimPct / 100));
  const courtFactor = Math.max(0, Math.min(1, courtyardDimPct / 100));

  const poolTex = useMemo(() => createLightPoolTexture(), []);
  const asphaltPbr = useMemo(() => createAsphaltPbrMaps(anisotropy), [anisotropy]);
  const paverPbr = useMemo(() => createConcretePaverPbrMaps(anisotropy), [anisotropy]);
  const turfPbr = useMemo(() => createTurfPbrMaps(anisotropy), [anisotropy]);
  const mulchPbr = useMemo(() => createGardenMulchPbrMaps(anisotropy), [anisotropy]);

  useEffect(() => {
    return () => {
      poolTex.dispose();
      asphaltPbr.dispose();
      paverPbr.dispose();
      turfPbr.dispose();
      mulchPbr.dispose();
    };
  }, [poolTex, asphaltPbr, paverPbr, turfPbr, mulchPbr]);

  const lawnTex = useMemo(
    () => createSeasonalLawnTexture(seasonPalette.lawnBase, seasonPalette.lawnPatchA, seasonPalette.lawnPatchB),
    [seasonPalette.lawnBase, seasonPalette.lawnPatchA, seasonPalette.lawnPatchB],
  );
  useEffect(() => () => lawnTex.dispose(), [lawnTex]);

  const roadAssets = useMemo(() => {
    const segments = buildRoadNetwork();
    const asphaltParts: THREE.BufferGeometry[] = [];
    const curbParts: THREE.BufferGeometry[] = [];
    const sidewalkParts: THREE.BufferGeometry[] = [];
    const stripeParts: THREE.BufferGeometry[] = [];

    segments.forEach((seg) => {
      const halfW = seg.width / 2;
      const curbW = 0.28;
      asphaltParts.push(buildRibbonGeometry(seg.curve, seg.samples, -halfW, halfW, 0.06, 0.06));
      if (seg.hasCurbs) {
        curbParts.push(buildRibbonGeometry(seg.curve, seg.samples, -halfW - curbW, -halfW + 0.02, 0.1, 0.05));
        curbParts.push(buildRibbonGeometry(seg.curve, seg.samples, halfW - 0.02, halfW + curbW, 0.1, 0.05));
      }
      if (seg.hasSidewalk) {
        sidewalkParts.push(
          buildRibbonGeometry(seg.curve, seg.samples, -halfW - curbW - seg.sidewalkWidth, -halfW - curbW + 0.04, 0.048, 0.08),
        );
        sidewalkParts.push(
          buildRibbonGeometry(seg.curve, seg.samples, halfW + curbW - 0.04, halfW + curbW + seg.sidewalkWidth, 0.048, 0.08),
        );
      }
      if (seg.hasCenterline) {
        stripeParts.push(buildDashedStripeGeometry(seg.curve, 0.078, 2.1, 2.3, 0.22, 4.4, 4.4));
      }
    });

    const mergedAsphaltGeo = mergeStaticGeometries(asphaltParts);
    const mergedCurbGeo = mergeStaticGeometries(curbParts);
    const mergedSidewalkGeo = mergeStaticGeometries(sidewalkParts);
    const mergedStripeGeo = mergeStaticGeometries(stripeParts);
    [...asphaltParts, ...curbParts, ...sidewalkParts, ...stripeParts].forEach((g) => g.dispose());

    const streetlights = sampleRoadStreetlights(segments);
    const roadSampler = createRoadSampler(segments);
    return {
      mergedAsphaltGeo,
      mergedCurbGeo,
      mergedSidewalkGeo,
      mergedStripeGeo,
      streetlights,
      roadSampler,
    };
  }, []);

  useEffect(() => {
    return () => {
      roadAssets.mergedAsphaltGeo.dispose();
      roadAssets.mergedCurbGeo.dispose();
      roadAssets.mergedSidewalkGeo.dispose();
      roadAssets.mergedStripeGeo.dispose();
    };
  }, [roadAssets]);

  const bollards = useMemo<Array<[number, number]>>(
    () => [
      [-2.8, 12.2], [2.8, 12.2], [-2.8, -5.2], [2.8, -5.2],
      [-8.5, 2.5], [8.5, 2.5], [-6.2, -3.6], [6.2, -3.6],
      [-6.2, 8.6], [6.2, 8.6], [-15.5, -9.2], [15.5, -9.2],
      [-16.0, 12.8], [16.0, 12.8], [-5.4, 30.8], [5.4, 30.8],
    ],
    [],
  );

  const courtyardLamps = useMemo<Array<[number, number]>>(
    () => [
      [-5.8, 0], [5.8, 0], [0, -5.6], [0, 5.6],
    ],
    [],
  );

  const roadColor = seasonPalette.snowCap ? '#5c6670' : isRain ? '#1e252e' : '#41464d';
  const curbColor = seasonPalette.snowCap ? '#d2dce6' : ARCHITECTURAL_COLORS.limestoneDark;
  const paverColor = seasonPalette.snowCap ? '#d6e0ea' : isRain ? '#b7b3a8' : '#e0d6c2';

  // Shared fixture geometries & materials for GPU instancing
  const fixtureGeos = useMemo(() => {
    const unitPlane = new THREE.PlaneGeometry(1, 1);
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const streetPole = new THREE.CylinderGeometry(0.07, 0.115, 5.5, 8);
    const bollardPost = new THREE.CylinderGeometry(0.11, 0.12, 0.96, 8);
    const bollardCap = new THREE.CylinderGeometry(0.12, 0.12, 0.16, 8);
    const courtPole = new THREE.CylinderGeometry(0.065, 0.085, 3.5, 8);
    const courtGlobe = new THREE.SphereGeometry(0.24, 12, 12);
    const gardenCurbGeo = new THREE.TorusGeometry(1.25, 0.14, 8, 20);
    gardenCurbGeo.rotateX(Math.PI / 2);
    const gardenBedGeo = new THREE.CylinderGeometry(1.14, 1.14, 0.2, 20);
    return { unitPlane, unitBox, streetPole, bollardPost, bollardCap, courtPole, courtGlobe, gardenCurbGeo, gardenBedGeo };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(fixtureGeos).forEach((g) => g.dispose());
    };
  }, [fixtureGeos]);

  const fixtureMats = useMemo(() => {
    const crosswalk = new THREE.MeshBasicMaterial({ color: '#f0efe8' });
    const darkSteel = new THREE.MeshStandardMaterial({ color: ARCHITECTURAL_COLORS.darkSteel, roughness: 0.5, metalness: 0.55 });
    const wood = new THREE.MeshStandardMaterial({
      color: seasonPalette.snowCap ? '#d8e2ec' : ARCHITECTURAL_COLORS.cedar,
      roughness: 0.8,
    });
    const streetLamp = new THREE.MeshStandardMaterial({
      color: streetFactor > 0.05 ? ARCHITECTURAL_COLORS.warmLamp : '#565d64',
      emissive: ARCHITECTURAL_COLORS.warmLamp,
      emissiveIntensity: streetFactor * 2.9,
    });
    const bollardLamp = new THREE.MeshStandardMaterial({
      color: pathFactor > 0.05 ? ARCHITECTURAL_COLORS.warmLamp : '#4a5056',
      emissive: ARCHITECTURAL_COLORS.warmLamp,
      emissiveIntensity: pathFactor * 2.5,
    });
    const courtLamp = new THREE.MeshStandardMaterial({
      color: courtFactor > 0.05 ? ARCHITECTURAL_COLORS.warmLamp : '#586066',
      emissive: ARCHITECTURAL_COLORS.warmLamp,
      emissiveIntensity: courtFactor * 2.6,
    });
    const streetPool = new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      opacity: streetFactor * 0.54,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pathPool = new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      opacity: pathFactor * 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const courtPool = new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      opacity: courtFactor * 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const quadPaver = new THREE.MeshStandardMaterial({
      map: seasonPalette.snowCap ? null : paverPbr.map,
      normalMap: seasonPalette.snowCap ? null : paverPbr.normalMap,
      roughnessMap: seasonPalette.snowCap ? null : paverPbr.roughnessMap,
      color: paverColor,
      roughness: isRain ? 0.45 : 0.8,
      metalness: isRain ? 0.14 : 0.02,
    });
    const gardenCurb = new THREE.MeshStandardMaterial({
      color: seasonPalette.snowCap ? '#d6e0ea' : ARCHITECTURAL_COLORS.limestone,
      roughness: 0.78,
    });
    const gardenMulch = new THREE.MeshStandardMaterial({
      map: seasonPalette.snowCap ? null : mulchPbr.map,
      normalMap: seasonPalette.snowCap ? null : mulchPbr.normalMap,
      roughnessMap: seasonPalette.snowCap ? null : mulchPbr.roughnessMap,
      color: seasonPalette.snowCap ? '#d8e3ee' : '#ffffff',
      roughness: 0.94,
    });
    return {
      crosswalk,
      darkSteel,
      wood,
      streetLamp,
      bollardLamp,
      courtLamp,
      streetPool,
      pathPool,
      courtPool,
      quadPaver,
      gardenCurb,
      gardenMulch,
    };
  }, [seasonPalette.snowCap, streetFactor, pathFactor, courtFactor, poolTex, paverPbr, mulchPbr, paverColor, isRain]);

  useEffect(() => {
    return () => {
      Object.values(fixtureMats).forEach((m) => m.dispose());
    };
  }, [fixtureMats]);

  const crosswalkPlacements = useMemo<InstancedPlacement[]>(() => {
    const out: InstancedPlacement[] = [];
    for (const x of [-2.8, -1.7, -0.6, 0.6, 1.7, 2.8]) {
      out.push({ position: [x, 0.084, 41.2], rotation: [-Math.PI / 2, 0, 0], scale: [0.62, 2.2, 1] });
    }
    for (const dz of [-2.1, -1.05, 0, 1.05, 2.1]) {
      out.push({ position: [-6.8, 0.084, 36.0 + dz], rotation: [-Math.PI / 2, 0, 0], scale: [2.1, 0.56, 1] });
      out.push({ position: [6.8, 0.084, 36.0 + dz], rotation: [-Math.PI / 2, 0, 0], scale: [2.1, 0.56, 1] });
    }
    for (const dz of [-1.8, -0.9, 0, 0.9, 1.8]) {
      out.push({
        position: [41.2 + dz * 0.55, 0.084, 22.8 - dz * 0.72],
        rotation: [-Math.PI / 2, 0, -0.66],
        scale: [2.0, 0.48, 1],
      });
    }
    return out;
  }, []);

  const benchPlacements = useMemo(() => {
    const seats: InstancedPlacement[] = [];
    const backs: InstancedPlacement[] = [];
    const legs: InstancedPlacement[] = [];
    for (let bIdx = 0; bIdx < 8; bIdx += 1) {
      const ang = (bIdx / 8) * Math.PI * 2 + Math.PI / 8;
      const bx = Math.cos(ang) * 8.4;
      const bz = Math.sin(ang) * 8.4;
      const rotY = -ang + Math.PI / 2;
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);

      seats.push({ position: [bx, 0.42, bz], rotation: [0, rotY, 0], scale: [1.65, 0.09, 0.52] });
      backs.push({
        position: [bx + -0.22 * sinR, 0.68, bz + -0.22 * cosR],
        rotation: [0.16, rotY, 0],
        scale: [1.65, 0.36, 0.07],
      });
      for (const lx of [-0.64, 0.64]) {
        legs.push({
          position: [bx + lx * cosR, 0.21, bz - lx * sinR],
          rotation: [0, rotY, 0],
          scale: [0.1, 0.42, 0.46],
        });
      }
    }
    return { seats, backs, legs };
  }, []);

  const streetlightPlacements = useMemo(() => {
    const poles: InstancedPlacement[] = [];
    const arms: InstancedPlacement[] = [];
    const heads: InstancedPlacement[] = [];
    const pools: InstancedPlacement[] = [];
    for (const sl of roadAssets.streetlights) {
      const cosR = Math.cos(sl.rotY);
      const sinR = Math.sin(sl.rotY);
      poles.push({ position: [sl.x, 2.75, sl.z], rotation: [0, sl.rotY, 0] });
      arms.push({
        position: [sl.x + 0.55 * sinR, 5.42, sl.z + 0.55 * cosR],
        rotation: [0, sl.rotY, 0],
        scale: [0.09, 0.09, 1.15],
      });
      heads.push({
        position: [sl.x + 1.05 * sinR, 5.34, sl.z + 1.05 * cosR],
        rotation: [0, sl.rotY, 0],
        scale: [0.42, 0.13, 0.62],
      });
      pools.push({
        position: [sl.x + 1.35 * sinR, 0.11, sl.z + 1.35 * cosR],
        rotation: [-Math.PI / 2, 0, 0],
        scale: [10.8, 10.8, 1],
      });
    }
    return { poles, arms, heads, pools };
  }, [roadAssets.streetlights]);

  const bollardPlacements = useMemo(() => {
    return {
      posts: bollards.map<InstancedPlacement>(([bx, bz]) => ({ position: [bx, 0.48, bz] })),
      caps: bollards.map<InstancedPlacement>(([bx, bz]) => ({ position: [bx, 0.88, bz] })),
      pools: bollards.map<InstancedPlacement>(([bx, bz]) => ({
        position: [bx, 0.1, bz],
        rotation: [-Math.PI / 2, 0, 0],
        scale: [4.4, 4.4, 1],
      })),
    };
  }, [bollards]);

  const courtLampPlacements = useMemo(() => {
    return {
      poles: courtyardLamps.map<InstancedPlacement>(([lx, lz]) => ({ position: [lx, 1.75, lz] })),
      globes: courtyardLamps.map<InstancedPlacement>(([lx, lz]) => ({ position: [lx, 3.62, lz] })),
      pools: courtyardLamps.map<InstancedPlacement>(([lx, lz]) => ({
        position: [lx, 0.12, lz],
        rotation: [-Math.PI / 2, 0, 0],
        scale: [7.2, 7.2, 1],
      })),
    };
  }, [courtyardLamps]);

  const gardenBedPlacements = useMemo(() => {
    const curbs: InstancedPlacement[] = [];
    const beds: InstancedPlacement[] = [];
    for (let i = 0; i < 8; i += 1) {
      const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const gx = Math.cos(ang) * 14.2;
      const gz = Math.sin(ang) * 14.2;
      curbs.push({ position: [gx, 0.13, gz] });
      beds.push({ position: [gx, 0.11, gz] });
    }
    return { curbs, beds };
  }, []);

  return (
    <group name="campus-grounds">
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[380, 380]} />
        <meshStandardMaterial
          map={lawnTex}
          normalMap={seasonPalette.snowCap ? null : turfPbr.normalMap}
          roughnessMap={seasonPalette.snowCap ? null : turfPbr.roughnessMap}
          color="#ffffff"
          roughness={isRain ? 0.56 : 0.94}
        />
      </mesh>

      {/* Continuous Merged Parametric 3D Road Network */}
      <group
        name="campus-road-network"
        onClick={(e) => {
          e.stopPropagation();
          onSelectZone('lzn-campus-streets');
        }}
      >
        <mesh geometry={roadAssets.mergedSidewalkGeo} receiveShadow>
          <meshStandardMaterial
            map={seasonPalette.snowCap ? null : paverPbr.map}
            normalMap={seasonPalette.snowCap ? null : paverPbr.normalMap}
            roughnessMap={seasonPalette.snowCap ? null : paverPbr.roughnessMap}
            color={paverColor}
            roughness={0.86}
          />
        </mesh>
        <mesh geometry={roadAssets.mergedAsphaltGeo} receiveShadow>
          <meshStandardMaterial
            map={seasonPalette.snowCap ? null : asphaltPbr.map}
            normalMap={seasonPalette.snowCap ? null : asphaltPbr.normalMap}
            roughnessMap={seasonPalette.snowCap ? null : asphaltPbr.roughnessMap}
            color={seasonPalette.snowCap ? roadColor : isRain ? '#6c7782' : '#d2d7dc'}
            roughness={isRain ? 0.14 : 0.86}
            metalness={isRain ? 0.30 : 0.04}
          />
        </mesh>
        <mesh geometry={roadAssets.mergedCurbGeo} receiveShadow>
          <meshStandardMaterial color={curbColor} roughness={0.8} />
        </mesh>
        <mesh geometry={roadAssets.mergedStripeGeo}>
          <meshBasicMaterial color="#e7e6dd" />
        </mesh>

        {/* Seamless Rounded T-Junction Apron */}
        <mesh position={[0, 0.059, 36.2]} receiveShadow>
          <cylinderGeometry args={[6.4, 6.4, 0.012, 24]} />
          <meshStandardMaterial
            color={roadColor}
            roughness={isRain ? 0.14 : 0.88}
            metalness={isRain ? 0.28 : 0.02}
          />
        </mesh>

        {/* Instanced Zebra Crosswalks */}
        <InstancedPrimitives
          geometry={fixtureGeos.unitPlane}
          material={fixtureMats.crosswalk}
          placements={crosswalkPlacements}
        />
      </group>

      {/* Expanded Open Central Academic Quadrangle (31m open span between Library at -22.8 and Admin Hall at +23.6) */}
      <group
        position={[0, 0, 2.9]}
        onClick={(e) => {
          e.stopPropagation();
          onSelectZone('lzn-campus-courtyard');
        }}
      >
        {/* Expansive open manicured quad lawn */}
        <mesh position={[0, 0.025, 0]} receiveShadow>
          <cylinderGeometry args={[16.8, 16.8, 0.04, 44]} />
          <meshStandardMaterial
            map={lawnTex}
            normalMap={seasonPalette.snowCap ? null : turfPbr.normalMap}
            roughnessMap={seasonPalette.snowCap ? null : turfPbr.roughnessMap}
            color="#fbfaf6"
            roughness={isRain ? 0.58 : 0.92}
          />
        </mesh>
        {/* Circular limestone ring promenade */}
        <mesh position={[0, 0.048, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={fixtureMats.quadPaver}>
          <ringGeometry args={[9.8, 12.0, 48]} />
        </mesh>
        {/* North-south axial promenade linking Library portico steps (-12.6) & Admin Hall north steps (+18.4) */}
        <mesh position={[0, 0.052, 0]} receiveShadow material={fixtureMats.quadPaver}>
          <boxGeometry args={[3.6, 0.04, 31.4]} />
        </mesh>
        {/* Symmetrical intersecting diagonal X walkways */}
        <mesh position={[0, 0.05, 0]} rotation={[0, Math.PI / 4, 0]} receiveShadow material={fixtureMats.quadPaver}>
          <boxGeometry args={[2.45, 0.038, 34.0]} />
        </mesh>
        <mesh position={[0, 0.05, 0]} rotation={[0, -Math.PI / 4, 0]} receiveShadow material={fixtureMats.quadPaver}>
          <boxGeometry args={[2.45, 0.038, 34.0]} />
        </mesh>
        {/* Symmetrical east-west walkway */}
        <mesh position={[0, 0.049, 0]} receiveShadow material={fixtureMats.quadPaver}>
          <boxGeometry args={[36.0, 0.034, 2.3]} />
        </mesh>
        {/* Central fountain stone plaza */}
        <mesh position={[0, 0.064, 0]} receiveShadow material={fixtureMats.quadPaver}>
          <cylinderGeometry args={[5.8, 6.0, 0.09, 36]} />
        </mesh>
        {/* Landscaped Quad Curbed Flowerbeds & Bark Mulch */}
        <InstancedPrimitives
          geometry={fixtureGeos.gardenCurbGeo}
          material={fixtureMats.gardenCurb}
          placements={gardenBedPlacements.curbs}
          castShadow
          receiveShadow
        />
        <InstancedPrimitives
          geometry={fixtureGeos.gardenBedGeo}
          material={fixtureMats.gardenMulch}
          placements={gardenBedPlacements.beds}
          receiveShadow
        />
        <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[2.45, 2.65, 0.56, 24]} />
          <meshStandardMaterial color={ARCHITECTURAL_COLORS.limestone} roughness={0.74} />
        </mesh>
        <mesh position={[0, 0.64, 0]}>
          <cylinderGeometry args={[2.1, 2.1, 0.06, 20]} />
          <meshStandardMaterial
            color={seasonPalette.snowCap ? '#cfe2f0' : '#4a8ea8'}
            roughness={seasonPalette.snowCap ? 0.8 : 0.15}
            metalness={0.25}
          />
        </mesh>
        {/* Instanced Courtyard Benches & Lamps */}
        <InstancedPrimitives
          geometry={fixtureGeos.unitBox}
          material={fixtureMats.wood}
          placements={benchPlacements.seats}
          castShadow={detailTier !== 'low'}
          receiveShadow
        />
        <InstancedPrimitives
          geometry={fixtureGeos.unitBox}
          material={fixtureMats.wood}
          placements={benchPlacements.backs}
          castShadow={detailTier !== 'low'}
        />
        <InstancedPrimitives
          geometry={fixtureGeos.unitBox}
          material={fixtureMats.darkSteel}
          placements={benchPlacements.legs}
          castShadow={detailTier !== 'low'}
        />
        <InstancedPrimitives
          geometry={fixtureGeos.courtPole}
          material={fixtureMats.darkSteel}
          placements={courtLampPlacements.poles}
          castShadow={detailTier !== 'low'}
        />
        <InstancedPrimitives
          geometry={fixtureGeos.courtGlobe}
          material={fixtureMats.courtLamp}
          placements={courtLampPlacements.globes}
        />
        {courtFactor > 0.05 && (
          <InstancedPrimitives
            geometry={fixtureGeos.unitPlane}
            material={fixtureMats.courtPool}
            placements={courtLampPlacements.pools}
          />
        )}
      </group>

      {/* Multi-Species Procedural 4-Season Vegetation (Bare Winter Branches, Fall Litter, Spring Blooms) */}
      <CampusVegetation
        season={season}
        dayOfYear={dayOfYear}
        seasonPalette={seasonPalette}
        roadSampler={roadAssets.roadSampler}
        reducedMotion={reducedMotion}
        castFoliageShadow={detailTier !== 'low'}
      />

      {/* Instanced Road-Network Streetlights */}
      <group name="campus-streetlights">
        <InstancedPrimitives
          geometry={fixtureGeos.streetPole}
          material={fixtureMats.darkSteel}
          placements={streetlightPlacements.poles}
          castShadow={detailTier !== 'low'}
          onClick={() => onSelectZone('lzn-campus-streets')}
        />
        <InstancedPrimitives
          geometry={fixtureGeos.unitBox}
          material={fixtureMats.darkSteel}
          placements={streetlightPlacements.arms}
          castShadow={detailTier !== 'low'}
          onClick={() => onSelectZone('lzn-campus-streets')}
        />
        <InstancedPrimitives
          geometry={fixtureGeos.unitBox}
          material={fixtureMats.streetLamp}
          placements={streetlightPlacements.heads}
          onClick={() => onSelectZone('lzn-campus-streets')}
        />
        {streetFactor > 0.05 && (
          <InstancedPrimitives
            geometry={fixtureGeos.unitPlane}
            material={fixtureMats.streetPool}
            placements={streetlightPlacements.pools}
          />
        )}
      </group>

      {/* Instanced Pedestrian Pathway Bollards */}
      <group name="campus-bollards">
        <InstancedPrimitives
          geometry={fixtureGeos.bollardPost}
          material={fixtureMats.darkSteel}
          placements={bollardPlacements.posts}
          castShadow={detailTier !== 'low'}
          onClick={() => onSelectZone('lzn-campus-pathways')}
        />
        <InstancedPrimitives
          geometry={fixtureGeos.bollardCap}
          material={fixtureMats.bollardLamp}
          placements={bollardPlacements.caps}
          onClick={() => onSelectZone('lzn-campus-pathways')}
        />
        {pathFactor > 0.05 && (
          <InstancedPrimitives
            geometry={fixtureGeos.unitPlane}
            material={fixtureMats.pathPool}
            placements={bollardPlacements.pools}
          />
        )}
      </group>
    </group>
  );
}
