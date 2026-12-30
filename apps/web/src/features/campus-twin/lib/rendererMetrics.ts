import { useSyncExternalStore } from 'react';

export type RendererAvailability =
  | 'IDLE_UNINITIALIZED'
  | 'INITIALIZING'
  | 'ACTIVE'
  | 'DISPOSED'
  | 'LAST_RECORDED'
  | 'UNAVAILABLE';

export interface RendererPerformanceMetrics {
  availability: RendererAvailability;
  unavailableReason: string | null;
  renderMode: string;
  gpuRenderer: string;
  fps: number;
  frameTimeMs: number;
  p95FrameTimeMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  jsHeapUsedMb: number | null;
  jsHeapLimitMb: number | null;
  assetLoadDurationMs: number;
  loadedAssetCount: number;
  loadedAssetBytes: number;
  activeRenderFrames: number;
  lastUpdatedIso: string | null;
}

const DEFAULT_METRICS: RendererPerformanceMetrics = {
  availability: 'IDLE_UNINITIALIZED',
  unavailableReason: null,
  renderMode: 'Unified Adaptive',
  gpuRenderer: 'Idle (Campus View not opened)',
  fps: 0,
  frameTimeMs: 0,
  p95FrameTimeMs: 0,
  drawCalls: 0,
  triangles: 0,
  geometries: 0,
  textures: 0,
  programs: 0,
  jsHeapUsedMb: null,
  jsHeapLimitMb: null,
  assetLoadDurationMs: 0,
  loadedAssetCount: 0,
  loadedAssetBytes: 0,
  activeRenderFrames: 0,
  lastUpdatedIso: null,
};

let currentMetrics: RendererPerformanceMetrics = { ...DEFAULT_METRICS };
const listeners = new Set<() => void>();
const frameWindowMs: number[] = [];

function emit() {
  if (typeof window !== 'undefined') {
    (window as unknown as Record<string, unknown>).__ENERGYIQ_RENDER_METRICS__ = currentMetrics;
  }
  for (const l of listeners) {
    l();
  }
}

export function subscribeRendererMetrics(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getRendererMetricsSnapshot(): RendererPerformanceMetrics {
  return currentMetrics;
}

export function recordRendererFrameSample(sample: {
  renderMode: string;
  gpuRenderer?: string;
  frameDeltaMs: number;
  isIdleDemandGap?: boolean;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
}): void {
  if (!sample.isIdleDemandGap && sample.frameDeltaMs > 0 && sample.frameDeltaMs <= 120) {
    frameWindowMs.push(Math.max(4, sample.frameDeltaMs));
    if (frameWindowMs.length > 60) {
      frameWindowMs.shift();
    }
  }
  const sorted = [...frameWindowMs].sort((a, b) => a - b);
  const avgMs =
    frameWindowMs.length > 0
      ? frameWindowMs.reduce((acc, v) => acc + v, 0) / frameWindowMs.length
      : currentMetrics.frameTimeMs;
  const p95Ms =
    sorted.length > 0
      ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]
      : currentMetrics.p95FrameTimeMs;
  const perfMem = (performance as unknown as {
    memory?: { usedJSHeapSize?: number; jsHeapSizeLimit?: number };
  }).memory;

  currentMetrics = {
    ...currentMetrics,
    availability: 'ACTIVE',
    unavailableReason: null,
    renderMode: sample.renderMode,
    gpuRenderer: sample.gpuRenderer || currentMetrics.gpuRenderer,
    fps: avgMs > 0 ? Math.min(120, Math.round(1000 / avgMs)) : currentMetrics.fps,
    frameTimeMs: Number(avgMs.toFixed(1)),
    p95FrameTimeMs: Number(p95Ms.toFixed(1)),
    drawCalls: sample.drawCalls,
    triangles: sample.triangles,
    geometries: sample.geometries,
    textures: sample.textures,
    programs: sample.programs,
    jsHeapUsedMb: perfMem?.usedJSHeapSize ? Number((perfMem.usedJSHeapSize / (1024 * 1024)).toFixed(1)) : null,
    jsHeapLimitMb: perfMem?.jsHeapSizeLimit ? Number((perfMem.jsHeapSizeLimit / (1024 * 1024)).toFixed(0)) : null,
    activeRenderFrames: currentMetrics.activeRenderFrames + 1,
    lastUpdatedIso: new Date().toISOString(),
  };
  emit();
}

export function recordAssetLoadSample(durationMs: number, byteLength = 0): void {
  currentMetrics = {
    ...currentMetrics,
    assetLoadDurationMs: Number(Math.max(currentMetrics.assetLoadDurationMs, durationMs).toFixed(1)),
    loadedAssetCount: currentMetrics.loadedAssetCount + 1,
    loadedAssetBytes: currentMetrics.loadedAssetBytes + Math.max(0, byteLength),
    lastUpdatedIso: new Date().toISOString(),
  };
  emit();
}

export function markRendererInitializing(): void {
  currentMetrics = {
    ...currentMetrics,
    availability: 'INITIALIZING',
    unavailableReason: null,
    gpuRenderer:
      currentMetrics.gpuRenderer === 'WebGL Unavailable' ||
      currentMetrics.gpuRenderer === 'Idle (Campus View not opened)'
        ? 'Initializing WebGL context…'
        : currentMetrics.gpuRenderer,
    lastUpdatedIso: new Date().toISOString(),
  };
  emit();
}

export function markRendererDisposed(): void {
  if (currentMetrics.availability === 'UNAVAILABLE') {
    return;
  }
  if (currentMetrics.activeRenderFrames > 0) {
    currentMetrics = {
      ...currentMetrics,
      availability: 'DISPOSED',
      unavailableReason: null,
      lastUpdatedIso: new Date().toISOString(),
    };
  } else {
    currentMetrics = {
      ...currentMetrics,
      availability: 'IDLE_UNINITIALIZED',
      unavailableReason: null,
      gpuRenderer: 'Idle (Campus View not opened)',
    };
  }
  emit();
}

export function markRendererUnavailable(reason: string): void {
  currentMetrics = {
    ...currentMetrics,
    availability: 'UNAVAILABLE',
    unavailableReason: reason,
    gpuRenderer: 'WebGL Unavailable',
    lastUpdatedIso: new Date().toISOString(),
  };
  emit();
}

export function resetRendererMetrics(): void {
  frameWindowMs.length = 0;
  currentMetrics = { ...DEFAULT_METRICS };
  emit();
}

export function useRendererMetrics(): RendererPerformanceMetrics {
  return useSyncExternalStore(subscribeRendererMetrics, getRendererMetricsSnapshot, getRendererMetricsSnapshot);
}
