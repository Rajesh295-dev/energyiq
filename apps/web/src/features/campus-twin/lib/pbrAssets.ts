import * as THREE from 'three';
import { loadCompressedGlb } from './assetLoader';

/**
 * Cached loader for locally bundled, license-verified CC0 1.0 Poly Haven PBR texture sets
 * (WebP-compressed albedo, OpenGL tangent-space normal, and glTF packed ARM: R=AO, G=Roughness,
 * B=Metalness) plus original EnergyIQ supersampled botanical foliage alpha-cutout WebP atlases.
 *
 * Zero external runtime CDNs; zero extra npm decoders. All maps reuse a module-level cache.
 * For KTX2/BasisU readiness: once `toktx` is installed locally, drop `.ktx2` equivalents alongside
 * these `.webp` maps and switch loader URLs to the existing bundled `/decoders/basis/` transcoder.
 */

export type Cc0PbrId =
  | 'red_brick'
  | 'sandstone_blocks_05'
  | 'roof_slates_03'
  | 'asphalt_02'
  | 'concrete_floor_02'
  | 'leafy_grass'
  | 'campus_lawn'
  | 'bark_brown_02'
  | 'forest_floor'
  | 'snow_02';

export interface Cc0PbrBundle {
  id: Cc0PbrId;
  map: THREE.Texture;
  normalMap: THREE.Texture;
  armMap: THREE.Texture;
}

export type FoliageAtlasId = 'oak' | 'maple' | 'broadleaf' | 'blossom' | 'conifer';

export interface FoliageAtlasBundle {
  id: FoliageAtlasId;
  map: THREE.Texture;
  normalMap: THREE.Texture;
}

/**
 * Controlled vertical-slice spatial zone for Phase B architectural & vegetation modernization:
 * covers Founders Administration Hall (`bld-admin`), `approach_south` & T-junction,
 * Gautam University Entrance Gate, and the Central Academic Quadrangle.
 */
export const ARCH_VIZ_SLICE_BOUNDS = {
  minX: -28,
  maxX: 28,
  minZ: -14,
  maxZ: 58,
} as const;

export const DEMO_AREA_BOUNDS = {
  minX: -29,
  maxX: 29,
  minZ: 2,
  maxZ: 58,
} as const;

export function isInDemoArchVizZone(x: number, z: number): boolean {
  return (
    x >= DEMO_AREA_BOUNDS.minX &&
    x <= DEMO_AREA_BOUNDS.maxX &&
    z >= DEMO_AREA_BOUNDS.minZ &&
    z <= DEMO_AREA_BOUNDS.maxZ
  );
}

export function isInArchVizVerticalSlice(x: number, z: number): boolean {
  return (
    x >= ARCH_VIZ_SLICE_BOUNDS.minX &&
    x <= ARCH_VIZ_SLICE_BOUNDS.maxX &&
    z >= ARCH_VIZ_SLICE_BOUNDS.minZ &&
    z <= ARCH_VIZ_SLICE_BOUNDS.maxZ
  );
}

const pbrPromiseCache = new Map<string, Promise<Cc0PbrBundle>>();
const foliagePromiseCache = new Map<FoliageAtlasId, Promise<FoliageAtlasBundle>>();
let sharedLoader: THREE.TextureLoader | null = null;

function getLoader(): THREE.TextureLoader {
  if (!sharedLoader) {
    sharedLoader = new THREE.TextureLoader();
  }
  return sharedLoader;
}

function loadTextureAsync(
  url: string,
  opts: {
    colorSpace: THREE.ColorSpace;
    repeatX: number;
    repeatY: number;
    anisotropy: number;
    clamp?: boolean;
  },
): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    getLoader().load(
      url,
      (tex) => {
        tex.colorSpace = opts.colorSpace;
        tex.wrapS = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
        tex.wrapT = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
        tex.repeat.set(opts.repeatX, opts.repeatY);
        tex.anisotropy = opts.anisotropy;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      reject,
    );
  });
}

export function loadCc0PbrBundle(
  id: Cc0PbrId,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 8,
): Promise<Cc0PbrBundle> {
  const key = `${id}:${repeatX}x${repeatY}`;
  const cached = pbrPromiseCache.get(key);
  if (cached) return cached;

  const base = `/assets/textures/${id}`;
  const promise = Promise.all([
    loadTextureAsync(`${base}/albedo.webp`, {
      colorSpace: THREE.SRGBColorSpace,
      repeatX,
      repeatY,
      anisotropy,
    }),
    loadTextureAsync(`${base}/normal.webp`, {
      colorSpace: THREE.NoColorSpace,
      repeatX,
      repeatY,
      anisotropy,
    }),
    loadTextureAsync(`${base}/arm.webp`, {
      colorSpace: THREE.NoColorSpace,
      repeatX,
      repeatY,
      anisotropy,
    }),
  ])
    .then(([map, normalMap, armMap]) => ({ id, map, normalMap, armMap }))
    .catch((err) => {
      pbrPromiseCache.delete(key);
      throw err;
    });

  pbrPromiseCache.set(key, promise);
  return promise;
}

export function loadFoliageAtlasBundle(
  id: FoliageAtlasId,
  anisotropy = 4,
): Promise<FoliageAtlasBundle> {
  const cached = foliagePromiseCache.get(id);
  if (cached) return cached;

  const base = '/assets/textures/foliage';
  const promise = Promise.all([
    loadTextureAsync(`${base}/foliage_${id}.webp`, {
      colorSpace: THREE.SRGBColorSpace,
      repeatX: 1,
      repeatY: 1,
      anisotropy,
      clamp: true,
    }),
    loadTextureAsync(`${base}/foliage_${id}_n.webp`, {
      colorSpace: THREE.NoColorSpace,
      repeatX: 1,
      repeatY: 1,
      anisotropy,
      clamp: true,
    }),
  ])
    .then(([map, normalMap]) => ({ id, map, normalMap }))
    .catch((err) => {
      foliagePromiseCache.delete(id);
      throw err;
    });

  foliagePromiseCache.set(id, promise);
  return promise;
}

export function loadDemoPbrBundle(
  subpath: string,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 8,
): Promise<Cc0PbrBundle> {
  const key = `demo:${subpath}:${repeatX}x${repeatY}`;
  const cached = pbrPromiseCache.get(key);
  if (cached) return cached;

  const base = `/assets/demo_archviz/${subpath}`;
  const promise = Promise.all([
    loadTextureAsync(`${base}/albedo.webp`, {
      colorSpace: THREE.SRGBColorSpace,
      repeatX,
      repeatY,
      anisotropy,
    }),
    loadTextureAsync(`${base}/normal.webp`, {
      colorSpace: THREE.NoColorSpace,
      repeatX,
      repeatY,
      anisotropy,
    }),
    loadTextureAsync(`${base}/arm.webp`, {
      colorSpace: THREE.NoColorSpace,
      repeatX,
      repeatY,
      anisotropy,
    }),
  ])
    .then(([map, normalMap, armMap]) => ({ id: 'red_brick' as Cc0PbrId, map, normalMap, armMap }))
    .catch((err) => {
      pbrPromiseCache.delete(key);
      throw err;
    });

  pbrPromiseCache.set(key, promise);
  return promise;
}

export function loadDemoFoliageBundle(
  id: FoliageAtlasId,
  anisotropy = 4,
): Promise<FoliageAtlasBundle> {
  const cacheKey = (`demo:${id}`) as FoliageAtlasId;
  const cached = foliagePromiseCache.get(cacheKey);
  if (cached) return cached;

  const base = '/assets/demo_archviz/foliage';
  const promise = Promise.all([
    loadTextureAsync(`${base}/foliage_${id}.webp`, {
      colorSpace: THREE.SRGBColorSpace,
      repeatX: 1,
      repeatY: 1,
      anisotropy,
      clamp: true,
    }),
    loadTextureAsync(`${base}/foliage_${id}_n.webp`, {
      colorSpace: THREE.NoColorSpace,
      repeatX: 1,
      repeatY: 1,
      anisotropy,
      clamp: true,
    }),
  ])
    .then(([map, normalMap]) => ({ id, map, normalMap }))
    .catch((err) => {
      foliagePromiseCache.delete(cacheKey);
      throw err;
    });

  foliagePromiseCache.set(cacheKey, promise);
  return promise;
}

export interface NormalizedGlbPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
}

export interface NormalizedGlbVariant {
  name: string;
  parts: NormalizedGlbPart[];
}

const variantPromiseCache = new Map<string, Promise<NormalizedGlbVariant[]>>();

/**
 * Extracts centered, ground-aligned, unit-height normalized part geometries & materials from a
 * multi-variant botanical GLB (`shrub_03_opt.glb`, `grass_medium_02_opt.glb`, `pine_opt.glb`),
 * baking glTF Meshopt quantization node transforms while keeping multi-material sub-meshes aligned.
 */
export function loadNormalizedGlbVariants(
  url: string,
  renderer?: THREE.WebGLRenderer,
): Promise<NormalizedGlbVariant[]> {
  const cached = variantPromiseCache.get(url);
  if (cached) return cached;

  const promise = loadCompressedGlb(url, renderer)
    .then((gltf) => {
      gltf.scene.updateMatrixWorld(true);
      const roots =
        gltf.scene.children.length > 0 ? gltf.scene.children : [gltf.scene];
      const variants: NormalizedGlbVariant[] = [];

      for (const node of roots) {
        const rawParts: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[] }> = [];
        const box = new THREE.Box3();
        node.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh || !mesh.geometry) return;
          const geo = mesh.geometry.clone();
          geo.applyMatrix4(mesh.matrixWorld);
          geo.computeBoundingBox();
          if (geo.boundingBox) {
            box.union(geo.boundingBox);
          }
          rawParts.push({ geometry: geo, material: mesh.material });
        });
        if (rawParts.length === 0) continue;

        const cx = (box.min.x + box.max.x) * 0.5;
        const cz = (box.min.z + box.max.z) * 0.5;
        const minY = box.min.y;
        const h = Math.max(0.001, box.max.y - box.min.y);
        const s = 1.0 / h;

        for (const p of rawParts) {
          p.geometry.translate(-cx, -minY, -cz);
          p.geometry.scale(s, s, s);
          p.geometry.computeBoundingBox();
          p.geometry.computeBoundingSphere();
        }
        variants.push({
          name: node.name || `variant-${variants.length}`,
          parts: rawParts,
        });
      }
      return variants;
    })
    .catch((err) => {
      variantPromiseCache.delete(url);
      throw err;
    });

  variantPromiseCache.set(url, promise);
  return promise;
}
