import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

export interface InstancedPlacement {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  color?: string;
}

interface ExtractedPrimitive {
  geometry: THREE.BufferGeometry;
  ownedGeometry: boolean;
  material: THREE.Material;
  localMatrix: THREE.Matrix4;
  isTintablePaint: boolean;
}

function sliceIndexedGeometryByGroup(
  src: THREE.BufferGeometry,
  start: number,
  count: number,
): THREE.BufferGeometry {
  const sliced = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(src.attributes)) {
    sliced.setAttribute(name, attr);
  }
  if (src.index) {
    const srcArr = src.index.array;
    const subIdx = srcArr.slice(start, start + count);
    sliced.setIndex(new THREE.BufferAttribute(subIdx, 1));
  } else {
    sliced.setDrawRange(start, count);
  }
  sliced.boundingSphere = src.boundingSphere?.clone() ?? null;
  return sliced;
}

/**
 * Renders N placements of any loaded `.glb` scene template using ONE `<instancedMesh>` per
 * source sub-mesh/material group, preserving exact GLB hierarchy transforms and supporting
 * per-instance tinting strictly on `*car_paint*` material slots without tinting glass/chrome/tires.
 */
export function InstancedGlbGroup({
  template,
  placements,
  castShadow = true,
  receiveShadow = true,
  onClick,
}: {
  template: THREE.Group;
  placements: ReadonlyArray<InstancedPlacement>;
  castShadow?: boolean;
  receiveShadow?: boolean;
  onClick?: () => void;
}) {
  const meshRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const hasColors = placements.some((p) => Boolean(p.color));

  const { primitives, clonedMaterials, slicedGeometries } = useMemo(() => {
    template.updateWorldMatrix(true, true);
    const rootInv = new THREE.Matrix4().copy(template.matrixWorld).invert();
    const list: ExtractedPrimitive[] = [];
    const ownedMats: THREE.Material[] = [];
    const ownedGeos: THREE.BufferGeometry[] = [];

    const pushPrimitive = (
      geo: THREE.BufferGeometry,
      ownedGeometry: boolean,
      srcMat: THREE.Material,
      localMatrix: THREE.Matrix4,
    ) => {
      const isPaint = (srcMat.name || '').toLowerCase().includes('car_paint');
      let resolvedMat: THREE.Material = srcMat;
      if (isPaint && hasColors) {
        const cloned = srcMat.clone() as THREE.MeshStandardMaterial;
        cloned.color.set('#ffffff');
        ownedMats.push(cloned);
        resolvedMat = cloned;
      }
      list.push({
        geometry: geo,
        ownedGeometry,
        material: resolvedMat,
        localMatrix,
        isTintablePaint: isPaint,
      });
    };

    template.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      const localMatrix = new THREE.Matrix4().multiplyMatrices(rootInv, mesh.matrixWorld);
      const sourceMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

      if (sourceMats.length <= 1 || mesh.geometry.groups.length === 0) {
        const srcMat = sourceMats[0];
        if (srcMat) {
          pushPrimitive(mesh.geometry, false, srcMat, localMatrix);
        }
      } else {
        mesh.geometry.groups.forEach((grp) => {
          const srcMat = sourceMats[grp.materialIndex ?? 0] ?? sourceMats[0];
          if (!srcMat) return;
          const sliced = sliceIndexedGeometryByGroup(mesh.geometry, grp.start, grp.count);
          ownedGeos.push(sliced);
          pushPrimitive(sliced, true, srcMat, localMatrix);
        });
      }
    });

    return { primitives: list, clonedMaterials: ownedMats, slicedGeometries: ownedGeos };
  }, [template, hasColors]);

  useEffect(() => {
    return () => {
      clonedMaterials.forEach((m) => m.dispose());
      slicedGeometries.forEach((g) => g.dispose());
    };
  }, [clonedMaterials, slicedGeometries]);

  useLayoutEffect(() => {
    if (placements.length === 0) return;
    const dummy = new THREE.Object3D();
    const instanceMatrix = new THREE.Matrix4();
    const finalMatrix = new THREE.Matrix4();
    const tmpColor = new THREE.Color();

    primitives.forEach((prim, pIdx) => {
      const im = meshRefs.current[pIdx];
      if (!im) return;
      im.count = placements.length;
      placements.forEach((pl, i) => {
        dummy.position.set(pl.position[0], pl.position[1], pl.position[2]);
        dummy.rotation.set(
          pl.rotation?.[0] ?? 0,
          pl.rotation?.[1] ?? 0,
          pl.rotation?.[2] ?? 0,
        );
        dummy.scale.set(
          pl.scale?.[0] ?? 1,
          pl.scale?.[1] ?? 1,
          pl.scale?.[2] ?? 1,
        );
        dummy.updateMatrix();
        instanceMatrix.copy(dummy.matrix);
        finalMatrix.multiplyMatrices(instanceMatrix, prim.localMatrix);
        im.setMatrixAt(i, finalMatrix);

        if (prim.isTintablePaint && hasColors) {
          tmpColor.set(pl.color ?? '#cfd8df');
          im.setColorAt(i, tmpColor);
        }
      });
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) {
        im.instanceColor.needsUpdate = true;
      }
    });
  }, [primitives, placements, hasColors]);

  if (placements.length === 0) return null;

  return (
    <group
      onClick={
        onClick
          ? (e) => {
              e.stopPropagation();
              onClick();
            }
          : undefined
      }
    >
      {primitives.map((prim, idx) => (
        <instancedMesh
          key={idx}
          ref={(el) => {
            meshRefs.current[idx] = el;
          }}
          args={[prim.geometry, prim.material, placements.length]}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
        />
      ))}
    </group>
  );
}

/**
 * Helper for simple box/cylinder/plane instanced meshes sharing one geometry & material.
 */
export function InstancedPrimitives({
  geometry,
  material,
  placements,
  castShadow = false,
  receiveShadow = false,
  onClick,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  placements: ReadonlyArray<InstancedPlacement>;
  castShadow?: boolean;
  receiveShadow?: boolean;
  onClick?: () => void;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh || placements.length === 0) return;
    const dummy = new THREE.Object3D();
    mesh.count = placements.length;
    placements.forEach((pl, i) => {
      dummy.position.set(pl.position[0], pl.position[1], pl.position[2]);
      dummy.rotation.set(
        pl.rotation?.[0] ?? 0,
        pl.rotation?.[1] ?? 0,
        pl.rotation?.[2] ?? 0,
      );
      dummy.scale.set(
        pl.scale?.[0] ?? 1,
        pl.scale?.[1] ?? 1,
        pl.scale?.[2] ?? 1,
      );
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [placements]);

  if (placements.length === 0) return null;

  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, placements.length]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      onClick={
        onClick
          ? (e) => {
              e.stopPropagation();
              onClick();
            }
          : undefined
      }
    />
  );
}
