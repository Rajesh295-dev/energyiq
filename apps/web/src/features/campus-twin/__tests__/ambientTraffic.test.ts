import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  AMBIENT_FLEET_SPECS,
  buildAmbientCampusLoops,
  buildCampusShuttleGeometries,
  computeAmbientYieldSpeedCap,
  sampleClosedLoop,
  SHUTTLE_WHEEL_SPEC,
  stepAmbientVehicle,
  type AmbientVehicleRuntimeState,
  type TrafficObstacle,
} from '../scene/vehicles/ambientTrafficLogic';
import { buildVehicleWheelGeometries, getCampusSurfaceY, SURFACE_Y } from '../scene/vehicles/vehicleRig';

describe('AmbientCampusTraffic loop, shuttle rig & EV collision yielding', () => {
  it('samples CW and CCW outer campus loops continuously across wraparound seam', () => {
    const loops = buildAmbientCampusLoops();
    expect(loops.CW.totalLength).toBeGreaterThan(350);
    expect(loops.CCW.totalLength).toBeCloseTo(loops.CW.totalLength, 3);

    for (const dir of ['CW', 'CCW'] as const) {
      const loop = loops[dir];
      let prev = sampleClosedLoop(loop, 0);
      for (let i = 1; i <= 240; i += 1) {
        const cur = sampleClosedLoop(loop, i / 240);
        const jump = Math.hypot(cur.x - prev.x, cur.z - prev.z);
        expect(jump).toBeLessThan(2.5);
        prev = cur;
      }
      // Wraparound from 0.999 to 0.000 stays seamless
      const end = sampleClosedLoop(loop, 0.999);
      const start = sampleClosedLoop(loop, 0.0);
      expect(Math.hypot(start.x - end.x, start.z - end.z)).toBeLessThan(1.2);
    }
  });

  it('spawns 4 non-EV ambient vehicles well separated around the unused outer loop', () => {
    expect(AMBIENT_FLEET_SPECS.length).toBe(4);
    expect(AMBIENT_FLEET_SPECS.filter((s) => s.kind === 'SHUTTLE')).toHaveLength(1);
    expect(AMBIENT_FLEET_SPECS.filter((s) => s.kind === 'COMMUTER')).toHaveLength(3);

    const loops = buildAmbientCampusLoops();
    const poses = AMBIENT_FLEET_SPECS.map((spec) => ({
      spec,
      pose: sampleClosedLoop(loops[spec.direction], spec.initialProgress),
    }));

    for (let i = 0; i < poses.length; i += 1) {
      for (let j = i + 1; j < poses.length; j += 1) {
        const dist = Math.hypot(poses[i].pose.x - poses[j].pose.x, poses[i].pose.z - poses[j].pose.z);
        expect(dist).toBeGreaterThan(20.0);
      }
    }
  });

  it('keeps shuttle wheels upright, flush inside fenders, and body clear of asphalt', () => {
    const wheelGeos = buildVehicleWheelGeometries(SHUTTLE_WHEEL_SPEC);
    wheelGeos.tireGeo.computeBoundingBox();
    const tb = wheelGeos.tireGeo.boundingBox!;
    expect(tb.min.y).toBeCloseTo(-SHUTTLE_WHEEL_SPEC.wheelRadius, 3);
    expect(SHUTTLE_WHEEL_SPEC.wheelOffsetX + SHUTTLE_WHEEL_SPEC.tireWidth / 2).toBeLessThanOrEqual(
      SHUTTLE_WHEEL_SPEC.chassisWidth / 2 + 0.005,
    );

    const shuttle = buildCampusShuttleGeometries();
    shuttle.bodyIvoryGeo.computeBoundingBox();
    const bb = shuttle.bodyIvoryGeo.boundingBox!;
    expect(bb.min.y).toBeGreaterThan(0.2);
    expect(bb.max.y).toBeGreaterThan(2.0);
    expect(new THREE.Vector3().copy(bb.max).sub(bb.min).z).toBeCloseTo(SHUTTLE_WHEEL_SPEC.length, 2);

    wheelGeos.tireGeo.dispose();
    wheelGeos.rimGeo.dispose();
    wheelGeos.hubGeo.dispose();
    wheelGeos.wellArchGeo.dispose();
    shuttle.dispose();
  });

  it('yields smoothly to same-lane EVs and crossing EVs without false stops on opposing lanes', () => {
    const ego = { id: 'ambient-commuter-01', x: 0, z: 34.5, headingRad: -Math.PI / 2, halfLength: 1.84 };

    // Same-lane authoritative EV directly ahead (-X) stops ambient vehicle safely
    const sameLaneClose: TrafficObstacle[] = [
      { id: 'ev-01', x: -6.0, z: 34.5, headingRad: -Math.PI / 2, halfLength: 1.84 },
    ];
    expect(computeAmbientYieldSpeedCap(ego, sameLaneClose, 6.0)).toBe(0);

    // Crossing EV turning across lane at Founders T-junction yields safely
    const crossingEv: TrafficObstacle[] = [
      { id: 'ev-02', x: -6.5, z: 34.8, headingRad: 0.0, halfLength: 1.84 },
    ];
    expect(computeAmbientYieldSpeedCap(ego, crossingEv, 6.0)).toBe(0);

    // Opposing-lane vehicle passing cleanly on the left (+Z side when facing -X) keeps full cruise
    const opposingPass: TrafficObstacle[] = [
      { id: 'ev-03', x: -6.0, z: 37.4, headingRad: Math.PI / 2, halfLength: 1.84 },
    ];
    expect(computeAmbientYieldSpeedCap(ego, opposingPass, 6.0)).toBe(6.0);
  });

  it('rolls wheels deterministically, triggers shuttle dwell stop, and stays grounded on road', () => {
    const loops = buildAmbientCampusLoops();
    const spec = AMBIENT_FLEET_SPECS[0]; // shuttle
    const startPose = sampleClosedLoop(loops[spec.direction], spec.initialProgress);
    const state: AmbientVehicleRuntimeState = {
      id: spec.id,
      spec,
      progress: spec.initialProgress,
      distanceM: spec.initialProgress * loops[spec.direction].totalLength,
      speedMps: spec.cruiseSpeedMps,
      x: startPose.x,
      y: getCampusSurfaceY(startPose.x, startPose.z),
      z: startPose.z,
      headingRad: startPose.headingRad,
      wheelAngle: 0,
      steerAngle: 0,
      pitchRad: 0,
      dwellRemainingSec: 0,
      lastDwellIndex: -1,
      simTimeSec: 0,
    };

    const startX = state.x;
    const startZ = state.z;
    let enteredDwell = false;

    for (let i = 0; i < 160; i += 1) {
      stepAmbientVehicle(state, loops[spec.direction], [], getCampusSurfaceY, 0.05);
      expect(state.y).toBe(SURFACE_Y.ROAD);
      if (state.dwellRemainingSec > 0) enteredDwell = true;
    }

    expect(Math.hypot(state.x - startX, state.z - startZ)).toBeGreaterThan(5.0);
    expect(state.wheelAngle).toBeGreaterThan(15.0);
    expect(enteredDwell).toBe(true);
  });
});
