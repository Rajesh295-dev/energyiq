import * as THREE from 'three';
import type { EvVehicleCategory } from '../../../../types/api';
import { mergeStaticGeometries } from '../lib/geometryMerge';
import {
  buildRoadNetwork,
  EV_ROUTES,
  type BuiltRoadSegment,
  type EvRouteLeg,
} from '../roadNetwork';
import { shortestAngleDelta } from './vehicleGeometry';
import { VEHICLE_WHEEL_SPECS, type VehicleWheelSpec } from './vehicleRig';

/**
 * Pure simulation, loop-sampling, headway yielding, and procedural shuttle geometry helpers
 * for EnergyIQ's decorative non-EV ambient campus traffic layer.
 *
 * Honesty boundary: ambient vehicles run strictly client-side on the outer loop road
 * (`campus_loop_cw` CW and its matching outer right-hand CCW lane). They never interact with
 * core-api, WebSocket telemetry, charging bays, EV counters, or energy balance equations.
 */

export type AmbientDirection = 'CW' | 'CCW';
export type AmbientVehicleKind = 'SHUTTLE' | 'COMMUTER';

export interface AmbientVehicleSpec {
  id: string;
  label: string;
  kind: AmbientVehicleKind;
  /** Reused EV GLB silhouette for commuter vehicles; ignored for the procedural shuttle. */
  bodyCategory: EvVehicleCategory | 'SHUTTLE';
  colorHex: string;
  direction: AmbientDirection;
  initialProgress: number;
  cruiseSpeedMps: number;
  /** Subtle sinusoidal cruise modulation amplitude (m/s). */
  speedVarAmpMps: number;
  /** Period (s) for natural cruise speed variation. */
  speedVarPeriodSec: number;
  phaseOffsetRad: number;
  /** Loop progress values where the shuttle performs a brief operational dwell stop. */
  dwellStops: ReadonlyArray<{ progress: number; durationSec: number }>;
  wheelSpec: VehicleWheelSpec;
}

export interface AmbientLoopPose {
  x: number;
  z: number;
  headingRad: number;
  segmentId: string;
  speedLimitMps: number;
}

export interface AmbientVehicleRuntimeState {
  id: string;
  spec: AmbientVehicleSpec;
  progress: number;
  distanceM: number;
  speedMps: number;
  x: number;
  y: number;
  z: number;
  headingRad: number;
  wheelAngle: number;
  steerAngle: number;
  pitchRad: number;
  dwellRemainingSec: number;
  lastDwellIndex: number;
  simTimeSec: number;
}

export interface TrafficObstacle {
  id: string;
  x: number;
  z: number;
  headingRad: number;
  halfLength: number;
}

export interface ClosedLoopLegEntry {
  leg: EvRouteLeg;
  seg: BuiltRoadSegment;
  legLen: number;
  startDist: number;
}

export interface ClosedCampusLoop {
  direction: AmbientDirection;
  entries: ReadonlyArray<ClosedLoopLegEntry>;
  totalLength: number;
}

export const SHUTTLE_WHEEL_SPEC: VehicleWheelSpec = {
  wheelRadius: 0.34,
  tireWidth: 0.22,
  wheelOffsetX: 0.78,
  wheelOffsetZ: 1.56,
  length: 5.0,
  halfLength: 2.5,
  chassisWidth: 1.84,
  wheelbase: 3.12,
};

/**
 * Four lightweight ambient vehicles distributed across previously empty outer-loop segments:
 * 1 campus loop shuttle + 3 neutral non-charging commuter vehicles (2 CW, 2 CCW).
 */
export const AMBIENT_FLEET_SPECS: ReadonlyArray<AmbientVehicleSpec> = [
  {
    id: 'ambient-shuttle-01',
    label: 'Campus Loop Shuttle (non-EV)',
    kind: 'SHUTTLE',
    bodyCategory: 'SHUTTLE',
    colorHex: '#efeade',
    direction: 'CW',
    initialProgress: 0.78, // East Campus Loop Boulevard (unobstructed in default overview)
    cruiseSpeedMps: 5.2,
    speedVarAmpMps: 0.45,
    speedVarPeriodSec: 17.0,
    phaseOffsetRad: 0.2,
    dwellStops: [
      { progress: 0.538, durationSec: 4.2 }, // Near North Research crossing (x ≈ 2, z ≈ -53)
      { progress: 0.805, durationSec: 3.8 }, // Sports Center East curb stop
    ],
    wheelSpec: SHUTTLE_WHEEL_SPEC,
  },
  {
    id: 'ambient-commuter-01',
    label: 'Campus Commuter Sedan (non-EV)',
    kind: 'COMMUTER',
    bodyCategory: 'SEDAN',
    colorHex: '#7b8a96', // Neutral slate-pewter commuter finish
    direction: 'CW',
    initialProgress: 0.45, // North-West campus curve between Science & North Residence
    cruiseSpeedMps: 6.4,
    speedVarAmpMps: 0.55,
    speedVarPeriodSec: 14.5,
    phaseOffsetRad: 1.6,
    dwellStops: [],
    wheelSpec: VEHICLE_WHEEL_SPECS.SEDAN,
  },
  {
    id: 'ambient-commuter-02',
    label: 'Campus Commuter Hatchback (non-EV)',
    kind: 'COMMUTER',
    bodyCategory: 'HATCHBACK',
    colorHex: '#9c9488', // Warm neutral stone commuter finish
    direction: 'CCW',
    initialProgress: 0.72, // West Campus Loop beside Engineering Hall / Materials Lab
    cruiseSpeedMps: 6.1,
    speedVarAmpMps: 0.5,
    speedVarPeriodSec: 16.0,
    phaseOffsetRad: 3.1,
    dwellStops: [],
    wheelSpec: VEHICLE_WHEEL_SPECS.HATCHBACK,
  },
  {
    id: 'ambient-commuter-03',
    label: 'Campus Commuter Compact (non-EV)',
    kind: 'COMMUTER',
    bodyCategory: 'COMPACT_EV',
    colorHex: '#b4b9b5', // Neutral brushed silver commuter finish
    direction: 'CCW',
    initialProgress: 0.90, // South-West Boulevard near Solar Canopy heading east
    cruiseSpeedMps: 5.9,
    speedVarAmpMps: 0.45,
    speedVarPeriodSec: 13.5,
    phaseOffsetRad: 4.5,
    dwellStops: [],
    wheelSpec: VEHICLE_WHEEL_SPECS.COMPACT_EV,
  },
];

function wrap01(v: number): number {
  const m = v % 1;
  return m < 0 ? m + 1 : m;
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

function sampleLegAt(seg: BuiltRoadSegment, leg: EvRouteLeg, fracInLeg: number): AmbientLoopPose {
  const startT = THREE.MathUtils.clamp(leg.startT ?? 0, 0, 1);
  const endT = THREE.MathUtils.clamp(leg.endT ?? 1, 0, 1);
  const localT = startT + THREE.MathUtils.clamp(fracInLeg, 0, 1) * (endT - startT);
  const u = leg.reverse ? 1 - localT : localT;
  const pt = seg.curve.getPointAt(u);
  const rawTan = seg.curve.getTangentAt(u);
  const tx = leg.reverse ? -rawTan.x : rawTan.x;
  const tz = leg.reverse ? -rawTan.z : rawTan.z;
  const len = Math.hypot(tx, tz) || 1;
  const ux = tx / len;
  const uz = tz / len;
  const nx = -uz;
  const nz = ux;
  const offset = (leg.laneOffsetFactor ?? 0) * seg.width;
  return {
    x: pt.x + nx * offset,
    z: pt.z + nz * offset,
    headingRad: Math.atan2(ux, uz),
    segmentId: seg.id,
    speedLimitMps: seg.speedLimitMps,
  };
}

/**
 * Builds closed CW and CCW loops reusing canonical `campus_loop_cw` road segments with
 * standard right-hand lane offset (`+0.22`) in both directions. Zero road-graph mutation.
 */
export function buildAmbientCampusLoops(
  segments: ReadonlyArray<BuiltRoadSegment> = buildRoadNetwork(),
): Record<AmbientDirection, ClosedCampusLoop> {
  const byId = new Map(segments.map((s) => [s.id, s]));
  const cwLegs = EV_ROUTES.campus_loop_cw.legs;
  const ccwLegs: EvRouteLeg[] = [...cwLegs].reverse().map((leg) => ({
    segmentId: leg.segmentId,
    reverse: !leg.reverse,
    laneOffsetFactor: leg.laneOffsetFactor ?? 0.22,
    startT: leg.startT,
    endT: leg.endT,
  }));

  const compile = (direction: AmbientDirection, legs: ReadonlyArray<EvRouteLeg>): ClosedCampusLoop => {
    const entries: ClosedLoopLegEntry[] = [];
    let cursor = 0;
    for (const leg of legs) {
      const seg = byId.get(leg.segmentId);
      if (!seg) continue;
      const startT = THREE.MathUtils.clamp(leg.startT ?? 0, 0, 1);
      const endT = THREE.MathUtils.clamp(leg.endT ?? 1, 0, 1);
      const legLen = seg.length * Math.max(0, endT - startT);
      if (legLen <= 0.1) continue;
      entries.push({ leg, seg, legLen, startDist: cursor });
      cursor += legLen;
    }
    return { direction, entries, totalLength: cursor };
  };

  return {
    CW: compile('CW', cwLegs),
    CCW: compile('CCW', ccwLegs),
  };
}

/**
 * Samples a closed campus loop smoothly at wrapped `progress ∈ [0, 1)` with sub-4 m join blending.
 */
export function sampleClosedLoop(loop: ClosedCampusLoop, progress: number): AmbientLoopPose {
  const wrapped = wrap01(progress);
  const targetDist = wrapped * loop.totalLength;
  const n = loop.entries.length;

  for (let i = 0; i < n; i += 1) {
    const entry = loop.entries[i];
    const isLast = i === n - 1;
    if (targetDist <= entry.startDist + entry.legLen || isLast) {
      const distInLeg = THREE.MathUtils.clamp(targetDist - entry.startDist, 0, entry.legLen);
      const frac = entry.legLen > 1e-6 ? distInLeg / entry.legLen : 0;
      const base = sampleLegAt(entry.seg, entry.leg, frac);
      const blendDist = Math.min(3.2, entry.legLen * 0.2);

      if (distInLeg < blendDist) {
        const prev = loop.entries[(i - 1 + n) % n];
        const prevEnd = sampleLegAt(prev.seg, prev.leg, 1);
        const gap = Math.hypot(base.x - prevEnd.x, base.z - prevEnd.z);
        if (gap > 0.02 && gap <= 4.0) {
          const t = distInLeg / blendDist;
          const smooth = t * t * (3 - 2 * t);
          return {
            x: prevEnd.x + (base.x - prevEnd.x) * smooth,
            z: prevEnd.z + (base.z - prevEnd.z) * smooth,
            headingRad: lerpAngleRad(prevEnd.headingRad, base.headingRad, smooth),
            segmentId: base.segmentId,
            speedLimitMps: base.speedLimitMps,
          };
        }
      }
      return base;
    }
  }

  return sampleLegAt(loop.entries[0].seg, loop.entries[0].leg, 0);
}

/**
 * Estimates forward road curvature to cap ambient cornering speeds smoothly on bends.
 */
export function estimateLoopCurvatureSpeedCap(
  loop: ClosedCampusLoop,
  progress: number,
  cruiseSpeedMps: number,
): number {
  const stepP = 4.2 / Math.max(loop.totalLength, 1);
  const p0 = sampleClosedLoop(loop, progress);
  const p1 = sampleClosedLoop(loop, progress + stepP);
  const p2 = sampleClosedLoop(loop, progress + stepP * 2);
  const yawRate1 = Math.abs(shortestAngleDelta(p0.headingRad, p1.headingRad)) / 4.2;
  const yawRate2 = Math.abs(shortestAngleDelta(p1.headingRad, p2.headingRad)) / 4.2;
  const maxCurvature = Math.max(yawRate1, yawRate2);

  // Lateral accel comfort limit ~1.5 m/s^2 -> v = sqrt(a / k)
  if (maxCurvature < 0.015) return cruiseSpeedMps;
  const comfortableCornerV = Math.sqrt(1.5 / maxCurvature);
  return THREE.MathUtils.clamp(comfortableCornerV, 2.8, cruiseSpeedMps);
}

/**
 * Computes maximum safe target speed (m/s) respecting:
 * - same-lane followers (bumper-to-bumper clear gap),
 * - crossing/turning authoritative EVs at T-junction & hub turnoffs, and
 * - emergency head-on clearance without false stops on two-lane opposite traffic.
 */
export function computeAmbientYieldSpeedCap(
  ego: { id: string; x: number; z: number; headingRad: number; halfLength: number },
  obstacles: ReadonlyArray<TrafficObstacle>,
  baseTargetSpeedMps: number,
): number {
  const fwdX = Math.sin(ego.headingRad);
  const fwdZ = Math.cos(ego.headingRad);
  const rightX = -fwdZ;
  const rightZ = fwdX;

  let cap = baseTargetSpeedMps;

  for (const obs of obstacles) {
    if (obs.id === ego.id) continue;
    const dx = obs.x - ego.x;
    const dz = obs.z - ego.z;
    const fwdDot = dx * fwdX + dz * fwdZ;
    if (fwdDot <= 0.2 || fwdDot > 16.5) continue;

    const absLat = Math.abs(dx * rightX + dz * rightZ);
    const headingDiff = Math.abs(shortestAngleDelta(ego.headingRad, obs.headingRad));
    const bumperGap = fwdDot - (ego.halfLength + obs.halfLength);

    if (headingDiff <= Math.PI * 0.31) {
      // Same-lane headway following
      if (absLat < 2.2) {
        if (bumperGap <= 3.0) {
          return 0;
        }
        if (bumperGap < 11.0) {
          const frac = (bumperGap - 3.0) / 8.0;
          cap = Math.min(cap, baseTargetSpeedMps * frac);
        }
      }
    } else if (headingDiff <= Math.PI * 0.76) {
      // Crossing / turning vehicle across our lane (EV Hub A/B turnoffs & T-junction)
      if (absLat < 3.1 && bumperGap < 9.0) {
        if (bumperGap <= 3.8) {
          return 0;
        }
        const frac = (bumperGap - 3.8) / 5.2;
        cap = Math.min(cap, baseTargetSpeedMps * frac);
      }
    } else if (absLat < 1.65 && bumperGap < 8.5) {
      // Emergency guard if an oncoming vehicle ever drifts into our lane
      if (bumperGap <= 3.6) return 0;
      cap = Math.min(cap, baseTargetSpeedMps * ((bumperGap - 3.6) / 4.9));
    }
  }

  return Math.max(0, cap);
}

/**
 * Advances one ambient vehicle deterministically by `dt` seconds with acceleration/braking limits,
 * curvature slowdown, optional shuttle dwell stops, wheel spin, Ackermann steering, and pitch.
 */
export function stepAmbientVehicle(
  state: AmbientVehicleRuntimeState,
  loop: ClosedCampusLoop,
  obstacles: ReadonlyArray<TrafficObstacle>,
  surfaceYFn: (x: number, z: number) => number,
  dt: number,
): void {
  const clampedDt = Math.min(Math.max(dt, 0), 0.08);
  if (clampedDt <= 0) return;

  state.simTimeSec += clampedDt;
  const { spec } = state;

  // Handle active shuttle dwell stop smoothly
  if (state.dwellRemainingSec > 0) {
    state.dwellRemainingSec = Math.max(0, state.dwellRemainingSec - clampedDt);
    state.speedMps = Math.max(0, state.speedMps - 2.6 * clampedDt);
    state.steerAngle *= Math.exp(-clampedDt * 8);
    state.pitchRad *= Math.exp(-clampedDt * 8);
    return;
  }

  // Trigger brief shuttle dwell stop upon passing a designated campus stop
  if (spec.dwellStops.length > 0) {
    for (let i = 0; i < spec.dwellStops.length; i += 1) {
      const stop = spec.dwellStops[i];
      const deltaP = wrap01(stop.progress - state.progress);
      const distAhead = deltaP * loop.totalLength;
      if (i !== state.lastDwellIndex && distAhead <= 1.2 && distAhead >= 0.0) {
        state.dwellRemainingSec = stop.durationSec;
        state.lastDwellIndex = i;
        state.speedMps = 0;
        return;
      }
      if (i === state.lastDwellIndex && distAhead > 16.0 && distAhead < loop.totalLength - 16.0) {
        state.lastDwellIndex = -1;
      }
    }
  }

  const poseNow = sampleClosedLoop(loop, state.progress);
  const sinMod = Math.sin((state.simTimeSec / spec.speedVarPeriodSec) * Math.PI * 2 + spec.phaseOffsetRad);
  let desiredSpeed = Math.min(
    poseNow.speedLimitMps * 0.92,
    spec.cruiseSpeedMps + sinMod * spec.speedVarAmpMps,
  );

  // Smooth deceleration into approaching shuttle dwell stop
  if (spec.dwellStops.length > 0) {
    for (let i = 0; i < spec.dwellStops.length; i += 1) {
      if (i === state.lastDwellIndex) continue;
      const distToStop = wrap01(spec.dwellStops[i].progress - state.progress) * loop.totalLength;
      if (distToStop < 11.0) {
        desiredSpeed = Math.min(desiredSpeed, Math.max(1.2, (distToStop / 11.0) * spec.cruiseSpeedMps));
      }
    }
  }

  desiredSpeed = estimateLoopCurvatureSpeedCap(loop, state.progress, desiredSpeed);
  desiredSpeed = computeAmbientYieldSpeedCap(
    {
      id: state.id,
      x: state.x,
      z: state.z,
      headingRad: state.headingRad,
      halfLength: spec.wheelSpec.halfLength,
    },
    obstacles,
    desiredSpeed,
  );

  const maxAccel = spec.kind === 'SHUTTLE' ? 1.55 : 2.1;
  const maxDecel = spec.kind === 'SHUTTLE' ? 2.25 : 2.85;
  const prevSpeed = state.speedMps;

  if (desiredSpeed > state.speedMps) {
    state.speedMps = Math.min(desiredSpeed, state.speedMps + maxAccel * clampedDt);
  } else {
    state.speedMps = Math.max(desiredSpeed, state.speedMps - maxDecel * clampedDt);
  }

  const ds = state.speedMps * clampedDt;
  const prevHeading = state.headingRad;
  state.distanceM = (state.distanceM + ds) % loop.totalLength;
  state.progress = wrap01(state.distanceM / loop.totalLength);

  const nextPose = sampleClosedLoop(loop, state.progress);
  state.x = nextPose.x;
  state.z = nextPose.z;
  state.y = surfaceYFn(nextPose.x, nextPose.z);
  state.headingRad = nextPose.headingRad;

  // Exact wheel roll rotation from linear travel distance
  state.wheelAngle += ds / spec.wheelSpec.wheelRadius;

  // Ackermann front wheel steering from heading delta over distance
  const yawStep = shortestAngleDelta(prevHeading, nextPose.headingRad);
  const targetSteer =
    ds > 0.004
      ? THREE.MathUtils.clamp(
          Math.atan2(spec.wheelSpec.wheelbase * yawStep, Math.max(ds, 0.14)),
          -0.4,
          0.4,
        )
      : 0;
  const steerAlpha = 1 - Math.exp(-clampedDt * 8.5);
  state.steerAngle += (targetSteer - state.steerAngle) * steerAlpha;

  // Subtle longitudinal squat/dive pitch
  const accel = (state.speedMps - prevSpeed) / clampedDt;
  const targetPitch = THREE.MathUtils.clamp(-accel * 0.003, -0.012, 0.012);
  state.pitchRad += (targetPitch - state.pitchRad) * steerAlpha;
}

export interface ShuttleGeometryBundle {
  bodyIvoryGeo: THREE.BufferGeometry;
  liverySageGeo: THREE.BufferGeometry;
  glassGeo: THREE.BufferGeometry;
  trimDarkGeo: THREE.BufferGeometry;
  headlightGeo: THREE.BufferGeometry;
  taillightGeo: THREE.BufferGeometry;
  dispose: () => void;
}

function box(
  w: number,
  h: number,
  d: number,
  cx: number,
  cy: number,
  cz: number,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(cx, cy, cz);
  return g;
}

/**
 * Builds an original, low-poly sculpted campus transit shuttle shell with open wheel bays
 * clearing `SHUTTLE_WHEEL_SPEC` (`wheelRadius = 0.34`, `wheelOffsetZ = ±1.56`), merged into
 * 6 material batches for minimal draw calls. Local `+Z` is forward; `-X` is curb/right side.
 */
export function buildCampusShuttleGeometries(): ShuttleGeometryBundle {
  const w = SHUTTLE_WHEEL_SPEC.chassisWidth; // 1.84 m
  const upperBottom = 0.72; // Clears wheel arch top cleanly (0.34 * 2 = 0.68 m)

  // Warm ivory structural shell
  const ivoryParts: THREE.BufferGeometry[] = [
    // Continuous upper body belt above wheel arches
    box(w, 0.48, 4.92, 0, upperBottom + 0.24, 0),
    // Front lower bumper/nose apron (ahead of front wheel arch)
    box(w * 0.98, 0.42, 0.56, 0, 0.51, 2.22),
    // Rear lower apron (behind rear wheel arch)
    box(w * 0.98, 0.42, 0.56, 0, 0.51, -2.22),
    // Center lower rocker skirt strictly between front and rear axles
    box(w * 0.98, 0.38, 2.16, 0, 0.53, 0),
    // Roof cap deck
    box(w * 0.94, 0.22, 4.78, 0, 1.97, -0.04),
    // Slightly raised crown panel
    box(w * 0.80, 0.08, 4.35, 0, 2.11, -0.06),
    // Structural pillars framing recessed wraparound glasshouse (y: 1.20 -> 1.86)
    box(0.14, 0.68, 0.16, -w / 2 + 0.09, 1.53, 2.34), // Front right A-pillar
    box(0.14, 0.68, 0.16, w / 2 - 0.09, 1.53, 2.34), // Front left A-pillar
    box(0.13, 0.68, 0.18, -w / 2 + 0.08, 1.53, 0.95), // B-pillar
    box(0.13, 0.68, 0.18, w / 2 - 0.08, 1.53, 0.95),
    box(0.13, 0.68, 0.18, -w / 2 + 0.08, 1.53, -0.75), // C-pillar
    box(0.13, 0.68, 0.18, w / 2 - 0.08, 1.53, -0.75),
    box(0.16, 0.68, 0.24, -w / 2 + 0.09, 1.53, -2.32), // Rear D-pillars
    box(0.16, 0.68, 0.24, w / 2 - 0.09, 1.53, -2.32),
  ];

  // Muted sage-green university transit beltline & roof edge stripe (distinct non-EV livery)
  const sageParts: THREE.BufferGeometry[] = [
    box(w + 0.025, 0.22, 4.94, 0, 0.88, 0),
    box(w * 0.96 + 0.02, 0.09, 4.82, 0, 1.94, -0.04),
    // Front header bar (subtle destination band surround)
    box(w * 0.62, 0.14, 0.06, 0, 1.99, 2.38),
  ];

  // Recessed tinted wraparound passenger glazing
  const glassParts: THREE.BufferGeometry[] = [
    box(w - 0.28, 0.60, 0.06, 0, 1.53, 2.39), // Front windshield
    box(w - 0.30, 0.56, 0.06, 0, 1.53, -2.39), // Rear window
    box(0.05, 0.56, 4.46, -w / 2 + 0.06, 1.53, 0.0), // Curbside passenger glass
    box(0.05, 0.56, 4.46, w / 2 - 0.06, 1.53, 0.0), // Street-side passenger glass
  ];

  // Dark trim: lower bumpers, roof HVAC pod, side mirrors, curb-side entry door seam
  const trimParts: THREE.BufferGeometry[] = [
    box(w + 0.06, 0.14, 0.18, 0, 0.34, 2.48), // Front bumper
    box(w + 0.06, 0.14, 0.18, 0, 0.36, -2.48), // Rear bumper
    box(w * 0.56, 0.18, 1.48, 0, 2.23, -0.25), // Roof HVAC unit
    box(0.04, 0.20, 0.92, 0, 1.0, 2.47), // Front grille intake
    box(0.05, 1.42, 0.72, -w / 2 - 0.005, 1.06, 1.24), // Right/curb-side passenger door frame
    box(0.18, 0.16, 0.08, -w / 2 - 0.08, 1.38, 2.08), // Right wing mirror
    box(0.18, 0.16, 0.08, w / 2 + 0.08, 1.38, 2.08), // Left wing mirror
  ];

  // Headlight and taillight lenses
  const headlightParts: THREE.BufferGeometry[] = [
    box(0.28, 0.12, 0.06, -0.64, 0.64, 2.49),
    box(0.28, 0.12, 0.06, 0.64, 0.64, 2.49),
  ];
  const taillightParts: THREE.BufferGeometry[] = [
    box(0.22, 0.18, 0.06, -0.68, 0.74, -2.49),
    box(0.22, 0.18, 0.06, 0.68, 0.74, -2.49),
  ];

  const bodyIvoryGeo = mergeStaticGeometries(ivoryParts);
  const liverySageGeo = mergeStaticGeometries(sageParts);
  const glassGeo = mergeStaticGeometries(glassParts);
  const trimDarkGeo = mergeStaticGeometries(trimParts);
  const headlightGeo = mergeStaticGeometries(headlightParts);
  const taillightGeo = mergeStaticGeometries(taillightParts);

  [...ivoryParts, ...sageParts, ...glassParts, ...trimParts, ...headlightParts, ...taillightParts].forEach((g) =>
    g.dispose(),
  );

  return {
    bodyIvoryGeo,
    liverySageGeo,
    glassGeo,
    trimDarkGeo,
    headlightGeo,
    taillightGeo,
    dispose: () => {
      bodyIvoryGeo.dispose();
      liverySageGeo.dispose();
      glassGeo.dispose();
      trimDarkGeo.dispose();
      headlightGeo.dispose();
      taillightGeo.dispose();
    },
  };
}
