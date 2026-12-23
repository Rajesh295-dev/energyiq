import { useEffect, useMemo, useState } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { loadCompressedGlb } from '../../lib/assetLoader';
import {
  createBrickPbrMaps,
  createLimestonePbrMaps,
  createSlateRoofPbrMaps,
  createSolarPanelPbrMaps,
  type PbrTextureSet,
} from '../materials';

export interface ArchitecturalPbrSuite {
  brick: PbrTextureSet;
  limestone: PbrTextureSet;
  slate: PbrTextureSet;
  solar: PbrTextureSet;
}

/**
 * Shared procedural PBR texture suite for all M2 Blender architectural GLB buildings.
 * Reuses just 4 texture sets across the entire campus to keep GPU texture memory & programs low.
 */
export function useArchitecturalPbrSuite(anisotropy = 8): ArchitecturalPbrSuite {
  const suite = useMemo<ArchitecturalPbrSuite>(
    () => ({
      brick: createBrickPbrMaps(anisotropy),
      limestone: createLimestonePbrMaps(anisotropy),
      slate: createSlateRoofPbrMaps(anisotropy),
      solar: createSolarPanelPbrMaps(anisotropy),
    }),
    [anisotropy],
  );

  useEffect(() => {
    return () => {
      suite.brick.dispose();
      suite.limestone.dispose();
      suite.slate.dispose();
      suite.solar.dispose();
    };
  }, [suite]);

  return suite;
}

/**
 * Clones an architectural GLB scene template cleanly, wires triplanar-UV PBR maps onto named
 * masonry/stone/slate/PV slots, and syncs winter snowCap roofs dynamically on state change.
 */
export function usePreparedBuildingGlb(
  template: THREE.Group | null,
  pbr: ArchitecturalPbrSuite,
  snowCap: boolean,
): THREE.Group | null {
  const { invalidate } = useThree();

  const { clonedRoot, ownedMaterials } = useMemo(() => {
    if (!template) {
      return { clonedRoot: null, ownedMaterials: [] as THREE.MeshStandardMaterial[] };
    }
    const clone = template.clone(true);
    const clonedMats = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    const owned: THREE.MeshStandardMaterial[] = [];

    const resolveMat = (mat: THREE.Material): THREE.Material => {
      const existing = clonedMats.get(mat);
      if (existing) return existing;

      const copy = mat.clone() as THREE.MeshStandardMaterial;
      const slot = (copy.name || '').toLowerCase();

      if (slot.includes('m2_brick_dark')) {
        copy.map = pbr.brick.map;
        copy.normalMap = pbr.brick.normalMap;
        copy.roughnessMap = pbr.brick.roughnessMap;
        copy.color.set('#b9978e');
        copy.roughness = 0.88;
      } else if (slot.includes('m2_brick')) {
        copy.map = pbr.brick.map;
        copy.normalMap = pbr.brick.normalMap;
        copy.roughnessMap = pbr.brick.roughnessMap;
        copy.color.set('#f3eae6');
        copy.roughness = 0.86;
      } else if (slot.includes('m2_limestone_dark')) {
        copy.map = pbr.limestone.map;
        copy.normalMap = pbr.limestone.normalMap;
        copy.roughnessMap = pbr.limestone.roughnessMap;
        copy.color.set('#cec4b2');
        copy.roughness = 0.80;
      } else if (slot.includes('m2_limestone')) {
        copy.map = pbr.limestone.map;
        copy.normalMap = pbr.limestone.normalMap;
        copy.roughnessMap = pbr.limestone.roughnessMap;
        copy.color.set('#f6f0e4');
        copy.roughness = 0.74;
      } else if (slot.includes('m2_slate_roof') || slot.includes('m2_terracotta_roof')) {
        copy.map = snowCap ? null : pbr.slate.map;
        copy.normalMap = snowCap ? null : pbr.slate.normalMap;
        copy.roughnessMap = snowCap ? null : pbr.slate.roughnessMap;
        copy.color.set(
          snowCap
            ? '#dce6f0'
            : slot.includes('terracotta')
              ? '#c99c8e'
              : '#b6c1cc',
        );
        copy.roughness = snowCap ? 0.90 : 0.74;
      } else if (slot.includes('m2_dome_slate')) {
        copy.normalMap = pbr.slate.normalMap;
        copy.color.set(snowCap ? '#dfe8f2' : '#586d80');
        copy.roughness = snowCap ? 0.88 : 0.44;
        copy.metalness = snowCap ? 0.08 : 0.36;
      } else if (slot.includes('m2_copper_verdigris')) {
        copy.color.set(snowCap ? '#dce6ef' : '#40606b');
        copy.roughness = snowCap ? 0.88 : 0.46;
        copy.metalness = snowCap ? 0.08 : 0.35;
      } else if (slot.includes('m2_solar_pv')) {
        copy.map = pbr.solar.map;
        copy.normalMap = pbr.solar.normalMap;
        copy.roughnessMap = pbr.solar.roughnessMap;
        copy.color.set(snowCap ? '#d2dee9' : '#ffffff');
        copy.roughness = 0.24;
        copy.metalness = 0.50;
      } else if (slot.includes('m2_sports_wall')) {
        copy.normalMap = pbr.limestone.normalMap;
        copy.roughness = 0.66;
      }

      copy.needsUpdate = true;
      clonedMats.set(mat, copy);
      owned.push(copy);
      return copy;
    };

    clone.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
      m.material = Array.isArray(m.material) ? m.material.map(resolveMat) : resolveMat(m.material);
    });

    return { clonedRoot: clone, ownedMaterials: owned };
  }, [template, pbr, snowCap]);

  useEffect(() => {
    invalidate();
    return () => {
      ownedMaterials.forEach((m) => m.dispose());
    };
  }, [ownedMaterials, invalidate]);

  return clonedRoot;
}

/**
 * Loads, caches, PBR-enhances, and snow-synchronizes a Blender-authored architectural GLB model.
 */
export function useBuildingGlb(
  url: string,
  pbr: ArchitecturalPbrSuite,
  snowCap: boolean,
): THREE.Group | null {
  const { gl, invalidate } = useThree();
  const [template, setTemplate] = useState<THREE.Group | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadCompressedGlb(url, gl)
      .then((gltf) => {
        if (!cancelled) {
          setTemplate(gltf.scene);
          invalidate();
        }
      })
      .catch(() => {
        if (!cancelled) setTemplate(null);
      });
    return () => {
      cancelled = true;
    };
  }, [url, gl, invalidate]);

  return usePreparedBuildingGlb(template, pbr, snowCap);
}
