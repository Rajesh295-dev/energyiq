import * as THREE from 'three';

/**
 * Pure geometry and spatial clearance helpers for the decorative Secondary Campus Access Road
 * connecting the eastern campus loop (`east_boulevard` beside the Sports Center) through the
 * surrounding woodland toward the upper-right horizon beyond `WORLD_HALF_EXTENT = 840`.
 *
 * STRICTLY DECORATIVE: zero changes to `campus-road-graph-v1.json`, Java `CampusRoadGraph`,
 * authoritative EV routes, charging telemetry, energy calculations, or campus asset counts.
 */

export const SECONDARY_ROAD_WIDTH = 6.6;
export const SECONDARY_ROAD_HALF_WIDTH = SECONDARY_ROAD_WIDTH * 0.5;
export const SECONDARY_ROAD_LANE_OFFSET = SECONDARY_ROAD_WIDTH * 0.22; // 1.452 m US right-hand lane center
export const SECONDARY_ROAD_JUNCTION = { x: 54.502, z: -10.054 } as const;

/**
 * Smooth S-shaped two-lane Catmull-Rom control points:
 * - Exits `east_boulevard` nearly perpendicular east-ward beside the Sports Center.
 * - Immediately curves gently right & north-east in an organic S-bend visible from default overview.
 * - Sweeps past the north woodland edge of the distant East lake and exits beyond x = 840.
 */
export const SECONDARY_ROAD_POINTS: ReadonlyArray<readonly [number, number]> = [
  [54.5, -10.05],
  [64.5, -9.85],
  [76.0, -13.5],
  [88.5, -24.5],
  [104.0, -37.0],
  [124.0, -44.0],
  [148.0, -46.5],
  [175.0, -56.0],
  [199.0, -86.0],
  [218.0, -136.0],
  [244.0, -192.0],
  [284.0, -236.0],
  [350.0, -262.0],
  [438.0, -278.0],
  [544.0, -298.0],
  [660.0, -328.0],
  [790.0, -366.0],
  [935.0, -412.0],
];

const CURVE = new THREE.CatmullRomCurve3(
  SECONDARY_ROAD_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
  false,
  'catmullrom',
  0.45,
);

export const SECONDARY_ROAD_LENGTH = CURVE.getLength();

interface PolySample {
  x: number;
  z: number;
  tx: number;
  tz: number;
  t: number;
}

const DISTANCE_SAMPLES: ReadonlyArray<PolySample> = (() => {
  const count = 180;
  const out: PolySample[] = [];
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    const p = CURVE.getPointAt(t);
    const tan = CURVE.getTangentAt(t);
    const len = Math.hypot(tan.x, tan.z) || 1;
    out.push({ x: p.x, z: p.z, tx: tan.x / len, tz: tan.z / len, t });
  }
  return out;
})();

export function getSecondaryRoadCurve(): THREE.CatmullRomCurve3 {
  return CURVE;
}

export interface SecondaryRoadPose {
  x: number;
  z: number;
  tx: number;
  tz: number;
  /** US right-hand unit normal `(-tz, tx)` pointing right of travel heading. */
  nx: number;
  nz: number;
  headingRad: number;
}

/**
 * Samples the secondary access road at physical curve fraction `u` (`0` = campus junction,
 * `1` = far horizon). `reverse=false` faces outbound; `reverse=true` faces inbound toward campus.
 */
export function sampleSecondaryRoad(
  u: number,
  options?: { reverse?: boolean; laneOffset?: number },
): SecondaryRoadPose {
  const reverse = Boolean(options?.reverse);
  const curveT = THREE.MathUtils.clamp(u, 0, 1);
  const pt = CURVE.getPointAt(curveT);
  const rawTan = CURVE.getTangentAt(curveT);
  const sign = reverse ? -1 : 1;
  const len = Math.hypot(rawTan.x, rawTan.z) || 1;
  const tx = (rawTan.x / len) * sign;
  const tz = (rawTan.z / len) * sign;
  const nx = -tz;
  const nz = tx;
  const off = options?.laneOffset ?? 0;
  return {
    x: pt.x + nx * off,
    z: pt.z + nz * off,
    tx,
    tz,
    nx,
    nz,
    headingRad: Math.atan2(tx, tz),
  };
}

/**
 * Minimum unsigned distance in meters from `(x, z)` to the secondary road centerline.
 * Uses exact segment projection across 180 pre-sampled polyline segments (fast & leak-free).
 */
export function minDistanceToSecondaryRoadCenterline(x: number, z: number): number {
  // Quick bounding-box reject for points far from the eastern access corridor
  if (x < 10 || x > 980 || z < -460 || z > 36) return Infinity;
  let bestSq = Infinity;
  for (let i = 0; i < DISTANCE_SAMPLES.length - 1; i += 1) {
    const a = DISTANCE_SAMPLES[i];
    const b = DISTANCE_SAMPLES[i + 1];
    const vx = b.x - a.x;
    const vz = b.z - a.z;
    const lenSq = vx * vx + vz * vz;
    const s = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / lenSq)) : 0;
    const dx = x - (a.x + vx * s);
    const dz = z - (a.z + vz * s);
    const dSq = dx * dx + dz * dz;
    if (dSq < bestSq) bestSq = dSq;
  }
  return Math.sqrt(bestSq);
}

/**
 * Signed distance in meters from `(x, z)` to the nearest asphalt edge of the secondary road.
 */
export function minDistanceToSecondaryRoadEdge(x: number, z: number): number {
  return minDistanceToSecondaryRoadCenterline(x, z) - SECONDARY_ROAD_HALF_WIDTH;
}

/**
 * Builds a terrain-conforming road ribbon (asphalt, curbs, markings) tracking any elevation callback.
 */
export function buildElevatedRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  samples: number,
  offsetLeft: number,
  offsetRight: number,
  yOffset: number,
  elevationFn: (x: number, z: number) => number,
  uvRepeatPerUnit = 0.06,
  trimStart = 0,
  trimEnd = 0,
  excludeMid?: (x: number, z: number) => boolean,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const totalLen = curve.getLength();
  const mids: Array<[number, number]> = [];
  const activeCount: number[] = [];

  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples;
    const d = t * totalLen;
    if (d < trimStart || d > totalLen - trimEnd) continue;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const nLen = Math.hypot(-tan.z, tan.x) || 1;
    const ux = -tan.z / nLen;
    const uz = tan.x / nLen;

    const lx = p.x + ux * offsetLeft;
    const lz = p.z + uz * offsetLeft;
    const rx = p.x + ux * offsetRight;
    const rz = p.z + uz * offsetRight;
    const midOff = (offsetLeft + offsetRight) * 0.5;
    mids.push([p.x + ux * midOff, p.z + uz * midOff]);
    activeCount.push(i);

    positions.push(lx, elevationFn(lx, lz) + yOffset, lz);
    positions.push(rx, elevationFn(rx, rz) + yOffset, rz);
    normals.push(0, 1, 0, 0, 1, 0);
    const v = d * uvRepeatPerUnit;
    uvs.push(0, v, 1, v);
  }

  for (let i = 0; i < mids.length - 1; i += 1) {
    if (excludeMid && (excludeMid(mids[i][0], mids[i][1]) || excludeMid(mids[i + 1][0], mids[i + 1][1]))) {
      continue;
    }
    const base = i * 2;
    indices.push(base, base + 1, base + 2);
    indices.push(base + 1, base + 3, base + 2);
  }

  void activeCount;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildElevatedDashedLineGeometry(
  curve: THREE.CatmullRomCurve3,
  yOffset: number,
  elevationFn: (x: number, z: number) => number,
  dashLen = 2.2,
  gapLen = 2.6,
  width = 0.16,
  trimStart = 5.5,
  trimEnd = 2.0,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const totalLen = curve.getLength();
  const halfW = width * 0.5;
  let quads = 0;

  for (let d = trimStart; d + dashLen <= totalLen - trimEnd; d += dashLen + gapLen) {
    const t0 = d / totalLen;
    const t1 = (d + dashLen) / totalLen;
    const p0 = curve.getPointAt(t0);
    const p1 = curve.getPointAt(t1);
    const tan0 = curve.getTangentAt(t0);
    const tan1 = curve.getTangentAt(t1);
    const l0 = Math.hypot(-tan0.z, tan0.x) || 1;
    const l1 = Math.hypot(-tan1.z, tan1.x) || 1;
    const u0x = -tan0.z / l0;
    const u0z = tan0.x / l0;
    const u1x = -tan1.z / l1;
    const u1z = tan1.x / l1;

    const ax = p0.x - u0x * halfW;
    const az = p0.z - u0z * halfW;
    const bx = p0.x + u0x * halfW;
    const bz = p0.z + u0z * halfW;
    const cx = p1.x - u1x * halfW;
    const cz = p1.z - u1z * halfW;
    const dx = p1.x + u1x * halfW;
    const dz = p1.z + u1z * halfW;

    positions.push(
      ax, elevationFn(ax, az) + yOffset, az,
      bx, elevationFn(bx, bz) + yOffset, bz,
      cx, elevationFn(cx, cz) + yOffset, cz,
      dx, elevationFn(dx, dz) + yOffset, dz,
    );
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    const base = quads * 4;
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    quads += 1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

export function buildElevatedSolidOffsetLineGeometry(
  curve: THREE.CatmullRomCurve3,
  samples: number,
  yOffset: number,
  lateralOffset: number,
  elevationFn: (x: number, z: number) => number,
  width = 0.12,
  trimStart = 5.0,
  trimEnd = 0,
): THREE.BufferGeometry {
  const totalLen = curve.getLength();
  const halfW = width * 0.5;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let quads = 0;

  for (let i = 0; i < samples; i += 1) {
    const t0 = i / samples;
    const t1 = (i + 1) / samples;
    const d0 = t0 * totalLen;
    const d1 = t1 * totalLen;
    if (d0 < trimStart || d1 > totalLen - trimEnd) continue;

    const p0 = curve.getPointAt(t0);
    const p1 = curve.getPointAt(t1);
    const tan0 = curve.getTangentAt(t0);
    const tan1 = curve.getTangentAt(t1);
    const l0 = Math.hypot(-tan0.z, tan0.x) || 1;
    const l1 = Math.hypot(-tan1.z, tan1.x) || 1;
    const u0x = -tan0.z / l0;
    const u0z = tan0.x / l0;
    const u1x = -tan1.z / l1;
    const u1z = tan1.x / l1;

    const c0x = p0.x + u0x * lateralOffset;
    const c0z = p0.z + u0z * lateralOffset;
    const c1x = p1.x + u1x * lateralOffset;
    const c1z = p1.z + u1z * lateralOffset;

    const ax = c0x - u0x * halfW;
    const az = c0z - u0z * halfW;
    const bx = c0x + u0x * halfW;
    const bz = c0z + u0z * halfW;
    const cx = c1x - u1x * halfW;
    const cz = c1z - u1z * halfW;
    const dx = c1x + u1x * halfW;
    const dz = c1z + u1z * halfW;

    positions.push(
      ax, elevationFn(ax, az) + yOffset, az,
      bx, elevationFn(bx, bz) + yOffset, bz,
      cx, elevationFn(cx, cz) + yOffset, cz,
      dx, elevationFn(dx, dz) + yOffset, dz,
    );
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    const base = quads * 4;
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    quads += 1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}
