import * as THREE from 'three';
import type { EvVehicleCategory } from '../../../../types/api';
import { mergeStaticGeometries } from '../lib/geometryMerge';

/**
 * Authoritative runtime wheel geometry, flush-fender alignment, and ground-surface height helpers
 * for EnergyIQ's four Meshopt EV GLBs (`compact-ev`, `hatchback-ev`, `sedan-ev`, `suv-ev`).
 *
 * Root cause corrected: the source Blender M1 script (`build_m1_vertical_slice.py`) applied
 * `rotation_euler=(0, 0, pi/2)` instead of `(0, pi/2, 0)` to wheel cylinders and wheel-well liners,
 * exporting sideways tires protruding ~19 cm beyond the fenders and wheel wells hanging 3.6–4.3 cm
 * below y=0. Because Blender CLI is not installed in the authoring environment, runtime templates
 * strip the misoriented wheel/well/spoke sub-meshes once per cached GLB and mount true upright,
 * X-axis-aligned articulated wheel assemblies (`steerPivot -> spinGroup`) with exact ground contact.
 */

export interface VehicleWheelSpec {
  wheelRadius: number;
  tireWidth: number;
  /** X center offset placing outer tire face flush with the sculpted `car_paint` fender. */
  wheelOffsetX: number;
  wheelOffsetZ: number;
  /** Approximate vehicle chassis length (m) used to isolate rocker splitter vs. broken wheel wells. */
  length: number;
  halfLength: number;
  chassisWidth: number;
  /** Approximate wheelbase distance (m) used for Ackermann-style front steering angle. */
  wheelbase: number;
}

export const VEHICLE_WHEEL_SPECS: Record<EvVehicleCategory, VehicleWheelSpec> = {
  COMPACT_EV: {
    wheelRadius: 0.26,
    tireWidth: 0.19,
    wheelOffsetX: 0.635,
    wheelOffsetZ: 0.96,
    length: 3.12,
    halfLength: 1.56,
    chassisWidth: 1.465,
    wheelbase: 1.92,
  },
  HATCHBACK: {
    wheelRadius: 0.27,
    tireWidth: 0.20,
    wheelOffsetX: 0.65,
    wheelOffsetZ: 1.06,
    length: 3.35,
    halfLength: 1.675,
    chassisWidth: 1.503,
    wheelbase: 2.12,
  },
  SEDAN: {
    wheelRadius: 0.27,
    tireWidth: 0.20,
    wheelOffsetX: 0.668,
    wheelOffsetZ: 1.18,
    length: 3.68,
    halfLength: 1.84,
    chassisWidth: 1.542,
    wheelbase: 2.36,
  },
  SUV: {
    wheelRadius: 0.31,
    tireWidth: 0.22,
    wheelOffsetX: 0.688,
    wheelOffsetZ: 1.24,
    length: 3.82,
    halfLength: 1.91,
    chassisWidth: 1.599,
    wheelbase: 2.48,
  },
};

/** Exact top elevation (meters, +Y) of every paved campus surface where vehicles rest or drive. */
export const SURFACE_Y = {
  ROAD: 0.06,
  SOLAR_CANOPY_LOT: 0.066,
  EV_HUB_APRON: 0.08,
} as const;

export function getCampusSurfaceY(x: number, z: number): number {
  // EV Hub A apron (center -26.2, 14.6; 16.8 x 10.4)
  if (x >= -34.6 && x <= -17.8 && z >= 9.4 && z <= 19.8) {
    return SURFACE_Y.EV_HUB_APRON;
  }
  // EV Hub B apron (center 29.0, 14.5; 12.4 x 9.8)
  if (x >= 22.8 && x <= 35.2 && z >= 9.6 && z <= 19.4) {
    return SURFACE_Y.EV_HUB_APRON;
  }
  // West Lot Solar Canopy asphalt pad (center -32.5, 32.6; 22.5 x 11.2)
  if (x >= -43.75 && x <= -21.25 && z >= 27.0 && z <= 38.2) {
    return SURFACE_Y.SOLAR_CANOPY_LOT;
  }
  return SURFACE_Y.ROAD;
}

/**
 * Filter a `dark_trim` BufferGeometry by connected components in template-world space, keeping
 * only the lower rocker splitter, front grille intake, and SUV roof rails while discarding the
 * 4 sideways wheel-well cylinders (minY < 0) and 20 floating spoke cubes.
 */
function filterDarkTrimGeometry(
  src: THREE.BufferGeometry,
  worldMatrix: THREE.Matrix4,
  spec: VehicleWheelSpec,
): THREE.BufferGeometry | null {
  const posAttr = src.attributes.position as THREE.BufferAttribute | undefined;
  if (!posAttr || posAttr.count === 0) return null;

  const vertCount = posAttr.count;
  const parent = new Int32Array(vertCount);
  for (let i = 0; i < vertCount; i += 1) parent[i] = i;

  const find = (a: number): number => {
    let cur = a;
    while (parent[cur] !== cur) {
      parent[cur] = parent[parent[cur]];
      cur = parent[cur];
    }
    return cur;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  const tmp = new THREE.Vector3();
  const keyMap = new Map<string, number>();
  for (let i = 0; i < vertCount; i += 1) {
    tmp.fromBufferAttribute(posAttr, i).applyMatrix4(worldMatrix);
    const k = `${Math.round(tmp.x * 200)}_${Math.round(tmp.y * 200)}_${Math.round(tmp.z * 200)}`;
    const existing = keyMap.get(k);
    if (existing !== undefined) {
      union(i, existing);
    } else {
      keyMap.set(k, i);
    }
  }

  const idxAttr = src.index;
  const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(vertCount / 3);
  for (let t = 0; t < triCount; t += 1) {
    const a = idxAttr ? idxAttr.getX(t * 3) : t * 3;
    const b = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
    const c = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
    union(a, b);
    union(b, c);
  }

  const boundsByRoot = new Map<number, THREE.Box3>();
  for (let i = 0; i < vertCount; i += 1) {
    const root = find(i);
    let box = boundsByRoot.get(root);
    if (!box) {
      box = new THREE.Box3();
      boundsByRoot.set(root, box);
    }
    tmp.fromBufferAttribute(posAttr, i).applyMatrix4(worldMatrix);
    box.expandByPoint(tmp);
  }

  const keepRoot = new Map<number, boolean>();
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  boundsByRoot.forEach((box, root) => {
    box.getSize(size);
    box.getCenter(center);
    const isRoofRail = box.min.y > 0.9;
    const isRockerSplitter = size.z > spec.length * 0.78;
    const isFrontGrille = center.z > spec.halfLength * 0.80 && box.min.y > 0.1;
    keepRoot.set(root, isRoofRail || isRockerSplitter || isFrontGrille);
  });

  const keptIndices: number[] = [];
  for (let t = 0; t < triCount; t += 1) {
    const a = idxAttr ? idxAttr.getX(t * 3) : t * 3;
    const b = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
    const c = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
    if (keepRoot.get(find(a))) {
      keptIndices.push(a, b, c);
    }
  }

  if (keptIndices.length === 0) return null;

  const filtered = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(src.attributes)) {
    filtered.setAttribute(name, attr);
  }
  filtered.setIndex(keptIndices);
  filtered.computeBoundingBox();
  filtered.computeBoundingSphere();
  return filtered;
}

const cleanBodyCache = new WeakMap<THREE.Group, Map<EvVehicleCategory, THREE.Group>>();

/**
 * Returns a cached cleaned copy of a vehicle GLB scene with misoriented `tire_rubber`,
 * `wheel_rim`, broken `dark_trim` wheel wells, and old spoke cubes removed.
 * Sculpted chassis paint, glasshouse, grille, splitter, SUV rails, headlights, and taillights stay intact.
 */
export function getCleanedVehicleBodyTemplate(
  sourceScene: THREE.Group,
  category: EvVehicleCategory,
): THREE.Group {
  let byCat = cleanBodyCache.get(sourceScene);
  if (!byCat) {
    byCat = new Map();
    cleanBodyCache.set(sourceScene, byCat);
  }
  const cached = byCat.get(category);
  if (cached) return cached;

  const spec = VEHICLE_WHEEL_SPECS[category];
  sourceScene.updateMatrixWorld(true);
  const root = sourceScene.clone(true);
  const toRemove: THREE.Object3D[] = [];

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const name = (mat?.name || '').toLowerCase();
    if (name.includes('tire_rubber') || name.includes('wheel_rim')) {
      toRemove.push(mesh);
      return;
    }
    if (name.includes('dark_trim')) {
      const cleaned = filterDarkTrimGeometry(mesh.geometry, mesh.matrixWorld, spec);
      if (cleaned) {
        mesh.geometry = cleaned;
      } else {
        toRemove.push(mesh);
      }
    }
  });

  for (const node of toRemove) {
    node.parent?.remove(node);
  }

  byCat.set(category, root);
  return root;
}

export interface VehicleWheelGeometries {
  /** Tire rubber shell oriented upright (rotation axis = +X, outer radius = wheelRadius). */
  tireGeo: THREE.BufferGeometry;
  /** Recessed alloy rim barrel + 5-spoke star + hub ring (rotation axis = +X). */
  rimGeo: THREE.BufferGeometry;
  /** Dark recessed inner brake backing disc & rotor hub (rotation axis = +X). */
  hubGeo: THREE.BufferGeometry;
  /** Upper-half dark wheel-well arch liner (never drops below tire bottom or clips asphalt). */
  wellArchGeo: THREE.BufferGeometry;
}

/**
 * Builds crisp upright, X-axis-aligned wheel geometries centered at (0, 0, 0) in wheel-local space.
 * Zero sideways rotation bug: circular wheel face looks along +/-X, tread rolls along +/-Z.
 */
export function buildVehicleWheelGeometries(spec: VehicleWheelSpec): VehicleWheelGeometries {
  const r = spec.wheelRadius;
  const hw = spec.tireWidth / 2;
  const rimR = r * 0.65;

  // Rounded-shoulder tire profile revolved around Y, then rotated to X-axis
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(rimR, -hw * 0.88),
    new THREE.Vector2(r * 0.88, -hw * 0.98),
    new THREE.Vector2(r * 0.98, -hw * 0.84),
    new THREE.Vector2(r, -hw * 0.56),
    new THREE.Vector2(r, hw * 0.56),
    new THREE.Vector2(r * 0.98, hw * 0.84),
    new THREE.Vector2(r * 0.88, hw * 0.98),
    new THREE.Vector2(rimR, hw * 0.88),
    new THREE.Vector2(rimR, -hw * 0.88),
  ];
  const tireGeo = new THREE.LatheGeometry(profile, 24);
  tireGeo.rotateZ(Math.PI / 2);
  tireGeo.computeVertexNormals();

  // Metallic alloy rim: outer lip torus + inner cylinder hub + 5 sculpted spokes on both faces
  const rimParts: THREE.BufferGeometry[] = [];
  const outerRingL = new THREE.TorusGeometry(rimR * 0.96, r * 0.048, 8, 20);
  outerRingL.rotateY(Math.PI / 2);
  outerRingL.translate(-hw * 0.82, 0, 0);
  rimParts.push(outerRingL);

  const outerRingR = new THREE.TorusGeometry(rimR * 0.96, r * 0.048, 8, 20);
  outerRingR.rotateY(Math.PI / 2);
  outerRingR.translate(hw * 0.82, 0, 0);
  rimParts.push(outerRingR);

  const centerCap = new THREE.CylinderGeometry(rimR * 0.25, rimR * 0.25, spec.tireWidth * 0.86, 12);
  centerCap.rotateZ(Math.PI / 2);
  rimParts.push(centerCap);

  for (let s = 0; s < 5; s += 1) {
    const ang = (s / 5) * Math.PI * 2;
    const spoke = new THREE.BoxGeometry(spec.tireWidth * 0.84, rimR * 0.78, rimR * 0.16);
    spoke.translate(0, rimR * 0.52, 0);
    spoke.rotateX(ang);
    rimParts.push(spoke);
  }
  const rimGeo = mergeStaticGeometries(rimParts);
  rimParts.forEach((g) => g.dispose());

  // Dark inner brake rotor/backing disc (tucked cleanly behind spokes so wheels look solid & deep)
  const hubGeo = new THREE.CylinderGeometry(rimR * 0.92, rimR * 0.92, spec.tireWidth * 0.62, 16);
  hubGeo.rotateZ(Math.PI / 2);

  // Upper-half wheel-well arch cavity strictly above axle height (y >= 0, never clips asphalt).
  // CylinderGeometry theta in [0, PI] covers +X; rotateZ(+PI/2) aligns axle to X and lifts arch to +Y.
  // Sized tightly to tire outer envelope so arches stay cleanly tucked beneath low sculpted fenders.
  const archR = r * 1.06;
  const wellArchGeo = new THREE.CylinderGeometry(
    archR,
    archR,
    spec.tireWidth + 0.02,
    14,
    1,
    true,
    0,
    Math.PI,
  );
  wellArchGeo.rotateZ(Math.PI / 2);

  return { tireGeo, rimGeo, hubGeo, wellArchGeo };
}

export interface SharedWheelMaterials {
  tireMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshStandardMaterial;
  hubMat: THREE.MeshStandardMaterial;
  wellMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createSharedWheelMaterials(): SharedWheelMaterials {
  const tireMat = new THREE.MeshStandardMaterial({
    color: '#1b1e23',
    roughness: 0.86,
    metalness: 0.04,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#c9d2da',
    roughness: 0.22,
    metalness: 0.86,
  });
  const hubMat = new THREE.MeshStandardMaterial({
    color: '#252a30',
    roughness: 0.58,
    metalness: 0.45,
  });
  const wellMat = new THREE.MeshStandardMaterial({
    color: '#121519',
    roughness: 0.94,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  return {
    tireMat,
    rimMat,
    hubMat,
    wellMat,
    dispose: () => {
      tireMat.dispose();
      rimMat.dispose();
      hubMat.dispose();
      wellMat.dispose();
    },
  };
}
