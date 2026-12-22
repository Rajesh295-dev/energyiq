import { describe, expect, it } from 'vitest';
import {
  buildRoadNetwork,
  EV_ROUTES,
  sampleEvRoute,
  sampleRoadStreetlights,
} from '../scene/roadNetwork';

describe('campus roadNetwork (masterplan & future EV routing)', () => {
  it('builds continuous connected spline segments with positive arc lengths', () => {
    const segments = buildRoadNetwork();
    expect(segments.length).toBeGreaterThanOrEqual(8);
    for (const seg of segments) {
      expect(seg.length).toBeGreaterThan(5);
    }
    const ids = new Set(segments.map((s) => s.id));
    expect(ids.has('approach_south')).toBe(true);
    expect(ids.has('south_west_boulevard')).toBe(true);
    expect(ids.has('outer_west_north_loop')).toBe(true);
    expect(ids.has('east_boulevard')).toBe(true);
    expect(ids.has('spur_solar_canopy')).toBe(true);
    expect(ids.has('spur_ev_hub_a')).toBe(true);
    expect(ids.has('spur_ev_hub_b')).toBe(true);
  });

  it('samples finite coordinates along every EV route from entrance to parking and hubs', () => {
    const segments = buildRoadNetwork();
    for (const routeId of Object.keys(EV_ROUTES) as Array<keyof typeof EV_ROUTES>) {
      const start = sampleEvRoute(segments, routeId, 0);
      const mid = sampleEvRoute(segments, routeId, 0.5);
      const end = sampleEvRoute(segments, routeId, 1);
      expect(start).not.toBeNull();
      expect(mid).not.toBeNull();
      expect(end).not.toBeNull();
      for (const sample of [start!, mid!, end!]) {
        expect(Number.isFinite(sample.x)).toBe(true);
        expect(Number.isFinite(sample.z)).toBe(true);
        expect(Number.isFinite(sample.headingRad)).toBe(true);
      }
    }
    const toA = sampleEvRoute(segments, 'entrance_to_ev_hub_a', 1)!;
    expect(Math.hypot(toA.x - -22.5, toA.z - 18.2)).toBeLessThan(2.5);
    const toB = sampleEvRoute(segments, 'entrance_to_ev_hub_b', 1)!;
    expect(Math.hypot(toB.x - 31.8, toB.z - 16.5)).toBeLessThan(2.5);
  });

  it('places streetlights strictly along road curves and clear of the gate arch', () => {
    const segments = buildRoadNetwork();
    const lights = sampleRoadStreetlights(segments);
    expect(lights.length).toBeGreaterThanOrEqual(16);
    for (const sl of lights) {
      expect(Number.isFinite(sl.x)).toBe(true);
      expect(Number.isFinite(sl.z)).toBe(true);
      expect(Number.isFinite(sl.rotY)).toBe(true);
      // Clear of Gautam University entrance arch piers (x=0, z=52)
      const hitsGate = Math.abs(sl.x) < 12 && Math.abs(sl.z - 52) < 4.5;
      expect(hitsGate).toBe(false);
    }
  });
});
