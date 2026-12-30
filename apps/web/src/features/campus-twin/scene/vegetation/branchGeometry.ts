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
 * Merge a list of BufferGeometries (position + normal + optional uv) into one indexed geometry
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
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalIndices);

  let offset = 0;
  for (const g of nonIndexedParts) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    positions.set(pos.array as Float32Array, offset * 3);
    normals.set(norm.array as Float32Array, offset * 3);
    if (g.attributes.uv) {
      uvs.set((g.attributes.uv as THREE.BufferAttribute).array as Float32Array, offset * 2);
    } else {
      for (let i = 0; i < pos.count; i += 1) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        uvs[(offset + i) * 2] = (px + pz) * 0.6;
        uvs[(offset + i) * 2 + 1] = py * 0.5;
      }
    }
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
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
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
  // Terminated slightly inside the upper whorl so bare poles never protrude above the canopy
  parts.push(makeLimbSegment(new THREE.Vector3(0, -0.15, 0), new THREE.Vector3(0, 6.95, 0), 0.31, 0.045, 7));
  for (let i = 0; i < 4; i += 1) {
    const azim = (i / 4) * Math.PI * 2 + 0.4;
    const s = new THREE.Vector3(0, 1.15 + (i % 2) * 0.22, 0);
    const e = new THREE.Vector3(Math.cos(azim) * 0.68, s.y - 0.18, Math.sin(azim) * 0.68);
    parts.push(makeLimbSegment(s, e, 0.055, 0.02, 4));
  }
  return mergeGeometries(parts);
}

/**
 * Botanical alpha-tested leaf-sprig cluster combining criss-crossed curved foliage cards
 * with organic vertex curvature so tree canopies exhibit fine dappled silhouettes from all angles.
 */
export function buildLeafClusterGeometry(): THREE.BufferGeometry {
  const rand = makeRng(8291);
  const cards: THREE.BufferGeometry[] = [];

  const cardSpecs: Array<{
    rotX: number;
    rotY: number;
    rotZ: number;
    offset: [number, number, number];
    w: number;
    h: number;
  }> = [
    { rotX: 0.14, rotY: 0.0, rotZ: 0.06, offset: [0.0, 0.04, 0.0], w: 2.05, h: 1.55 },
    { rotX: -0.18, rotY: Math.PI / 3.0, rotZ: -0.08, offset: [0.22, 0.02, 0.14], w: 1.95, h: 1.48 },
    { rotX: 0.16, rotY: (Math.PI * 2.0) / 3.0, rotZ: 0.1, offset: [-0.20, 0.06, -0.14], w: 1.95, h: 1.48 },
    { rotX: 1.15, rotY: 0.25, rotZ: 0.0, offset: [0.06, 0.24, -0.08], w: 1.90, h: 1.80 },
    { rotX: 0.62, rotY: 2.1, rotZ: 0.18, offset: [-0.28, -0.12, 0.22], w: 1.52, h: 1.24 },
  ];

  for (const spec of cardSpecs) {
    const g = new THREE.PlaneGeometry(spec.w, spec.h, 2, 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const dist = Math.hypot(vx / spec.w, vy / spec.h);
      const archZ = (0.18 - dist * dist * 0.42) + (rand() - 0.5) * 0.05;
      pos.setZ(i, archZ);
    }
    g.rotateX(spec.rotX);
    g.rotateY(spec.rotY);
    g.rotateZ(spec.rotZ);
    g.translate(spec.offset[0], spec.offset[1], spec.offset[2]);
    g.computeVertexNormals();
    cards.push(g);
  }

  return mergeGeometries(cards);
}

/**
 * Compact multi-lobe evergreen shrub geometry (kept solid without alpha cutout for dense ground hedges).
 */
export function buildShrubClusterGeometry(): THREE.BufferGeometry {
  const rand = makeRng(8317);
  const offsets: Array<[number, number, number, number, number]> = [
    [0, 0.04, 0, 0.84, 0.64],
    [0.42, -0.06, 0.22, 0.56, 0.46],
    [-0.4, -0.08, -0.2, 0.54, 0.44],
  ];
  const lobes: THREE.BufferGeometry[] = offsets.map(([ox, oy, oz, rxz, ry]) => {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const n = 0.84 + 0.26 * (0.5 + 0.5 * Math.sin(vx * 3.7 + vy * 2.9 - vz * 4.1 + rand() * 0.35));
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
  const radialSegs = 24;
  const g = new THREE.ConeGeometry(1.02, 1.44, radialSegs, 4, false);
  const pos = g.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.06) {
      const angle = Math.atan2(z, x);
      const bough = 0.68 + 0.38 * Math.pow(Math.abs(Math.sin(angle * 3.5)), 0.8);
      const secondary = 0.90 + 0.16 * Math.cos(angle * 8.0 + y * 2.6);
      const droop = y < -0.08 ? -0.26 * bough : -0.04;
      pos.setXYZ(i, x * bough * secondary, y + droop, z * bough * secondary);
    }
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Selective compact 3-blade crossed grass tuft geometry for close-up planter borders.
 */
export function buildGrassTuftGeometry(): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = [];
  for (let b = 0; b < 3; b += 1) {
    const g = new THREE.ConeGeometry(0.06, 0.42, 3, 1);
    g.translate(0, 0.21, 0);
    g.rotateZ((b - 1) * 0.22);
    g.rotateY((b / 3) * Math.PI * 2);
    blades.push(g);
  }
  return mergeGeometries(blades);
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
 * Compact multi-petal botanical flower cluster (replaces faceted icosahedron dots).
 */
export function buildFlowerClusterGeometry(): THREE.BufferGeometry {
  const parts: Array<{ geo: THREE.BufferGeometry; shade: number }> = [];
  const pts: Array<[number, number, number, number]> = [
    [0, 0.22, 0, 0.22],
    [0.19, 0.17, 0.13, 0.17],
    [-0.18, 0.16, -0.11, 0.18],
    [0.11, 0.14, -0.18, 0.16],
  ];
  for (const [x, y, z, r] of pts) {
    for (let p = 0; p < 3; p += 1) {
      const card = new THREE.PlaneGeometry(r * 1.45, r * 1.1, 1, 1);
      card.rotateX(-0.95);
      card.rotateY((p / 3) * Math.PI * 2 + x * 3.1);
      card.translate(x, y, z);
      parts.push({ geo: card, shade: 0.78 + y * 0.85 });
    }
  }
  return mergeGeometriesWithColors(parts);
}

/**
 * Helper to attach per-vertex AO darkening (`color` attribute) to merged botanical cards
 * so inner/lower crown foliage carries natural deep self-shadowing beneath sunlit outer tips.
 */
function mergeGeometriesWithColors(
  parts: Array<{ geo: THREE.BufferGeometry; shade: number }>,
): THREE.BufferGeometry {
  let totalVerts = 0;
  const nonIndexed: Array<{ g: THREE.BufferGeometry; shade: number }> = [];
  for (const { geo, shade } of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    nonIndexed.push({ g, shade });
    totalVerts += g.attributes.position.count;
    geo.dispose();
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalVerts);
  let offset = 0;
  for (const { g, shade } of nonIndexed) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute | undefined;
    positions.set(pos.array as Float32Array, offset * 3);
    normals.set(norm.array as Float32Array, offset * 3);
    if (uv) uvs.set(uv.array as Float32Array, offset * 2);
    for (let i = 0; i < pos.count; i += 1) {
      const py = pos.getY(i);
      const lift = Math.max(0.38, Math.min(1.08, shade + py * 0.18));
      colors[(offset + i) * 3] = lift;
      colors[(offset + i) * 3 + 1] = lift;
      colors[(offset + i) * 3 + 2] = lift * 0.96;
      indices[offset + i] = offset + i;
    }
    offset += pos.count;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

/**
 * Phase B hero volumetric broadleaf sprig cluster:
 * 12 curved, multi-angle overlapping botanical cards with outward-bent normals and vertex AO
 * darkening toward the crown core (replaces sparse flat 5-plane clusters inside the vertical slice).
 */
export function buildHeroLeafClusterGeometry(): THREE.BufferGeometry {
  const rand = makeRng(9931);
  const parts: Array<{ geo: THREE.BufferGeometry; shade: number }> = [];
  const cardCount = 12;

  for (let i = 0; i < cardCount; i += 1) {
    const phi = Math.acos(1 - (2 * (i + 0.5)) / cardCount);
    const theta = i * 2.399963 + (rand() - 0.5) * 0.35; // golden-angle spiral distribution
    const r = i < 4 ? 0.18 + rand() * 0.16 : 0.44 + rand() * 0.28;
    const w = i < 4 ? 1.75 : 1.98 + (rand() - 0.5) * 0.32;
    const h = w * 0.92;
    const g = new THREE.PlaneGeometry(w, h, 2, 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v += 1) {
      const vx = pos.getX(v);
      const vy = pos.getY(v);
      const d = Math.hypot(vx / w, vy / h);
      pos.setZ(v, 0.24 - d * d * 0.58 + (rand() - 0.5) * 0.04);
    }
    const dir = new THREE.Vector3(
      Math.sin(phi) * Math.cos(theta),
      Math.cos(phi) * 0.72,
      Math.sin(phi) * Math.sin(theta),
    ).normalize();
    g.rotateX((rand() - 0.5) * 0.9 + Math.cos(phi) * 0.65);
    g.rotateY(theta + Math.PI / 2);
    g.rotateZ((rand() - 0.5) * 0.55);
    g.translate(dir.x * r, dir.y * r * 0.78, dir.z * r);
    // Outward spherical-blended normals yield creamy soft canopy lighting like archviz renders
    g.computeVertexNormals();
    const norm = g.attributes.normal as THREE.BufferAttribute;
    const p2 = g.attributes.position as THREE.BufferAttribute;
    const tmp = new THREE.Vector3();
    const nVec = new THREE.Vector3();
    for (let v = 0; v < norm.count; v += 1) {
      tmp.fromBufferAttribute(p2, v).add(new THREE.Vector3(0, 0.2, 0)).normalize();
      nVec.fromBufferAttribute(norm, v).lerp(tmp, 0.68).normalize();
      norm.setXYZ(v, nVec.x, nVec.y, nVec.z);
    }
    const shade = i < 4 ? 0.64 : 0.86 + dir.y * 0.18;
    parts.push({ geo: g, shade });
  }
  return mergeGeometriesWithColors(parts);
}

/**
 * Lightweight 7-card volumetric broadleaf sprig cluster for outer perimeter woodland LOD:
 * keeps the exact same photographic CC0 leaf atlases & spherical normals with ~40% fewer triangles.
 */
export function buildLodLeafClusterGeometry(): THREE.BufferGeometry {
  const rand = makeRng(9949);
  const parts: Array<{ geo: THREE.BufferGeometry; shade: number }> = [];
  const cardCount = 7;

  for (let i = 0; i < cardCount; i += 1) {
    const phi = Math.acos(1 - (2 * (i + 0.5)) / cardCount);
    const theta = i * 2.399963 + (rand() - 0.5) * 0.4;
    const r = i < 2 ? 0.20 : 0.48 + rand() * 0.22;
    const w = i < 2 ? 2.15 : 2.32 + (rand() - 0.5) * 0.28;
    const h = w * 0.94;
    const g = new THREE.PlaneGeometry(w, h, 2, 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v += 1) {
      const d = Math.hypot(pos.getX(v) / w, pos.getY(v) / h);
      pos.setZ(v, 0.22 - d * d * 0.52);
    }
    const dir = new THREE.Vector3(
      Math.sin(phi) * Math.cos(theta),
      Math.cos(phi) * 0.72,
      Math.sin(phi) * Math.sin(theta),
    ).normalize();
    g.rotateX((rand() - 0.5) * 0.8 + Math.cos(phi) * 0.6);
    g.rotateY(theta + Math.PI / 2);
    g.rotateZ((rand() - 0.5) * 0.5);
    g.translate(dir.x * r, dir.y * r * 0.76, dir.z * r);
    g.computeVertexNormals();
    const norm = g.attributes.normal as THREE.BufferAttribute;
    const p2 = g.attributes.position as THREE.BufferAttribute;
    const tmp = new THREE.Vector3();
    const nVec = new THREE.Vector3();
    for (let v = 0; v < norm.count; v += 1) {
      tmp.fromBufferAttribute(p2, v).add(new THREE.Vector3(0, 0.2, 0)).normalize();
      nVec.fromBufferAttribute(norm, v).lerp(tmp, 0.72).normalize();
      norm.setXYZ(v, nVec.x, nVec.y, nVec.z);
    }
    parts.push({ geo: g, shade: i < 2 ? 0.64 : 0.86 + dir.y * 0.18 });
  }
  return mergeGeometriesWithColors(parts);
}

/**
 * Realistic evergreen spruce/pine whorl built from radiating drooping botanical
 * needle-frond alpha-cutout cards (campus-wide replacement for low-poly stacked cones).
 */
export function buildHeroConiferWhorlGeometry(cardCount = 8, droopStrength = 0.38): THREE.BufferGeometry {
  const rand = makeRng(7319 + cardCount * 17);
  const parts: Array<{ geo: THREE.BufferGeometry; shade: number }> = [];

  for (let i = 0; i < cardCount; i += 1) {
    const ang = (i / cardCount) * Math.PI * 2 + (rand() - 0.5) * 0.28;
    const len = 1.32 + (rand() - 0.5) * 0.22;
    const width = 1.04 + (rand() - 0.5) * 0.16;
    const g = new THREE.PlaneGeometry(width, len, 2, 3);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v += 1) {
      const vy = pos.getY(v) + len * 0.5; // 0 at trunk -> len at tip
      const t = vy / len;
      const archY = -t * t * droopStrength;
      const cup = Math.abs(pos.getX(v)) * 0.16;
      pos.setY(v, vy - len * 0.5);
      pos.setZ(v, archY + cup);
    }
    g.translate(0, len * 0.40, 0);
    g.rotateX(-Math.PI * 0.5 + 0.34 + (rand() - 0.5) * 0.18);
    g.rotateY(ang);
    g.translate(0, (i % 2) * 0.18, 0);
    g.computeVertexNormals();
    parts.push({ geo: g, shade: 0.66 + (i % 2) * 0.20 + (rand() - 0.5) * 0.08 });
  }
  return mergeGeometriesWithColors(parts);
}

/**
 * Lightweight organic snow-dusted evergreen frond overlay (follows real radiating bough cards
 * rather than smooth cone bands in snowy Winter).
 */
export function buildHeroConiferSnowWhorlGeometry(cardCount = 6): THREE.BufferGeometry {
  const rand = makeRng(7823 + cardCount);
  const parts: Array<{ geo: THREE.BufferGeometry; shade: number }> = [];
  for (let i = 0; i < cardCount; i += 1) {
    const ang = (i / cardCount) * Math.PI * 2 + (rand() - 0.5) * 0.28;
    const len = 1.02 + (rand() - 0.5) * 0.18;
    const width = 0.72 + (rand() - 0.5) * 0.12;
    const g = new THREE.PlaneGeometry(width, len, 1, 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v += 1) {
      const t = (pos.getY(v) + len * 0.5) / len;
      pos.setZ(v, -t * t * 0.28 + Math.abs(pos.getX(v)) * 0.12);
    }
    g.translate(0, len * 0.44, 0);
    g.rotateX(-Math.PI * 0.5 + 0.26);
    g.rotateY(ang);
    g.translate(0, 0.16 + (i % 2) * 0.14, 0);
    g.computeVertexNormals();
    parts.push({ geo: g, shade: 0.94 + (i % 2) * 0.06 });
  }
  return mergeGeometriesWithColors(parts);
}

/**
 * Multi-card alpha-cutout botanical shrub geometry for Phase B vertical-slice foundation beds.
 */
export function buildHeroShrubGeometry(): THREE.BufferGeometry {
  const rand = makeRng(6127);
  const parts: Array<{ geo: THREE.BufferGeometry; shade: number }> = [];
  for (let i = 0; i < 8; i += 1) {
    const ang = (i / 8) * Math.PI * 2 + (rand() - 0.5) * 0.3;
    const w = 1.05 + (rand() - 0.5) * 0.18;
    const g = new THREE.PlaneGeometry(w, w * 0.85, 2, 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v += 1) {
      const d = Math.hypot(pos.getX(v) / w, pos.getY(v) / w);
      pos.setZ(v, 0.12 - d * d * 0.28);
    }
    g.rotateX(0.32 + (i % 2) * 0.22);
    g.rotateY(ang);
    g.translate(Math.sin(ang) * 0.14, 0.04, Math.cos(ang) * 0.14);
    g.computeVertexNormals();
    parts.push({ geo: g, shade: 0.78 + (i % 2) * 0.14 });
  }
  return mergeGeometriesWithColors(parts);
}

/**
 * Organic 5-blade curved arching grass clump with root-to-tip vertex AO gradient
 * (dark earthy root bases grounding each tuft into the lawn, sunlit tapered tips).
 */
export function buildCurvedGrassClumpGeometry(): THREE.BufferGeometry {
  const parts: Array<{ geo: THREE.BufferGeometry; shade: number }> = [];
  for (let b = 0; b < 5; b += 1) {
    const ang = (b / 5) * Math.PI * 2 + (b % 2) * 0.28;
    const h = 0.30 + (b % 3) * 0.08;
    const w = 0.042;
    const positions = new Float32Array([
      -w, 0.0, 0.0,
      w, 0.0, 0.0,
      -w * 0.65, h * 0.55, 0.05,
      w * 0.65, h * 0.55, 0.05,
      0.0, h, 0.13,
    ]);
    const uvs = new Float32Array([0, 0, 1, 0, 0.15, 0.55, 0.85, 0.55, 0.5, 1]);
    const indices = new Uint16Array([0, 1, 2, 1, 3, 2, 2, 3, 4]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setIndex(new THREE.BufferAttribute(indices, 1));
    g.rotateY(ang);
    g.translate(Math.cos(ang) * 0.08, 0, Math.sin(ang) * 0.08);
    g.computeVertexNormals();
    parts.push({ geo: g, shade: 0.72 + (b % 2) * 0.18 });
  }
  // Attach explicit root-to-tip AO gradient so base reads softly grounded without dark ink spikes
  const merged = mergeGeometriesWithColors(parts);
  const pos = merged.attributes.position as THREE.BufferAttribute;
  const col = merged.attributes.color as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const t = Math.max(0, Math.min(1, pos.getY(i) / 0.42));
    const v = 0.52 + t * 0.48;
    col.setXYZ(i, v, v, v * 0.94);
  }
  col.needsUpdate = true;
  return merged;
}

/**
 * Architectural-visualization broadleaf foliage cluster (24 curved rosette bouquet cards):
 * builds lush overlapping botanical massing with outward crown-blended normals and gentle
 * interior-to-exterior illumination falloff so canopies read sunlit & volumetric without sparse gaps.
 */
export function buildArchVizLeafClusterGeometry(): THREE.BufferGeometry {
  const rand = makeRng(10477);
  const parts: Array<{ geo: THREE.BufferGeometry; shade: number }> = [];
  const cardCount = 24;

  for (let i = 0; i < cardCount; i += 1) {
    const phi = Math.acos(1 - (2 * (i + 0.5)) / cardCount);
    const theta = i * 2.399963 + (rand() - 0.5) * 0.28;
    const isInner = i < 7;
    const r = isInner ? 0.24 + rand() * 0.20 : 0.54 + rand() * 0.34;
    const w = isInner ? 1.72 : 1.92 + (rand() - 0.5) * 0.28;
    const h = w * 0.94;
    const g = new THREE.PlaneGeometry(w, h, 2, 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v += 1) {
      const vx = pos.getX(v);
      const vy = pos.getY(v);
      const d = Math.hypot(vx / w, vy / h);
      pos.setZ(v, 0.24 - d * d * 0.54 + (rand() - 0.5) * 0.03);
    }
    const dir = new THREE.Vector3(
      Math.sin(phi) * Math.cos(theta),
      Math.cos(phi) * 0.78,
      Math.sin(phi) * Math.sin(theta),
    ).normalize();
    g.rotateX((rand() - 0.5) * 0.72 + Math.cos(phi) * 0.62);
    g.rotateY(theta + Math.PI / 2);
    g.rotateZ((rand() - 0.5) * 0.48);
    g.translate(dir.x * r, dir.y * r * 0.82, dir.z * r);
    g.computeVertexNormals();
    const norm = g.attributes.normal as THREE.BufferAttribute;
    const p2 = g.attributes.position as THREE.BufferAttribute;
    const tmp = new THREE.Vector3();
    const nVec = new THREE.Vector3();
    for (let v = 0; v < norm.count; v += 1) {
      tmp.fromBufferAttribute(p2, v).add(new THREE.Vector3(0, 0.25, 0)).normalize();
      nVec.fromBufferAttribute(norm, v).lerp(tmp, 0.58).normalize();
      norm.setXYZ(v, nVec.x, nVec.y, nVec.z);
    }
    const shade = isInner ? 0.62 : 0.85 + Math.max(-0.06, dir.y * 0.15);
    parts.push({ geo: g, shade });
  }
  return mergeGeometriesWithColors(parts);
}
