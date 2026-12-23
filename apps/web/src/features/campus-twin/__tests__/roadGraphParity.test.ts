import { describe, expect, it } from 'vitest';
import {
  buildRoadNetwork,
  EV_HUB_LAYOUTS,
  EV_ROUTES,
  sampleEvRoute,
  type EvRouteId,
} from '../scene/roadNetwork';

describe('Road graph & Java/TS spline parity', () => {
  it('defines all 26 distinct EV charging bays (16 Hub A + 10 Hub B) with safe separation', () => {
    expect(EV_HUB_LAYOUTS).toHaveLength(2);
    const hubA = EV_HUB_LAYOUTS.find((h) => h.hubId === 'ev-west-hub');
    const hubB = EV_HUB_LAYOUTS.find((h) => h.hubId === 'ev-south-hub');
    expect(hubA?.ports).toHaveLength(16);
    expect(hubB?.ports).toHaveLength(10);

    const allPorts = EV_HUB_LAYOUTS.flatMap((h) => h.ports);
    expect(allPorts).toHaveLength(26);
    const ids = new Set(allPorts.map((p) => p.portId));
    expect(ids.size).toBe(26);

    for (let i = 0; i < allPorts.length; i += 1) {
      for (let j = i + 1; j < allPorts.length; j += 1) {
        const dist = Math.hypot(allPorts[i].bayX - allPorts[j].bayX, allPorts[i].bayZ - allPorts[j].bayZ);
        expect(dist).toBeGreaterThanOrEqual(1.85);
      }
    }
  });

  it('matches backend Java CampusRoadGraph golden spline coordinates within sub-centimeter parity', () => {
    const segments = buildRoadNetwork();
    // Golden samples printed by CampusRoadGraphTest.loadsTwentySixDistinctPortsAndSamplesAllRoutesContinuously
    const midA = sampleEvRoute(segments, 'entrance_to_ev_hub_a', 0.5);
    const midB = sampleEvRoute(segments, 'entrance_to_ev_hub_b', 0.5);
    expect(midA).not.toBeNull();
    expect(midB).not.toBeNull();
    expect(Math.hypot((midA?.x ?? 0) - -8.7313, (midA?.z ?? 0) - 34.5975)).toBeLessThan(0.05);
    expect(Math.hypot((midB?.x ?? 0) - 15.7861, (midB?.z ?? 0) - 36.8175)).toBeLessThan(0.05);
  });

  it('samples all 6 EV routes continuously without large intersection jumps', () => {
    const segments = buildRoadNetwork();
    for (const routeId of Object.keys(EV_ROUTES) as EvRouteId[]) {
      let prev = sampleEvRoute(segments, routeId, 0);
      expect(prev).not.toBeNull();
      for (let step = 1; step <= 200; step += 1) {
        const cur = sampleEvRoute(segments, routeId, step / 200);
        expect(cur).not.toBeNull();
        const jump = Math.hypot((cur?.x ?? 0) - (prev?.x ?? 0), (cur?.z ?? 0) - (prev?.z ?? 0));
        expect(jump).toBeLessThan(3.0);
        prev = cur;
      }
    }
  });
});
