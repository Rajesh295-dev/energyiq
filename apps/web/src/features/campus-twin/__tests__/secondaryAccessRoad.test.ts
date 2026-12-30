import { describe, expect, it } from 'vitest';
import {
  getSecondaryRoadCurve,
  minDistanceToSecondaryRoadEdge,
  sampleSecondaryRoad,
  SECONDARY_ROAD_JUNCTION,
  SECONDARY_ROAD_LANE_OFFSET,
  SECONDARY_ROAD_LENGTH,
} from '../scene/secondaryAccessRoad';
import {
  buildDistantWoodland,
  buildSuburbanHouses,
  lakeNormalizedDist,
  sampleWorldElevation,
  WORLD_HALF_EXTENT,
} from '../scene/surroundingWorldData';
import { buildCampusTrees } from '../scene/vegetation/treeSpecs';
import {
  buildSecondaryTrafficGraph,
  createInitialSecondaryStates,
  getSecondarySurfaceY,
  sampleSecondaryPhasePose,
  SECONDARY_TRAFFIC_SPECS,
  stepSecondaryCommuter,
} from '../scene/vehicles/secondaryTrafficLogic';
import { SURFACE_Y } from '../scene/vehicles/vehicleRig';

describe('Secondary campus access road & bidirectional yielding traffic', () => {
  it('connects cleanly beside the Sports Center, winds gently past the lake, and exits past the terrain boundary', () => {
    const start = sampleSecondaryRoad(0);
    expect(Math.hypot(start.x - SECONDARY_ROAD_JUNCTION.x, start.z - SECONDARY_ROAD_JUNCTION.z)).toBeLessThan(0.05);
    expect(start.tx).toBeGreaterThan(0.95); // Nearly perpendicular eastward exit off east_boulevard

    const end = sampleSecondaryRoad(1);
    expect(end.x).toBeGreaterThan(WORLD_HALF_EXTENT + 50); // Continues beyond visible terrain edge
    expect(SECONDARY_ROAD_LENGTH).toBeGreaterThan(950);

    // Check smooth curvature and clear margin around the distant East lake
    const curve = getSecondaryRoadCurve();
    let minLakeDist = Infinity;
    let minTurnRadiusM = Infinity;
    for (let i = 0; i <= 300; i += 1) {
      const t = i / 300;
      const p = curve.getPointAt(t);
      minLakeDist = Math.min(minLakeDist, lakeNormalizedDist(p.x, p.z));
      if (i > 0 && i < 300) {
        const t0 = curve.getTangentAt((i - 1) / 300);
        const t1 = curve.getTangentAt((i + 1) / 300);
        const ds = (2 / 300) * SECONDARY_ROAD_LENGTH;
        const da = Math.abs(Math.atan2(t1.x * t0.z - t1.z * t0.x, t1.x * t0.x + t1.z * t0.z));
        if (da > 1e-5) {
          minTurnRadiusM = Math.min(minTurnRadiusM, ds / da);
        }
      }
    }
    expect(minLakeDist).toBeGreaterThanOrEqual(1.45);
    expect(minTurnRadiusM).toBeGreaterThanOrEqual(18);
  });

  it('matches campus road elevation at the junction and clears intersecting trees only', () => {
    expect(getSecondarySurfaceY(SECONDARY_ROAD_JUNCTION.x, SECONDARY_ROAD_JUNCTION.z)).toBeCloseTo(
      SURFACE_Y.ROAD,
      3,
    );
    expect(sampleWorldElevation(80, -21)).toBeCloseTo(-0.02, 2);

    const campusTrees = buildCampusTrees();
    for (const t of campusTrees) {
      expect(minDistanceToSecondaryRoadEdge(t.x, t.z)).toBeGreaterThanOrEqual(3.19);
    }

    const houses = buildSuburbanHouses();
    const distantTrees = buildDistantWoodland(houses);
    expect(distantTrees.length).toBeGreaterThan(600);
    for (const t of distantTrees) {
      expect(minDistanceToSecondaryRoadEdge(t.x, t.z)).toBeGreaterThanOrEqual(3.59);
    }
  });

  it('keeps bidirectional lanes separated, connects junction Bezier arcs continuously, and yields at stop bar', () => {
    const outPose = sampleSecondaryRoad(0.1, { reverse: false, laneOffset: SECONDARY_ROAD_LANE_OFFSET });
    const inPose = sampleSecondaryRoad(0.1, { reverse: true, laneOffset: SECONDARY_ROAD_LANE_OFFSET });
    const laneSep = Math.hypot(outPose.x - inPose.x, outPose.z - inPose.z);
    expect(laneSep).toBeCloseTo(SECONDARY_ROAD_LANE_OFFSET * 2, 2);
    expect(Math.abs(outPose.tx + inPose.tx)).toBeLessThan(0.01);

    const graph = buildSecondaryTrafficGraph();
    // Merge arc joins INBOUND_ROAD stop bar -> CAMPUS_LOOP seamlessly
    const inEnd = sampleSecondaryPhasePose(graph, 'INBOUND_ROAD', graph.roadStopBarDistM);
    const mergeStart = sampleSecondaryPhasePose(graph, 'MERGE_TO_LOOP', 0);
    expect(Math.hypot(inEnd.x - mergeStart.x, inEnd.z - mergeStart.z)).toBeLessThan(0.05);

    const mergeEnd = sampleSecondaryPhasePose(graph, 'MERGE_TO_LOOP', graph.mergeArcLength);
    const loopStart = sampleSecondaryPhasePose(graph, 'CAMPUS_LOOP', 0);
    expect(Math.hypot(mergeEnd.x - loopStart.x, mergeEnd.z - loopStart.z)).toBeLessThan(0.05);

    // Exit arc joins CAMPUS_LOOP -> OUTBOUND_ROAD seamlessly
    const exitEnd = sampleSecondaryPhasePose(graph, 'EXIT_TO_ROAD', graph.exitArcLength);
    const outStart = sampleSecondaryPhasePose(graph, 'OUTBOUND_ROAD', graph.roadExitMergeDistM);
    expect(Math.hypot(exitEnd.x - outStart.x, exitEnd.z - outStart.z)).toBeLessThan(0.05);

    // Inbound vehicle approaching from 8m back brakes smoothly to 0 at stop bar when an EV occupies the east junction
    const states = createInitialSecondaryStates(graph, false);
    const inbound = states.find((s) => s.spec.id === SECONDARY_TRAFFIC_SPECS[1].id)!;
    inbound.distM = graph.roadStopBarDistM + 8.0;
    const pNear = sampleSecondaryPhasePose(graph, 'INBOUND_ROAD', inbound.distM);
    inbound.x = pNear.x;
    inbound.z = pNear.z;
    inbound.headingRad = pNear.headingRad;
    inbound.speedMps = 4.0;
    const occupied = [{ id: 'ev-blocking', x: SECONDARY_ROAD_JUNCTION.x, z: SECONDARY_ROAD_JUNCTION.z + 2.0, headingRad: Math.PI, halfLength: 1.84 }];
    for (let i = 0; i < 180; i += 1) {
      stepSecondaryCommuter(inbound, graph, occupied, 0.05);
    }
    expect(inbound.yieldActive).toBe(true);
    expect(inbound.speedMps).toBe(0);
    expect(inbound.phase).toBe('INBOUND_ROAD');

    // Once junction clears, vehicle accelerates smoothly into MERGE_TO_LOOP without teleporting
    let prev = { x: inbound.x, z: inbound.z };
    for (let i = 0; i < 120; i += 1) {
      stepSecondaryCommuter(inbound, graph, [], 0.05);
      const jump = Math.hypot(inbound.x - prev.x, inbound.z - prev.z);
      expect(jump).toBeLessThan(0.6);
      prev = { x: inbound.x, z: inbound.z };
    }
    expect(inbound.phase === 'MERGE_TO_LOOP' || inbound.phase === 'CAMPUS_LOOP').toBe(true);
  });
});
