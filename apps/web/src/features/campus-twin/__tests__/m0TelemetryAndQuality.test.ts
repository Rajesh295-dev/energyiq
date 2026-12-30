import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  resolveAdaptiveRenderConfig,
  resolveDayNightVisualMix,
  resolveSunnyCalibrationPreset,
} from '../lib/renderingConfig';
import {
  getRendererMetricsSnapshot,
  markRendererDisposed,
  markRendererInitializing,
  markRendererUnavailable,
  recordAssetLoadSample,
  recordRendererFrameSample,
  resetRendererMetrics,
} from '../lib/rendererMetrics';
import { disposeObject3DSubtree } from '../lib/assetLoader';

describe('Unified adaptive rendering and renderer telemetry', () => {
  afterEach(() => {
    resetRendererMetrics();
  });

  it('resolves unified adaptive render configuration and smooth day/night bloom curve', () => {
    const cfg = resolveAdaptiveRenderConfig();
    expect(cfg.shadowMapSize).toBeGreaterThanOrEqual(1024);
    expect(cfg.dpr[0]).toBe(1);

    expect(resolveAdaptiveRenderConfig('?quality=low').detailTier).toBe('low');
    expect(resolveAdaptiveRenderConfig('?quality=balanced').detailTier).toBe('balanced');
    expect(resolveAdaptiveRenderConfig('?quality=high').detailTier).toBe('high');

    const dayMix = resolveDayNightVisualMix(0.0);
    expect(dayMix.bloomEnabled).toBe(false);
    expect(dayMix.bloomStrength).toBe(0);
    expect(dayMix.toneMappingExposure).toBeCloseTo(0.95, 4);

    const sunsetMix = resolveDayNightVisualMix(0.46);
    expect(sunsetMix.bloomEnabled).toBe(true);
    expect(sunsetMix.bloomStrength).toBeGreaterThan(0);
    expect(sunsetMix.bloomStrength).toBeLessThan(0.42);
    expect(sunsetMix.toneMappingExposure).toBeGreaterThan(0.95);
    expect(sunsetMix.toneMappingExposure).toBeLessThan(1.12);

    const nightMix = resolveDayNightVisualMix(1.0);
    expect(nightMix.bloomEnabled).toBe(true);
    expect(nightMix.bloomStrength).toBeCloseTo(0.42, 4);
    expect(nightMix.bloomThreshold).toBeCloseTo(0.98, 4);
    expect(nightMix.toneMappingExposure).toBeCloseTo(1.12, 4);

    const subtle = resolveSunnyCalibrationPreset('?warmth=subtle');
    const balanced = resolveSunnyCalibrationPreset('');
    const rich = resolveSunnyCalibrationPreset('?warmth=rich');
    expect(subtle.id).toBe('subtle');
    expect(balanced.id).toBe('balanced');
    expect(rich.id).toBe('rich');
    expect(rich.sunIntensity).toBeGreaterThan(subtle.sunIntensity);
    expect(subtle.hdriClearDayIntensity).toBeGreaterThan(rich.hdriClearDayIntensity);
  });

  it('aggregates frame timing percentiles, draw calls, and asset loading telemetry', () => {
    recordRendererFrameSample({
      renderMode: 'Unified Adaptive',
      gpuRenderer: 'Test GPU',
      frameDeltaMs: 16.0,
      drawCalls: 142,
      triangles: 48500,
      geometries: 64,
      textures: 14,
      programs: 9,
    });
    recordRendererFrameSample({
      renderMode: 'Unified Adaptive',
      frameDeltaMs: 20.0,
      drawCalls: 145,
      triangles: 49200,
      geometries: 64,
      textures: 14,
      programs: 9,
    });
    recordAssetLoadSample(42.5, 512000);
    recordAssetLoadSample(12.0, 256000);

    const snap = getRendererMetricsSnapshot();
    expect(snap.renderMode).toBe('Unified Adaptive');
    expect(snap.fps).toBeGreaterThan(40);
    expect(snap.frameTimeMs).toBe(18);
    expect(snap.p95FrameTimeMs).toBe(20);
    expect(snap.drawCalls).toBe(145);
    expect(snap.triangles).toBe(49200);
    expect(snap.geometries).toBe(64);
    expect(snap.textures).toBe(14);
    expect(snap.assetLoadDurationMs).toBe(42.5);
    expect(snap.loadedAssetCount).toBe(2);
    expect(snap.loadedAssetBytes).toBe(768000);
    expect(snap.gpuRenderer).toBe('Test GPU');
  });

  it('disposes geometries, materials, and textures cleanly across subtree teardown', () => {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    const mat = new THREE.MeshStandardMaterial({ map: tex });
    const mesh = new THREE.Mesh(geo, mat);

    const geoDispose = vi.spyOn(geo, 'dispose');
    const texDispose = vi.spyOn(tex, 'dispose');
    const matDispose = vi.spyOn(mat, 'dispose');

    disposeObject3DSubtree(mesh);

    expect(geoDispose).toHaveBeenCalledTimes(1);
    expect(texDispose).toHaveBeenCalledTimes(1);
    expect(matDispose).toHaveBeenCalledTimes(1);
  });

  it('tracks initializing, active, and clean unmount disposal without falsely marking WebGL unavailable', () => {
    expect(getRendererMetricsSnapshot().availability).toBe('IDLE_UNINITIALIZED');

    markRendererInitializing();
    expect(getRendererMetricsSnapshot().availability).toBe('INITIALIZING');

    recordRendererFrameSample({
      renderMode: 'Unified Adaptive',
      gpuRenderer: 'Apple M4 Pro',
      frameDeltaMs: 16.5,
      drawCalls: 120,
      triangles: 40000,
      geometries: 50,
      textures: 10,
      programs: 8,
    });
    expect(getRendererMetricsSnapshot().availability).toBe('ACTIVE');

    // Navigating away from Campus unmounts CampusCanvas -> DISPOSED (preserves recorded metrics)
    markRendererDisposed();
    const afterDispose = getRendererMetricsSnapshot();
    expect(afterDispose.availability).toBe('DISPOSED');
    expect(afterDispose.activeRenderFrames).toBe(1);
    expect(afterDispose.fps).toBeGreaterThan(0);

    // Genuine WebGL failure is preserved even if unmount cleanup runs afterward
    markRendererUnavailable('WebGL context lost unexpectedly');
    markRendererDisposed();
    expect(getRendererMetricsSnapshot().availability).toBe('UNAVAILABLE');
    expect(getRendererMetricsSnapshot().unavailableReason).toBe('WebGL context lost unexpectedly');
  });
});
