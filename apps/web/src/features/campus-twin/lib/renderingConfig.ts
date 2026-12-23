export type RenderQualityOverride = 'low' | 'balanced' | 'high';

export interface AdaptiveRenderConfig {
  modeLabel: string;
  dpr: [number, number];
  shadowMapSize: number;
  anisotropy: number;
  msaaSamples: number;
  detailTier: RenderQualityOverride;
}

export interface DayNightVisualMix {
  duskWeight: number;
  bloomEnabled: boolean;
  bloomStrength: number;
  bloomThreshold: number;
  bloomRadius: number;
  toneMappingExposure: number;
}

/**
 * Resolves internal rendering fidelity automatically for the host GPU/viewport while
 * supporting an internal `?quality=low|balanced|high` URL override strictly for reproducible
 * benchmark comparisons without exposing a user-facing quality switch in the UI.
 */
export function resolveAdaptiveRenderConfig(search?: string): AdaptiveRenderConfig {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      modeLabel: 'Unified Adaptive',
      dpr: [1, 1.75],
      shadowMapSize: 2048,
      anisotropy: 8,
      msaaSamples: 4,
      detailTier: 'high',
    };
  }

  const query = search ?? window.location.search;
  const rawQuality = new URLSearchParams(query).get('quality')?.toLowerCase();
  if (rawQuality === 'low') {
    return {
      modeLabel: 'Benchmark: Low (?quality=low)',
      dpr: [1, 1],
      shadowMapSize: 1024,
      anisotropy: 4,
      msaaSamples: 0,
      detailTier: 'low',
    };
  }
  if (rawQuality === 'balanced') {
    return {
      modeLabel: 'Benchmark: Balanced (?quality=balanced)',
      dpr: [1, 1.5],
      shadowMapSize: 2048,
      anisotropy: 8,
      msaaSamples: 2,
      detailTier: 'balanced',
    };
  }
  if (rawQuality === 'high') {
    return {
      modeLabel: 'Benchmark: High (?quality=high)',
      dpr: [1, 2],
      shadowMapSize: 2048,
      anisotropy: 16,
      msaaSamples: 4,
      detailTier: 'high',
    };
  }

  let isSoftwareRenderer = false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '') : '';
      isSoftwareRenderer = /swiftshader|llvmpipe|software/i.test(renderer);
    }
  } catch {
    isSoftwareRenderer = false;
  }

  if (isSoftwareRenderer || window.innerWidth < 768) {
    return {
      modeLabel: 'Unified Compact',
      dpr: [1, 1],
      shadowMapSize: 1024,
      anisotropy: 4,
      msaaSamples: 0,
      detailTier: 'low',
    };
  }

  return {
    modeLabel: 'Unified Adaptive',
    dpr: [1, 2],
    shadowMapSize: 2048,
    anisotropy: 16,
    msaaSamples: 4,
    detailTier: 'high',
  };
}

/**
 * Smoothly interpolates between natural Balanced daytime appearance (`nightFactor = 0`, zero bloom)
 * and HDR High nighttime illumination (`nightFactor = 1`, warm bloom on lights/windows/EVs).
 */
export function resolveDayNightVisualMix(nightFactor: number): DayNightVisualMix {
  const clamped = Math.max(0, Math.min(1, nightFactor));
  const linearBlend = Math.max(0, Math.min(1, (clamped - 0.12) / 0.68));
  // Smoothstep curve for seamless sunrise/sunset progression with zero discontinuity
  const duskWeight = linearBlend * linearBlend * (3 - 2 * linearBlend);

  return {
    duskWeight,
    bloomEnabled: duskWeight > 0.005,
    bloomStrength: 0.36 * duskWeight,
    bloomThreshold: 1.85 - duskWeight * 0.73,
    bloomRadius: 0.22 + duskWeight * 0.12,
    toneMappingExposure: 1.0 + duskWeight * 0.08,
  };
}
