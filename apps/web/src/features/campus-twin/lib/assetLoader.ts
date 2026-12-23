import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { recordAssetLoadSample } from './rendererMetrics';

let sharedGltfLoader: GLTFLoader | null = null;
let sharedDracoLoader: DRACOLoader | null = null;
let sharedKtx2Loader: KTX2Loader | null = null;
const modelCache = new Map<string, Promise<GLTF>>();
const resolvedModels = new Map<string, GLTF>();

/**
 * Shared native Three.js asset loader configured with local static Draco/Basis decoders
 * (staged under apps/web/public/decoders/) and Meshopt support. Zero external CDN fetches.
 */
export function getSharedGltfLoader(renderer?: THREE.WebGLRenderer): GLTFLoader {
  if (!sharedGltfLoader) {
    const loader = new GLTFLoader();

    const draco = new DRACOLoader();
    draco.setDecoderPath('/decoders/draco/');
    loader.setDRACOLoader(draco);
    sharedDracoLoader = draco;

    const ktx2 = new KTX2Loader();
    ktx2.setTranscoderPath('/decoders/basis/');
    if (renderer) {
      ktx2.detectSupport(renderer);
    }
    loader.setKTX2Loader(ktx2);
    sharedKtx2Loader = ktx2;

    loader.setMeshoptDecoder(MeshoptDecoder);
    sharedGltfLoader = loader;
  } else if (renderer && sharedKtx2Loader) {
    sharedKtx2Loader.detectSupport(renderer);
  }
  return sharedGltfLoader;
}

export async function loadCompressedGlb(
  url: string,
  renderer?: THREE.WebGLRenderer,
): Promise<GLTF> {
  const existing = modelCache.get(url);
  if (existing) {
    return existing;
  }

  const start = performance.now();
  const loader = getSharedGltfLoader(renderer);

  const promise = new Promise<GLTF>((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        resolvedModels.set(url, gltf);
        recordAssetLoadSample(performance.now() - start, 0);
        resolve(gltf);
      },
      undefined,
      (err) => {
        modelCache.delete(url);
        reject(err);
      },
    );
  });

  modelCache.set(url, promise);
  return promise;
}

export function disposeObject3DSubtree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => disposeMaterial(m));
    } else if (mat) {
      disposeMaterial(mat);
    }
  });
}

function disposeMaterial(material: THREE.Material): void {
  const mat = material as unknown as Record<string, unknown>;
  for (const value of Object.values(mat)) {
    if (value && typeof value === 'object' && 'isTexture' in value) {
      (value as THREE.Texture).dispose();
    }
  }
  material.dispose();
}

export function disposeSharedAssetCache(): void {
  for (const gltf of resolvedModels.values()) {
    disposeObject3DSubtree(gltf.scene);
  }
  resolvedModels.clear();
  modelCache.clear();
  sharedDracoLoader?.dispose();
  sharedDracoLoader = null;
  sharedKtx2Loader?.dispose();
  sharedKtx2Loader = null;
  sharedGltfLoader = null;
}
