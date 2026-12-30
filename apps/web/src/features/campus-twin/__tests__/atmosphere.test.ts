import { describe, expect, it } from 'vitest';
import { computeSunPosition, formatMinutesLabel, resolveAtmosphere } from '../environment/atmosphere';

describe('resolveAtmosphere', () => {
  it('produces clearly distinct palettes for night, dawn, midday, and sunset', () => {
    const night = resolveAtmosphere({
      timeOfDayMinutes: 22 * 60,
      dayOfYear: 110,
      season: 'SPRING',
      weather: 'CLEAR',
      solarElevationDeg: -28,
      solarAzimuthDeg: 325,
      daylightBand: 'NIGHT',
    });
    const dawn = resolveAtmosphere({
      timeOfDayMinutes: 5 * 60 + 30,
      dayOfYear: 110,
      season: 'SPRING',
      weather: 'CLEAR',
      solarElevationDeg: 2,
      solarAzimuthDeg: 80,
      daylightBand: 'DAWN',
    });
    const day = resolveAtmosphere({
      timeOfDayMinutes: 12 * 60,
      dayOfYear: 110,
      season: 'SPRING',
      weather: 'CLEAR',
      solarElevationDeg: 61,
      solarAzimuthDeg: 180,
      daylightBand: 'DAY',
    });
    const sunset = resolveAtmosphere({
      timeOfDayMinutes: 18 * 60 + 30,
      dayOfYear: 110,
      season: 'SPRING',
      weather: 'CLEAR',
      solarElevationDeg: 2,
      solarAzimuthDeg: 280,
      daylightBand: 'SUNSET',
    });

    expect(night.isNight).toBe(true);
    expect(night.uiChromeTone).toBe('dark');
    expect(night.nightFactor).toBeGreaterThan(0.95);
    expect(day.isNight).toBe(false);
    expect(day.uiChromeTone).toBe('light');
    expect(day.nightFactor).toBe(0);
    expect(day.sunIntensity).toBeGreaterThan(night.sunIntensity * 3);
    expect(dawn.skyHorizon).not.toBe(sunset.skyHorizon);
    expect(dawn.skyHorizon).not.toBe(day.skyHorizon);

    // Lower solar elevation & afternoon sun must be measurably warmer (higher R - B gap) than zenith midday
    const afternoon = resolveAtmosphere({
      timeOfDayMinutes: 16 * 60 + 30,
      dayOfYear: 110,
      season: 'SPRING',
      weather: 'CLEAR',
      solarElevationDeg: 22,
      solarAzimuthDeg: 252,
      daylightBand: 'DAY',
    });
    expect(day.sunColor).not.toBe(afternoon.sunColor);
    const blueChannel = (hex: string) => parseInt(hex.slice(5, 7), 16);
    expect(blueChannel(afternoon.sunColor)).toBeLessThan(blueChannel(day.sunColor));
  });

  it('computes finite directional sun/moon vectors and formats HH:MM', () => {
    const noon = computeSunPosition(60, 180);
    expect(noon[1]).toBeGreaterThan(70);
    expect(noon[2]).toBeGreaterThan(0); // South is +Z
    expect(formatMinutesLabel(600)).toBe('10:00');
    expect(formatMinutesLabel(1320)).toBe('22:00');
    expect(formatMinutesLabel(0)).toBe('00:00');
  });
});
