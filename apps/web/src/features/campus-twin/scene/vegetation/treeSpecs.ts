import type { Season } from '../../../../types/api';
import type { BuiltRoadSegment } from '../roadNetwork';
import { minDistanceToSecondaryRoadEdge } from '../secondaryAccessRoad';

/**
 * Deterministic tree registry, species taxonomy, building/road exclusion helpers,
 * and phenology progression driving Spring leaf-out, lush Summer, staged Fall leaf drop,
 * and genuinely leafless Winter deciduous trees.
 */

export type TreeCategory = 'deciduous' | 'flowering' | 'evergreen';
export type TreeSpecies = 'oak' | 'maple' | 'elm' | 'cherry' | 'dogwood' | 'conifer';
export type TreeZone = 'quad' | 'midground' | 'woodland';

export interface TreeInstance {
  id: number;
  x: number;
  z: number;
  rotY: number;
  category: TreeCategory;
  species: TreeSpecies;
  zone: TreeZone;
  heightScale: number;
  widthScale: number;
  trunkThickness: number;
  hueJitter: number;
  lightJitter: number;
  /** Deterministic per-tree autumn phenology in [0, 1) — drives full → thinning → sparse → bare mix. */
  fallStageSeed: number;
  /** Deterministic per-tree spring leaf-out & bloom stage in [0, 1). */
  springStageSeed: number;
}

export type FallStage = 'green_gold' | 'peak_color' | 'thinning' | 'sparse' | 'bare';

export interface TreeFoliageState {
  visible: boolean;
  /** Fraction [0, 1] of foliage clusters rendered (0 = completely leafless bare branches). */
  clusterFraction: number;
  /** Individual cluster scale multiplier (smaller in early Spring leaf-out & thinning Fall). */
  clusterScale: number;
  /** Optional stage label for tests/diagnostics. */
  fallStage: FallStage | null;
  /** Color index offset for deterministic foliage variety. */
  isBlossom: boolean;
}

export interface BuildingFootprint {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const BUILDING_EXCLUSION_ZONES: ReadonlyArray<BuildingFootprint> = [
  // Raman Engineering Hall
  { minX: -54.5, maxX: -33.5, minZ: -8.5, maxZ: 10.5 },
  // Curie Science & Mathematics Complex
  { minX: -48.5, maxX: -27.5, minZ: -31.5, maxZ: -14.5 },
  // Materials Research Lab
  { minX: -7.5, maxX: 16.5, minZ: -50.5, maxZ: -34.5 },
  // Central Knowledge Library
  { minX: -9.5, maxX: 9.5, minZ: -31.3, maxZ: -13.3 },
  // Founders Administration Hall
  { minX: -11.5, maxX: 11.5, minZ: 18.1, maxZ: 30.1 },
  // North Quad Residence Hall
  { minX: -31.5, maxX: -12.5, minZ: -47.5, maxZ: -34.5 },
  // South Meadow Residence Hall
  { minX: 20.5, maxX: 39.5, minZ: -43.5, maxZ: -30.5 },
  // Sports & Recreation Center
  { minX: 23.5, maxX: 46.5, minZ: -19.5, maxZ: -2.5 },
  // Solar Parking Canopy
  { minX: -44.0, maxX: -21.0, minZ: 26.5, maxZ: 36.2 },
  // EV Hubs A & B
  { minX: -29.5, maxX: -19.5, minZ: 12.5, maxZ: 20.5 },
  { minX: 24.5, maxX: 33.5, minZ: 10.5, maxZ: 18.5 },
  // Battery Bank & Utility Substation
  { minX: -64.5, maxX: -49.5, minZ: 15.0, maxZ: 40.5 },
  // Entrance Gate Piers & Approach Portal
  { minX: -10.5, maxX: 10.5, minZ: 48.0, maxZ: 56.0 },
  // Courtyard Central Fountain (open quad centered at z=2.9)
  { minX: -4.4, maxX: 4.4, minZ: -1.6, maxZ: 7.4 },
];

export const CROSSWALK_EXCLUSION_ZONES: ReadonlyArray<BuildingFootprint> = [
  // Founders T-junction south zebra crosswalk
  { minX: -5.2, maxX: 5.2, minZ: 38.8, maxZ: 43.6 },
  // Founders T-junction west zebra crosswalk
  { minX: -9.0, maxX: -4.6, minZ: 33.0, maxZ: 39.2 },
  // Founders T-junction east zebra crosswalk
  { minX: 4.6, maxX: 9.0, minZ: 33.0, maxZ: 39.2 },
  // East Blvd crosswalk
  { minX: 38.0, maxX: 44.5, minZ: 19.6, maxZ: 26.2 },
];

function makeRng(seedStart: number) {
  let s = seedStart;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Check whether an `(x, z)` point sits inside any building footprint or crosswalk box.
 */
export function isInsideAnyZone(
  x: number,
  z: number,
  zones: ReadonlyArray<BuildingFootprint>,
  padding = 0,
): boolean {
  for (const b of zones) {
    if (x >= b.minX - padding && x <= b.maxX + padding && z >= b.minZ - padding && z <= b.maxZ + padding) {
      return true;
    }
  }
  return false;
}

/**
 * Pre-sampled centerline lookup for fast road clearance checks (keeps travel lanes & crosswalks crisp).
 */
export interface RoadSampler {
  samples: Array<{ x: number; z: number; halfWidth: number }>;
}

export function createRoadSampler(segments: ReadonlyArray<BuiltRoadSegment>): RoadSampler {
  const samples: Array<{ x: number; z: number; halfWidth: number }> = [];
  for (const seg of segments) {
    const count = Math.max(12, Math.round(seg.length / 2.2));
    for (let i = 0; i <= count; i += 1) {
      const pt = seg.curve.getPointAt(i / count);
      samples.push({ x: pt.x, z: pt.z, halfWidth: seg.width / 2 });
    }
  }
  // Founders rounded T-junction apron
  samples.push({ x: 0, z: 36.2, halfWidth: 6.4 });
  return { samples };
}

export function minDistanceToRoadEdge(sampler: RoadSampler, x: number, z: number): number {
  let minEdge = Infinity;
  for (const s of sampler.samples) {
    const d = Math.hypot(x - s.x, z - s.z) - s.halfWidth;
    if (d < minEdge) minEdge = d;
  }
  return minEdge;
}

/**
 * Canonical curated campus trees + dense deterministic multi-row perimeter woodland.
 * Tree IDs, locations, and species stay strictly constant across all 4 seasons.
 */
export function buildCampusTrees(): TreeInstance[] {
  const rand = makeRng(7109);
  const trees: TreeInstance[] = [];
  let nextId = 1;

  const pushTree = (
    x: number,
    z: number,
    heightScale: number,
    species: TreeSpecies,
    zone: TreeZone,
    forcedFallSeed?: number,
    forcedSpringSeed?: number,
  ) => {
    const category: TreeCategory =
      species === 'conifer' ? 'evergreen' : species === 'cherry' || species === 'dogwood' ? 'flowering' : 'deciduous';
    trees.push({
      id: nextId++,
      x,
      z,
      rotY: rand() * Math.PI * 2,
      category,
      species,
      zone,
      heightScale,
      widthScale: heightScale * (0.9 + rand() * 0.22),
      trunkThickness: 0.92 + rand() * 0.24,
      hueJitter: (rand() - 0.5) * 0.035,
      lightJitter: (rand() - 0.5) * 0.08,
      fallStageSeed: forcedFallSeed ?? rand(),
      springStageSeed: forcedSpringSeed ?? rand(),
    });
  };

  // --- Hero Quad Perimeter Flowering Trees (kept clear of widened open central quadrangle!) ---
  // Deterministic staged fallStageSeed ensures visible full / thinning / bare variety around the quad!
  pushTree(-18.0, -7.2, 1.04, 'cherry', 'quad', 0.34, 0.72);
  pushTree(18.0, -7.2, 1.06, 'dogwood', 'quad', 0.58, 0.65);
  pushTree(-18.2, 10.4, 0.98, 'dogwood', 'quad', 0.89, 0.84); // bare in Fall
  pushTree(18.6, 10.4, 1.02, 'cherry', 'quad', 0.42, 0.92);
  pushTree(-19.5, -13.2, 1.06, 'cherry', 'quad', 0.76, 0.55); // sparse in Fall
  pushTree(19.5, -13.2, 1.02, 'dogwood', 'quad', 0.28, 0.78);
  pushTree(-11.2, 46.8, 0.94, 'cherry', 'quad', 0.38, 0.95);
  pushTree(11.2, 46.8, 0.96, 'dogwood', 'quad', 0.64, 0.82); // thinning in Fall
  pushTree(24.5, 24.5, 0.98, 'cherry', 'midground', 0.48, 0.74);
  pushTree(-19.5, 3.6, 0.92, 'dogwood', 'quad', 0.92, 0.88); // bare in Fall
  pushTree(19.5, 3.6, 0.92, 'cherry', 'quad', 0.21, 0.6); // green/gold in Fall
  pushTree(-24.5, -26.5, 0.95, 'cherry', 'midground', 0.52, 0.7);
  pushTree(22.0, -24.5, 1.0, 'dogwood', 'midground', 0.66, 0.81);
  pushTree(-49.0, -13.0, 0.94, 'cherry', 'midground', 0.41, 0.68);

  // --- Hero Midground & Quad Shade Trees (Oak, Maple, Elm + Anchor Evergreens) ---
  pushTree(-19.2, 2.5, 1.18, 'oak', 'quad', 0.14, 0.58); // retained green-gold in Fall
  pushTree(19.2, 2.5, 1.22, 'maple', 'quad', 0.36, 0.72); // vivid crimson/orange maple in Fall
  pushTree(-15.5, 24.5, 1.12, 'elm', 'quad', 0.91, 0.45); // completely bare arching elm in Fall
  pushTree(15.8, 25.5, 1.14, 'maple', 'quad', 0.62, 0.8); // partially depleted maple showing branches
  pushTree(18.5, 39.2, 1.16, 'oak', 'midground', 0.44, 0.64); // peak amber oak
  pushTree(-11.5, 40.5, 1.06, 'elm', 'quad', 0.79, 0.5); // sparse wispy elm
  pushTree(-14.5, -31.5, 1.26, 'oak', 'midground', 0.94, 0.76); // bare oak against Research Lab
  pushTree(16.5, -29.0, 1.24, 'conifer', 'midground');
  pushTree(47.0, -26.0, 1.18, 'maple', 'midground', 0.32, 0.86);
  pushTree(46.5, 4.5, 1.14, 'oak', 'midground', 0.68, 0.62); // thinning oak beside Sports Center
  pushTree(-46.5, 16.5, 1.08, 'conifer', 'midground');
  pushTree(35.5, 37.0, 1.22, 'elm', 'midground', 0.48, 0.74);
  pushTree(44.0, 31.0, 1.18, 'maple', 'midground', 0.93, 0.44); // bare foreground maple right side

  // Extra ornamental & mature framing trees for richer Summer/Fall campus texture
  pushTree(-29.0, 46.8, 1.08, 'oak', 'midground', 0.39, 0.7);
  pushTree(-37.0, 47.4, 1.0, 'conifer', 'midground');
  pushTree(27.5, 42.5, 1.06, 'maple', 'midground', 0.55, 0.82);
  pushTree(-53.5, 8.5, 1.06, 'maple', 'midground', 0.87, 0.6); // bare west flank
  pushTree(56.5, 15.0, 1.12, 'conifer', 'midground');
  pushTree(59.0, 2.5, 1.08, 'oak', 'midground', 0.24, 0.72);
  pushTree(-31.5, 5.5, 0.95, 'dogwood', 'midground', 0.49, 0.88);
  pushTree(22.5, -5.0, 0.94, 'elm', 'quad', 0.74, 0.66); // sparse near Sports Center

  // --- Dense Multi-Row Northern Horizon Woodland ---
  const decChoices: TreeSpecies[] = ['oak', 'maple', 'elm'];
  for (let row = 0; row < 5; row += 1) {
    const zBase = -59 - row * 10.5;
    for (let x = -126; x <= 126; x += 9.8) {
      const jitterX = (rand() - 0.5) * 4.2;
      const jitterZ = (rand() - 0.5) * 3.8;
      const isEvergreen = rand() > 0.58;
      const species: TreeSpecies = isEvergreen
        ? 'conifer'
        : decChoices[Math.floor(rand() * decChoices.length)];
      pushTree(x + jitterX, zBase + jitterZ, 1.18 + rand() * 0.68 + row * 0.14, species, 'woodland');
    }
  }

  // --- West & East Flanking Woodland ---
  for (let z = -50; z <= 64; z += 9.8) {
    for (let col = 0; col < 3; col += 1) {
      const leftEv = rand() > 0.55;
      pushTree(
        -76 - col * 9.5 + (rand() - 0.5) * 3.5,
        z + (rand() - 0.5) * 3.5,
        1.14 + rand() * 0.52,
        leftEv ? 'conifer' : decChoices[Math.floor(rand() * decChoices.length)],
        'woodland',
      );
      const rightEv = rand() > 0.54;
      pushTree(
        64 + col * 9.5 + (rand() - 0.5) * 3.5,
        z + (rand() - 0.5) * 3.5,
        1.14 + rand() * 0.52,
        rightEv ? 'conifer' : decChoices[Math.floor(rand() * decChoices.length)],
        'woodland',
      );
    }
  }

  // --- Foreground Corner Woodland framing the Entrance Gate outside the piers ---
  for (let x = -66; x <= -17; x += 9.0) {
    const isEv = rand() > 0.6;
    pushTree(
      x + (rand() - 0.5) * 2.5,
      51.5 + (rand() - 0.5) * 6.0,
      1.0 + rand() * 0.44,
      isEv ? 'conifer' : decChoices[Math.floor(rand() * decChoices.length)],
      'woodland',
    );
  }
  for (let x = 17; x <= 62; x += 9.0) {
    const isEv = rand() > 0.58;
    pushTree(
      x + (rand() - 0.5) * 2.5,
      49.5 + (rand() - 0.5) * 7.5,
      1.0 + rand() * 0.44,
      isEv ? 'conifer' : decChoices[Math.floor(rand() * decChoices.length)],
      'woodland',
    );
  }

  // Drop only trees that intersect the decorative Secondary Campus Access Road corridor
  // (slightly wider 5.2 m canopy clearance near the Sports Center junction mouth so it reads cleanly)
  return trees.filter((t) => {
    const minEdge = minDistanceToSecondaryRoadEdge(t.x, t.z);
    if (t.x < 92 && t.z > -38) return minEdge >= 5.2;
    return minEdge >= 3.4;
  });
}

/**
 * Deterministic within-season progression [0..1] derived from dayOfYear (N/S hemisphere agnostic
 * once season is already chosen by the backend). Mid-season canonical dates keep rich variety.
 */
export function resolveTreeFoliageState(
  tree: TreeInstance,
  season: Season,
  dayOfYear: number,
): TreeFoliageState {
  if (tree.category === 'evergreen') {
    return { visible: true, clusterFraction: 1, clusterScale: 1, fallStage: null, isBlossom: false };
  }

  if (season === 'WINTER') {
    // STRICTLY leafless deciduous & flowering trees in Winter — zero foliage spheres!
    return { visible: false, clusterFraction: 0, clusterScale: 0, fallStage: 'bare', isBlossom: false };
  }

  if (season === 'SUMMER') {
    // Full mature lush canopies; spring blossoms fully gone
    return { visible: true, clusterFraction: 1, clusterScale: 1.28, fallStage: null, isBlossom: false };
  }

  if (season === 'SPRING') {
    const isBlossom = tree.category === 'flowering';
    // Subtle leaf-out variety: some early tender small buds/leaves, some expanding full light-green
    const phase = ((dayOfYear % 91) / 91) * 0.25 + 0.56;
    const growth = Math.max(0.48, Math.min(1.0, phase + (tree.springStageSeed - 0.45) * 0.62));
    return {
      visible: true,
      clusterFraction: isBlossom ? 0.94 : Math.max(0.62, Math.min(1, growth + 0.16)),
      clusterScale: isBlossom ? 0.92 + tree.springStageSeed * 0.2 : 0.78 + growth * 0.34,
      fallStage: null,
      isBlossom,
    };
  }

  // FALL: rich simultaneous progression across full green/gold, peak amber/red/orange,
  // partially depleted thinning canopies (exposing branches), sparse wisps, and bare branches.
  const s = tree.fallStageSeed;
  if (s < 0.20) {
    return { visible: true, clusterFraction: 0.95, clusterScale: 0.98, fallStage: 'green_gold', isBlossom: false };
  }
  if (s < 0.52) {
    return { visible: true, clusterFraction: 0.90, clusterScale: 0.96, fallStage: 'peak_color', isBlossom: false };
  }
  if (s < 0.72) {
    return { visible: true, clusterFraction: 0.46, clusterScale: 0.78, fallStage: 'thinning', isBlossom: false };
  }
  if (s < 0.83) {
    return { visible: true, clusterFraction: 0.22, clusterScale: 0.64, fallStage: 'sparse', isBlossom: false };
  }
  return { visible: false, clusterFraction: 0, clusterScale: 0, fallStage: 'bare', isBlossom: false };
}

export interface FlowerbedPoint {
  x: number;
  z: number;
  scale: number;
  rotY: number;
  colorIdx: number;
}

/**
 * Curated spring pathway, entrance gate, courtyard ring, and building-entry flowerbeds.
 */
export function buildSpringFlowerbeds(): FlowerbedPoint[] {
  const rand = makeRng(2027);
  const pts: FlowerbedPoint[] = [];

  const scatterCluster = (cx: number, cz: number, rx: number, rz: number, count: number) => {
    for (let i = 0; i < count; i += 1) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand());
      pts.push({
        x: cx + Math.cos(a) * rx * d,
        z: cz + Math.sin(a) * rz * d,
        scale: 0.78 + rand() * 0.68,
        rotY: rand() * Math.PI * 2,
        colorIdx: Math.floor(rand() * 5),
      });
    }
  };

  // Entrance gate flanking beds
  scatterCluster(-7.6, 49.4, 2.5, 1.4, 16);
  scatterCluster(7.6, 49.4, 2.5, 1.4, 16);
  scatterCluster(-6.8, 54.6, 2.2, 1.2, 12);
  scatterCluster(6.8, 54.6, 2.2, 1.2, 12);

  // Central courtyard radial ring borders (centered at z=2.9)
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2 + 0.39;
    scatterCluster(Math.cos(a) * 13.4, 2.9 + Math.sin(a) * 13.4, 1.8, 1.35, 10);
  }
  // Fountain surround petals
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    scatterCluster(Math.cos(a) * 3.7, 2.9 + Math.sin(a) * 3.7, 0.85, 0.75, 7);
  }

  // Building entrance walkway flowerbeds
  scatterCluster(-6.2, 30.2, 2.8, 0.8, 12); // Admin Hall S
  scatterCluster(6.2, 30.2, 2.8, 0.8, 12);
  scatterCluster(-5.8, -12.6, 2.4, 0.9, 10); // Library S
  scatterCluster(5.8, -12.6, 2.4, 0.9, 10);
  scatterCluster(-34.2, 3.8, 1.3, 3.2, 12); // Engineering Hall E
  scatterCluster(-27.8, -22.2, 1.4, 2.8, 10); // Science E
  scatterCluster(24.0, -7.8, 1.4, 2.8, 10); // Sports Center W
  scatterCluster(-22.0, -34.2, 3.2, 0.9, 10); // North Res S
  scatterCluster(30.0, -30.2, 3.2, 0.9, 10); // South Res S

  return pts;
}

export interface ShrubPoint {
  x: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotY: number;
  toneIdx: number;
}

/**
 * Permanent foundation & walkway landscape shrubs (lush green in Summer, russet in Fall, muted/evergreen in Winter).
 */
export function buildCampusShrubs(): ShrubPoint[] {
  const rand = makeRng(3119);
  const shrubs: ShrubPoint[] = [];

  const row = (x0: number, z0: number, x1: number, z1: number, count: number, size = 0.65) => {
    for (let i = 0; i < count; i += 1) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      shrubs.push({
        x: x0 + (x1 - x0) * t + (rand() - 0.5) * 0.45,
        z: z0 + (z1 - z0) * t + (rand() - 0.5) * 0.45,
        scaleX: size * (0.85 + rand() * 0.48),
        scaleY: size * (0.62 + rand() * 0.34),
        scaleZ: size * (0.85 + rand() * 0.42),
        rotY: rand() * Math.PI * 2,
        toneIdx: Math.floor(rand() * 3),
      });
    }
  };

  // Entrance gate flanks
  row(-12.5, 50.0, -8.5, 50.0, 4, 0.85);
  row(8.5, 50.0, 12.5, 50.0, 4, 0.85);
  // Admin Hall front hedges
  row(-10.5, 28.2, -3.5, 28.2, 5, 0.68);
  row(3.5, 28.2, 10.5, 28.2, 5, 0.68);
  // Library front terrace hedges
  row(-9.2, -5.8, -3.8, -5.8, 4, 0.72);
  row(3.8, -5.8, 9.2, -5.8, 4, 0.72);
  // Courtyard quadrant hedges
  row(-8.8, -7.2, -5.2, -9.2, 3, 0.74);
  row(5.2, -9.2, 8.8, -7.2, 3, 0.74);
  row(-11.5, 11.4, -7.8, 13.8, 3, 0.7);
  row(7.8, 13.8, 11.5, 11.4, 3, 0.7);
  // Engineering, Science, Sports Center, Residences & Substation screening
  row(-34.2, -4.5, -34.2, 6.5, 6, 0.75);
  row(-27.2, -27.0, -27.2, -17.5, 5, 0.7);
  row(23.8, -14.5, 23.8, -3.5, 5, 0.72);
  row(-29.0, -34.0, -14.5, -34.0, 6, 0.68);
  row(22.5, -30.0, 37.5, -30.0, 6, 0.68);
  row(-51.0, 39.2, -62.5, 39.2, 6, 0.78);
  return shrubs;
}

export interface FallenLeafPatch {
  x: number;
  z: number;
  scaleX: number;
  scaleZ: number;
  rotY: number;
  colorIdx: number;
}

export interface ScatteredLeaf {
  x: number;
  z: number;
  y: number;
  scale: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  colorIdx: number;
}

/**
 * Natural non-uniform autumn leaf accumulation patterns:
 * - Thick drifts directly beneath deciduous & flowering trees (weighted slightly downwind +X/+Z).
 * - Curb/sidewalk gutter drifts along loop & boulevard edges.
 * - Corner drifts tucked beside building walls & quad rings.
 * - Strictly excludes asphalt travel lanes, zebra crosswalks, and building interiors.
 */
export function buildFallLeafLitter(
  trees: ReadonlyArray<TreeInstance>,
  roadSampler: RoadSampler,
): { patches: FallenLeafPatch[]; leaves: ScatteredLeaf[] } {
  const rand = makeRng(9041);
  const patches: FallenLeafPatch[] = [];
  const leaves: ScatteredLeaf[] = [];

  const isSafeForLawnLeaf = (x: number, z: number, minRoadGap: number) => {
    if (isInsideAnyZone(x, z, BUILDING_EXCLUSION_ZONES, -0.3)) return false;
    if (isInsideAnyZone(x, z, CROSSWALK_EXCLUSION_ZONES, 0.6)) return false;
    return minDistanceToRoadEdge(roadSampler, x, z) >= minRoadGap;
  };

  // 1. Dense tree-skirt drifts under visible campus deciduous & flowering trees
  const campusTrees = trees.filter((t) => t.category !== 'evergreen' && t.zone !== 'woodland');
  for (const t of campusTrees) {
    // Late-stage bare/sparse trees dropped the heaviest leaf blankets underneath!
    const dropWeight = t.fallStageSeed >= 0.72 ? 1.35 : t.fallStageSeed >= 0.45 ? 1.15 : 0.78;
    const baseR = 3.2 * t.widthScale;
    const patchCount = Math.round(4 * dropWeight);
    for (let p = 0; p < patchCount; p += 1) {
      const a = rand() * Math.PI * 2;
      const dist = rand() * baseR * 0.95;
      const px = t.x + Math.cos(a) * dist + 0.65; // subtle downwind drift
      const pz = t.z + Math.sin(a) * dist + 0.35;
      if (!isSafeForLawnLeaf(px, pz, 0.35)) continue;
      patches.push({
        x: px,
        z: pz,
        scaleX: (1.5 + rand() * 1.4) * dropWeight,
        scaleZ: (1.2 + rand() * 1.1) * dropWeight,
        rotY: rand() * Math.PI * 2,
        colorIdx: Math.floor(rand() * 6),
      });
    }

    const leafCount = Math.round(36 * dropWeight);
    for (let l = 0; l < leafCount; l += 1) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * (baseR * 1.85);
      const lx = t.x + Math.cos(a) * r + 0.7;
      const lz = t.z + Math.sin(a) * r + 0.35;
      if (!isSafeForLawnLeaf(lx, lz, -0.05)) continue;
      leaves.push({
        x: lx,
        z: lz,
        y: 0.055 + rand() * 0.04,
        scale: 0.38 + rand() * 0.36,
        rotX: (rand() - 0.5) * 0.25,
        rotY: rand() * Math.PI * 2,
        rotZ: (rand() - 0.5) * 0.22,
        colorIdx: Math.floor(rand() * 6),
      });
    }
  }

  // 2. Curbside & sidewalk edge wind-blown drifts (outside travel lanes & crosswalks!)
  for (let i = 0; i < roadSampler.samples.length; i += 2) {
    const s = roadSampler.samples[i];
    for (const side of [-1, 1]) {
      if (rand() > 0.55) continue;
      const a = rand() * Math.PI * 2;
      const off = s.halfWidth + 0.45 + rand() * 1.9;
      const lx = s.x + Math.cos(a) * off * side;
      const lz = s.z + Math.sin(a) * off * side;
      if (Math.abs(lx) > 68 || lz > 56 || lz < -56) continue;
      if (!isSafeForLawnLeaf(lx, lz, 0.25)) continue;
      if (rand() > 0.76) {
        patches.push({
          x: lx,
          z: lz,
          scaleX: 0.95 + rand() * 0.9,
          scaleZ: 0.68 + rand() * 0.7,
          rotY: rand() * Math.PI * 2,
          colorIdx: Math.floor(rand() * 6),
        });
      }
      for (let k = 0; k < 3; k += 1) {
        const kx = lx + (rand() - 0.5) * 1.8;
        const kz = lz + (rand() - 0.5) * 1.8;
        if (!isSafeForLawnLeaf(kx, kz, 0.1)) continue;
        leaves.push({
          x: kx,
          z: kz,
          y: 0.068 + rand() * 0.032,
          scale: 0.35 + rand() * 0.28,
          rotX: (rand() - 0.5) * 0.18,
          rotY: rand() * Math.PI * 2,
          rotZ: (rand() - 0.5) * 0.18,
          colorIdx: Math.floor(rand() * 6),
        });
      }
    }
  }

  // 3. Scattered drifts beside buildings & across the central radial quad lawn
  for (let i = 0; i < 420; i += 1) {
    const lx = (rand() - 0.5) * 102;
    const lz = (rand() - 0.5) * 92 + 4;
    if (!isSafeForLawnLeaf(lx, lz, 0.45)) continue;
    leaves.push({
      x: lx,
      z: lz,
      y: 0.06 + rand() * 0.035,
      scale: 0.34 + rand() * 0.34,
      rotX: (rand() - 0.5) * 0.2,
      rotY: rand() * Math.PI * 2,
      rotZ: (rand() - 0.5) * 0.2,
      colorIdx: Math.floor(rand() * 6),
    });
  }

  // 4. Dedicated wind-tucked drifts near Admin Hall, Library, Engineering, and Gate
  const wallHotspots: Array<[number, number, number]> = [
    [-9.5, 30.6, 22], [9.5, 30.6, 22], [-7.5, -12.2, 18], [7.5, -12.2, 18],
    [-33.0, 6.0, 18], [-27.0, -24.0, 14], [24.0, -9.0, 14], [-9.2, 48.2, 18], [9.2, 48.2, 18],
    [-13.4, 2.9, 20], [13.4, 2.9, 20], [0.0, 16.2, 18],
  ];
  for (const [hx, hz, count] of wallHotspots) {
    if (isSafeForLawnLeaf(hx, hz, 0.15)) {
      patches.push({
        x: hx,
        z: hz,
        scaleX: 2.0 + rand() * 0.9,
        scaleZ: 1.15 + rand() * 0.7,
        rotY: rand() * Math.PI * 2,
        colorIdx: Math.floor(rand() * 6),
      });
    }
    for (let k = 0; k < count; k += 1) {
      const lx = hx + (rand() - 0.5) * 5.2;
      const lz = hz + (rand() - 0.5) * 3.8;
      if (!isSafeForLawnLeaf(lx, lz, 0.1)) continue;
      leaves.push({
        x: lx,
        z: lz,
        y: 0.068 + rand() * 0.032,
        scale: 0.36 + rand() * 0.32,
        rotX: (rand() - 0.5) * 0.18,
        rotY: rand() * Math.PI * 2,
        rotZ: (rand() - 0.5) * 0.18,
        colorIdx: Math.floor(rand() * 6),
      });
    }
  }

  return { patches, leaves };
}
