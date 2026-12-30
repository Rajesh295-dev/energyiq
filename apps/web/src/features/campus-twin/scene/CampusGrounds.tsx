import { useEffect, useMemo, useState } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Season } from '../../../types/api';
import type { SeasonVisualPalette } from '../environment/seasons';
import { loadCc0PbrBundle, loadDemoPbrBundle, type Cc0PbrBundle } from '../lib/pbrAssets';
import { resolveRenderDiagnosticSpec } from '../lib/renderingConfig';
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
  buildSolidOffsetLineGeometry,
  sampleRoadStreetlights,
  type PointExclusionFn,
} from './roadNetwork';
import { CampusVegetation } from './vegetation/CampusVegetation';
import { buildCampusTrees, createRoadSampler, isInsideAnyZone, minDistanceToRoadEdge, BUILDING_EXCLUSION_ZONES } from './vegetation/treeSpecs';
import { LAKE_CENTER, sampleWorldElevation, warpWorldCoord } from './surroundingWorldData';
import {
  buildElevatedDashedLineGeometry,
  buildElevatedRibbonGeometry,
  buildElevatedSolidOffsetLineGeometry,
  getSecondaryRoadCurve,
  sampleSecondaryRoad,
  SECONDARY_ROAD_HALF_WIDTH,
  SECONDARY_ROAD_JUNCTION,
  SECONDARY_ROAD_LANE_OFFSET,
  SECONDARY_ROAD_LENGTH,
} from './secondaryAccessRoad';

function buildExtendedTerrainGeometry(segments = 128): THREE.BufferGeometry {
  const cols = segments + 1;
  const positions = new Float32Array(cols * cols * 3);
  const uvs = new Float32Array(cols * cols * 2);
  const indices = new Uint32Array(segments * segments * 6);

  for (let iz = 0; iz < cols; iz += 1) {
    const vz = (iz / segments) * 2 - 1;
    const z = warpWorldCoord(vz);
    for (let ix = 0; ix < cols; ix += 1) {
      const vx = (ix / segments) * 2 - 1;
      const x = warpWorldCoord(vx);
      const y = sampleWorldElevation(x, z);
      const idx = iz * cols + ix;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      uvs[idx * 2] = x * 0.04;
      uvs[idx * 2 + 1] = z * 0.04;
    }
  }

  let ptr = 0;
  for (let iz = 0; iz < segments; iz += 1) {
    for (let ix = 0; ix < segments; ix += 1) {
      const a = iz * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  return geo;
}

interface CampusGroundsProps {
  season: Season;
  dayOfYear: number;
  daylightFactor?: number;
  sunPosition?: [number, number, number];
  sunColor?: string;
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
  daylightFactor = 1,
  sunPosition = [4.5, 75.4, 52.5],
  sunColor = '#ffd685',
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
  const extendedTerrainGeo = useMemo(() => buildExtendedTerrainGeometry(148), []);
  useEffect(() => () => extendedTerrainGeo.dispose(), [extendedTerrainGeo]);
  const asphaltPbr = useMemo(() => createAsphaltPbrMaps(anisotropy), [anisotropy]);
  const paverPbr = useMemo(() => createConcretePaverPbrMaps(anisotropy), [anisotropy]);
  const turfPbr = useMemo(() => createTurfPbrMaps(anisotropy), [anisotropy]);
  const mulchPbr = useMemo(() => createGardenMulchPbrMaps(anisotropy), [anisotropy]);
  const lawnTex = useMemo(
    () => createSeasonalLawnTexture(seasonPalette.lawnBase, seasonPalette.lawnPatchA, seasonPalette.lawnPatchB),
    [seasonPalette.lawnBase, seasonPalette.lawnPatchA, seasonPalette.lawnPatchB],
  );
  useEffect(() => () => lawnTex.dispose(), [lawnTex]);
  const { invalidate } = useThree();
  const [cc0Ground, setCc0Ground] = useState<{
    grass: Cc0PbrBundle | null;
    asphalt: Cc0PbrBundle | null;
    concrete: Cc0PbrBundle | null;
    mulch: Cc0PbrBundle | null;
    snow: Cc0PbrBundle | null;
    demoGrassSun: Cc0PbrBundle | null;
    demoGrassDeep: Cc0PbrBundle | null;
    demoConcrete: Cc0PbrBundle | null;
    demoPaving: Cc0PbrBundle | null;
  }>({
    grass: null,
    asphalt: null,
    concrete: null,
    mulch: null,
    snow: null,
    demoGrassSun: null,
    demoGrassDeep: null,
    demoConcrete: null,
    demoPaving: null,
  });

  const diagSpec = useMemo(() => resolveRenderDiagnosticSpec(), []);

  useEffect(() => {
    let cancelled = false;
    const isDemo = diagSpec.demoAreaUpgrades;
    Promise.allSettled([
      loadCc0PbrBundle('campus_lawn', 48, 48, anisotropy),
      loadCc0PbrBundle('asphalt_02', 2, 6, anisotropy),
      loadCc0PbrBundle('concrete_floor_02', 2, 5, anisotropy),
      loadCc0PbrBundle('forest_floor', 2, 2, anisotropy),
      loadCc0PbrBundle('snow_02', 24, 24, anisotropy),
      isDemo ? loadDemoPbrBundle('grass_005', 48, 48, anisotropy) : Promise.resolve(null),
      isDemo ? loadDemoPbrBundle('grass_001', 36, 36, anisotropy) : Promise.resolve(null),
      isDemo ? loadDemoPbrBundle('concrete_034', 2, 4, anisotropy) : Promise.resolve(null),
      isDemo ? loadDemoPbrBundle('paving_092', 4, 4, anisotropy) : Promise.resolve(null),
    ]).then(([g, a, c, m, s, dgs, dgd, dc, dp]) => {
      if (cancelled) return;
      setCc0Ground({
        grass: g.status === 'fulfilled' ? g.value : null,
        asphalt: a.status === 'fulfilled' ? a.value : null,
        concrete: c.status === 'fulfilled' ? c.value : null,
        mulch: m.status === 'fulfilled' ? m.value : null,
        snow: s.status === 'fulfilled' ? s.value : null,
        demoGrassSun: dgs.status === 'fulfilled' ? dgs.value : null,
        demoGrassDeep: dgd.status === 'fulfilled' ? dgd.value : null,
        demoConcrete: dc.status === 'fulfilled' ? dc.value : null,
        demoPaving: dp.status === 'fulfilled' ? dp.value : null,
      });
      invalidate();
    });
    return () => {
      cancelled = true;
    };
  }, [anisotropy, invalidate, diagSpec.demoAreaUpgrades]);

  // Campus-wide PBR lawn/snow terrain with preserved real grass albedo, multi-scale FBM drift,
  // analytic building-foundation contact AO, rain wet sheen, and natural winter snow shading.
  const terrainMat = useMemo(() => {
    const isSnow = seasonPalette.snowCap;
    const isWinterDormant = season === 'WINTER' && !isSnow;
    const strip = diagSpec.stripShaderTints;
    const useDemoGrass = Boolean(
      diagSpec.demoAreaUpgrades && !isSnow && cc0Ground.demoGrassSun && cc0Ground.demoGrassDeep,
    );
    const mat = new THREE.MeshStandardMaterial({
      color: isSnow ? '#eef4fa' : '#ffffff',
      map: isSnow ? (cc0Ground.snow?.map ?? null) : (cc0Ground.grass?.map ?? lawnTex),
      normalMap: isSnow
        ? (cc0Ground.snow?.normalMap ?? null)
        : useDemoGrass
          ? (cc0Ground.demoGrassSun?.normalMap ?? cc0Ground.grass?.normalMap ?? turfPbr.normalMap)
          : (cc0Ground.grass?.normalMap ?? turfPbr.normalMap),
      normalScale: new THREE.Vector2(isSnow ? 0.90 : 1.15, isSnow ? 0.90 : 1.15),
      aoMap: isSnow || strip || useDemoGrass ? null : (cc0Ground.grass?.armMap ?? null),
      aoMapIntensity: strip || useDemoGrass ? 0.0 : 0.45,
      roughnessMap: isSnow
        ? (cc0Ground.snow?.armMap ?? null)
        : useDemoGrass
          ? (cc0Ground.demoGrassSun?.armMap ?? turfPbr.roughnessMap)
          : (cc0Ground.grass?.armMap ?? turfPbr.roughnessMap),
      roughness: isSnow ? 0.92 : isRain ? 0.64 : 1.0,
      metalness: 0.0,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uPatchWarm = { value: new THREE.Color(seasonPalette.lawnPatchA) };
      shader.uniforms.uPatchDeep = { value: new THREE.Color(seasonPalette.lawnPatchB) };
      shader.uniforms.uIsSnow = { value: isSnow ? 1.0 : 0.0 };
      shader.uniforms.uIsRain = { value: isRain && !isSnow ? 1.0 : 0.0 };
      shader.uniforms.uIsWinterDormant = { value: isWinterDormant ? 1.0 : 0.0 };
      shader.uniforms.uIsSummer = { value: season === 'SUMMER' ? 1.0 : 0.0 };
      shader.uniforms.uIsFall = { value: season === 'FALL' ? 1.0 : 0.0 };
      shader.uniforms.uUsePhotoRgb = { value: cc0Ground.grass && !isSnow ? 1.0 : 0.0 };
      shader.uniforms.uStripTints = { value: strip ? 1.0 : 0.0 };
      shader.uniforms.uUseDemoGrass = { value: useDemoGrass ? 1.0 : 0.0 };
      shader.uniforms.uDemoGrassSun = { value: cc0Ground.demoGrassSun?.map ?? cc0Ground.grass?.map ?? lawnTex };
      shader.uniforms.uDemoGrassDeep = { value: cc0Ground.demoGrassDeep?.map ?? cc0Ground.grass?.map ?? lawnTex };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTerrainWorldPos;')
        .replace(
          '#include <worldpos_vertex>',
          '#include <worldpos_vertex>\nvTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vTerrainWorldPos;
           uniform vec3 uPatchWarm;
           uniform vec3 uPatchDeep;
           uniform float uIsSnow;
           uniform float uIsRain;
           uniform float uIsWinterDormant;
           uniform float uIsSummer;
           uniform float uIsFall;
           uniform float uUsePhotoRgb;
           uniform float uStripTints;
           uniform float uUseDemoGrass;
           uniform sampler2D uDemoGrassSun;
           uniform sampler2D uDemoGrassDeep;
           float tHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
           float tNoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
             return mix(mix(tHash(i),tHash(i+vec2(1.,0.)),f.x), mix(tHash(i+vec2(0.,1.)),tHash(i+vec2(1.,1.)),f.x), f.y); }
           float rectSdf(vec2 p, vec2 bMin, vec2 bMax) {
             vec2 c = (bMin + bMax) * 0.5;
             vec2 h = (bMax - bMin) * 0.5;
             vec2 d = abs(p - c) - h;
             return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
           }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           vec2 wp = vTerrainWorldPos.xz;
           float m1 = tNoise(wp * 0.042);
           float m2 = tNoise(wp * 0.13 + vec2(9.2, -4.1));
           float m3 = tNoise(wp * 0.37 + vec2(-3.7, 7.3));
           float macro = clamp(m1 * 0.58 + m2 * 0.30 + m3 * 0.12, 0.0, 1.0);

           // Analytic building-foundation contact AO (zero extra passes/draw calls!)
           float bDist = rectSdf(wp, vec2(-54.5, -8.5), vec2(-33.5, 10.5)); // Engineering
           bDist = min(bDist, rectSdf(wp, vec2(-48.5, -31.5), vec2(-27.5, -14.5))); // Science
           bDist = min(bDist, rectSdf(wp, vec2(-7.5, -50.5), vec2(16.5, -34.5))); // Research Lab
           bDist = min(bDist, rectSdf(wp, vec2(-9.5, -31.3), vec2(9.5, -13.3))); // Library
           bDist = min(bDist, rectSdf(wp, vec2(-11.5, 18.1), vec2(11.5, 30.1))); // Admin Hall
           bDist = min(bDist, rectSdf(wp, vec2(-31.5, -47.5), vec2(-12.5, -34.5))); // North Res
           bDist = min(bDist, rectSdf(wp, vec2(20.5, -43.5), vec2(39.5, -30.5))); // South Res
           bDist = min(bDist, rectSdf(wp, vec2(23.5, -19.5), vec2(46.5, -2.5))); // Sports
           bDist = min(bDist, rectSdf(wp, vec2(-10.5, 51.2), vec2(10.5, 55.6))); // Gate piers
           float foundationAo = mix(0.80, 1.0, smoothstep(-0.2, 3.0, bDist));

           // Gentle perimeter woodland floor shading beneath outer forest canopy
           float radialDist = length(wp * vec2(0.85, 1.05));
           float woodlandShade = mix(1.0, 0.89, smoothstep(60.0, 96.0, radialDist));

           if (uIsSnow > 0.5) {
             // Crisp sunlit snowdrift relief with cool blue-shadowed hollows
             vec3 driftCol = mix(vec3(0.80, 0.87, 0.94), vec3(0.98, 0.99, 1.0), macro * 0.78 + 0.14);
             diffuseColor.rgb = mix(diffuseColor.rgb * 1.10, driftCol, 0.48) * mix(0.86, 1.0, foundationAo) * mix(0.92, 1.0, woodlandShade);
           } else if (uStripTints < 0.5) {
             vec3 seasonalTint = mix(uPatchDeep, uPatchWarm, macro);
             // Subtle dry soil/mulch edge around foundations and woodland perimeter
             float soilEdge = (1.0 - smoothstep(0.0, 1.4, bDist)) * 0.18 + smoothstep(62.0, 98.0, radialDist) * 0.14;
             vec3 earthCol = vec3(0.27, 0.22, 0.16);
             vec3 finalGrass;

             if (uUseDemoGrass > 0.5) {
               // Campus-wide dual-rotated CC0 turf (eliminates seam & grid tiling) with independent saturation restraint
               vec2 wpRot = vec2(wp.x * 0.80 - wp.y * 0.60, wp.x * 0.60 + wp.y * 0.80);
               vec3 dSun = texture2D(uDemoGrassSun, wp * 0.132).rgb;
               vec3 dDeep = texture2D(uDemoGrassDeep, wpRot * 0.092).rgb;
               vec3 baseTurf = mix(dDeep * vec3(0.86, 0.93, 0.82), dSun * vec3(0.90, 0.95, 0.85), macro * 0.72 + m3 * 0.28);
               // Gentle seasonal hue shift while avoiding muddy olive or neon lime
               baseTurf = mix(baseTurf, baseTurf * vec3(0.88, 0.95, 0.86) + seasonalTint * 0.14, uIsSummer * 0.55);
               baseTurf = mix(baseTurf, baseTurf * vec3(1.06, 0.94, 0.76) + seasonalTint * 0.16, uIsFall * 0.65);
               baseTurf = mix(baseTurf, baseTurf * vec3(1.12, 0.95, 0.72), uIsWinterDormant * 0.72);
               // Independent grass saturation calibration (natural turf separate from sunlight warmth)
               float gLuma = dot(baseTurf, vec3(0.2126, 0.7152, 0.0722));
               float satKeep = mix(0.74, 0.78, uIsSummer);
               baseTurf = mix(vec3(gLuma), baseTurf, satKeep);
               // Subtle manicured mowing bands across the central academic quadrangle
               float quadDist = length(wp - vec2(0.0, 2.9));
               float quadMask = 1.0 - smoothstep(14.5, 17.5, quadDist);
               float stripe = smoothstep(-0.25, 0.25, sin((wp.x * 0.72 + wp.y * 0.69) * 1.45));
               baseTurf *= mix(1.0, mix(0.968, 1.032, stripe), quadMask);
               // Grounded soil/mulch border blend & gentle rain darkening
               baseTurf = mix(baseTurf, earthCol, soilEdge * (0.50 + 0.50 * m2));
               baseTurf *= mix(1.0, 0.78, uIsRain);
               finalGrass = baseTurf * foundationAo * woodlandShade * (0.93 + 0.13 * m2);
             } else {
               vec3 photoBlended = diffuseColor.rgb * mix(vec3(1.02, 1.12, 0.90), seasonalTint * 2.55, 0.44);
               float microLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
               vec3 fallbackTone = seasonalTint * mix(0.82, 1.20, clamp(microLum * 1.40, 0.0, 1.0));
               vec3 grassCol = mix(fallbackTone, photoBlended, uUsePhotoRgb);
               grassCol = mix(grassCol, grassCol * vec3(1.12, 0.95, 0.72) + seasonalTint * 0.12, uIsWinterDormant * 0.70);
               float gLuma = dot(grassCol, vec3(0.2126, 0.7152, 0.0722));
               grassCol = mix(vec3(gLuma), grassCol, 0.78);
               grassCol = mix(grassCol, earthCol, soilEdge * (0.52 + 0.48 * m2));
               grassCol *= mix(1.0, 0.78, uIsRain);
               finalGrass = grassCol * foundationAo * woodlandShade * (0.92 + 0.14 * m2);
             }
             // Distant East natural lake narrow damp bank & submerged bed tint
             vec2 lakeV = vec2((wp.x - ${LAKE_CENTER.x.toFixed(1)}) * 1.12, (wp.y - ${LAKE_CENTER.z.toFixed(1)}) * 0.72);
             float nearLake = 1.0 - smoothstep(52.0, 86.0, length(lakeV));
             if (nearLake > 0.001 && vTerrainWorldPos.y < 0.28) {
               float shoreMask = nearLake * (1.0 - smoothstep(-0.34, 0.26, vTerrainWorldPos.y));
               vec3 dryBank = vec3(0.46, 0.42, 0.33);
               vec3 wetBed = vec3(0.18, 0.19, 0.16);
               vec3 shoreCol = mix(wetBed, dryBank, smoothstep(-0.78, 0.04, vTerrainWorldPos.y));
               finalGrass = mix(finalGrass, shoreCol, shoreMask * 0.88);
             }
             // Subtle hillside depth variation on distant rolling terrain (keeps campus focal point crisp)
             float hillElev = smoothstep(3.5, 34.0, vTerrainWorldPos.y);
             finalGrass *= mix(vec3(1.0), vec3(0.84, 0.90, 0.82), hillElev * 0.65);
             diffuseColor.rgb = finalGrass;
           }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           if (uIsRain > 0.5) {
             float damp = smoothstep(0.38, 0.74, tNoise(vTerrainWorldPos.xz * 0.19 + vec2(3.1, -5.2)));
             roughnessFactor = mix(0.66, 0.26, damp);
           } else if (uIsSnow < 0.5) {
             float roughVar = tNoise(vTerrainWorldPos.xz * 0.11 + vec2(-6.3, 2.8));
             roughnessFactor = clamp(roughnessFactor * (0.88 + 0.18 * roughVar), 0.78, 0.98);
           }`,
        );
    };
    mat.customProgramCacheKey = () =>
      `cc0-terrain-v9-${season}-${isSnow ? 'snow' : isWinterDormant ? 'wdorm' : isRain ? 'rain' : 'dry'}-${cc0Ground.grass ? 'p' : 'f'}-${strip ? 's' : 't'}-${useDemoGrass ? 'd' : '0'}`;
    return mat;
  }, [
    season,
    seasonPalette.snowCap,
    seasonPalette.lawnPatchA,
    seasonPalette.lawnPatchB,
    cc0Ground.grass,
    cc0Ground.snow,
    cc0Ground.demoGrassSun,
    cc0Ground.demoGrassDeep,
    lawnTex,
    turfPbr,
    isRain,
    diagSpec.stripShaderTints,
    diagSpec.demoAreaUpgrades,
  ]);

  // Controlled Phase B / Demo Area asphalt material for `approach_south` + T-junction apron
  const sliceAsphaltMat = useMemo(() => {
    const isSnow = seasonPalette.snowCap;
    const strip = diagSpec.stripShaderTints;
    const isArchDemo = diagSpec.demoAreaUpgrades;
    const mat = new THREE.MeshStandardMaterial({
      color: isSnow ? '#6c7782' : isRain ? '#6c7782' : strip ? '#ffffff' : isArchDemo ? '#b2bac4' : '#e6e8ec',
      map: isSnow ? null : (cc0Ground.asphalt?.map ?? asphaltPbr.map),
      normalMap: isSnow ? (cc0Ground.snow?.normalMap ?? null) : (cc0Ground.asphalt?.normalMap ?? asphaltPbr.normalMap),
      normalScale: new THREE.Vector2(isRain ? 0.55 : 0.78, isRain ? 0.55 : 0.78),
      aoMap: isSnow || strip || isArchDemo ? null : (cc0Ground.asphalt?.armMap ?? null),
      aoMapIntensity: strip || isArchDemo ? 0.0 : 0.58,
      roughnessMap: isSnow ? null : (cc0Ground.asphalt?.armMap ?? asphaltPbr.roughnessMap),
      roughness: isSnow ? 0.88 : isRain ? 0.28 : 0.94,
      metalness: isRain ? 0.22 : 0.04,
    });
    if (isRain && !isSnow) {
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vRoadWPos;')
          .replace(
            '#include <worldpos_vertex>',
            '#include <worldpos_vertex>\nvRoadWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
             varying vec3 vRoadWPos;
             float rHash(vec2 p){ return fract(sin(dot(p, vec2(41.7, 289.1))) * 15731.3); }
             float rNoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
               return mix(mix(rHash(i),rHash(i+vec2(1.,0.)),f.x), mix(rHash(i+vec2(0.,1.)),rHash(i+vec2(1.,1.)),f.x), f.y); }`,
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
             float puddle = smoothstep(0.42, 0.72, rNoise(vRoadWPos.xz * 0.28));
             roughnessFactor = mix(0.42, 0.06, puddle);`,
          );
      };
      mat.customProgramCacheKey = () => 'slice-asphalt-wet-puddles';
    }
    return mat;
  }, [seasonPalette.snowCap, isRain, cc0Ground.asphalt, cc0Ground.snow, asphaltPbr, diagSpec.stripShaderTints, diagSpec.demoAreaUpgrades]);

  useEffect(() => () => terrainMat.dispose(), [terrainMat]);
  useEffect(() => () => sliceAsphaltMat.dispose(), [sliceAsphaltMat]);

  useEffect(() => {
    return () => {
      poolTex.dispose();
      asphaltPbr.dispose();
      paverPbr.dispose();
      turfPbr.dispose();
      mulchPbr.dispose();
    };
  }, [poolTex, asphaltPbr, paverPbr, turfPbr, mulchPbr]);

  const roadAssets = useMemo(() => {
    const segments = buildRoadNetwork();
    const asphaltParts: THREE.BufferGeometry[] = [];
    const curbParts: THREE.BufferGeometry[] = [];
    const sidewalkParts: THREE.BufferGeometry[] = [];
    const whiteLineParts: THREE.BufferGeometry[] = [];
    const yellowLineParts: THREE.BufferGeometry[] = [];

    // Junction / driveway exclusions keep curbs & lane markings out of intersections and zebra bars
    const isInCurbCut: PointExclusionFn = (x, z) => {
      if (Math.hypot(x - 0, z - 36.2) < 6.4) return true; // Founders T-junction
      if (Math.hypot(x - -19.0, z - 38.6) < 4.4) return true; // EV Hub A / Solar Canopy east turnoff
      if (Math.hypot(x - -45.5, z - 40.6) < 4.0) return true; // Solar Canopy west merge
      if (Math.hypot(x - 41.2, z - 22.6) < 4.1) return true; // EV Hub B turnoff
      if (Math.hypot(x - -66.5, z - 22.5) < 3.6) return true; // Utility service turnoff
      // Secondary campus access road junction mouth (outer east curb & sidewalk only — keep Sports Center inner edge intact)
      if (x > SECONDARY_ROAD_JUNCTION.x + 0.4 && Math.hypot(x - SECONDARY_ROAD_JUNCTION.x, z - SECONDARY_ROAD_JUNCTION.z) < 7.6) {
        return true;
      }
      return false;
    };

    const isInMarkingClearance: PointExclusionFn = (x, z) => {
      if (Math.hypot(x - 0, z - 36.2) < 7.1) return true; // T-junction interior & stop bars
      if (Math.abs(x) < 4.8 && z > 39.2 && z < 43.2) return true; // South zebra crosswalk
      if (Math.abs(x - -6.8) < 1.8 && z > 33.2 && z < 38.8) return true; // West zebra crosswalk
      if (Math.abs(x - 6.8) < 1.8 && z > 33.2 && z < 38.8) return true; // East zebra crosswalk
      if (Math.hypot(x - 41.2, z - 22.6) < 3.4) return true; // EV Hub B crosswalk & turn
      if (Math.hypot(x - 2.0, z - -53.0) < 2.6) return true; // North research crossing
      return false;
    };

    segments.forEach((seg) => {
      const halfW = seg.width / 2;
      const curbW = 0.24;
      asphaltParts.push(buildRibbonGeometry(seg.curve, seg.samples, -halfW, halfW, 0.06, 0.06));
      if (seg.hasCurbs) {
        curbParts.push(
          buildRibbonGeometry(seg.curve, seg.samples, -halfW - curbW, -halfW + 0.02, 0.118, 0.05, isInCurbCut),
        );
        curbParts.push(
          buildRibbonGeometry(seg.curve, seg.samples, halfW - 0.02, halfW + curbW, 0.118, 0.05, isInCurbCut),
        );
      }
      if (seg.hasSidewalk) {
        sidewalkParts.push(
          buildRibbonGeometry(
            seg.curve,
            seg.samples,
            -halfW - curbW - seg.sidewalkWidth,
            -halfW - curbW + 0.03,
            0.098,
            0.08,
            isInCurbCut,
          ),
        );
        sidewalkParts.push(
          buildRibbonGeometry(
            seg.curve,
            seg.samples,
            halfW + curbW - 0.03,
            halfW + curbW + seg.sidewalkWidth,
            0.098,
            0.08,
            isInCurbCut,
          ),
        );
      }
      if (seg.hasCenterline) {
        if (seg.id === 'approach_south') {
          // Double solid muted-amber centerline along the two-lane entrance boulevard
          yellowLineParts.push(
            buildSolidOffsetLineGeometry(seg.curve, seg.samples, 0.068, -0.16, 0.13, 0.8, 0.6, isInMarkingClearance),
          );
          yellowLineParts.push(
            buildSolidOffsetLineGeometry(seg.curve, seg.samples, 0.068, 0.16, 0.13, 0.8, 0.6, isInMarkingClearance),
          );
        } else {
          // Dashed muted-amber centerline cleanly cleared around junctions & crosswalks
          yellowLineParts.push(
            buildDashedStripeGeometry(seg.curve, 0.068, 2.2, 2.6, 0.16, 3.0, 3.0, 0, isInMarkingClearance),
          );
        }
        // Subtle solid white edge shoulder lines (fog lines) on all 2-lane roads
        const edgeOff = halfW - 0.34;
        whiteLineParts.push(
          buildSolidOffsetLineGeometry(seg.curve, seg.samples, 0.068, -edgeOff, 0.12, 1.0, 1.0, isInCurbCut),
        );
        whiteLineParts.push(
          buildSolidOffsetLineGeometry(seg.curve, seg.samples, 0.068, edgeOff, 0.12, 1.0, 1.0, isInCurbCut),
        );
      }
    });

    // Secondary Campus Access Road (decorative S-shaped east exit extending past world edge)
    const secCurve = getSecondaryRoadCurve();
    const secSamples = 180;
    const secCurbW = 0.24;
    const secEdgeOff = SECONDARY_ROAD_HALF_WIDTH - 0.34;
    asphaltParts.push(
      buildElevatedRibbonGeometry(secCurve, secSamples, -SECONDARY_ROAD_HALF_WIDTH, SECONDARY_ROAD_HALF_WIDTH, 0.08, sampleWorldElevation, 0.06),
    );
    // Smooth east-only flared T-junction fillet blending secondary road corners seamlessly into east_boulevard
    {
      const flareSteps = 12;
      const flareLen = 9.0;
      const fPos: number[] = [];
      const fNorm: number[] = [];
      const fUv: number[] = [];
      const fIdx: number[] = [];
      for (let i = 0; i <= flareSteps; i += 1) {
        const s = i / flareSteps;
        const d = s * flareLen;
        const u = d / SECONDARY_ROAD_LENGTH;
        const p = sampleSecondaryRoad(u);
        const flareExtra = Math.pow(1 - s, 2.0) * 3.4;
        const hw = SECONDARY_ROAD_HALF_WIDTH + flareExtra;
        const lx = p.x - p.nx * hw;
        const lz = p.z - p.nz * hw;
        const rx = p.x + p.nx * hw;
        const rz = p.z + p.nz * hw;
        fPos.push(lx, sampleWorldElevation(lx, lz) + 0.079, lz);
        fPos.push(rx, sampleWorldElevation(rx, rz) + 0.079, rz);
        fNorm.push(0, 1, 0, 0, 1, 0);
        fUv.push(0, d * 0.06, 1, d * 0.06);
        if (i < flareSteps) {
          const base = i * 2;
          fIdx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        }
      }
      const flareGeo = new THREE.BufferGeometry();
      flareGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
      flareGeo.setAttribute('normal', new THREE.Float32BufferAttribute(fNorm, 3));
      flareGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fUv, 2));
      flareGeo.setIndex(fIdx);
      asphaltParts.push(flareGeo);
    }
    // Matching curbs near campus woodland stretch (transitioning smoothly to rural open shoulder beyond 120 m)
    curbParts.push(
      buildElevatedRibbonGeometry(secCurve, 44, -SECONDARY_ROAD_HALF_WIDTH - secCurbW, -SECONDARY_ROAD_HALF_WIDTH + 0.02, 0.138, sampleWorldElevation, 0.05, 7.6, SECONDARY_ROAD_LENGTH - 115),
    );
    curbParts.push(
      buildElevatedRibbonGeometry(secCurve, 44, SECONDARY_ROAD_HALF_WIDTH - 0.02, SECONDARY_ROAD_HALF_WIDTH + secCurbW, 0.138, sampleWorldElevation, 0.05, 7.6, SECONDARY_ROAD_LENGTH - 115),
    );
    // Matching dashed amber centerline & solid white edge lines
    yellowLineParts.push(
      buildElevatedDashedLineGeometry(secCurve, 0.088, sampleWorldElevation, 2.2, 2.6, 0.16, 7.2, 1.0),
    );
    whiteLineParts.push(
      buildElevatedSolidOffsetLineGeometry(secCurve, secSamples, 0.088, -secEdgeOff, sampleWorldElevation, 0.12, 7.2, 0),
    );
    whiteLineParts.push(
      buildElevatedSolidOffsetLineGeometry(secCurve, secSamples, 0.088, secEdgeOff, sampleWorldElevation, 0.12, 7.2, 0),
    );
    // Incoming westbound stop bar ahead of east_boulevard junction
    {
      const barPose = sampleSecondaryRoad(6.6 / SECONDARY_ROAD_LENGTH, { laneOffset: -SECONDARY_ROAD_LANE_OFFSET });
      const barHalfW = 1.28;
      const barHalfT = 0.18;
      const bx0 = barPose.x - barPose.nx * barHalfW - barPose.tx * barHalfT;
      const bz0 = barPose.z - barPose.nz * barHalfW - barPose.tz * barHalfT;
      const bx1 = barPose.x + barPose.nx * barHalfW - barPose.tx * barHalfT;
      const bz1 = barPose.z + barPose.nz * barHalfW - barPose.tz * barHalfT;
      const bx2 = barPose.x - barPose.nx * barHalfW + barPose.tx * barHalfT;
      const bz2 = barPose.z - barPose.nz * barHalfW + barPose.tz * barHalfT;
      const bx3 = barPose.x + barPose.nx * barHalfW + barPose.tx * barHalfT;
      const bz3 = barPose.z + barPose.nz * barHalfW + barPose.tz * barHalfT;
      const barGeo = new THREE.BufferGeometry();
      barGeo.setAttribute(
        'position',
        new THREE.Float32BufferAttribute([
          bx0, sampleWorldElevation(bx0, bz0) + 0.089, bz0,
          bx1, sampleWorldElevation(bx1, bz1) + 0.089, bz1,
          bx2, sampleWorldElevation(bx2, bz2) + 0.089, bz2,
          bx3, sampleWorldElevation(bx3, bz3) + 0.089, bz3,
        ], 3),
      );
      barGeo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
      barGeo.setIndex([0, 1, 2, 1, 3, 2]);
      whiteLineParts.push(barGeo);
    }

    const mergedAsphaltGeo = mergeStaticGeometries(asphaltParts);
    const mergedCurbGeo = mergeStaticGeometries(curbParts);
    const mergedSidewalkGeo = mergeStaticGeometries(sidewalkParts);
    const mergedWhiteLineGeo = mergeStaticGeometries(whiteLineParts);
    const mergedYellowLineGeo = mergeStaticGeometries(yellowLineParts);
    [...asphaltParts, ...curbParts, ...sidewalkParts, ...whiteLineParts, ...yellowLineParts].forEach((g) => g.dispose());

    // Controlled Phase B / Demo Area road & sidewalk overlays (`approach_south` + T-junction `loop_south` demo bounds)
    const approachSeg = segments.find((s) => s.id === 'approach_south');
    const loopSouthSeg = segments.find((s) => s.id === 'loop_south');
    let sliceAsphaltGeo: THREE.BufferGeometry | null = null;
    let sliceSidewalkGeo: THREE.BufferGeometry | null = null;
    if (approachSeg) {
      const halfW = approachSeg.width / 2;
      const curbW = 0.24;
      const aParts = [
        buildRibbonGeometry(approachSeg.curve, approachSeg.samples, -halfW, halfW, 0.0608, 0.09),
      ];
      const swParts = [
        buildRibbonGeometry(approachSeg.curve, approachSeg.samples, -halfW - curbW - approachSeg.sidewalkWidth, -halfW - curbW + 0.03, 0.0985, 0.14, isInCurbCut),
        buildRibbonGeometry(approachSeg.curve, approachSeg.samples, halfW + curbW - 0.03, halfW + curbW + approachSeg.sidewalkWidth, 0.0985, 0.14, isInCurbCut),
      ];
      if (loopSouthSeg) {
        const lHalfW = loopSouthSeg.width / 2;
        const outsideDemoSpan: PointExclusionFn = (x, z) => Math.abs(x) > 30 || isInCurbCut(x, z);
        const outsideDemoAsphalt: PointExclusionFn = (x) => Math.abs(x) > 30;
        aParts.push(
          buildRibbonGeometry(loopSouthSeg.curve, loopSouthSeg.samples, -lHalfW, lHalfW, 0.0608, 0.09, outsideDemoAsphalt),
        );
        swParts.push(
          buildRibbonGeometry(loopSouthSeg.curve, loopSouthSeg.samples, -lHalfW - curbW - loopSouthSeg.sidewalkWidth, -lHalfW - curbW + 0.03, 0.0985, 0.14, outsideDemoSpan),
          buildRibbonGeometry(loopSouthSeg.curve, loopSouthSeg.samples, lHalfW + curbW - 0.03, lHalfW + curbW + loopSouthSeg.sidewalkWidth, 0.0985, 0.14, outsideDemoSpan),
        );
      }
      sliceAsphaltGeo = mergeStaticGeometries(aParts);
      sliceSidewalkGeo = mergeStaticGeometries(swParts);
      aParts.forEach((g) => g.dispose());
      swParts.forEach((g) => g.dispose());
    }

    const streetlights = sampleRoadStreetlights(segments);
    const roadSampler = createRoadSampler(segments);
    return {
      mergedAsphaltGeo,
      mergedCurbGeo,
      mergedSidewalkGeo,
      mergedWhiteLineGeo,
      mergedYellowLineGeo,
      sliceAsphaltGeo,
      sliceSidewalkGeo,
      streetlights,
      roadSampler,
    };
  }, []);

  useEffect(() => {
    return () => {
      roadAssets.mergedAsphaltGeo.dispose();
      roadAssets.mergedCurbGeo.dispose();
      roadAssets.mergedSidewalkGeo.dispose();
      roadAssets.mergedWhiteLineGeo.dispose();
      roadAssets.mergedYellowLineGeo.dispose();
      roadAssets.sliceAsphaltGeo?.dispose();
      roadAssets.sliceSidewalkGeo?.dispose();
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
    const isArchDemo = diagSpec.demoAreaUpgrades;
    const activeConcrete = isArchDemo ? cc0Ground.demoConcrete ?? cc0Ground.concrete : cc0Ground.concrete;
    const quadPaver = new THREE.MeshStandardMaterial({
      map: seasonPalette.snowCap ? (cc0Ground.snow?.map ?? null) : (activeConcrete?.map ?? paverPbr.map),
      normalMap: seasonPalette.snowCap ? (cc0Ground.snow?.normalMap ?? null) : (activeConcrete?.normalMap ?? paverPbr.normalMap),
      normalScale: new THREE.Vector2(isArchDemo ? 0.55 : 1.0, isArchDemo ? 0.55 : 1.0),
      aoMap: seasonPalette.snowCap || diagSpec.stripShaderTints || isArchDemo ? null : (activeConcrete?.armMap ?? null),
      aoMapIntensity: diagSpec.stripShaderTints || isArchDemo ? 0.0 : 0.55,
      roughnessMap: seasonPalette.snowCap ? null : (activeConcrete?.armMap ?? paverPbr.roughnessMap),
      color: seasonPalette.snowCap ? '#dfe8f2' : isRain ? '#ada99e' : diagSpec.stripShaderTints ? '#ffffff' : isArchDemo ? '#e6e4dd' : '#e0d9cb',
      roughness: seasonPalette.snowCap ? 0.92 : isRain ? 0.36 : isArchDemo ? 0.88 : 1.0,
      metalness: isRain ? 0.14 : 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const gardenCurb = new THREE.MeshStandardMaterial({
      color: seasonPalette.snowCap ? '#d6e0ea' : ARCHITECTURAL_COLORS.limestone,
      roughness: 0.78,
    });
    const gardenMulch = new THREE.MeshStandardMaterial({
      map: seasonPalette.snowCap ? (cc0Ground.snow?.map ?? null) : (cc0Ground.mulch?.map ?? mulchPbr.map),
      normalMap: seasonPalette.snowCap ? (cc0Ground.snow?.normalMap ?? null) : (cc0Ground.mulch?.normalMap ?? mulchPbr.normalMap),
      aoMap: seasonPalette.snowCap ? null : (cc0Ground.mulch?.armMap ?? null),
      aoMapIntensity: 0.7,
      roughnessMap: seasonPalette.snowCap ? null : (cc0Ground.mulch?.armMap ?? mulchPbr.roughnessMap),
      color: seasonPalette.snowCap ? '#dce6f0' : '#cabfb0',
      roughness: 1.0,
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
  }, [
    seasonPalette.snowCap,
    streetFactor,
    pathFactor,
    courtFactor,
    poolTex,
    paverPbr,
    mulchPbr,
    cc0Ground.concrete,
    cc0Ground.demoConcrete,
    cc0Ground.mulch,
    cc0Ground.snow,
    isRain,
    diagSpec.stripShaderTints,
    diagSpec.demoAreaUpgrades,
  ]);

  useEffect(() => {
    return () => {
      Object.values(fixtureMats).forEach((m) => m.dispose());
    };
  }, [fixtureMats]);

  const crosswalkPlacements = useMemo<InstancedPlacement[]>(() => {
    const out: InstancedPlacement[] = [];
    // Founders T-junction south zebra crosswalk + stop bar ahead of northbound lane
    for (const x of [-2.8, -1.7, -0.6, 0.6, 1.7, 2.8]) {
      out.push({ position: [x, 0.071, 41.2], rotation: [-Math.PI / 2, 0, 0], scale: [0.58, 2.2, 1] });
    }
    out.push({ position: [1.95, 0.071, 43.3], rotation: [-Math.PI / 2, 0, 0], scale: [3.4, 0.34, 1] });

    // Founders T-junction west & east zebra crosswalks + stop bars
    for (const dz of [-2.1, -1.05, 0, 1.05, 2.1]) {
      out.push({ position: [-6.8, 0.071, 36.0 + dz], rotation: [-Math.PI / 2, 0, 0], scale: [2.1, 0.52, 1] });
      out.push({ position: [6.8, 0.071, 36.0 + dz], rotation: [-Math.PI / 2, 0, 0], scale: [2.1, 0.52, 1] });
    }
    out.push({ position: [-8.85, 0.071, 37.55], rotation: [-Math.PI / 2, 0, 0], scale: [0.34, 2.7, 1] });
    out.push({ position: [8.85, 0.071, 34.45], rotation: [-Math.PI / 2, 0, 0], scale: [0.34, 2.7, 1] });

    // East Blvd / EV Hub B driveway crossing
    for (const dz of [-1.8, -0.9, 0, 0.9, 1.8]) {
      out.push({
        position: [41.2 + dz * 0.55, 0.071, 22.8 - dz * 0.72],
        rotation: [-Math.PI / 2, 0, -0.66],
        scale: [2.0, 0.46, 1],
      });
    }

    // North Research Drive crossing (connects Library/Research side to outer loop)
    for (const dx of [-1.6, -0.8, 0, 0.8, 1.6]) {
      out.push({ position: [2.0 + dx, 0.071, -53.0], rotation: [-Math.PI / 2, 0, 0], scale: [0.44, 2.2, 1] });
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

  // Subtle forest_floor mulch transition beds beneath Entrance gate piers & Admin Hall foundation hedges
  const mulchStripPlacements = useMemo<InstancedPlacement[]>(() => {
    const base: InstancedPlacement[] = [
      // Entrance gate flanking beds
      { position: [-7.6, 0.014, 49.6], scale: [5.4, 0.06, 2.8] },
      { position: [7.6, 0.014, 49.6], scale: [5.4, 0.06, 2.8] },
      // Admin Hall south & north foundation planting strips
      { position: [-7.0, 0.014, 29.2], scale: [7.8, 0.06, 2.5] },
      { position: [7.0, 0.014, 29.2], scale: [7.8, 0.06, 2.5] },
      { position: [-7.0, 0.014, 17.8], scale: [7.6, 0.06, 1.8] },
      { position: [7.0, 0.014, 17.8], scale: [7.6, 0.06, 1.8] },
      // Library front terrace shrub beds
      { position: [-6.5, 0.014, -12.6], scale: [5.8, 0.06, 2.0] },
      { position: [6.5, 0.014, -12.6], scale: [5.8, 0.06, 2.0] },
      // Engineering Hall, Science Complex, Sports Center & Residence foundation shrub beds
      { position: [-34.2, 0.014, 1.0], scale: [2.2, 0.06, 12.2] },
      { position: [-27.2, 0.014, -22.2], scale: [2.2, 0.06, 10.6] },
      { position: [23.8, 0.014, -9.0], scale: [2.2, 0.06, 12.0] },
      { position: [-21.8, 0.014, -34.0], scale: [15.5, 0.06, 2.0] },
      { position: [30.0, 0.014, -30.0], scale: [16.0, 0.06, 2.0] },
    ];
    if (!diagSpec.demoAreaUpgrades) {
      base.push(
        { position: [-6.8, 0.014, 54.6], scale: [4.6, 0.06, 2.4] },
        { position: [6.8, 0.014, 54.6], scale: [4.6, 0.06, 2.4] },
      );
    }
    return base;
  }, [diagSpec.demoAreaUpgrades]);

  // Organic low-profile bark mulch rings beneath campus quad & midground shade trees
  const treeMulchPlacements = useMemo<InstancedPlacement[]>(() => {
    const out: InstancedPlacement[] = [];
    for (const t of buildCampusTrees()) {
      if (t.zone === 'woodland') continue;
      if (isInsideAnyZone(t.x, t.z, BUILDING_EXCLUSION_ZONES, 0.5)) continue;
      if (minDistanceToRoadEdge(roadAssets.roadSampler, t.x, t.z) < 1.3) continue;
      const r = 1.05 * t.widthScale;
      out.push({ position: [t.x, 0.008, t.z], scale: [r, 0.16, r] });
    }
    return out;
  }, [roadAssets.roadSampler]);

  return (
    <group name="campus-grounds">
      <mesh geometry={extendedTerrainGeo} receiveShadow material={terrainMat} />
      <InstancedPrimitives
        geometry={fixtureGeos.unitBox}
        material={fixtureMats.gardenMulch}
        placements={mulchStripPlacements}
        receiveShadow
      />
      <InstancedPrimitives
        geometry={fixtureGeos.gardenBedGeo}
        material={fixtureMats.gardenMulch}
        placements={treeMulchPlacements}
        receiveShadow
      />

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
        <mesh geometry={roadAssets.mergedWhiteLineGeo}>
          <meshBasicMaterial color={seasonPalette.snowCap ? '#cbd3dc' : '#e4e3dc'} />
        </mesh>
        <mesh geometry={roadAssets.mergedYellowLineGeo}>
          <meshBasicMaterial color={seasonPalette.snowCap ? '#c9b78a' : '#d6ad49'} />
        </mesh>

        {/* Phase B vertical-slice CC0 photoscanned road & sidewalk overlays (`approach_south`) */}
        {roadAssets.sliceAsphaltGeo && (
          <mesh geometry={roadAssets.sliceAsphaltGeo} receiveShadow material={sliceAsphaltMat} />
        )}
        {roadAssets.sliceSidewalkGeo && (
          <mesh geometry={roadAssets.sliceSidewalkGeo} receiveShadow material={fixtureMats.quadPaver} />
        )}

        {/* Seamless Textured Rounded T-Junction Apron (Phase B CC0 asphalt vertical slice) */}
        <mesh position={[0, 0.056, 36.2]} receiveShadow material={sliceAsphaltMat}>
          <cylinderGeometry args={[6.4, 6.4, 0.008, 28]} />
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
        {/* Expansive open manicured quad lawn (CC0 anti-tiled PBR terrain) */}
        <mesh position={[0, 0.025, 0]} receiveShadow material={terrainMat}>
          <cylinderGeometry args={[16.8, 16.8, 0.04, 44]} />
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
        daylightFactor={daylightFactor}
        sunPosition={sunPosition}
        sunColor={sunColor}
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
