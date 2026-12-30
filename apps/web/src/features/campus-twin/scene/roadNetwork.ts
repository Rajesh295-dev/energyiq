import * as THREE from 'three';
import roadGraphData from './campus-road-graph-v1.json';

/**
 * Authoritative parametric campus road network loaded directly from canonical
 * `campus-road-graph-v1.json` (mirrored byte-for-byte from `contracts/data/campus-road-graph-v1.json`).
 * Guarantees backend Java (CampusRoadGraph) and frontend Three.js share identical road curves,
 * EV routes, and all 26 EV charging bay coordinates (16 EV Hub A + 10 EV Hub B).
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
  startT?: number;
  endT?: number;
}

export type EvRouteId =
  | 'entrance_to_solar_canopy'
  | 'entrance_to_ev_hub_a'
  | 'entrance_to_ev_hub_b'
  | 'ev_hub_a_to_exit'
  | 'ev_hub_b_to_exit'
  | 'campus_loop_cw';

export interface EvRouteDef {
  id: EvRouteId;
  label: string;
  legs: ReadonlyArray<EvRouteLeg>;
}

export interface EvHubPortLayout {
  portId: string;
  chargerTier: 'L2_AC' | 'DC_FAST';
  maxPowerKw: number;
  efficiency: number;
  bayX: number;
  bayZ: number;
  bayHeadingRad: number;
}

export interface EvHubLayoutSpec {
  hubId: 'ev-west-hub' | 'ev-south-hub';
  displayName: string;
  ratedPowerKw: number;
  flexibleLoadRatio: number;
  centerX: number;
  centerZ: number;
  apronWidth: number;
  apronDepth: number;
  arrivalRouteId: EvRouteId;
  exitRouteId: EvRouteId;
  queueRouteProgresses: number[];
  maxQueueSize: number;
  ports: EvHubPortLayout[];
}

export interface BuiltRoadSegment extends RoadSegmentDef {
  curve: THREE.CatmullRomCurve3;
  length: number;
}

const SPLINE_TENSION = roadGraphData.splineTension ?? 0.45;

export const ROAD_NODES: Record<string, RoadNode> = roadGraphData.nodes as Record<string, RoadNode>;

export const ROAD_SEGMENT_DEFS: ReadonlyArray<RoadSegmentDef> = roadGraphData.segments.map((s) => ({
  id: s.id,
  name: s.name,
  kind: s.kind as RoadKind,
  fromNode: s.fromNode,
  toNode: s.toNode,
  width: s.width,
  lanes: s.lanes as 1 | 2,
  hasCenterline: s.hasCenterline,
  hasSidewalk: s.hasSidewalk,
  sidewalkWidth: s.sidewalkWidth,
  hasCurbs: s.hasCurbs,
  speedLimitMps: s.speedLimitMps,
  samples: s.samples,
  points: s.points.map((p) => [p[0], p[1]] as [number, number]),
}));

export const EV_ROUTES: Record<EvRouteId, EvRouteDef> = roadGraphData.routes as Record<EvRouteId, EvRouteDef>;

export const EV_HUB_LAYOUTS: ReadonlyArray<EvHubLayoutSpec> =
  roadGraphData.evHubs as unknown as ReadonlyArray<EvHubLayoutSpec>;

export function buildRoadNetwork(): BuiltRoadSegment[] {
  return ROAD_SEGMENT_DEFS.map((def) => {
    const vectors = def.points.map(([x, z]) => new THREE.Vector3(x, 0, z));
    const curve = new THREE.CatmullRomCurve3(vectors, Boolean(def.closed), 'catmullrom', SPLINE_TENSION);
    return {
      ...def,
      curve,
      length: curve.getLength(),
    };
  });
}

function wrapAngleRad(rad: number): number {
  let r = (rad + Math.PI) % (2 * Math.PI);
  if (r < 0) r += 2 * Math.PI;
  return r - Math.PI;
}

function lerpAngleRad(fromRad: number, toRad: number, t: number): number {
  const delta = wrapAngleRad(toRad - fromRad);
  return wrapAngleRad(fromRad + delta * THREE.MathUtils.clamp(t, 0, 1));
}

function sampleEvLeg(
  seg: BuiltRoadSegment,
  leg: EvRouteLeg,
  fracInLeg: number,
): { x: number; z: number; headingRad: number; segmentId: string } {
  const startT = THREE.MathUtils.clamp(leg.startT ?? 0, 0, 1);
  const endT = THREE.MathUtils.clamp(leg.endT ?? 1, 0, 1);
  const localT = startT + THREE.MathUtils.clamp(fracInLeg, 0, 1) * (endT - startT);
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

/**
 * Sample exact position and heading along any EV route matching Java CampusRoadGraph
 * (including leg `startT`/`endT` intersection trimming and smooth sub-4m join blending).
 * `progress` is clamped to [0, 1].
 */
export function sampleEvRoute(
  segments: ReadonlyArray<BuiltRoadSegment>,
  routeId: EvRouteId,
  progress: number,
): { x: number; z: number; headingRad: number; segmentId: string } | null {
  const route = EV_ROUTES[routeId];
  if (!route) return null;
  const byId = new Map(segments.map((s) => [s.id, s]));
  const legEntries = route.legs
    .map((leg) => {
      const seg = byId.get(leg.segmentId);
      if (!seg) return null;
      const startT = THREE.MathUtils.clamp(leg.startT ?? 0, 0, 1);
      const endT = THREE.MathUtils.clamp(leg.endT ?? 1, 0, 1);
      return { leg, seg, legLen: seg.length * Math.max(0, endT - startT) };
    })
    .filter((entry): entry is { leg: EvRouteLeg; seg: BuiltRoadSegment; legLen: number } => Boolean(entry));

  if (legEntries.length === 0) return null;
  const totalLen = legEntries.reduce((acc, e) => acc + e.legLen, 0);
  const targetDist = THREE.MathUtils.clamp(progress, 0, 1) * totalLen;

  let cursor = 0;
  for (let i = 0; i < legEntries.length; i += 1) {
    const { leg, seg, legLen } = legEntries[i];
    const isLast = i === legEntries.length - 1;
    if (targetDist <= cursor + legLen || isLast) {
      const distInLeg = THREE.MathUtils.clamp(targetDist - cursor, 0, legLen);
      const frac = legLen > 1e-6 ? distInLeg / legLen : 0;
      const base = sampleEvLeg(seg, leg, frac);
      const blendDist = Math.min(3.0, legLen * 0.25);
      if (i > 0 && distInLeg < blendDist) {
        const prev = legEntries[i - 1];
        const prevEnd = sampleEvLeg(prev.seg, prev.leg, 1);
        const gap = Math.hypot(base.x - prevEnd.x, base.z - prevEnd.z);
        if (gap > 0.02 && gap <= 4.0) {
          const t = distInLeg / blendDist;
          const smooth = t * t * (3 - 2 * t);
          return {
            x: prevEnd.x + (base.x - prevEnd.x) * smooth,
            z: prevEnd.z + (base.z - prevEnd.z) * smooth,
            headingRad: lerpAngleRad(prevEnd.headingRad, base.headingRad, smooth),
            segmentId: base.segmentId,
          };
        }
      }
      return base;
    }
    cursor += legLen;
  }
  return null;
}

export type PointExclusionFn = (x: number, z: number) => boolean;

export function buildRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  samples: number,
  offsetLeft: number,
  offsetRight: number,
  y: number,
  uvRepeatPerUnit = 0.08,
  excludeQuad?: PointExclusionFn,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const length = curve.getLength();
  const sampleCenters: Array<[number, number]> = [];

  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const nx = -tan.z;
    const nz = tan.x;
    const nLen = Math.hypot(nx, nz) || 1;
    const ux = nx / nLen;
    const uz = nz / nLen;
    const midOff = (offsetLeft + offsetRight) * 0.5;
    sampleCenters.push([p.x + ux * midOff, p.z + uz * midOff]);

    positions.push(p.x + ux * offsetLeft, y, p.z + uz * offsetLeft);
    positions.push(p.x + ux * offsetRight, y, p.z + uz * offsetRight);
    normals.push(0, 1, 0, 0, 1, 0);
    const v = t * length * uvRepeatPerUnit;
    uvs.push(0, v, 1, v);

    if (i < samples && !excludeQuad) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  // Re-evaluate exclusion with exact i+1 midpoints cleanly (no lookahead miss)
  if (excludeQuad) {
    indices.length = 0;
    for (let i = 0; i < samples; i += 1) {
      const [mx0, mz0] = sampleCenters[i];
      const [mx1, mz1] = sampleCenters[i + 1];
      if (excludeQuad(mx0, mz0) || excludeQuad(mx1, mz1)) continue;
      const base = i * 2;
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

export function buildDashedStripeGeometry(
  curve: THREE.CatmullRomCurve3,
  y: number,
  dashLen = 2.2,
  gapLen = 2.4,
  width = 0.22,
  trimStart = 2.5,
  trimEnd = 2.5,
  lateralOffset = 0,
  excludePoint?: PointExclusionFn,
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
    const c0x = p0.x + ux * lateralOffset;
    const c0z = p0.z + uz * lateralOffset;
    const c1x = p1.x + ux * lateralOffset;
    const c1z = p1.z + uz * lateralOffset;
    if (excludePoint && (excludePoint(c0x, c0z) || excludePoint(c1x, c1z) || excludePoint((c0x + c1x) * 0.5, (c0z + c1z) * 0.5))) {
      continue;
    }

    positions.push(
      c0x - ux * halfW, y, c0z - uz * halfW,
      c0x + ux * halfW, y, c0z + uz * halfW,
      c1x - ux * halfW, y, c1z - uz * halfW,
      c1x + ux * halfW, y, c1z + uz * halfW,
    );
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    const base = quadCount * 4;
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    quadCount += 1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

export function buildSolidOffsetLineGeometry(
  curve: THREE.CatmullRomCurve3,
  samples: number,
  y: number,
  lateralOffset: number,
  width = 0.14,
  trimStart = 0,
  trimEnd = 0,
  excludePoint?: PointExclusionFn,
): THREE.BufferGeometry {
  const totalLen = curve.getLength();
  const halfW = width / 2;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let quadCount = 0;

  for (let i = 0; i < samples; i += 1) {
    const t0 = i / samples;
    const t1 = (i + 1) / samples;
    const d0 = t0 * totalLen;
    const d1 = t1 * totalLen;
    if (d0 < trimStart || d1 > totalLen - trimEnd) continue;

    const p0 = curve.getPointAt(t0);
    const p1 = curve.getPointAt(t1);
    const n0 = curve.getTangentAt(t0);
    const n1 = curve.getTangentAt(t1);
    const l0 = Math.hypot(-n0.z, n0.x) || 1;
    const l1 = Math.hypot(-n1.z, n1.x) || 1;
    const u0x = -n0.z / l0;
    const u0z = n0.x / l0;
    const u1x = -n1.z / l1;
    const u1z = n1.x / l1;
    const c0x = p0.x + u0x * lateralOffset;
    const c0z = p0.z + u0z * lateralOffset;
    const c1x = p1.x + u1x * lateralOffset;
    const c1z = p1.z + u1z * lateralOffset;

    if (excludePoint && (excludePoint(c0x, c0z) || excludePoint(c1x, c1z))) {
      continue;
    }

    positions.push(
      c0x - u0x * halfW, y, c0z - u0z * halfW,
      c0x + u0x * halfW, y, c0z + u0z * halfW,
      c1x - u1x * halfW, y, c1z - u1z * halfW,
      c1x + u1x * halfW, y, c1z + u1z * halfW,
    );
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    const base = quadCount * 4;
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    quadCount += 1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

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
        if (Math.abs(px) < 12 && Math.abs(pz - 52) < 4.8) continue;
        if (seg.id === 'approach_south' && pz > 50) continue;
        // Keep secondary east campus access road mouth clear of streetlamp pole
        if (seg.id === 'east_boulevard' && px > 54.0 && Math.hypot(px - 54.502, pz - -10.054) < 6.8) continue;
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
