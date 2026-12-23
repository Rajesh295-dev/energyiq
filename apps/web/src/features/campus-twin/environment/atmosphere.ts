import type { AtmospherePalette, EnvironmentState } from './types';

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

export function resolveAtmosphere(env: EnvironmentState): AtmospherePalette {
  const elev = env.solarElevationDeg;
  const isMorning = env.timeOfDayMinutes < 720;
  const nightFactor = clamp01((-elev + 5) / 15);
  const twilightBlend = clamp01(1 - Math.abs(elev - 2) / 12);

  // Distinct weather optical modifiers (strong shadows on Sunny, diffuse on Cloudy, low-visibility Fog/Rain)
  const wMod = {
    CLEAR: { sun: 1.08, amb: 0.96, hemi: 1.0, fogNear: 195, fogFar: 410, skyDesat: 0.0, skyTint: '#000000' },
    PARTLY_CLOUDY: { sun: 0.72, amb: 1.15, hemi: 1.08, fogNear: 145, fogFar: 330, skyDesat: 0.35, skyTint: '#aebccb' },
    OVERCAST: { sun: 0.44, amb: 1.32, hemi: 1.15, fogNear: 112, fogFar: 255, skyDesat: 0.65, skyTint: '#8e9ba8' },
    FOG: { sun: 0.34, amb: 1.42, hemi: 1.22, fogNear: 38, fogFar: 142, skyDesat: 0.85, skyTint: '#c2cbd4' },
    RAIN: { sun: 0.30, amb: 1.16, hemi: 1.04, fogNear: 78, fogFar: 192, skyDesat: 0.75, skyTint: '#596778' },
    SNOW: { sun: 0.56, amb: 1.38, hemi: 1.22, fogNear: 88, fogFar: 215, skyDesat: 0.7, skyTint: '#cdd8e4' },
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
    skyTop = '#0b1525';
    skyHorizon = '#16253b';
    sunColor = '#93b0d9';
    sunIntensity = 0.54 * (env.weather === 'CLEAR' ? 1.0 : 0.68);
    ambientColor = '#1c2c46';
    ambientIntensity = 0.33 * wMod.amb;
    hemiSkyColor = '#283f5f';
    hemiGroundColor = '#111820';
    hemiIntensity = 0.44;
  } else if (elev < 14) {
    const t = clamp01((elev + 8) / 22);
    const warmTop = isMorning ? '#496a93' : '#3a476b';
    const warmHorizon = isMorning ? '#efb78c' : '#e68c61';
    skyTop = lerpHex('#0b1525', warmTop, Math.min(1, t * 1.15));
    skyHorizon = lerpHex('#16253b', warmHorizon, Math.sin(t * Math.PI) * 0.92 + t * 0.25);
    skyTop = lerpHex(skyTop, '#5b95cf', clamp01((elev - 4) / 10));
    skyHorizon = lerpHex(skyHorizon, '#d8e9f5', clamp01((elev - 4) / 10));

    sunColor = lerpHex('#93b0d9', '#ffb97c', twilightBlend);
    sunColor = lerpHex(sunColor, '#fff4df', clamp01((elev - 4) / 10));
    sunIntensity = lerp(0.54, 2.75, t) * wMod.sun;
    ambientColor = lerpHex('#1c2c46', '#e8d7c5', t);
    ambientIntensity = lerp(0.33, 0.54, t) * wMod.amb;
    hemiSkyColor = lerpHex('#283f5f', '#b8d4ea', t);
    hemiGroundColor = lerpHex('#111820', '#5a6152', t);
    hemiIntensity = lerp(0.44, 0.84, t) * wMod.hemi;
  } else {
    skyTop = '#4b8fd4';
    skyHorizon = '#cfe5f7';
    sunColor = '#fff6df';
    sunIntensity = 2.88 * wMod.sun;
    ambientColor = '#f4f7fb';
    ambientIntensity = 0.50 * wMod.amb;
    hemiSkyColor = '#b9d8f2';
    hemiGroundColor = '#66705c';
    hemiIntensity = 0.86 * wMod.hemi;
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
