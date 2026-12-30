import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  buildVehicleWheelGeometries,
  getCampusSurfaceY,
  SURFACE_Y,
  VEHICLE_WHEEL_SPECS,
} from '../scene/vehicles/vehicleRig';
import type { EvVehicleCategory } from '../../../types/api';

describe('vehicleRig upright wheels & surface contact alignment', () => {
  it('orients all 4 EV wheel geometries upright along X-axle with exact ground contact bounds', () => {
    const cats: EvVehicleCategory[] = ['COMPACT_EV', 'HATCHBACK', 'SEDAN', 'SUV'];
    for (const cat of cats) {
      const spec = VEHICLE_WHEEL_SPECS[cat];
      const geos = buildVehicleWheelGeometries(spec);

      geos.tireGeo.computeBoundingBox();
      const tb = geos.tireGeo.boundingBox!;
      const tSize = new THREE.Vector3();
      tb.getSize(tSize);

      // Tire width sits strictly along X (thin), rolling diameter sits along Y & Z (2 * radius)
      expect(tSize.x).toBeCloseTo(spec.tireWidth * 0.98, 2);
      expect(tSize.y).toBeCloseTo(spec.wheelRadius * 2, 2);
      expect(tSize.z).toBeCloseTo(spec.wheelRadius * 2, 2);
      expect(tb.min.y).toBeCloseTo(-spec.wheelRadius, 3);

      // Outer tire face stays flush within sculpted chassis half-width (zero protruding tires)
      expect(spec.wheelOffsetX + spec.tireWidth / 2).toBeLessThanOrEqual(spec.chassisWidth / 2 + 0.005);

      // Wheel-well arch liner stays strictly >= axle height (never hangs below tires into asphalt)
      geos.wellArchGeo.computeBoundingBox();
      const ab = geos.wellArchGeo.boundingBox!;
      expect(ab.min.y).toBeGreaterThanOrEqual(-0.001);
      expect(ab.max.y).toBeGreaterThan(spec.wheelRadius);

      geos.tireGeo.dispose();
      geos.rimGeo.dispose();
      geos.hubGeo.dispose();
      geos.wellArchGeo.dispose();
    }
  });

  it('resolves exact paved surface elevation for roads, solar canopy lot, and EV charging aprons', () => {
    expect(getCampusSurfaceY(0, 45)).toBe(SURFACE_Y.ROAD);
    expect(getCampusSurfaceY(-32.5, 31.2)).toBe(SURFACE_Y.SOLAR_CANOPY_LOT);
    expect(getCampusSurfaceY(-26.2, 14.6)).toBe(SURFACE_Y.EV_HUB_APRON);
    expect(getCampusSurfaceY(29.0, 14.5)).toBe(SURFACE_Y.EV_HUB_APRON);
  });
});
