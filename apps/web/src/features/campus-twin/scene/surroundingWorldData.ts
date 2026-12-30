import { minDistanceToSecondaryRoadCenterline, minDistanceToSecondaryRoadEdge } from './secondaryAccessRoad';

/**
 * Pure deterministic spatial layout, elevation heightfield, shoreline geometry,
 * distant suburban neighborhood lots, public roadways, and clustered woodland groves
 * for EnergyIQ's decorative surrounding environment.
 *
 * STRICTLY DECORATIVE: zero references from core-api, AI engine, energy calculations,
 * campus asset catalog, EV hubs, or floating labels.
 */

export const WORLD_HALF_EXTENT = 840; // 1,680m x 1,680m continuous terrain
export const WORLD_BASE_Y = -0.02;
export const PUBLIC_ROAD_Z = 123;
export const PUBLIC_ROAD_WIDTH = 11.4;
export const PUBLIC_ROAD_HALF_X = 680;
export const ENTRANCE_EXT_START_Z = 59.5;
export const ENTRANCE_EXT_END_Z = PUBLIC_ROAD_Z;
export const ENTRANCE_EXT_WIDTH = 8.2;

// Relocated distant natural lake (east-northeast, ~260m east of campus loop behind woodland buffer)
export const LAKE_CENTER = { x: 315, z: -78 } as const;
export const LAKE_WATER_Y = -0.45;

// Relocated distant suburban neighborhood bounds (west, ~220–305m west of campus behind woodland buffer)
export const NEIGHBORHOOD_BOUNDS = {
  minX: -388,
  maxX: -282,
  minZ: -112,
  maxZ: 108,
} as const;

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function rectDistance(x: number, z: number, minX: number, maxX: number, minZ: number, maxZ: number): number {
  const dx = Math.max(minX - x, 0, x - maxX);
  const dz = Math.max(minZ - z, 0, z - maxZ);
  return Math.hypot(dx, dz);
}

/**
 * Multi-harmonic organic irregular shoreline radius in meters for the distant natural lake.
 * Includes coves, bays, and an elongated valley shoreline.
 */
export function lakeShoreRadius(angleRad: number): number {
  return (
    56 +
    14.5 * Math.cos(angleRad * 2 - 0.72) +
    8.2 * Math.sin(angleRad * 3 + 1.05) +
    4.6 * Math.cos(angleRad * 5 - 0.85) +
    2.6 * Math.sin(angleRad * 7 + 0.35) +
    1.5 * Math.cos(angleRad * 9 + 1.4)
  );
}

/**
 * Normalized radial distance from lake center (< 1.0 = underwater, 1.0 = shoreline).
 */
export function lakeNormalizedDist(x: number, z: number): number {
  const dx = (x - LAKE_CENTER.x) * 1.12;
  const dz = (z - LAKE_CENTER.z) * 0.72;
  const ang = Math.atan2(dz, dx);
  return Math.hypot(dx, dz) / lakeShoreRadius(ang);
}

function hillFbm(x: number, z: number): number {
  const n1 = 0.5 + 0.5 * Math.sin(x * 0.0078 + 0.45) * Math.cos(z * 0.0072 - 0.55);
  const n2 = 0.5 + 0.5 * Math.sin((x * 0.71 + z * 0.70) * 0.0145 + 1.7);
  const n3 = 0.5 + 0.5 * Math.cos((x * 0.62 - z * 0.78) * 0.027 - 0.85);
  const n4 = 0.5 + 0.5 * Math.sin((x * 0.90 - z * 0.42) * 0.049 + 2.2);
  return n1 * 0.44 + n2 * 0.28 + n3 * 0.18 + n4 * 0.10;
}

/**
 * Continuous world heightfield in meters.
 * - Strictly flat `WORLD_BASE_Y` across operational campus, south entrance boulevard,
 *   public arterial roadway corridor, and distant West suburban terrace.
 * - Gentle rolling intermediate meadows & ridges (`+2..+12m`) between campus, woodland,
 *   distant neighborhood, and distant East lake basin.
 * - Carves a natural sloped lake basin down to `-2.9m` tucked into eastern foothills.
 */
export function sampleWorldElevation(x: number, z: number): number {
  const dCampus = rectDistance(x, z, -96, 94, -104, 64);
  const dEntrance = rectDistance(x, z, -18, 18, 56, 138);
  const dPublicRoad = rectDistance(
    x,
    z,
    -PUBLIC_ROAD_HALF_X - 24,
    PUBLIC_ROAD_HALF_X + 24,
    PUBLIC_ROAD_Z - 17,
    PUBLIC_ROAD_Z + 17,
  );
  const dNeighborhood = rectDistance(
    x,
    z,
    NEIGHBORHOOD_BOUNDS.minX - 10,
    NEIGHBORHOOD_BOUNDS.maxX + 10,
    NEIGHBORHOOD_BOUNDS.minZ - 10,
    NEIGHBORHOOD_BOUNDS.maxZ + 14,
  );
  const dSecondaryRoad = minDistanceToSecondaryRoadCenterline(x, z);

  const flatMask = Math.min(
    smoothstep(0, 46, dCampus),
    smoothstep(0, 26, dEntrance),
    smoothstep(0, 26, dPublicRoad),
    smoothstep(0, 38, dNeighborhood),
    smoothstep(5.0, 34.0, dSecondaryRoad),
  );

  const northWeight = smoothstep(-95, -420, z);
  const southWeight = smoothstep(155, 480, z);
  const eastWeight = smoothstep(340, 620, x);
  const westWeight = smoothstep(-370, -640, x);
  const rimDist = Math.hypot(x, z);
  const rimLift = smoothstep(380, 820, rimDist) * 32.0;

  // Subtle intervening hills between campus & distant features give authentic screening depth
  const midBufferLift =
    smoothstep(105, 195, Math.abs(x)) *
    (1 - smoothstep(235, 310, Math.abs(x))) *
    (1 - smoothstep(100, 145, Math.abs(z - 12))) *
    4.8;

  const baseAmp =
    14.0 +
    northWeight * 48.0 +
    southWeight * 24.0 +
    eastWeight * 26.0 +
    westWeight * 30.0;

  const hNoise = hillFbm(x, z);
  const rollingHills = flatMask * (Math.pow(hNoise, 1.15) * baseAmp + midBufferLift * (0.45 + 0.55 * hNoise) + rimLift * (0.55 + 0.45 * hNoise));

  // Distant East natural lake basin depression + gentle wooded bank rim
  const lDist = lakeNormalizedDist(x, z);
  if (lDist < 1.62) {
    const lakeBankFlatten = smoothstep(0.95, 1.62, lDist);
    if (lDist < 1.0) {
      const bowl = 1 - Math.pow(lDist, 1.85);
      return LAKE_WATER_Y - bowl * 2.45; // dips to -2.90m center
    }
    const bank = smoothstep(1.0, 1.62, lDist);
    const bankLip = Math.sin(bank * Math.PI) * 0.65;
    const terrainTarget = WORLD_BASE_Y + rollingHills * lakeBankFlatten;
    return (LAKE_WATER_Y * (1 - bank) + terrainTarget * bank) + bankLip * (1 - bank * 0.4);
  }

  return WORLD_BASE_Y + rollingHills;
}

/**
 * Balanced non-linear grid warp [-1, 1] -> [-WORLD_HALF_EXTENT, WORLD_HALF_EXTENT]:
 * keeps crisp resolution across the campus perimeter, intervening woodland,
 * distant East lake shoreline, and distant West suburban terrace.
 */
export function warpWorldCoord(u: number): number {
  const s = u < 0 ? -1 : 1;
  const a = Math.abs(u);
  return s * (0.38 * a + 0.62 * Math.pow(a, 1.62)) * WORLD_HALF_EXTENT;
}

export interface NeighborhoodStreetSegment {
  id: string;
  points: ReadonlyArray<[number, number]>;
  width: number;
  culDeSac?: { x: number; z: number; radius: number };
}

/**
 * Gently curving suburban neighborhood street network tucked behind the west woodland buffer.
 * Connects cleanly southward to the East–West public arterial roadway (`z = 123`).
 */
export const NEIGHBORHOOD_CURVED_STREETS: ReadonlyArray<NeighborhoodStreetSegment> = [
  {
    id: 'maple_crest_collector',
    width: 6.4,
    points: [
      [-318, PUBLIC_ROAD_Z - 3.0],
      [-318, 92],
      [-326, 62],
      [-322, 24],
      [-312, -16],
      [-324, -56],
      [-336, -88],
    ],
    culDeSac: { x: -336, z: -88, radius: 10.5 },
  },
  {
    id: 'cedar_ridge_loop',
    width: 5.8,
    points: [
      [-325, 48],
      [-356, 44],
      [-368, 18],
      [-364, -18],
      [-342, -32],
      [-316, -24],
    ],
  },
  {
    id: 'birch_hollow_lane',
    width: 5.6,
    points: [
      [-319, 84],
      [-296, 80],
      [-290, 56],
      [-294, 28],
    ],
    culDeSac: { x: -294, z: 28, radius: 9.2 },
  },
];

export type HouseArchetype = 'colonial' | 'ranch' | 'cross_gable' | 'cottage';

export interface SuburbanHouseSpec {
  id: string;
  archetype: HouseArchetype;
  x: number;
  z: number;
  /** Yaw in radians (front facade faces local +Z). */
  rotY: number;
  width: number;
  depth: number;
  height: number;
  roofKind: 'gable' | 'hip';
  roofHeight: number;
  wallColor: string;
  roofColor: string;
  trimColor: string;
  drivewayX: number;
  drivewayZ: number;
  drivewayW: number;
  drivewayL: number;
  drivewayRotY: number;
  hasGarageWing: boolean;
  hasPorch: boolean;
  hasChimney: boolean;
  sideWingOffset: number;
}

// Restrained, diverse muted suburban palettes (blends naturally into distant forest backdrop)
const WALL_PALETTE = [
  '#ded8cb', // warm cream clapboard
  '#c9ced2', // cool mist gray
  '#bec8ba', // muted sage green
  '#d2c6b8', // warm taupe
  '#b9c4ce', // slate blue-gray
  '#cfc0b1', // pale stone beige
  '#b89c8a', // muted brick-clay
  '#d8d5cc', // soft alabaster
];

const ROOF_PALETTE = [
  '#454b52', // deep charcoal
  '#564e46', // weathered walnut
  '#4f565d', // slate gray
  '#5f4e42', // muted cedar
  '#3e444a', // dark graphite
];

const TRIM_PALETTE = ['#e5e1d8', '#d5d1c6', '#c9c4ba'];

function makeRng(seedStart: number) {
  let s = seedStart;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function samplePolyline(
  points: ReadonlyArray<[number, number]>,
  frac: number,
): { x: number; z: number; tx: number; tz: number } {
  const segLens: number[] = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const l = Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
    segLens.push(l);
    total += l;
  }
  const target = Math.max(0, Math.min(1, frac)) * total;
  let acc = 0;
  for (let i = 0; i < segLens.length; i += 1) {
    const l = segLens[i];
    if (target <= acc + l || i === segLens.length - 1) {
      const t = l > 1e-6 ? (target - acc) / l : 0;
      const [x0, z0] = points[i];
      const [x1, z1] = points[i + 1];
      return {
        x: x0 + (x1 - x0) * t,
        z: z0 + (z1 - z0) * t,
        tx: (x1 - x0) / Math.max(l, 1e-6),
        tz: (z1 - z0) / Math.max(l, 1e-6),
      };
    }
    acc += l;
  }
  return { x: points[0][0], z: points[0][1], tx: 0, tz: -1 };
}

function minDistToSuburbanStreets(x: number, z: number): number {
  let best = Infinity;
  for (const st of NEIGHBORHOOD_CURVED_STREETS) {
    for (let i = 0; i < st.points.length - 1; i += 1) {
      const [ax, az] = st.points[i];
      const [bx, bz] = st.points[i + 1];
      const vx = bx - ax;
      const vz = bz - az;
      const lenSq = vx * vx + vz * vz;
      const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / lenSq)) : 0;
      const d = Math.hypot(x - (ax + vx * t), z - (az + vz * t)) - st.width * 0.5;
      if (d < best) best = d;
    }
    if (st.culDeSac) {
      const dc = Math.hypot(x - st.culDeSac.x, z - st.culDeSac.z) - st.culDeSac.radius;
      if (dc < best) best = dc;
    }
  }
  return best;
}

/**
 * Generates varied, organic suburban homes arranged along gently curving neighborhood streets
 * (strictly behind the west woodland buffer, zero rigid grid rows).
 */
export function buildSuburbanHouses(): SuburbanHouseSpec[] {
  const rand = makeRng(9127);
  const houses: SuburbanHouseSpec[] = [];
  const archetypes: HouseArchetype[] = ['colonial', 'ranch', 'cross_gable', 'cottage'];
  let idx = 1;

  const tryPlaceAlong = (street: NeighborhoodStreetSegment, samples: number, sides: Array<-1 | 1>) => {
    for (let i = 0; i < samples; i += 1) {
      const frac = 0.08 + (i / Math.max(1, samples - 1)) * 0.84;
      const p = samplePolyline(street.points, frac);
      // Normal pointing left/right of street direction
      const nx = -p.tz;
      const nz = p.tx;
      for (const side of sides) {
        if (rand() > 0.78) continue; // organic empty side yards / wooded lots
        const setback = 11.5 + rand() * 5.2;
        const hx = p.x + nx * side * setback;
        const hz = p.z + nz * side * setback;

        if (hx > NEIGHBORHOOD_BOUNDS.maxX || hx < NEIGHBORHOOD_BOUNDS.minX) continue;
        if (hz > 103 || hz < NEIGHBORHOOD_BOUNDS.minZ) continue;
        if (minDistToSuburbanStreets(hx, hz) < 6.8) continue;
        if (houses.some((o) => Math.hypot(o.x - hx, o.z - hz) < 16.5)) continue;

        const archetype = archetypes[Math.floor(rand() * archetypes.length)];
        const width =
          archetype === 'ranch'
            ? 11.8 + rand() * 2.8
            : archetype === 'cottage'
              ? 8.2 + rand() * 2.0
              : 9.2 + rand() * 2.6;
        const depth =
          archetype === 'ranch'
            ? 7.2 + rand() * 1.4
            : archetype === 'cross_gable'
              ? 8.2 + rand() * 1.8
              : 7.4 + rand() * 1.6;
        const height =
          archetype === 'colonial'
            ? 5.8 + rand() * 0.9
            : archetype === 'cross_gable'
              ? 5.2 + rand() * 0.9
              : archetype === 'cottage'
                ? 4.2 + rand() * 0.6
                : 3.2 + rand() * 0.45;
        const roofKind: 'gable' | 'hip' =
          archetype === 'ranch' ? (rand() > 0.3 ? 'hip' : 'gable') : archetype === 'cottage' ? 'gable' : rand() > 0.45 ? 'gable' : 'hip';
        const roofHeight =
          archetype === 'cottage'
            ? 3.2 + rand() * 0.6
            : archetype === 'colonial'
              ? 2.5 + rand() * 0.6
              : 2.2 + rand() * 0.55;

        // Front facade faces toward the street (with subtle organic ±6° lot variation)
        const faceX = -nx * side;
        const faceZ = -nz * side;
        const rotY = Math.atan2(faceX, faceZ) + (rand() - 0.5) * 0.14;

        const roadEdgeX = p.x + nx * side * (street.width * 0.5);
        const roadEdgeZ = p.z + nz * side * (street.width * 0.5);
        const frontX = hx + faceX * (depth * 0.48);
        const frontZ = hz + faceZ * (depth * 0.48);
        const dwLen = Math.max(4.0, Math.hypot(frontX - roadEdgeX, frontZ - roadEdgeZ));
        const dwRot = Math.atan2(frontX - roadEdgeX, frontZ - roadEdgeZ);

        houses.push({
          id: `sub-house-${idx++}`,
          archetype,
          x: hx,
          z: hz,
          rotY,
          width,
          depth,
          height,
          roofKind,
          roofHeight,
          wallColor: WALL_PALETTE[Math.floor(rand() * WALL_PALETTE.length)],
          roofColor: ROOF_PALETTE[Math.floor(rand() * ROOF_PALETTE.length)],
          trimColor: TRIM_PALETTE[Math.floor(rand() * TRIM_PALETTE.length)],
          drivewayX: (roadEdgeX + frontX) * 0.5,
          drivewayZ: (roadEdgeZ + frontZ) * 0.5,
          drivewayW: 3.1,
          drivewayL: dwLen,
          drivewayRotY: dwRot,
          hasGarageWing: archetype !== 'cottage' && rand() > 0.18,
          hasPorch: rand() > 0.32,
          hasChimney: rand() > 0.38,
          sideWingOffset: rand() > 0.5 ? 1 : -1,
        });
      }
    }
  };

  tryPlaceAlong(NEIGHBORHOOD_CURVED_STREETS[0], 11, [-1, 1]);
  tryPlaceAlong(NEIGHBORHOOD_CURVED_STREETS[1], 8, [-1, 1]);
  tryPlaceAlong(NEIGHBORHOOD_CURVED_STREETS[2], 6, [-1, 1]);

  return houses;
}

export interface DistantTreePlacement {
  x: number;
  y: number;
  z: number;
  scaleXZ: number;
  scaleY: number;
  rotY: number;
  kind: 'broadleaf' | 'conifer';
  toneIdx: number;
}

export interface ShorelineItem {
  x: number;
  y: number;
  z: number;
  scaleXZ: number;
  scaleY: number;
  rotY: number;
}

function isBlockedForDistantTree(x: number, z: number, houses: ReadonlyArray<SuburbanHouseSpec>): boolean {
  // Operational campus core + existing campus woodland
  if (x > -98 && x < 92 && z > -104 && z < 60) return true;
  // South public road & extended entrance boulevard clearance
  if (Math.abs(z - PUBLIC_ROAD_Z) < 12.0 && Math.abs(x) < PUBLIC_ROAD_HALF_X + 10) return true;
  if (Math.abs(x) < 12.5 && z >= 56 && z <= PUBLIC_ROAD_Z + 6) return true;
  // Secondary campus access road corridor (carve natural tree-lined opening only where intersecting road)
  if (minDistanceToSecondaryRoadEdge(x, z) < 3.6) return true;
  // East lake interior (keep trees off water & immediate damp beach)
  if (lakeNormalizedDist(x, z) < 1.09) return true;
  // West curved residential streets & cul-de-sacs
  if (minDistToSuburbanStreets(x, z) < 4.2) return true;
  for (const h of houses) {
    if (Math.hypot(x - h.x, z - h.z) < Math.max(h.width, h.depth) * 0.72 + 2.8) {
      return true;
    }
  }
  return false;
}

/**
 * Generates organic, naturally clustered woodland groves, windbreaks, lake-shore forests,
 * and open sunny meadows (zero uniform random dot scatter).
 */
export function buildDistantWoodland(houses: ReadonlyArray<SuburbanHouseSpec>): DistantTreePlacement[] {
  const rand = makeRng(5731);
  const out: DistantTreePlacement[] = [];

  const addGrove = (cx: number, cz: number, radius: number, count: number, conifRatio: number, minScale = 1.05, maxScale = 1.95) => {
    for (let i = 0; i < count; i += 1) {
      const ang = rand() * Math.PI * 2;
      const dist = Math.pow(rand(), 0.72) * radius; // denser core, feathering organic edge
      const x = cx + Math.cos(ang) * dist;
      const z = cz + Math.sin(ang) * dist;
      if (Math.abs(x) > WORLD_HALF_EXTENT - 40 || Math.abs(z) > WORLD_HALF_EXTENT - 40) continue;
      if (isBlockedForDistantTree(x, z, houses)) continue;
      const y = sampleWorldElevation(x, z);
      const s = minScale + rand() * (maxScale - minScale);
      out.push({
        x,
        y,
        z,
        scaleXZ: s * (0.90 + rand() * 0.30),
        scaleY: s * (0.88 + rand() * 0.38),
        rotY: rand() * Math.PI * 2,
        kind: rand() < conifRatio ? 'conifer' : 'broadleaf',
        toneIdx: Math.floor(rand() * 5),
      });
    }
  };

  // 1. Substantial WEST woodland buffer screening the relocated neighborhood (-108..-275)
  const westBufferGroves: Array<[number, number, number, number, number]> = [
    [-128, -76, 36, 26, 0.45],
    [-168, -42, 42, 32, 0.40],
    [-142, 18, 38, 28, 0.38],
    [-188, 62, 40, 28, 0.42],
    [-132, 76, 32, 22, 0.35],
    [-236, -68, 44, 34, 0.48],
    [-248, 4, 44, 36, 0.44],
    [-246, 72, 38, 28, 0.40],
    [-212, -110, 42, 28, 0.50],
    // Backdrop behind distant suburban homes
    [-422, -62, 48, 30, 0.55],
    [-430, 24, 52, 32, 0.50],
    [-415, 92, 42, 24, 0.46],
    [-345, -146, 46, 28, 0.52],
  ];
  for (const [cx, cz, r, c, cr] of westBufferGroves) {
    addGrove(cx, cz, r, c, cr, 1.12, 1.98);
  }

  // 2. Substantial EAST woodland buffer & lush irregular shoreline around the distant lake
  const eastBufferGroves: Array<[number, number, number, number, number]> = [
    [128, -72, 38, 28, 0.42],
    [146, 6, 42, 30, 0.38],
    [138, 72, 36, 24, 0.35],
    [198, -118, 44, 30, 0.48],
    [206, -42, 44, 32, 0.44],
    [214, 36, 42, 28, 0.40],
    [252, -148, 40, 26, 0.52],
    [262, 42, 38, 26, 0.42],
    // Framing the far eastern shore & hillside valley behind the lake
    [392, -118, 48, 30, 0.55],
    [402, -48, 46, 30, 0.52],
    [364, 18, 42, 24, 0.46],
    [318, -182, 48, 28, 0.54],
  ];
  for (const [cx, cz, r, c, cr] of eastBufferGroves) {
    addGrove(cx, cz, r, c, cr, 1.12, 2.02);
  }
  // Dense organic tree collar wrapping the lake shoreline (leaving natural cove openings)
  for (let i = 0; i < 110; i += 1) {
    const ang = (i / 110) * Math.PI * 2 + (rand() - 0.5) * 0.08;
    const gap = Math.sin(ang * 3 + 0.6) + Math.cos(ang * 4 - 0.9);
    if (gap < -0.78) continue;
    const distR = lakeShoreRadius(ang) * (1.16 + rand() * 0.48);
    const x = LAKE_CENTER.x + Math.cos(ang) * (distR / 1.12);
    const z = LAKE_CENTER.z + Math.sin(ang) * (distR / 0.72);
    if (isBlockedForDistantTree(x, z, houses)) continue;
    const s = 1.0 + rand() * 0.85;
    out.push({
      x,
      y: sampleWorldElevation(x, z),
      z,
      scaleXZ: s,
      scaleY: s * (0.9 + rand() * 0.32),
      rotY: rand() * Math.PI * 2,
      kind: rand() > 0.52 ? 'conifer' : 'broadleaf',
      toneIdx: Math.floor(rand() * 5),
    });
  }

  // 3. NORTH layered foothill woodland groves separated by sunlit rolling meadow clearings
  const northGroves: Array<[number, number, number, number, number]> = [
    [-260, -210, 56, 30, 0.56],
    [-125, -172, 52, 30, 0.48],
    [12, -195, 58, 34, 0.50],
    [145, -182, 50, 28, 0.48],
    [-185, -310, 68, 32, 0.60],
    [-25, -335, 68, 34, 0.58],
    [138, -315, 66, 32, 0.56],
    [290, -285, 62, 26, 0.58],
    [-355, -275, 58, 26, 0.58],
  ];
  for (const [cx, cz, r, c, cr] of northGroves) {
    addGrove(cx, cz, r, c, cr, 1.25, 2.15);
  }

  // 4. SOUTH roadside copses & rolling open-meadow tree clusters (entrance sightline stays wide open!)
  for (let z = 68; z <= 108; z += 18) {
    for (const side of [-1, 1]) {
      const tx = side * (14.5 + rand() * 5.5);
      const tz = z + (rand() - 0.5) * 4.5;
      out.push({
        x: tx,
        y: sampleWorldElevation(tx, tz),
        z: tz,
        scaleXZ: 0.92 + rand() * 0.28,
        scaleY: 0.95 + rand() * 0.34,
        rotY: rand() * Math.PI * 2,
        kind: rand() > 0.64 ? 'conifer' : 'broadleaf',
        toneIdx: Math.floor(rand() * 5),
      });
    }
  }
  const southGroves: Array<[number, number, number, number, number]> = [
    [-165, 195, 48, 20, 0.42],
    [-58, 210, 42, 16, 0.36],
    [92, 192, 46, 20, 0.40],
    [245, 205, 52, 22, 0.45],
    [-320, 198, 52, 22, 0.48],
    [16, 320, 56, 18, 0.45],
  ];
  for (const [cx, cz, r, c, cr] of southGroves) {
    addGrove(cx, cz, r, c, cr, 1.15, 1.9);
  }

  // 5. Suburban lot yard trees tucked naturally around houses so neighborhood reads lush
  for (const h of houses) {
    for (let yt = 0; yt < 2; yt += 1) {
      if (yt === 1 && rand() > 0.62) continue;
      const side = yt === 0 ? 1 : -1;
      const tx = h.x + side * (h.width * 0.62 + 2.4 + rand() * 2.5);
      const tz = h.z + (rand() - 0.5) * 11;
      if (!isBlockedForDistantTree(tx, tz, houses)) {
        out.push({
          x: tx,
          y: sampleWorldElevation(tx, tz),
          z: tz,
          scaleXZ: 0.72 + rand() * 0.32,
          scaleY: 0.74 + rand() * 0.36,
          rotY: rand() * Math.PI * 2,
          kind: rand() > 0.7 ? 'conifer' : 'broadleaf',
          toneIdx: Math.floor(rand() * 5),
        });
      }
    }
  }

  return out;
}

export function buildLakeShorelineDetails(): { reeds: ShorelineItem[]; rocks: ShorelineItem[] } {
  const rand = makeRng(7829);
  const reeds: ShorelineItem[] = [];
  const rocks: ShorelineItem[] = [];

  for (let i = 0; i < 220; i += 1) {
    const ang = (i / 220) * Math.PI * 2 + (rand() - 0.5) * 0.05;
    const patchNoise = Math.sin(ang * 5.0 + 0.8) + Math.cos(ang * 3.0 - 0.4);
    if (patchNoise < -0.45) continue;
    const rFactor = 0.99 + rand() * 0.14;
    const baseR = lakeShoreRadius(ang) * rFactor;
    const x = LAKE_CENTER.x + Math.cos(ang) * (baseR / 1.12);
    const z = LAKE_CENTER.z + Math.sin(ang) * (baseR / 0.72);
    reeds.push({
      x,
      y: Math.max(LAKE_WATER_Y - 0.08, sampleWorldElevation(x, z)),
      z,
      scaleXZ: 0.85 + rand() * 0.95,
      scaleY: 0.7 + rand() * 0.8,
      rotY: rand() * Math.PI * 2,
    });
  }

  for (let i = 0; i < 64; i += 1) {
    const ang = rand() * Math.PI * 2;
    const baseR = lakeShoreRadius(ang) * (0.98 + rand() * 0.13);
    const x = LAKE_CENTER.x + Math.cos(ang) * (baseR / 1.12);
    const z = LAKE_CENTER.z + Math.sin(ang) * (baseR / 0.72);
    rocks.push({
      x,
      y: Math.max(LAKE_WATER_Y - 0.12, sampleWorldElevation(x, z)) + 0.05,
      z,
      scaleXZ: 0.9 + rand() * 1.65,
      scaleY: 0.45 + rand() * 0.65,
      rotY: rand() * Math.PI * 2,
    });
  }

  return { reeds, rocks };
}
