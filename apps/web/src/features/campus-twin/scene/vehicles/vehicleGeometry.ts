import type { EvVehicleCategory } from '../../../../types/api';

/**
 * Pure dimensions and silhouette parameters for lightweight procedural 3D EV models.
 * Sized cleanly to fit right-hand campus lanes and 1.90m-pitch charging bays with zero overlap.
 */
export interface VehicleSilhouetteSpec {
  width: number;
  length: number;
  bodyHeight: number;
  cabinLength: number;
  cabinHeight: number;
  cabinOffsetZ: number;
  wheelRadius: number;
  wheelOffsetX: number;
  wheelOffsetZ: number;
  hasRoofRails: boolean;
}

export const VEHICLE_SILHOUETTES: Record<EvVehicleCategory, VehicleSilhouetteSpec> = {
  COMPACT_EV: {
    width: 1.38,
    length: 3.12,
    bodyHeight: 0.46,
    cabinLength: 1.85,
    cabinHeight: 0.44,
    cabinOffsetZ: -0.18,
    wheelRadius: 0.26,
    wheelOffsetX: 0.66,
    wheelOffsetZ: 0.96,
    hasRoofRails: false,
  },
  HATCHBACK: {
    width: 1.42,
    length: 3.35,
    bodyHeight: 0.48,
    cabinLength: 2.08,
    cabinHeight: 0.46,
    cabinOffsetZ: -0.22,
    wheelRadius: 0.27,
    wheelOffsetX: 0.68,
    wheelOffsetZ: 1.06,
    hasRoofRails: false,
  },
  SEDAN: {
    width: 1.46,
    length: 3.68,
    bodyHeight: 0.46,
    cabinLength: 1.82,
    cabinHeight: 0.42,
    cabinOffsetZ: -0.1,
    wheelRadius: 0.27,
    wheelOffsetX: 0.7,
    wheelOffsetZ: 1.18,
    hasRoofRails: false,
  },
  SUV: {
    width: 1.52,
    length: 3.82,
    bodyHeight: 0.56,
    cabinLength: 2.38,
    cabinHeight: 0.52,
    cabinOffsetZ: -0.18,
    wheelRadius: 0.31,
    wheelOffsetX: 0.73,
    wheelOffsetZ: 1.24,
    hasRoofRails: true,
  },
};

export function shortestAngleDelta(fromRad: number, toRad: number): number {
  let d = (toRad - fromRad + Math.PI) % (Math.PI * 2);
  if (d < 0) d += Math.PI * 2;
  return d - Math.PI;
}

export function lerpAngle(fromRad: number, toRad: number, t: number): number {
  return fromRad + shortestAngleDelta(fromRad, toRad) * t;
}
