import * as THREE from 'three';

/**
 * Authoritative parametric campus road network matching the Gautam University masterplan.
 *
 * - Continuous CatmullRomCurve3 spline segments (no disconnected rectangular boxes).
 * - Designed as a typed directed/undirected graph with named nodes and EV route definitions
 *   so future Phase 3 simulation can animate EVs cleanly from the entrance gate across
 *   campus roads, parking bays, and both EV charging hubs using `sampleEvRoute`.
 * - Streetlights are generated strictly by sampling arc-length along the road curves.
 */

export type RoadKind = 'boulevard' | 'loop' | 'driveway' | 'parking_aisle';

export interface RoadNode {
  id: string;
  x: number;
  z: number;
  label: string;
}

export interface RoadSegmentDef {
  id: string;
  name: string;
  kind: RoadKind;
  fromNode: string;
  toNode: string;
  width: number;
  lanes: 1 | 2;
  hasCenterline: boolean;
  hasSidewalk: boolean;
  sidewalkWidth: number;
  hasCurbs: boolean;
  speedLimitMps: number;
  samples: number;
  closed?: boolean;
  points: ReadonlyArray<[number, number]>;
}

export interface StreetlightPlacement {
  x: number;
  z: number;
  rotY: number;
  roadId: string;
}

export interface EvRouteLeg {
  segmentId: string;
  reverse?: boolean;
  laneOffsetFactor?: number;
}

export interface EvRouteDef {
  id:
    | 'entrance_to_solar_canopy'
    | 'entrance_to_ev_hub_a'
    | 'entrance_to_ev_hub_b'
    | 'ev_hub_a_to_exit'
    | 'ev_hub_b_to_exit'
    | 'campus_loop_cw';
  label: string;
  legs: ReadonlyArray<EvRouteLeg>;
}

export interface BuiltRoadSegment extends RoadSegmentDef {
  curve: THREE.CatmullRomCurve3;
  length: number;
}

export const ROAD_NODES: Record<string, RoadNode> = {
  gate_approach_south: { id: 'gate_approach_south', x: 0, z: 61, label: 'Public Road Approach' },
  gate_portal: { id: 'gate_portal', x: 0, z: 52, label: 'Gautam University Gate' },
  junction_south: { id: 'junction_south', x: 0, z: 36, label: 'Founders T-Junction' },
  sw_canopy_east: { id: 'sw_canopy_east', x: -19, z: 39.2, label: 'Solar Canopy East Turnoff' },
  sw_canopy_west: { id: 'sw_canopy_west', x: -45.5, z: 40.6, label: 'Solar Canopy West Merge' },
  substation_south: { id: 'substation_south', x: -60, z: 42.4, label: 'Substation South Bend' },
  west_service_turn: { id: 'west_service_turn', x: -66.5, z: 22.5, label: 'Utility Service Turnoff' },
  nw_bend: { id: 'nw_bend', x: -57, z: -36, label: 'North-West Loop Bend' },
  north_center: { id: 'north_center', x: 2, z: -53, label: 'North Research Drive' },
  ne_bend: { id: 'ne_bend', x: 43, z: -41, label: 'North-East Residence Bend' },
  east_sports: { id: 'east_sports', x: 54.5, z: -10, label: 'Sports Center East Curve' },
  se_evb_turn: { id: 'se_evb_turn', x: 41.2, z: 22.6, label: 'EV Hub B Turnoff' },
  eva_bay_entry: { id: 'eva_bay_entry', x: -22.5, z: 18.2, label: 'EV Hub A Charging Apron' },
  evb_bay_entry: { id: 'evb_bay_entry', x: 31.8, z: 16.5, label: 'EV Hub B Charging Apron' },
  utility_pad: { id: 'utility_pad', x: -56.5, z: 22.5, label: 'Battery & Substation Yard' },
};

/**
 * Primary continuous campus roads matching the reference image:
 * - Straight foreground approach passing under the Gautam University gate to the south T-junction.
 * - Continuous closed curved loop encircling Administration, Library, Research, Residences,
 *   Sports Center, EV Hubs, Solar Parking Canopy, Engineering, Science, Battery & Substation.
 * - Drive-through Solar Parking Canopy aisle and smooth curved EV Hub A / B access aprons.
 */
export const ROAD_SEGMENT_DEFS: ReadonlyArray<RoadSegmentDef> = [
  {
    id: 'approach_south',
    name: 'University Entrance Boulevard',
    kind: 'boulevard',
    fromNode: 'gate_approach_south',
    toNode: 'junction_south',
    width: 8.2,
    lanes: 2,
    hasCenterline: true,
    hasSidewalk: true,
    sidewalkWidth: 1.9,
    hasCurbs: true,
    speedLimitMps: 8.9,
    samples: 32,
    points: [
      [0, 61],
      [0, 56],
      [0, 52],
      [0, 43],
      [0, 36.2],
    ],
  },
  {
    id: 'south_west_boulevard',
    name: 'South-West Boulevard',
    kind: 'boulevard',
    fromNode: 'junction_south',
    toNode: 'substation_south',
    width: 6.6,
    lanes: 2,
    hasCenterline: true,
    hasSidewalk: true,
    sidewalkWidth: 1.5,
    hasCurbs: true,
    speedLimitMps: 8.0,
    samples: 72,
    points: [
      [0, 36],
      [-7.5, 36],
      [-13.5, 36.6],
      [-19, 39.2],
      [-24.5, 42.1],
      [-33, 42.8],
      [-41, 41.8],
      [-45.5, 40.6],
      [-52, 42.6],
      [-60, 42.4],
    ],
  },
  {
    id: 'outer_west_north_loop',
    name: 'West & North Campus Loop',
    kind: 'loop',
    fromNode: 'substation_south',
    toNode: 'ne_bend',
    width: 5.8,
    lanes: 2,
    hasCenterline: true,
    hasSidewalk: false,
    sidewalkWidth: 0,
    hasCurbs: true,
    speedLimitMps: 7.5,
    samples: 96,
    points: [
      [-60, 42.4],
      [-66.5, 39.5],
      [-68.5, 31],
      [-66.5, 22.5],
      [-64.5, 10],
      [-62, -6],
      [-60, -21],
      [-57, -36],
      [-47, -47],
      [-30, -52],
      [-12, -53],
      [2, -53],
      [19, -52],
      [34, -48.5],
      [43, -41],
    ],
  },
  {
    id: 'east_boulevard',
    name: 'East Campus Loop Boulevard',
    kind: 'boulevard',
    fromNode: 'ne_bend',
    toNode: 'junction_south',
    width: 6.6,
    lanes: 2,
    hasCenterline: true,
    hasSidewalk: true,
    sidewalkWidth: 1.5,
    hasCurbs: true,
    speedLimitMps: 8.0,
    samples: 84,
    points: [
      [43, -41],
      [49.5, -31.5],
      [53.5, -20.5],
      [54.5, -10],
      [52.5, 1.5],
      [48, 13],
      [41.2, 22.6],
      [31.5, 30.2],
      [20.5, 34.4],
      [10, 36],
      [0, 36],
    ],
  },
  {
    id: 'spur_solar_canopy',
    name: 'Solar Parking Canopy Aisle',
    kind: 'parking_aisle',
    fromNode: 'sw_canopy_east',
    toNode: 'sw_canopy_west',
    width: 4.4,
    lanes: 1,
    hasCenterline: false,
    hasSidewalk: false,
    sidewalkWidth: 0,
    hasCurbs: true,
    speedLimitMps: 4.5,
    samples: 44,
    points: [
      [-19, 39.2],
      [-21.2, 36.6],
      [-26, 36.1],
      [-32.5, 36.1],
      [-39, 36.1],
      [-43.2, 36.9],
      [-45.5, 40.6],
    ],
  },
  {
    id: 'spur_ev_hub_a',
    name: 'EV Hub A Access Drive',
    kind: 'driveway',
    fromNode: 'sw_canopy_east',
    toNode: 'eva_bay_entry',
    width: 4.2,
    lanes: 1,
    hasCenterline: false,
    hasSidewalk: true,
    sidewalkWidth: 1.0,
    hasCurbs: true,
    speedLimitMps: 4.5,
    samples: 36,
    points: [
      [-18.8, 38.0],
      [-17.6, 31.5],
      [-17.2, 24.5],
      [-18.8, 20.2],
      [-22.5, 18.2],
    ],
  },
  {
    id: 'spur_ev_hub_b',
    name: 'EV Hub B Access Drive',
    kind: 'driveway',
    fromNode: 'se_evb_turn',
    toNode: 'evb_bay_entry',
    width: 4.4,
    lanes: 1,
    hasCenterline: false,
    hasSidewalk: true,
    sidewalkWidth: 1.0,
    hasCurbs: true,
    speedLimitMps: 4.5,
    samples: 30,
    points: [
      [41.2, 22.6],
      [37.2, 20.0],
      [33.8, 17.8],
      [31.8, 16.5],
    ],
  },
  {
    id: 'spur_utility_service',
    name: 'Utility & Battery Service Drive',
    kind: 'driveway',
    fromNode: 'west_service_turn',
    toNode: 'utility_pad',
    width: 3.8,
    lanes: 1,
    hasCenterline: false,
    hasSidewalk: false,
    sidewalkWidth: 0,
    hasCurbs: true,
    speedLimitMps: 3.5,
    samples: 18,
    points: [
      [-66.5, 22.5],
      [-61.5, 22.5],
      [-56.5, 22.5],
    ],
  },
];

export const EV_ROUTES: Record<EvRouteDef['id'], EvRouteDef> = {
  entrance_to_solar_canopy: {
    id: 'entrance_to_solar_canopy',
    label: 'Gate → Solar Parking Canopy',
    legs: [
      { segmentId: 'approach_south', laneOffsetFactor: 0.24 },
      { segmentId: 'south_west_boulevard', laneOffsetFactor: 0.22 },
      { segmentId: 'spur_solar_canopy', laneOffsetFactor: 0.0 },
    ],
  },
  entrance_to_ev_hub_a: {
    id: 'entrance_to_ev_hub_a',
    label: 'Gate → EV Hub A',
    legs: [
      { segmentId: 'approach_south', laneOffsetFactor: 0.24 },
      { segmentId: 'south_west_boulevard', laneOffsetFactor: 0.22 },
      { segmentId: 'spur_ev_hub_a', laneOffsetFactor: 0.0 },
    ],
  },
  entrance_to_ev_hub_b: {
    id: 'entrance_to_ev_hub_b',
    label: 'Gate → EV Hub B',
    legs: [
      { segmentId: 'approach_south', laneOffsetFactor: 0.24 },
      { segmentId: 'east_boulevard', reverse: true, laneOffsetFactor: 0.22 },
      { segmentId: 'spur_ev_hub_b', laneOffsetFactor: 0.0 },
    ],
  },
  ev_hub_a_to_exit: {
    id: 'ev_hub_a_to_exit',
    label: 'EV Hub A → Gate Exit',
    legs: [
      { segmentId: 'spur_ev_hub_a', reverse: true, laneOffsetFactor: 0.0 },
      { segmentId: 'south_west_boulevard', reverse: true, laneOffsetFactor: 0.22 },
      { segmentId: 'approach_south', reverse: true, laneOffsetFactor: 0.24 },
    ],
  },
  ev_hub_b_to_exit: {
    id: 'ev_hub_b_to_exit',
    label: 'EV Hub B → Gate Exit',
    legs: [
      { segmentId: 'spur_ev_hub_b', reverse: true, laneOffsetFactor: 0.0 },
      { segmentId: 'east_boulevard', laneOffsetFactor: 0.22 },
      { segmentId: 'approach_south', reverse: true, laneOffsetFactor: 0.24 },
    ],
  },
  campus_loop_cw: {
    id: 'campus_loop_cw',
    label: 'Full Campus Loop (Clockwise)',
    legs: [
      { segmentId: 'south_west_boulevard', laneOffsetFactor: 0.22 },
      { segmentId: 'outer_west_north_loop', laneOffsetFactor: 0.22 },
      { segmentId: 'east_boulevard', laneOffsetFactor: 0.22 },
    ],
  },
};

export function buildRoadNetwork(): BuiltRoadSegment[] {
  return ROAD_SEGMENT_DEFS.map((def) => {
    const vectors = def.points.map(([x, z]) => new THREE.Vector3(x, 0, z));
    const curve = new THREE.CatmullRomCurve3(vectors, Boolean(def.closed), 'catmullrom', 0.45);
    return {
      ...def,
      curve,
      length: curve.getLength(),
    };
  });
}

/**
 * Sample exact position and heading along any EV route for future simulated vehicle motion.
 * `progress` is clamped to [0, 1].
 */
export function sampleEvRoute(
  segments: ReadonlyArray<BuiltRoadSegment>,
  routeId: EvRouteDef['id'],
  progress: number,
): { x: number; z: number; headingRad: number; segmentId: string } | null {
  const route = EV_ROUTES[routeId];
  const byId = new Map(segments.map((s) => [s.id, s]));
  const legEntries = route.legs
    .map((leg) => ({ leg, seg: byId.get(leg.segmentId) }))
    .filter((entry): entry is { leg: EvRouteLeg; seg: BuiltRoadSegment } => Boolean(entry.seg));

  if (legEntries.length === 0) return null;
  const totalLen = legEntries.reduce((acc, e) => acc + e.seg.length, 0);
  const targetDist = THREE.MathUtils.clamp(progress, 0, 1) * totalLen;

  let cursor = 0;
  for (const { leg, seg } of legEntries) {
    if (targetDist <= cursor + seg.length || seg === legEntries[legEntries.length - 1].seg) {
      const localT = seg.length > 0 ? THREE.MathUtils.clamp((targetDist - cursor) / seg.length, 0, 1) : 0;
      const u = leg.reverse ? 1 - localT : localT;
      const pt = seg.curve.getPointAt(u);
      const rawTan = seg.curve.getTangentAt(u);
      const tx = leg.reverse ? -rawTan.x : rawTan.x;
      const tz = leg.reverse ? -rawTan.z : rawTan.z;
      const nx = -tz;
      const nz = tx;
      const offset = (leg.laneOffsetFactor ?? 0) * seg.width;
      return {
        x: pt.x + nx * offset,
        z: pt.z + nz * offset,
        headingRad: Math.atan2(tx, tz),
        segmentId: seg.id,
      };
    }
    cursor += seg.length;
  }
  return null;
}

/**
 * Build a smooth flat ribbon BufferGeometry offset laterally from a road spline.
 */
export function buildRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  samples: number,
  offsetLeft: number,
  offsetRight: number,
  y: number,
  uvRepeatPerUnit = 0.08,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const length = curve.getLength();

  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const nx = -tan.z;
    const nz = tan.x;
    const nLen = Math.hypot(nx, nz) || 1;
    const ux = nx / nLen;
    const uz = nz / nLen;

    positions.push(p.x + ux * offsetLeft, y, p.z + uz * offsetLeft);
    positions.push(p.x + ux * offsetRight, y, p.z + uz * offsetRight);
    normals.push(0, 1, 0, 0, 1, 0);
    const v = t * length * uvRepeatPerUnit;
    uvs.push(0, v, 1, v);

    if (i < samples) {
      const base = i * 2;
      // CCW upward (+Y) winding for top-facing road/curb/sidewalk ribbons
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Build dashed centerline rectangles following any road curve continuously.
 */
export function buildDashedStripeGeometry(
  curve: THREE.CatmullRomCurve3,
  y: number,
  dashLen = 2.2,
  gapLen = 2.4,
  width = 0.22,
  trimStart = 2.5,
  trimEnd = 2.5,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const totalLen = curve.getLength();
  const halfW = width / 2;
  let quadCount = 0;

  for (let d = trimStart; d + dashLen <= totalLen - trimEnd; d += dashLen + gapLen) {
    const t0 = THREE.MathUtils.clamp(d / totalLen, 0, 1);
    const t1 = THREE.MathUtils.clamp((d + dashLen) / totalLen, 0, 1);
    const p0 = curve.getPointAt(t0);
    const p1 = curve.getPointAt(t1);
    const tan = curve.getTangentAt((t0 + t1) / 2);
    const nx = -tan.z;
    const nz = tan.x;
    const nLen = Math.hypot(nx, nz) || 1;
    const ux = nx / nLen;
    const uz = nz / nLen;

    positions.push(
      p0.x - ux * halfW, y, p0.z - uz * halfW,
      p0.x + ux * halfW, y, p0.z + uz * halfW,
      p1.x - ux * halfW, y, p1.z - uz * halfW,
      p1.x + ux * halfW, y, p1.z + uz * halfW,
    );
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    const base = quadCount * 4;
    // CCW upward (+Y) winding for top-facing lane dashes
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    quadCount += 1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

/**
 * Sample streetlight pole positions strictly along curved road edges,
 * orienting each luminaire arm inward perpendicular to the asphalt centerline.
 */
export function sampleRoadStreetlights(segments: ReadonlyArray<BuiltRoadSegment>): StreetlightPlacement[] {
  const placements: StreetlightPlacement[] = [];
  const cfg: Record<string, { spacing: number; side: 1 | -1 | 'both'; startPad: number; endPad: number }> = {
    approach_south: { spacing: 10, side: 'both', startPad: 11, endPad: 7 },
    south_west_boulevard: { spacing: 15, side: 1, startPad: 9, endPad: 8 },
    east_boulevard: { spacing: 15, side: -1, startPad: 8, endPad: 9 },
    outer_west_north_loop: { spacing: 22, side: 1, startPad: 12, endPad: 12 },
  };

  for (const seg of segments) {
    const rule = cfg[seg.id];
    if (!rule) continue;
    const sides: Array<1 | -1> = rule.side === 'both' ? [-1, 1] : [rule.side];

    for (let dist = rule.startPad; dist <= seg.length - rule.endPad; dist += rule.spacing) {
      const t = dist / seg.length;
      const pt = seg.curve.getPointAt(t);
      const tan = seg.curve.getTangentAt(t);
      const nLen = Math.hypot(-tan.z, tan.x) || 1;
      const nx = -tan.z / nLen;
      const nz = tan.x / nLen;
      const radialOffset = seg.width / 2 + 0.9;

      for (const side of sides) {
        const px = pt.x + nx * side * radialOffset;
        const pz = pt.z + nz * side * radialOffset;
        // Skip poles directly under the entrance gate arch piers or clipped at foreground edge
        if (Math.abs(px) < 12 && Math.abs(pz - 52) < 4.8) continue;
        if (seg.id === 'approach_south' && pz > 50) continue;
        // Point luminaire arm inward toward road centerline
        const toRoadX = -nx * side;
        const toRoadZ = -nz * side;
        placements.push({
          x: px,
          z: pz,
          rotY: Math.atan2(toRoadX, toRoadZ),
          roadId: seg.id,
        });
      }
    }
  }
  return placements;
}
