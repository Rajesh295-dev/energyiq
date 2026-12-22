import type { DaylightBand, Season, WeatherCondition } from '../../../types/api';

export type { WeatherCondition };

export interface EnvironmentState {
  timeOfDayMinutes: number;
  dayOfYear: number;
  season: Season;
  weather: WeatherCondition;
  solarElevationDeg: number;
  solarAzimuthDeg: number;
  daylightBand: DaylightBand;
}

export interface AtmospherePalette {
  skyTop: string;
  skyHorizon: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  sunColor: string;
  sunIntensity: number;
  ambientColor: string;
  ambientIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  sunPosition: [number, number, number];
  castShadowOpacity: number;
  isNight: boolean;
  nightFactor: number; // 0 = full bright day, 1 = deep night
  uiChromeTone: 'light' | 'dark';
}
