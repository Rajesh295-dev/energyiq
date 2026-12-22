import * as THREE from 'three';

/**
 * Lightweight procedural geometry builders for EnergyIQ's 4-season campus vegetation.
 * - Separates permanent wood skeleton geometry (trunks, primary limbs, secondary branches,
 *   fine twigs) from seasonal foliage tufts so Winter renders genuinely bare branching trees
 *   and Fall exposes real interior branches through thinning foliage.
 * - Zero external .glb models or extra npm packages.
 */

function makeRng(seedStart: number) {
  let s = seedStart;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Merge a list of BufferGeometries (position + normal) into one indexed geometry
 * without relying on three/examples BufferGeometryUtils.
 */
function mergeGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  const nonIndexedParts: THREE.BufferGeometry[] = [];

  for (const p of parts) {
    const g = p.index ? p.toNonIndexed() : p.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    nonIndexedParts.push(g);
    totalVerts += g.attributes.position.count;
    totalIndices += g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIndices);

  let offset = 0;
  for (const g of nonIndexedParts) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    positions.set(pos.array as Float32Array, offset * 3);
    normals.set(norm.array as Float32Array, offset * 3);
    for (let i = 0; i < pos.count; i += 1) {
      indices[offset + i] = offset + i;
    }
    offset += pos.count;
    g.dispose();
  }

  for (const p of parts) {
    p.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

/**
 * Build a tapered cylindrical branch segment running strictly from `start` to `end`.
 */
function makeLimbSegment(
  start: THREE.Vector3,
  end: THREE.Vector3,
  rBottom: number,
  rTop: number,
  radialSegments = 5,
): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = Math.max(0.05, dir.length());
  const geo = new THREE.CylinderGeometry(rTop, rBottom, len, radialSegments, 1);
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.clone().normalize(),
  );
  const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
  const mat = new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1));
  geo.applyMatrix4(mat);
  return geo;
}

/**
 * Helper to recursively sprout organic multi-tier branches from a parent tip.
 */
function appendBranchSubtree(
  parts: THREE.BufferGeometry[],
  start: THREE.Vector3,
  direction: THREE.Vector3,
  length: number,
  radius: number,
  depth: number,
  maxDepth: number,
  spread: number,
  rand: () => number,
) {
  const dirNorm = direction.clone().normalize();
  const end = start.clone().addScaledVector(dirNorm, length);
  const radialSegs = depth === 0 ? 7 : depth === 1 ? 5 : 4;
  const rTop = radius * (depth === maxDepth ? 0.42 : 0.68);
  parts.push(makeLimbSegment(start, end, radius, Math.max(0.025, rTop), radialSegs));

  if (depth >= maxDepth) return;

  const children = depth === 0 ? 3 : depth === 1 ? 2 : 2;
  const up = Math.abs(dirNorm.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const sideA = new THREE.Vector3().crossVectors(dirNorm, up).normalize();
  const sideB = new THREE.Vector3().crossVectors(dirNorm, sideA).normalize();

  for (let i = 0; i < children; i += 1) {
    const azim = (i / children) * Math.PI * 2 + (rand() - 0.5) * 0.9 + depth * 1.3;
    const tilt = spread * (0.65 + rand() * 0.55);
    const childDir = dirNorm
      .clone()
      .addScaledVector(sideA, Math.cos(azim) * tilt)
      .addScaledVector(sideB, Math.sin(azim) * tilt)
      .add(new THREE.Vector3(0, 0.22 * (maxDepth - depth), 0))
      .normalize();
    const childStart =
      depth === 0 && i === 0 ? start.clone().lerp(end, 0.72 + rand() * 0.14) : end.clone().lerp(start, rand() * 0.16);
    appendBranchSubtree(
      parts,
      childStart,
      childDir,
      length * (0.68 + rand() * 0.18),
      Math.max(0.04, rTop * 0.88),
      depth + 1,
      maxDepth,
      spread * 1.06,
      rand,
    );
  }
}

/**
 * Broad-crowned university oak skeleton: flared root base, thick dark trunk,
 * wide sweeping boughs, forked limbs, and fine upper twig fans.
 */
export function buildOakSkeletonGeometry(detailed: boolean): THREE.BufferGeometry {
  const rand = makeRng(detailed ? 4103 : 4109);
  const parts: THREE.BufferGeometry[] = [];

  // Flared root buttress anchored securely below y=0
  parts.push(makeLimbSegment(new THREE.Vector3(0, -0.15, 0), new THREE.Vector3(0, 1.0, 0), 0.44, 0.31, 7));
  const trunkTop = new THREE.Vector3(0.06, 2.55, -0.04);
  parts.push(makeLimbSegment(new THREE.Vector3(0, 0.95, 0), trunkTop, 0.32, 0.25, 7));

  const mainLimbs = detailed ? 5 : 4;
  const maxDepth = detailed ? 2 : 1;
  for (let i = 0; i < mainLimbs; i += 1) {
    const azim = (i / mainLimbs) * Math.PI * 2 + (rand() - 0.5) * 0.45;
    const pitch = 0.52 + rand() * 0.28;
    const dir = new THREE.Vector3(
      Math.cos(azim) * Math.sin(pitch + 0.36),
      Math.cos(pitch - 0.12),
      Math.sin(azim) * Math.sin(pitch + 0.36),
    ).normalize();
    const attach = new THREE.Vector3(0, 1.95 + rand() * 0.55, 0);
    appendBranchSubtree(parts, attach, dir, 1.75 + rand() * 0.45, 0.18, 0, maxDepth, 0.62, rand);
  }
  // Central leader crown fork
  appendBranchSubtree(
    parts,
    trunkTop,
    new THREE.Vector3(-0.08, 1, 0.08),
    1.65,
    0.18,
    0,
    maxDepth,
    0.58,
    rand,
  );

  return mergeGeometries(parts);
}

/**
 * Tall maple / arching elm skeleton: taller clean trunk with ascending multi-tier vase/oval boughs.
 */
export function buildMapleElmSkeletonGeometry(variant: 'maple' | 'elm', detailed: boolean): THREE.BufferGeometry {
  const rand = makeRng(variant === 'elm' ? 5209 : 5303);
  const parts: THREE.BufferGeometry[] = [];
  const trunkH = variant === 'elm' ? 3.55 : 2.95;

  parts.push(makeLimbSegment(new THREE.Vector3(0, -0.15, 0), new THREE.Vector3(0, 1.1, 0), 0.39, 0.27, 7));
  const trunkTop = new THREE.Vector3(variant === 'elm' ? 0.04 : -0.05, trunkH, 0.03);
  parts.push(makeLimbSegment(new THREE.Vector3(0, 1.05, 0), trunkTop, 0.27, 0.21, 7));

  const mainLimbs = detailed ? 5 : 4;
  const maxDepth = detailed ? 2 : 1;
  for (let i = 0; i < mainLimbs; i += 1) {
    const azim = (i / mainLimbs) * Math.PI * 2 + (rand() - 0.5) * 0.4;
    const spreadOut = variant === 'elm' ? 0.62 : 0.72;
    const dir = new THREE.Vector3(
      Math.cos(azim) * spreadOut,
      variant === 'elm' ? 0.92 : 0.8 + rand() * 0.16,
      Math.sin(azim) * spreadOut,
    ).normalize();
    const attach = new THREE.Vector3(0, trunkH - 0.45 + rand() * 0.42, 0);
    appendBranchSubtree(
      parts,
      attach,
      dir,
      variant === 'elm' ? 1.95 + rand() * 0.35 : 1.58 + rand() * 0.38,
      0.155,
      0,
      maxDepth,
      variant === 'elm' ? 0.5 : 0.6,
      rand,
    );
  }
  appendBranchSubtree(parts, trunkTop, new THREE.Vector3(0.05, 1, -0.05), 1.85, 0.15, 0, maxDepth, 0.48, rand);
  return mergeGeometries(parts);
}

/**
 * Low-forking ornamental cherry / dogwood skeleton with sculptural spreading branches.
 */
export function buildFloweringSkeletonGeometry(detailed: boolean): THREE.BufferGeometry {
  const rand = makeRng(6421);
  const parts: THREE.BufferGeometry[] = [];
  parts.push(makeLimbSegment(new THREE.Vector3(0, -0.15, 0), new THREE.Vector3(0.05, 1.45, -0.03), 0.31, 0.21, 7));

  const limbs = detailed ? 4 : 3;
  const maxDepth = detailed ? 2 : 1;
  for (let i = 0; i < limbs; i += 1) {
    const azim = (i / limbs) * Math.PI * 2 + 0.35 + (rand() - 0.5) * 0.4;
    const dir = new THREE.Vector3(
      Math.cos(azim) * 0.88,
      0.56 + rand() * 0.2,
      Math.sin(azim) * 0.88,
    ).normalize();
    appendBranchSubtree(
      parts,
      new THREE.Vector3(0.03, 1.2 + rand() * 0.25, -0.02),
      dir,
      1.35 + rand() * 0.32,
      0.13,
      0,
      maxDepth,
      0.72,
      rand,
    );
  }
  return mergeGeometries(parts);
}

/**
 * Tapered pine/spruce trunk with subtle lower bare branch stubs visible beneath the skirt.
 */
export function buildConiferTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(makeLimbSegment(new THREE.Vector3(0, -0.15, 0), new THREE.Vector3(0, 7.6, 0), 0.33, 0.055, 7));
  for (let i = 0; i < 4; i += 1) {
    const azim = (i / 4) * Math.PI * 2 + 0.4;
    const s = new THREE.Vector3(0, 1.15 + (i % 2) * 0.24, 0);
    const e = new THREE.Vector3(Math.cos(azim) * 0.72, s.y - 0.2, Math.sin(azim) * 0.72);
    parts.push(makeLimbSegment(s, e, 0.06, 0.022, 4));
  }
  return mergeGeometries(parts);
}

/**
 * Organic irregular tufted leaf cluster (replaces smooth placeholder spheres/icosahedrons).
 * Combines 3 overlapping displaced sub-lobes with slight vertical flattening for layered foliage.
 */
export function buildLeafClusterGeometry(): THREE.BufferGeometry {
  const rand = makeRng(8291);
  const offsets: Array<[number, number, number, number, number]> = [
    [0, 0.04, 0, 0.82, 0.62],
    [0.44, -0.06, 0.24, 0.56, 0.46],
    [-0.42, -0.08, -0.2, 0.54, 0.44],
    [0.06, 0.28, -0.28, 0.46, 0.38],
  ];

  const lobes: THREE.BufferGeometry[] = offsets.map(([ox, oy, oz, rxz, ry]) => {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const n = 0.82 + 0.3 * (0.5 + 0.5 * Math.sin(vx * 3.7 + vy * 2.9 - vz * 4.1 + rand() * 0.4));
      pos.setXYZ(i, vx * rxz * n + ox, vy * ry * n + oy, vz * rxz * n + oz);
    }
    g.computeVertexNormals();
    return g;
  });

  return mergeGeometries(lobes);
}

/**
 * Feathery scalloped conifer branch whorl (evergreen pine/spruce tier with irregular drooping boughs).
 */
export function buildConiferTierGeometry(): THREE.BufferGeometry {
  const radialSegs = 18;
  const g = new THREE.ConeGeometry(1.0, 1.38, radialSegs, 3, false);
  const pos = g.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.06) {
      const angle = Math.atan2(z, x);
      const bough = 0.72 + 0.34 * Math.pow(Math.abs(Math.sin(angle * 3.5)), 0.85);
      const secondary = 0.92 + 0.14 * Math.cos(angle * 7.0 + y * 2.2);
      const droop = y < -0.1 ? -0.22 * bough : -0.04;
      pos.setXYZ(i, x * bough * secondary, y + droop, z * bough * secondary);
    }
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Organic irregular snow mantle seated only on the upper bough tips of an evergreen whorl
 * (eliminates horizontal striped cone bands in snowy winter).
 */
export function buildConiferSnowCapGeometry(): THREE.BufferGeometry {
  const radialSegs = 18;
  const g = new THREE.ConeGeometry(0.56, 0.62, radialSegs, 2, true);
  const pos = g.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.05) {
      const angle = Math.atan2(z, x);
      const bough = 0.72 + 0.34 * Math.pow(Math.abs(Math.sin(angle * 3.5)), 0.85);
      const secondary = 0.92 + 0.14 * Math.cos(angle * 7.0 + y * 2.2);
      const ragged = y < -0.05 ? -0.1 * Math.abs(Math.sin(angle * 3.5 + 0.5)) : 0;
      pos.setXYZ(i, x * bough * secondary * 1.03, y + ragged, z * bough * secondary * 1.03);
    }
  }
  g.translate(0, 0.37, 0);
  g.computeVertexNormals();
  return g;
}

/**
 * Lightweight organic 4-vertex curved leaf quad for scattered fallen leaves & falling leaves.
 */
export function buildLeafQuadGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    0, 0.015, -0.5,
    0.38, 0.0, 0.0,
    0, 0.03, 0.5,
    -0.38, 0.0, 0.0,
  ]);
  const uvs = new Float32Array([0.5, 0, 1, 0.5, 0.5, 1, 0, 0.5]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(new THREE.BufferAttribute(indices, 1));
  g.computeVertexNormals();
  return g;
}

/**
 * Irregular ground drift patch polygon used beneath autumn trees & along curb edges.
 */
export function buildLeafPatchGeometry(): THREE.BufferGeometry {
  const segs = 12;
  const g = new THREE.CircleGeometry(1, segs);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 1; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const angle = Math.atan2(y, x);
    const stretch = 0.72 + 0.36 * Math.abs(Math.cos(angle * 2.5 + 0.7));
    pos.setXYZ(i, x * stretch, y * stretch * 0.85, 0);
  }
  g.rotateX(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

/**
 * Compact 3-petal radial flower cluster used for spring pathway/entrance borders.
 */
export function buildFlowerClusterGeometry(): THREE.BufferGeometry {
  const blossoms: THREE.BufferGeometry[] = [];
  const pts: Array<[number, number, number, number]> = [
    [0, 0.24, 0, 0.14],
    [0.18, 0.2, 0.14, 0.11],
    [-0.17, 0.18, -0.1, 0.12],
    [0.12, 0.16, -0.18, 0.1],
  ];
  for (const [x, y, z, r] of pts) {
    const b = new THREE.IcosahedronGeometry(r, 0);
    b.scale(1.15, 0.65, 1.15);
    b.translate(x, y, z);
    blossoms.push(b);
  }
  return mergeGeometries(blossoms);
}
