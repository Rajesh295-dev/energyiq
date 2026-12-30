import * as THREE from 'three';
import type { EvVehicleCategory } from '../../../../types/api';
import { buildRoadNetwork } from '../roadNetwork';
import {
  sampleSecondaryRoad,
  SECONDARY_ROAD_JUNCTION,
  SECONDARY_ROAD_LANE_OFFSET,
  SECONDARY_ROAD_LENGTH,
} from '../secondaryAccessRoad';
import { sampleWorldElevation } from '../surroundingWorldData';
import {
  buildAmbientCampusLoops,
  computeAmbientYieldSpeedCap,
  sampleClosedLoop,
  type ClosedCampusLoop,
  type TrafficObstacle,
} from './ambientTrafficLogic';
import { shortestAngleDelta } from './vehicleGeometry';
import { VEHICLE_WHEEL_SPECS, type VehicleWheelSpec } from './vehicleRig';

/**
 * Decorative bidirectional non-EV commuter traffic operating between the eastern campus loop
 * (`east_boulevard`) and the secondary woodland access road (`x = 54.5 .. 935`).
 *
 * Honesty boundary: strictly client-side decorative traffic. Zero backend API calls,
 * zero WebSocket mutation, zero EV bay/counter impact, zero energy/asset impact.
 */

export type SecondaryPhase = 'INBOUND_ROAD' | 'MERGE_TO_LOOP' | 'CAMPUS_LOOP' | 'EXIT_TO_ROAD' | 'OUTBOUND_ROAD' | 'OFFSCREEN_DWELL';

export interface SecondaryCommuterSpec {
  id: string;
  label: string;
  bodyCategory: EvVehicleCategory;
  colorHex: string;
  initialPhase: SecondaryPhase;
  /** Distance along current phase (m). */
  initialDistM: number;
  cruiseSpeedMps: number;
  speedVarAmpMps: number;
  speedVarPeriodSec: number;
  phaseOffsetRad: number;
  /** Off-screen dwell beyond x=935 before returning inbound (keeps traffic calm & occasional). */
  offscreenDwellSec: number;
  wheelSpec: VehicleWheelSpec;
}

export interface SecondaryCommuterState {
  id: string;
  spec: SecondaryCommuterSpec;
  phase: SecondaryPhase;
  distM: number;
  speedMps: number;
  x: number;
  y: number;
  z: number;
  headingRad: number;
  wheelAngle: number;
  steerAngle: number;
  pitchRad: number;
  dwellRemainingSec: number;
  simTimeSec: number;
  yieldActive: boolean;
}

export interface SecondaryTrafficGraph {
  loopCcw: ClosedCampusLoop;
  /** Loop progress (`[0, 1)`) just south of `east_sports` where outbound cars peel off right. */
  exitLoopProgress: number;
  /** Loop progress (`[0, 1)`) just north of `east_sports` where inbound cars finish merging right. */
  mergeLoopProgress: number;
  /** Distance on secondary road where inbound stop bar / merge transition starts (m). */
  roadStopBarDistM: number;
  /** Distance on secondary road where outbound turn arc completes (m). */
  roadExitMergeDistM: number;
  mergeArcCurve: THREE.CubicBezierCurve3;
  mergeArcLength: number;
  exitArcCurve: THREE.CubicBezierCurve3;
  exitArcLength: number;
  roadTotalLength: number;
}

export const SECONDARY_TRAFFIC_SPECS: ReadonlyArray<SecondaryCommuterSpec> = [
  {
    id: 'secondary-commuter-01',
    label: 'East Access Commuter Sedan (non-EV)',
    bodyCategory: 'SEDAN',
    colorHex: '#607587', // Restrained slate-blue commuter
    initialPhase: 'OUTBOUND_ROAD',
    initialDistM: 22.0, // Immediately visible on first bend exiting beside Sports Center
    cruiseSpeedMps: 6.4,
    speedVarAmpMps: 0.45,
    speedVarPeriodSec: 16.0,
    phaseOffsetRad: 0.4,
    offscreenDwellSec: 9.0,
    wheelSpec: VEHICLE_WHEEL_SPECS.SEDAN,
  },
  {
    id: 'secondary-commuter-02',
    label: 'East Access Commuter Hatchback (non-EV)',
    bodyCategory: 'HATCHBACK',
    colorHex: '#7d8c80', // Muted sage-pewter commuter
    initialPhase: 'INBOUND_ROAD',
    initialDistM: 52.0, // Visible inbound approaching Sports Center S-bend in opposite lane
    cruiseSpeedMps: 6.0,
    speedVarAmpMps: 0.4,
    speedVarPeriodSec: 15.0,
    phaseOffsetRad: 1.9,
    offscreenDwellSec: 12.0,
    wheelSpec: VEHICLE_WHEEL_SPECS.HATCHBACK,
  },
  {
    id: 'secondary-commuter-03',
    label: 'East Access Commuter Compact (non-EV)',
    bodyCategory: 'COMPACT_EV',
    colorHex: '#aa9a84', // Warm neutral stone-sand commuter
    initialPhase: 'INBOUND_ROAD',
    initialDistM: 205.0, // Visible farther along upper-right woodland S-curve at max zoom-out
    cruiseSpeedMps: 6.6,
    speedVarAmpMps: 0.5,
    speedVarPeriodSec: 18.0,
    phaseOffsetRad: 3.4,
    offscreenDwellSec: 14.0,
    wheelSpec: VEHICLE_WHEEL_SPECS.COMPACT_EV,
  },
];

function findClosestProgress(loop: ClosedCampusLoop, tx: number, tz: number): number {
  let bestP = 0;
  let bestD = Infinity;
  const steps = 360;
  for (let i = 0; i < steps; i += 1) {
    const p = i / steps;
    const pose = sampleClosedLoop(loop, p);
    const d = Math.hypot(pose.x - tx, pose.z - tz);
    if (d < bestD) {
      bestD = d;
      bestP = p;
    }
  }
  return bestP;
}

function wrap01(v: number): number {
  const m = v % 1;
  return m < 0 ? m + 1 : m;
}

/**
 * Exact elevation of the paved surface beneath a secondary-road vehicle:
 * `sampleWorldElevation(x, z) + 0.08` equals `SURFACE_Y.ROAD` (`0.06`) on the flat campus
 * (`WORLD_BASE_Y = -0.02`) and tracks the gentle hillside grade cleanly out to `x = 935`.
 */
export function getSecondarySurfaceY(x: number, z: number): number {
  return sampleWorldElevation(x, z) + 0.08;
}

export function buildSecondaryTrafficGraph(): SecondaryTrafficGraph {
  const segments = buildRoadNetwork();
  const loopCcw = buildAmbientCampusLoops(segments).CCW;
  const jProg = findClosestProgress(loopCcw, SECONDARY_ROAD_JUNCTION.x, SECONDARY_ROAD_JUNCTION.z);
  const exitLoopProgress = wrap01(jProg - 9.0 / loopCcw.totalLength);
  const mergeLoopProgress = wrap01(jProg + 9.0 / loopCcw.totalLength);

  const roadStopBarDistM = 6.6;
  const roadExitMergeDistM = 8.4;

  // Merge Bezier: inbound stop bar (`-laneOff`, heading west) -> `east_boulevard` CCW north of junction
  const mStart = sampleSecondaryRoad(roadStopBarDistM / SECONDARY_ROAD_LENGTH, {
    reverse: true,
    laneOffset: SECONDARY_ROAD_LANE_OFFSET,
  });
  const mEnd = sampleClosedLoop(loopCcw, mergeLoopProgress);
  const mSpan = Math.hypot(mEnd.x - mStart.x, mEnd.z - mStart.z) * 0.48;
  const mStartVec = new THREE.Vector3(mStart.x, 0, mStart.z);
  const mEndVec = new THREE.Vector3(mEnd.x, 0, mEnd.z);
  const mergeArcCurve = new THREE.CubicBezierCurve3(
    mStartVec,
    new THREE.Vector3(mStart.x + mStart.tx * mSpan, 0, mStart.z + mStart.tz * mSpan),
    new THREE.Vector3(
      mEnd.x - Math.sin(mEnd.headingRad) * mSpan,
      0,
      mEnd.z - Math.cos(mEnd.headingRad) * mSpan,
    ),
    mEndVec,
  );

  // Exit Bezier: `east_boulevard` CCW south of junction -> outbound secondary road (`+laneOff`, heading east)
  const eStart = sampleClosedLoop(loopCcw, exitLoopProgress);
  const eEnd = sampleSecondaryRoad(roadExitMergeDistM / SECONDARY_ROAD_LENGTH, {
    reverse: false,
    laneOffset: SECONDARY_ROAD_LANE_OFFSET,
  });
  const eSpan = Math.hypot(eEnd.x - eStart.x, eEnd.z - eStart.z) * 0.48;
  const eStartVec = new THREE.Vector3(eStart.x, 0, eStart.z);
  const eEndVec = new THREE.Vector3(eEnd.x, 0, eEnd.z);
  const exitArcCurve = new THREE.CubicBezierCurve3(
    eStartVec,
    new THREE.Vector3(
      eStart.x + Math.sin(eStart.headingRad) * eSpan,
      0,
      eStart.z + Math.cos(eStart.headingRad) * eSpan,
    ),
    new THREE.Vector3(eEnd.x - eEnd.tx * eSpan, 0, eEnd.z - eEnd.tz * eSpan),
    eEndVec,
  );

  return {
    loopCcw,
    exitLoopProgress,
    mergeLoopProgress,
    roadStopBarDistM,
    roadExitMergeDistM,
    mergeArcCurve,
    mergeArcLength: mergeArcCurve.getLength(),
    exitArcCurve,
    exitArcLength: exitArcCurve.getLength(),
    roadTotalLength: SECONDARY_ROAD_LENGTH,
  };
}

export function sampleSecondaryPhasePose(
  graph: SecondaryTrafficGraph,
  phase: SecondaryPhase,
  distM: number,
): { x: number; z: number; headingRad: number } {
  switch (phase) {
    case 'INBOUND_ROAD': {
      // distM = distance remaining from junction (roadTotalLength -> roadStopBarDistM)
      const u = THREE.MathUtils.clamp(distM / graph.roadTotalLength, 0, 1);
      const p = sampleSecondaryRoad(u, { reverse: true, laneOffset: SECONDARY_ROAD_LANE_OFFSET });
      return { x: p.x, z: p.z, headingRad: p.headingRad };
    }
    case 'MERGE_TO_LOOP': {
      const t = THREE.MathUtils.clamp(distM / Math.max(graph.mergeArcLength, 1e-4), 0, 1);
      const pt = graph.mergeArcCurve.getPointAt(t);
      const tan = graph.mergeArcCurve.getTangentAt(t);
      return { x: pt.x, z: pt.z, headingRad: Math.atan2(tan.x, tan.z) };
    }
    case 'CAMPUS_LOOP': {
      const progress = wrap01(graph.mergeLoopProgress + distM / graph.loopCcw.totalLength);
      const p = sampleClosedLoop(graph.loopCcw, progress);
      return { x: p.x, z: p.z, headingRad: p.headingRad };
    }
    case 'EXIT_TO_ROAD': {
      const t = THREE.MathUtils.clamp(distM / Math.max(graph.exitArcLength, 1e-4), 0, 1);
      const pt = graph.exitArcCurve.getPointAt(t);
      const tan = graph.exitArcCurve.getTangentAt(t);
      return { x: pt.x, z: pt.z, headingRad: Math.atan2(tan.x, tan.z) };
    }
    case 'OUTBOUND_ROAD':
    case 'OFFSCREEN_DWELL': {
      const u = THREE.MathUtils.clamp(distM / graph.roadTotalLength, 0, 1);
      const p = sampleSecondaryRoad(u, { reverse: false, laneOffset: SECONDARY_ROAD_LANE_OFFSET });
      return { x: p.x, z: p.z, headingRad: p.headingRad };
    }
  }
}

export function createInitialSecondaryStates(
  graph: SecondaryTrafficGraph,
  reducedMotion: boolean,
): SecondaryCommuterState[] {
  return SECONDARY_TRAFFIC_SPECS.map((spec) => {
    const pose = sampleSecondaryPhasePose(graph, spec.initialPhase, spec.initialDistM);
    return {
      id: spec.id,
      spec,
      phase: spec.initialPhase,
      distM: spec.initialDistM,
      speedMps: reducedMotion ? 0 : spec.cruiseSpeedMps * 0.85,
      x: pose.x,
      y: getSecondarySurfaceY(pose.x, pose.z),
      z: pose.z,
      headingRad: pose.headingRad,
      wheelAngle: 0,
      steerAngle: 0,
      pitchRad: 0,
      dwellRemainingSec: 0,
      simTimeSec: 0,
      yieldActive: false,
    };
  });
}

function isEastJunctionOccupiedByOther(
  egoId: string,
  obstacles: ReadonlyArray<TrafficObstacle>,
): boolean {
  for (const obs of obstacles) {
    if (obs.id === egoId) continue;
    // Ignore vehicles still on the distant secondary road heading inbound/outbound (> 3.5m east of loop edge)
    if (obs.x > SECONDARY_ROAD_JUNCTION.x + 4.8) continue;
    const dist = Math.hypot(obs.x - SECONDARY_ROAD_JUNCTION.x, obs.z - SECONDARY_ROAD_JUNCTION.z);
    if (dist < 14.5) return true;
  }
  return false;
}

/**
 * Advances one secondary-road bidirectional commuter deterministically by `dt` seconds.
 * Enforces lane alignment, curvature speed capping, headway spacing, smooth braking to
 * the white stop bar when the campus junction is occupied, and off-screen turnaround.
 */
export function stepSecondaryCommuter(
  state: SecondaryCommuterState,
  graph: SecondaryTrafficGraph,
  obstacles: ReadonlyArray<TrafficObstacle>,
  dt: number,
): void {
  const clampedDt = Math.min(Math.max(dt, 0), 0.08);
  if (clampedDt <= 0) return;

  state.simTimeSec += clampedDt;
  const { spec } = state;

  if (state.phase === 'OFFSCREEN_DWELL') {
    state.dwellRemainingSec = Math.max(0, state.dwellRemainingSec - clampedDt);
    state.speedMps = 0;
    state.pitchRad = 0;
    state.steerAngle = 0;
    state.yieldActive = false;
    if (state.dwellRemainingSec <= 0) {
      state.phase = 'INBOUND_ROAD';
      state.distM = graph.roadTotalLength;
      const p = sampleSecondaryPhasePose(graph, state.phase, state.distM);
      state.x = p.x;
      state.z = p.z;
      state.y = getSecondarySurfaceY(p.x, p.z);
      state.headingRad = p.headingRad;
    }
    return;
  }

  const sinMod = Math.sin((state.simTimeSec / spec.speedVarPeriodSec) * Math.PI * 2 + spec.phaseOffsetRad);
  let desiredSpeed = spec.cruiseSpeedMps + sinMod * spec.speedVarAmpMps;
  state.yieldActive = false;

  // Gentle cornering slowdown during junction turns and tight S-bends
  if (state.phase === 'MERGE_TO_LOOP' || state.phase === 'EXIT_TO_ROAD') {
    desiredSpeed = Math.min(desiredSpeed, 4.2);
  } else if (state.phase === 'INBOUND_ROAD' || state.phase === 'OUTBOUND_ROAD') {
    const roadDist = state.distM;
    if (roadDist < 42.0) {
      desiredSpeed = Math.min(desiredSpeed, 5.1);
    }
  } else if (state.phase === 'CAMPUS_LOOP') {
    const totalLoopDist = wrap01(graph.exitLoopProgress - graph.mergeLoopProgress) * graph.loopCcw.totalLength;
    const remToExit = totalLoopDist - state.distM;
    if (remToExit < 14.0) {
      desiredSpeed = Math.min(desiredSpeed, 4.4);
    }
  }

  // Stop-bar yield rule on inbound approach to the East Campus Loop junction
  if (state.phase === 'INBOUND_ROAD') {
    const distToStopBar = state.distM - graph.roadStopBarDistM;
    if (distToStopBar >= -0.4 && distToStopBar <= 15.0) {
      const junctionBusy = isEastJunctionOccupiedByOther(state.id, obstacles);
      if (junctionBusy) {
        state.yieldActive = true;
        if (distToStopBar <= 2.4) {
          desiredSpeed = 0;
        } else {
          desiredSpeed = Math.min(desiredSpeed, Math.max(1.2, (distToStopBar / 15.0) * 5.2));
        }
      } else {
        // Gentle defensive slow before committing into the right-hand campus merge
        desiredSpeed = Math.min(desiredSpeed, 3.8 + (Math.max(distToStopBar, 0) / 15.0) * 1.4);
      }
    }
  }

  // Headway / crossing obstacle yield against all ambient + secondary + authoritative EVs
  const yieldCap = computeAmbientYieldSpeedCap(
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
  if (yieldCap < desiredSpeed - 0.1) state.yieldActive = true;
  desiredSpeed = yieldCap;

  const maxAccel = 1.95;
  const maxDecel = 2.9;
  const prevSpeed = state.speedMps;

  if (desiredSpeed > state.speedMps) {
    state.speedMps = Math.min(desiredSpeed, state.speedMps + maxAccel * clampedDt);
  } else {
    state.speedMps = Math.max(desiredSpeed, state.speedMps - maxDecel * clampedDt);
  }

  const ds = state.speedMps * clampedDt;
  const prevHeading = state.headingRad;

  if (state.phase === 'INBOUND_ROAD') {
    state.distM -= ds;
    if (state.distM <= graph.roadStopBarDistM) {
      const overflow = graph.roadStopBarDistM - state.distM;
      state.phase = 'MERGE_TO_LOOP';
      state.distM = overflow;
    }
  } else if (state.phase === 'MERGE_TO_LOOP') {
    state.distM += ds;
    if (state.distM >= graph.mergeArcLength) {
      const overflow = state.distM - graph.mergeArcLength;
      state.phase = 'CAMPUS_LOOP';
      state.distM = overflow;
    }
  } else if (state.phase === 'CAMPUS_LOOP') {
    const span = wrap01(graph.exitLoopProgress - graph.mergeLoopProgress) * graph.loopCcw.totalLength;
    state.distM += ds;
    if (state.distM >= span) {
      const overflow = state.distM - span;
      state.phase = 'EXIT_TO_ROAD';
      state.distM = overflow;
    }
  } else if (state.phase === 'EXIT_TO_ROAD') {
    state.distM += ds;
    if (state.distM >= graph.exitArcLength) {
      const overflow = state.distM - graph.exitArcLength;
      state.phase = 'OUTBOUND_ROAD';
      state.distM = graph.roadExitMergeDistM + overflow;
    }
  } else if (state.phase === 'OUTBOUND_ROAD') {
    state.distM += ds;
    if (state.distM >= graph.roadTotalLength) {
      state.phase = 'OFFSCREEN_DWELL';
      state.distM = graph.roadTotalLength;
      state.dwellRemainingSec = spec.offscreenDwellSec;
      state.speedMps = 0;
    }
  }

  const pose = sampleSecondaryPhasePose(graph, state.phase, state.distM);
  state.x = pose.x;
  state.z = pose.z;
  state.y = getSecondarySurfaceY(pose.x, pose.z);
  state.headingRad = pose.headingRad;

  state.wheelAngle += ds / spec.wheelSpec.wheelRadius;
  const yawStep = shortestAngleDelta(prevHeading, pose.headingRad);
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

  const accel = (state.speedMps - prevSpeed) / clampedDt;
  const targetPitch = THREE.MathUtils.clamp(-accel * 0.003, -0.012, 0.012);
  state.pitchRad += (targetPitch - state.pitchRad) * steerAlpha;
}
