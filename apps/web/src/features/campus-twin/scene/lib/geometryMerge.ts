import * as THREE from 'three';

/**
 * Merges multiple static BufferGeometries (matching attributes: position, normal, optional uv)
 * into a single non-indexed geometry to eliminate redundant WebGL draw calls without adding
 * extra runtime bundle helpers.
 */
export function mergeStaticGeometries(parts: ReadonlyArray<THREE.BufferGeometry>): THREE.BufferGeometry {
  if (parts.length === 0) {
    return new THREE.BufferGeometry();
  }

  const expanded: THREE.BufferGeometry[] = [];
  let totalVerts = 0;
  let allHaveUv = true;

  for (const part of parts) {
    const g = part.index ? part.toNonIndexed() : part.clone();
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    if (!g.attributes.uv) {
      allHaveUv = false;
    }
    totalVerts += g.attributes.position.count;
    expanded.push(g);
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = allHaveUv ? new Float32Array(totalVerts * 2) : null;

  let vOffset = 0;
  for (const g of expanded) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    positions.set(pos.array as Float32Array, vOffset * 3);
    normals.set(norm.array as Float32Array, vOffset * 3);
    if (uvs && g.attributes.uv) {
      const uv = g.attributes.uv as THREE.BufferAttribute;
      uvs.set(uv.array as Float32Array, vOffset * 2);
    }
    vOffset += pos.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (uvs) {
    merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  merged.computeBoundingSphere();
  return merged;
}
