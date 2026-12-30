import { useEffect, useMemo, useState } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { loadCompressedGlb } from '../../lib/assetLoader';
import { loadCc0PbrBundle, loadDemoPbrBundle, type Cc0PbrBundle } from '../../lib/pbrAssets';
import { resolveRenderDiagnosticSpec } from '../../lib/renderingConfig';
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
  /** Optional CC0 photoscanned textures loaded asynchronously for the Phase B hero vertical slice. */
  heroBrick?: Cc0PbrBundle | null;
  heroLimestone?: Cc0PbrBundle | null;
  heroSlate?: Cc0PbrBundle | null;
  heroSnow?: Cc0PbrBundle | null;
  /** Upgraded architectural-visualization textures for Demonstration Area (bricks_051 + concrete_046). */
  demoBrick?: Cc0PbrBundle | null;
  demoLimestone?: Cc0PbrBundle | null;
}

/**
 * Shared procedural PBR texture suite for all M2 Blender architectural GLB buildings,
 * plus async CC0 photoscanned PBR overlays strictly applied to the Phase B vertical-slice hero.
 */
export function useArchitecturalPbrSuite(anisotropy = 8): ArchitecturalPbrSuite {
  const diagSpec = useMemo(() => resolveRenderDiagnosticSpec(), []);
  const baseSuite = useMemo(
    () => ({
      brick: createBrickPbrMaps(anisotropy),
      limestone: createLimestonePbrMaps(anisotropy),
      slate: createSlateRoofPbrMaps(anisotropy),
      solar: createSolarPanelPbrMaps(anisotropy),
    }),
    [anisotropy],
  );
  const [cc0, setCc0] = useState<{
    heroBrick: Cc0PbrBundle | null;
    heroLimestone: Cc0PbrBundle | null;
    heroSlate: Cc0PbrBundle | null;
    heroSnow: Cc0PbrBundle | null;
    demoBrick: Cc0PbrBundle | null;
    demoLimestone: Cc0PbrBundle | null;
  }>({
    heroBrick: null,
    heroLimestone: null,
    heroSlate: null,
    heroSnow: null,
    demoBrick: null,
    demoLimestone: null,
  });

  useEffect(() => {
    let cancelled = false;
    const isDemo = diagSpec.demoAreaUpgrades;
    Promise.allSettled([
      loadCc0PbrBundle('red_brick', 1, 1, anisotropy),
      loadCc0PbrBundle('sandstone_blocks_05', 1, 1, anisotropy),
      loadCc0PbrBundle('roof_slates_03', isDemo ? 2 : 1, isDemo ? 2 : 1, anisotropy),
      loadCc0PbrBundle('snow_02', 2, 2, anisotropy),
      isDemo ? loadDemoPbrBundle('bricks_051', 2.4, 2.4, anisotropy) : Promise.resolve(null),
      isDemo ? loadDemoPbrBundle('concrete_046', 1.6, 1.6, anisotropy) : Promise.resolve(null),
    ]).then(([b, l, s, sn, db, dl]) => {
      if (cancelled) return;
      setCc0({
        heroBrick: b.status === 'fulfilled' ? b.value : null,
        heroLimestone: l.status === 'fulfilled' ? l.value : null,
        heroSlate: s.status === 'fulfilled' ? s.value : null,
        heroSnow: sn.status === 'fulfilled' ? sn.value : null,
        demoBrick: db.status === 'fulfilled' ? db.value : null,
        demoLimestone: dl.status === 'fulfilled' ? dl.value : null,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [anisotropy, diagSpec.demoAreaUpgrades]);

  useEffect(() => {
    return () => {
      baseSuite.brick.dispose();
      baseSuite.limestone.dispose();
      baseSuite.slate.dispose();
      baseSuite.solar.dispose();
    };
  }, [baseSuite]);

  return useMemo(() => ({ ...baseSuite, ...cc0 }), [baseSuite, cc0]);
}

/**
 * Clones an architectural GLB scene template cleanly, wires triplanar-UV PBR maps onto named
 * masonry/stone/slate/PV slots, and syncs winter snowCap roofs dynamically on state change.
 */
export function usePreparedBuildingGlb(
  template: THREE.Group | null,
  pbr: ArchitecturalPbrSuite,
  snowCap: boolean,
  useHeroSlice = false,
): THREE.Group | null {
  const { invalidate } = useThree();
  const diagSpec = useMemo(() => resolveRenderDiagnosticSpec(), []);

  const { clonedRoot, ownedMaterials } = useMemo(() => {
    if (!template) {
      return { clonedRoot: null, ownedMaterials: [] as THREE.Material[] };
    }
    const strip = diagSpec.stripShaderTints;
    const isArchDemo = diagSpec.demoAreaUpgrades;
    const clone = template.clone(true);
    const clonedMats = new Map<THREE.Material, THREE.Material>();
    const owned: THREE.Material[] = [];

    const resolveMat = (mat: THREE.Material): THREE.Material => {
      const existing = clonedMats.get(mat);
      if (existing) return existing;

      const slot = (mat.name || '').toLowerCase();

      // Upgrade glazing strictly on Phase B hero / Demo Area building to clearcoat physical HDRI reflections
      if (useHeroSlice && slot.includes('m2_glass_tint')) {
        const glassMat = new THREE.MeshPhysicalMaterial({
          color: isArchDemo ? '#203e58' : '#1b3042',
          roughness: isArchDemo ? 0.06 : 0.08,
          metalness: isArchDemo ? 0.18 : 0.14,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
          reflectivity: 1.0,
          envMapIntensity: isArchDemo ? 1.75 : 1.45,
        });
        clonedMats.set(mat, glassMat);
        owned.push(glassMat);
        return glassMat;
      }

      const copy = mat.clone() as THREE.MeshStandardMaterial;

      if (slot.includes('m2_brick_dark')) {
        const activeBrick = isArchDemo ? pbr.demoBrick ?? pbr.heroBrick : pbr.heroBrick;
        if (useHeroSlice && activeBrick) {
          copy.map = activeBrick.map;
          copy.normalMap = activeBrick.normalMap;
          copy.normalScale.set(isArchDemo ? 0.80 : 0.95, isArchDemo ? 0.80 : 0.95);
          copy.aoMap = strip || isArchDemo ? null : activeBrick.armMap;
          copy.aoMapIntensity = strip || isArchDemo ? 0.0 : 0.62;
          copy.roughnessMap = activeBrick.armMap;
          copy.color.set(strip ? '#ffffff' : isArchDemo ? '#e8cfc7' : '#b48f85');
          copy.roughness = isArchDemo ? 0.90 : 1.0;
          copy.metalness = 0.0;
        } else {
          copy.map = pbr.brick.map;
          copy.normalMap = pbr.brick.normalMap;
          copy.roughnessMap = pbr.brick.roughnessMap;
          copy.color.set(strip ? '#ffffff' : '#b9978e');
          copy.roughness = 0.88;
        }
      } else if (slot.includes('m2_brick')) {
        const activeBrick = isArchDemo ? pbr.demoBrick ?? pbr.heroBrick : pbr.heroBrick;
        if (useHeroSlice && activeBrick) {
          copy.map = activeBrick.map;
          copy.normalMap = activeBrick.normalMap;
          copy.normalScale.set(isArchDemo ? 0.72 : 0.88, isArchDemo ? 0.72 : 0.88);
          copy.aoMap = strip || isArchDemo ? null : activeBrick.armMap;
          copy.aoMapIntensity = strip || isArchDemo ? 0.0 : 0.56;
          copy.roughnessMap = activeBrick.armMap;
          copy.color.set(strip || isArchDemo ? '#ffffff' : '#e8dcd6');
          copy.roughness = isArchDemo ? 0.88 : 1.0;
          copy.metalness = 0.0;
        } else {
          copy.map = pbr.brick.map;
          copy.normalMap = pbr.brick.normalMap;
          copy.roughnessMap = pbr.brick.roughnessMap;
          copy.color.set(strip ? '#ffffff' : '#f3eae6');
          copy.roughness = 0.86;
        }
      } else if (slot.includes('m2_limestone_dark')) {
        const activeStone = isArchDemo ? pbr.demoLimestone ?? pbr.heroLimestone : pbr.heroLimestone;
        if (useHeroSlice && activeStone) {
          copy.map = activeStone.map;
          copy.normalMap = activeStone.normalMap;
          copy.normalScale.set(isArchDemo ? 0.36 : 0.62, isArchDemo ? 0.36 : 0.62);
          copy.aoMap = strip || isArchDemo ? null : activeStone.armMap;
          copy.aoMapIntensity = strip || isArchDemo ? 0.0 : 0.52;
          copy.roughnessMap = activeStone.armMap;
          copy.color.set(strip ? '#ffffff' : isArchDemo ? '#dcd5c8' : '#d8cfc0');
          copy.roughness = isArchDemo ? 0.84 : 1.0;
          copy.metalness = 0.0;
        } else {
          copy.map = pbr.limestone.map;
          copy.normalMap = pbr.limestone.normalMap;
          copy.roughnessMap = pbr.limestone.roughnessMap;
          copy.color.set(strip ? '#ffffff' : '#c6bcab');
          copy.roughness = 0.82;
        }
      } else if (slot.includes('m2_limestone')) {
        const activeStone = isArchDemo ? pbr.demoLimestone ?? pbr.heroLimestone : pbr.heroLimestone;
        if (useHeroSlice && activeStone) {
          copy.map = activeStone.map;
          copy.normalMap = activeStone.normalMap;
          copy.normalScale.set(isArchDemo ? 0.34 : 0.55, isArchDemo ? 0.34 : 0.55);
          copy.aoMap = strip || isArchDemo ? null : activeStone.armMap;
          copy.aoMapIntensity = strip || isArchDemo ? 0.0 : 0.45;
          copy.roughnessMap = activeStone.armMap;
          copy.color.set(strip ? '#ffffff' : isArchDemo ? '#ebe6db' : '#f0e9dc');
          copy.roughness = isArchDemo ? 0.82 : 1.0;
          copy.metalness = 0.0;
        } else {
          copy.map = pbr.limestone.map;
          copy.normalMap = pbr.limestone.normalMap;
          copy.roughnessMap = pbr.limestone.roughnessMap;
          copy.color.set(strip ? '#ffffff' : '#e8e1d4');
          copy.roughness = 0.80;
        }
      } else if (slot.includes('m2_slate_roof') || slot.includes('m2_terracotta_roof')) {
        if (snowCap && useHeroSlice && pbr.heroSnow) {
          copy.map = pbr.heroSnow.map;
          copy.normalMap = pbr.heroSnow.normalMap;
          copy.normalScale.set(1.1, 1.1);
          copy.aoMap = null;
          copy.roughnessMap = pbr.heroSnow.armMap;
          copy.color.set('#ebf2f8');
          copy.roughness = 0.96;
        } else if (useHeroSlice && !snowCap && pbr.heroSlate && slot.includes('m2_slate_roof')) {
          copy.map = pbr.heroSlate.map;
          copy.normalMap = pbr.heroSlate.normalMap;
          copy.normalScale.set(1.1, 1.1);
          copy.aoMap = strip || isArchDemo ? null : pbr.heroSlate.armMap;
          copy.aoMapIntensity = strip || isArchDemo ? 0.0 : 0.7;
          copy.roughnessMap = pbr.heroSlate.armMap;
          copy.color.set(strip ? '#ffffff' : isArchDemo ? '#9aa8b6' : '#b8c3ce');
          copy.roughness = isArchDemo ? 0.84 : 1.0;
          copy.metalness = 0.06;
        } else {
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
        }
      } else if (slot.includes('m2_dome_slate')) {
        copy.normalMap = pbr.slate.normalMap;
        copy.color.set(snowCap ? '#dfe8f2' : '#586d80');
        copy.roughness = snowCap ? 0.88 : 0.44;
        copy.metalness = snowCap ? 0.08 : 0.36;
      } else if (slot.includes('m2_copper_verdigris')) {
        copy.color.set(snowCap ? '#dce6ef' : '#3a6268');
        copy.roughness = snowCap ? 0.88 : useHeroSlice ? 0.38 : 0.46;
        copy.metalness = snowCap ? 0.08 : useHeroSlice ? 0.56 : 0.35;
      } else if (slot.includes('m2_solar_pv')) {
        copy.map = pbr.solar.map;
        copy.normalMap = pbr.solar.normalMap;
        copy.roughnessMap = pbr.solar.roughnessMap;
        copy.color.set(snowCap ? '#d2dee9' : '#ffffff');
        copy.roughness = useHeroSlice ? 0.16 : 0.24;
        copy.metalness = useHeroSlice ? 0.62 : 0.50;
      } else if (slot.includes('m2_sports_wall')) {
        copy.normalMap = pbr.limestone.normalMap;
        copy.roughness = 0.66;
      } else if (useHeroSlice && slot.includes('m2_gold_brass')) {
        copy.roughness = 0.22;
        copy.metalness = 0.92;
      } else if (useHeroSlice && slot.includes('m2_dark_metal')) {
        copy.roughness = 0.34;
        copy.metalness = 0.78;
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
  }, [template, pbr, snowCap, useHeroSlice, diagSpec.stripShaderTints, diagSpec.demoAreaUpgrades]);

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
  useHeroSlice = false,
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

  return usePreparedBuildingGlb(template, pbr, snowCap, useHeroSlice);
}
