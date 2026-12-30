export type RenderQualityOverride = 'low' | 'balanced' | 'high';
export type SunnyWarmthPreset = 'subtle' | 'balanced' | 'rich';
export type SunnyLightingPreset = SunnyWarmthPreset;

export interface SunnyLightingCalibration {
  id: SunnyWarmthPreset;
  label: string;
  sunIntensity: number;
  /** Zenith/midday (elev >= 55°) direct sunlight color. */
  noonSunColor: string;
  /** Low-elevation morning/afternoon (~16°–28°) warm sunlight color. */
  lowSunColor: string;
  /** Legacy alias kept pointing to midday sunlight color. */
  sunColor: string;
  hdriClearDayIntensity: number;
  hemiIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  ambientIntensity: number;
  ambientColor: string;
  dayExposure: number;
}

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

const SUNNY_WARMTH_CALIBRATIONS: Record<SunnyWarmthPreset, SunnyLightingCalibration> = {
  subtle: {
    id: 'subtle',
    label: 'Subtle Warmth',
    sunIntensity: 5.35,
    noonSunColor: '#ffe7b3',
    lowSunColor: '#ffc26e',
    sunColor: '#ffe7b3',
    hdriClearDayIntensity: 0.38,
    hemiIntensity: 0.36,
    hemiSkyColor: '#5596e8',
    hemiGroundColor: '#3f4f2f',
    ambientIntensity: 0.10,
    ambientColor: '#98c2f2',
    dayExposure: 0.96,
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced Warmth',
    sunIntensity: 5.65,
    noonSunColor: '#ffd685',
    lowSunColor: '#ffb150',
    sunColor: '#ffd685',
    hdriClearDayIntensity: 0.34,
    hemiIntensity: 0.32,
    hemiSkyColor: '#4b8ee4',
    hemiGroundColor: '#3b4b2a',
    ambientIntensity: 0.08,
    ambientColor: '#8abcf2',
    dayExposure: 0.95,
  },
  rich: {
    id: 'rich',
    label: 'Rich Warmth',
    sunIntensity: 5.95,
    noonSunColor: '#ffc96b',
    lowSunColor: '#ffa23e',
    sunColor: '#ffc96b',
    hdriClearDayIntensity: 0.31,
    hemiIntensity: 0.29,
    hemiSkyColor: '#4285de',
    hemiGroundColor: '#374726',
    ambientIntensity: 0.07,
    ambientColor: '#80b5f0',
    dayExposure: 0.94,
  },
};

/**
 * Resolves the calibrated midday sunny warmth preset (`balanced` default, or
 * `?warmth=subtle|balanced|rich` via URL query string for identical-camera visual comparison).
 */
export function resolveSunnyCalibrationPreset(
  search?: string,
  explicitPreset?: SunnyWarmthPreset,
): SunnyLightingCalibration {
  if (explicitPreset) return SUNNY_WARMTH_CALIBRATIONS[explicitPreset];
  if (typeof window === 'undefined') return SUNNY_WARMTH_CALIBRATIONS.balanced;

  const params = new URLSearchParams(search ?? window.location.search);
  const raw = (params.get('warmth') ?? params.get('sunPreset'))?.toLowerCase().trim();
  if (raw === 'subtle') return SUNNY_WARMTH_CALIBRATIONS.subtle;
  if (raw === 'rich') return SUNNY_WARMTH_CALIBRATIONS.rich;
  return SUNNY_WARMTH_CALIBRATIONS.balanced;
}

/**
 * Smoothly interpolates between calibrated clear daytime exposure (`nightFactor = 0`, zero bloom)
 * and HDR High nighttime illumination (`nightFactor = 1`, warm bloom on lights/windows/EVs).
 */
export function resolveDayNightVisualMix(
  nightFactor: number,
  dayExposure = SUNNY_WARMTH_CALIBRATIONS.balanced.dayExposure,
): DayNightVisualMix {
  const clamped = Math.max(0, Math.min(1, nightFactor));
  const linearBlend = Math.max(0, Math.min(1, (clamped - 0.12) / 0.68));
  // Smoothstep curve for seamless sunrise/sunset progression with zero discontinuity
  const duskWeight = linearBlend * linearBlend * (3 - 2 * linearBlend);
  const nightExposure = 1.12;

  return {
    duskWeight,
    bloomEnabled: duskWeight > 0.005,
    bloomStrength: 0.42 * duskWeight,
    bloomThreshold: 1.65 - duskWeight * 0.67,
    bloomRadius: 0.24 + duskWeight * 0.14,
    toneMappingExposure: dayExposure + duskWeight * (nightExposure - dayExposure),
  };
}

export type RenderDiagnosticMode = 'legacy' | 'neutral' | 'archviz';
export type ToneMappingMode = 'agx' | 'aces' | 'neutral' | 'linear';

export interface RenderDiagnosticSpec {
  mode: RenderDiagnosticMode;
  toneMapping: ToneMappingMode;
  useComposer: boolean;
  stripShaderTints: boolean;
  demoAreaUpgrades: boolean;
  daylight: SunnyLightingCalibration;
}

const ARCHVIZ_DAYLIGHT: SunnyLightingCalibration = {
  id: 'subtle',
  label: 'Architectural Daylight',
  sunIntensity: 6.95,
  noonSunColor: '#fff2d8',
  lowSunColor: '#ffd596',
  sunColor: '#fff2d8',
  hdriClearDayIntensity: 0.55,
  hemiIntensity: 0.46,
  hemiSkyColor: '#7eb7ff',
  hemiGroundColor: '#566d48',
  ambientIntensity: 0.03,
  ambientColor: '#b0d5fa',
  dayExposure: 1.06,
};

const NEUTRAL_PBR_DAYLIGHT: SunnyLightingCalibration = {
  id: 'subtle',
  label: 'Neutral PBR Daylight',
  sunIntensity: 3.45,
  noonSunColor: '#fff9f0',
  lowSunColor: '#ffd4a0',
  sunColor: '#fff9f0',
  hdriClearDayIntensity: 0.78,
  hemiIntensity: 0.48,
  hemiSkyColor: '#78b2f8',
  hemiGroundColor: '#4e6343',
  ambientIntensity: 0.0,
  ambientColor: '#b2d4fa',
  dayExposure: 1.00,
};

/**
 * Resolves isolated rendering diagnostic & rebuilt architectural daylight configuration via
 * URL query parameters (`?diag=A|B|C` / `legacy|neutral|archviz`, `?tm=agx|aces|neutral|linear`,
 * `?post=0|1`, `?exp=1.05`) without touching application UI.
 */
export function resolveRenderDiagnosticSpec(search?: string): RenderDiagnosticSpec {
  const query = search ?? (typeof window !== 'undefined' ? window.location.search : '');
  const params = new URLSearchParams(query);
  const rawDiag = params.get('diag')?.toLowerCase().trim();
  const mode: RenderDiagnosticMode =
    rawDiag === 'a' || rawDiag === 'legacy'
      ? 'legacy'
      : rawDiag === 'b' || rawDiag === 'neutral'
        ? 'neutral'
        : params.has('warmth') || params.has('sunPreset')
          ? 'legacy'
          : 'archviz';

  const rawTm = params.get('tm')?.toLowerCase().trim();
  const toneMapping: ToneMappingMode =
    rawTm === 'agx' || rawTm === 'aces' || rawTm === 'neutral' || rawTm === 'linear'
      ? rawTm
      : mode === 'legacy'
        ? 'agx'
        : 'neutral';

  const rawPost = params.get('post')?.toLowerCase().trim();
  const useComposer = rawPost === '0' || rawPost === 'false' ? false : true;

  const baseDaylight =
    mode === 'legacy'
      ? resolveSunnyCalibrationPreset(query)
      : mode === 'neutral'
        ? NEUTRAL_PBR_DAYLIGHT
        : ARCHVIZ_DAYLIGHT;

  const rawExp = Number(params.get('exp'));
  const daylight =
    Number.isFinite(rawExp) && rawExp > 0.2 && rawExp < 3.0
      ? { ...baseDaylight, dayExposure: rawExp }
      : baseDaylight;

  return {
    mode,
    toneMapping,
    useComposer,
    stripShaderTints: mode === 'neutral',
    demoAreaUpgrades: mode === 'archviz',
    daylight,
  };
}
