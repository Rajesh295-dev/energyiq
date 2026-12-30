import type { AtmospherePalette, EnvironmentState } from './types';
import {
  resolveRenderDiagnosticSpec,
  resolveSunnyCalibrationPreset,
  type SunnyWarmthPreset,
} from '../lib/renderingConfig';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lerpHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const r = Math.round(lerp(ar, br, t));
  const g = Math.round(lerp(ag, bg, t));
  const bl = Math.round(lerp(ab, bb, t));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`;
}

export function computeSunPosition(
  elevationDeg: number,
  azimuthDeg: number,
  distance = 92,
): [number, number, number] {
  const effectiveElevDeg = elevationDeg > 2 ? elevationDeg : Math.max(18, -elevationDeg * 0.5 + 18);
  const effectiveAzimDeg = elevationDeg > 2 ? azimuthDeg : (azimuthDeg + 180) % 360;
  const elevRad = (effectiveElevDeg * Math.PI) / 180;
  const azimRad = (effectiveAzimDeg * Math.PI) / 180;
  const horiz = Math.cos(elevRad) * distance;
  const x = Math.sin(azimRad) * horiz;
  const z = -Math.cos(azimRad) * horiz;
  const y = Math.sin(elevRad) * distance;
  return [x, y, z];
}

export function resolveAtmosphere(
  env: EnvironmentState,
  warmthPreset?: SunnyWarmthPreset,
): AtmospherePalette {
  const elev = env.solarElevationDeg;
  const isMorning = env.timeOfDayMinutes < 720;
  const nightFactor = clamp01((-elev + 5) / 15);
  const twilightBlend = clamp01(1 - Math.abs(elev - 2) / 12);
  const sunnyCal = warmthPreset
    ? resolveSunnyCalibrationPreset(undefined, warmthPreset)
    : resolveRenderDiagnosticSpec().daylight;

  // Continuous solar-elevation & time-of-day warmth progression:
  // high midday zenith retains subtle golden glow, lower morning/afternoon & winter sun shifts noticeably warmer,
  // and afternoons pick up subtle warm aerosol skew over equal-elevation mornings.
  const airmassWarmth = clamp01((54 - Math.max(8, elev)) / 42);
  const afternoonWarmth = isMorning ? 0 : clamp01((env.timeOfDayMinutes - 720) / 360) * 0.22;
  const daytimeWarmBlend = clamp01(airmassWarmth * 0.78 + afternoonWarmth);
  const activeDaySunColor = lerpHex(sunnyCal.noonSunColor, sunnyCal.lowSunColor, daytimeWarmBlend);

  // Cool crisp azure sky zenith & clear blue horizon matching outdoor architectural photography
  const clearSkyTop = lerpHex('#1d64be', '#315d9c', airmassWarmth * 0.45);
  const clearSkyHorizon = lerpHex('#82bce9', '#d2beaa', clamp01(airmassWarmth - 0.35) * 0.55);

  // Distinct weather optical modifiers calibrated independently relative to active CLEAR daylight profile
  const wMod = {
    CLEAR: { sun: 1.0, amb: 1.0, hemi: 1.0, fogNear: 360, fogFar: 740, skyDesat: 0.0, skyTint: '#000000' },
    PARTLY_CLOUDY: { sun: 0.48, amb: 1.27, hemi: 1.29, fogNear: 235, fogFar: 490, skyDesat: 0.30, skyTint: '#aebccb' },
    OVERCAST: { sun: 0.20, amb: 1.87, hemi: 1.76, fogNear: 155, fogFar: 330, skyDesat: 0.62, skyTint: '#8e9dab' },
    FOG: { sun: 0.12, amb: 2.07, hemi: 1.86, fogNear: 42, fogFar: 148, skyDesat: 0.84, skyTint: '#c4ced7' },
    RAIN: { sun: 0.15, amb: 1.47, hemi: 1.50, fogNear: 145, fogFar: 315, skyDesat: 0.72, skyTint: '#596b7e' },
    SNOW: { sun: 0.52, amb: 1.60, hemi: 1.53, fogNear: 225, fogFar: 460, skyDesat: 0.48, skyTint: '#d0ddeb' },
  }[env.weather];

  let skyTop: string;
  let skyHorizon: string;
  let sunColor: string;
  let sunIntensity: number;
  let ambientColor: string;
  let ambientIntensity: number;
  let hemiSkyColor: string;
  let hemiGroundColor: string;
  let hemiIntensity: number;

  if (elev <= -8) {
    skyTop = '#081220';
    skyHorizon = '#142339';
    sunColor = '#93b2dc';
    sunIntensity = 0.48 * (env.weather === 'CLEAR' ? 1.0 : 0.65);
    ambientColor = '#1a2b46';
    ambientIntensity = 0.14;
    hemiSkyColor = '#284164';
    hemiGroundColor = '#101822';
    hemiIntensity = 0.24;
  } else if (elev < 14) {
    const t = clamp01((elev + 8) / 22);
    const warmTop = isMorning ? '#446896' : '#2f426a';
    const warmHorizon = isMorning ? '#f3ba80' : '#eb824d';
    skyTop = lerpHex('#081220', warmTop, Math.min(1, t * 1.15));
    skyHorizon = lerpHex('#142339', warmHorizon, Math.sin(t * Math.PI) * 0.94 + t * 0.24);
    skyTop = lerpHex(skyTop, clearSkyTop, clamp01((elev - 4) / 10));
    skyHorizon = lerpHex(skyHorizon, clearSkyHorizon, clamp01((elev - 4) / 10));

    const duskSun = isMorning ? '#ffb468' : '#ff9848';
    sunColor = lerpHex('#93b2dc', duskSun, twilightBlend);
    sunColor = lerpHex(sunColor, activeDaySunColor, clamp01((elev - 3) / 11));
    sunIntensity = lerp(0.48, sunnyCal.sunIntensity * 0.88, t) * wMod.sun;
    ambientColor = lerpHex('#1a2b46', sunnyCal.ambientColor, t);
    ambientIntensity = lerp(0.14, sunnyCal.ambientIntensity, t) * wMod.amb;
    hemiSkyColor = lerpHex('#284164', sunnyCal.hemiSkyColor, t);
    hemiGroundColor = lerpHex('#101822', sunnyCal.hemiGroundColor, t);
    hemiIntensity = lerp(0.24, sunnyCal.hemiIntensity, t) * wMod.hemi;
  } else {
    skyTop = clearSkyTop;
    skyHorizon = clearSkyHorizon;
    // Neutralize heavy amber slightly during rainy/overcast conditions while keeping crisp warm sunny daylight
    sunColor =
      env.weather === 'CLEAR' || env.weather === 'PARTLY_CLOUDY'
        ? activeDaySunColor
        : env.weather === 'SNOW'
          ? lerpHex(activeDaySunColor, '#fff1dc', 0.45)
          : lerpHex(activeDaySunColor, '#edf2f7', 0.65);
    // Gentle diurnal elevation curve for intensity (bright overhead midday, warmer golden low sun)
    const elevScale =
      env.weather === 'CLEAR' || env.weather === 'PARTLY_CLOUDY'
        ? lerp(0.88, 1.08, clamp01((elev - 14) / 56))
        : lerp(0.88, 1.02, clamp01((elev - 14) / 45));
    sunIntensity = sunnyCal.sunIntensity * elevScale * wMod.sun;
    ambientColor = sunnyCal.ambientColor;
    ambientIntensity = sunnyCal.ambientIntensity * wMod.amb;
    hemiSkyColor = sunnyCal.hemiSkyColor;
    hemiGroundColor = env.weather === 'SNOW' ? '#6c8094' : sunnyCal.hemiGroundColor;
    hemiIntensity = sunnyCal.hemiIntensity * wMod.hemi;
  }

  // Apply weather desaturation & night fog tints cleanly across Day and Night
  const tintTarget = elev <= -4 ? lerpHex(wMod.skyTint, '#202b38', 0.65) : wMod.skyTint;
  if (wMod.skyDesat > 0) {
    skyTop = lerpHex(skyTop, tintTarget, wMod.skyDesat);
    skyHorizon = lerpHex(skyHorizon, tintTarget, wMod.skyDesat);
  }

  const fogColor = env.weather === 'FOG' ? (elev <= -4 ? '#2c3947' : '#d2dce3') : skyHorizon;

  const nightClearFogFloorNear = env.weather === 'CLEAR' ? 135 : 88;
  const nightClearFogFloorFar = env.weather === 'CLEAR' ? 310 : 210;

  return {
    skyTop,
    skyHorizon,
    fogColor,
    fogNear: elev <= -2 ? Math.min(wMod.fogNear, nightClearFogFloorNear) : wMod.fogNear,
    fogFar: elev <= -2 ? Math.min(wMod.fogFar, nightClearFogFloorFar) : wMod.fogFar,
    sunColor,
    sunIntensity,
    ambientColor,
    ambientIntensity,
    hemiSkyColor,
    hemiGroundColor,
    hemiIntensity,
    sunPosition: computeSunPosition(elev, env.solarAzimuthDeg),
    castShadowOpacity: lerp(0.14, 0.46, 1 - nightFactor) * wMod.sun,
    isNight: elev <= 0,
    nightFactor,
    uiChromeTone: elev <= 1.5 ? 'dark' : 'light',
  };
}

export function formatMinutesLabel(minutes: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(minutes)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}
