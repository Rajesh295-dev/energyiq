import type {
  CampusBuildingStateDto,
  CampusEnergyAssetStateDto,
  CampusSimulationResponse,
  Season,
  WeatherCondition,
} from '../../../types/api';
import { parseBatterySocPct, parseEvHubStats } from './simMetrics';

/**
 * Pure, authoritative energy-activity calculations and honest 24-hour scenario profile builder.
 * Mirrors `SeasonalProfileCalculator.java` shapes using the active simulation response's real inputs,
 * pins the active minute strictly to authoritative backend KPIs, and clearly distinguishes
 * calculated profile points from actual recorded session samples. Zero fabricated historical data.
 */

export type GridOperatingStatus = 'NORMAL' | 'ELEVATED' | 'HIGH' | 'EXPORTING' | 'UNAVAILABLE';

export interface CampusUtilizationMetrics {
  hasTelemetry: boolean;
  demandKw: number;
  solarKw: number;
  gridImportKw: number;
  gridExportKw: number;
  signedGridKw: number;
  gridCapacityKw: number;
  availableCapacityKw: number;
  utilizationPct: number;
  status: GridOperatingStatus;
}

export interface EnergyTrendPoint {
  minutes: number;
  hourLabel: string;
  demandKw: number;
  solarKw: number;
  /** Signed grid power: positive = import from grid, negative = export to grid. */
  signedGridKw: number;
  provenance: 'CALCULATED_PROFILE' | 'RECORDED_SAMPLE';
}

export interface RecordedSessionSample {
  key: string;
  minutes: number;
  season: Season;
  weatherCondition: WeatherCondition;
  demandKw: number;
  solarKw: number;
  signedGridKw: number;
  provenance: 'SIMULATED';
}

export interface AssetUtilizationSummary {
  label: string;
  currentText: string;
  capacityText: string;
  pct: number;
  tone: 'green' | 'violet' | 'amber' | 'neutral';
  note?: string;
}

const SEASON_PARAMS: Record<
  Season,
  { tempLowC: number; tempHighC: number; baseHvac: number; occupancy: number }
> = {
  SPRING: { tempLowC: 8.0, tempHighC: 19.0, baseHvac: 0.95, occupancy: 1.0 },
  SUMMER: { tempLowC: 19.0, tempHighC: 33.0, baseHvac: 1.18, occupancy: 0.78 },
  FALL: { tempLowC: 10.0, tempHighC: 21.0, baseHvac: 0.98, occupancy: 1.05 },
  WINTER: { tempLowC: -4.0, tempHighC: 5.0, baseHvac: 1.14, occupancy: 0.96 },
};

const WEATHER_TEMP_OFFSET_C: Record<WeatherCondition, number> = {
  CLEAR: 0.0,
  PARTLY_CLOUDY: -1.0,
  OVERCAST: -2.2,
  FOG: -1.6,
  RAIN: -3.0,
  SNOW: -3.5,
};

function buildingShape(assetId: string, hour: number): number {
  switch (assetId) {
    case 'bld-research-lab':
      return hour >= 6 && hour < 22 ? 0.82 : 0.56;
    case 'bld-library':
      return hour >= 8 && hour < 23 ? 0.78 : hour >= 23 ? 0.42 : 0.28;
    case 'bld-admin':
      return hour >= 7.5 && hour < 18 ? 0.76 : 0.26;
    case 'bld-north-residence':
    case 'bld-south-residence':
      if (hour >= 6 && hour < 9.5) return 0.74;
      if (hour >= 17 && hour < 23) return 0.86;
      if (hour >= 9.5 && hour < 17) return 0.42;
      return 0.34;
    case 'bld-sports-center':
      if (hour >= 6 && hour < 9) return 0.68;
      if (hour >= 16 && hour < 22) return 0.88;
      if (hour >= 9 && hour < 16) return 0.54;
      return 0.22;
    default:
      if (hour < 6 || hour >= 22) return 0.32;
      if (hour < 9) return 0.32 + ((hour - 6) / 3) * 0.42;
      if (hour < 17) return 0.74 + 0.12 * Math.sin((Math.PI * (hour - 9)) / 8);
      return 0.74 - ((hour - 17) / 5) * 0.38;
  }
}

function evDemandAtHour(assetId: string, ratedKw: number, hour: number, season: Season): number {
  let shape: number;
  if (assetId === 'ev-west-hub') {
    shape = hour >= 8 && hour <= 17.5 ? 0.28 + 0.52 * Math.sin((Math.PI * (hour - 8)) / 9.5) : 0.06;
  } else {
    shape = hour >= 17.5 || hour < 2 ? 0.62 : hour >= 2 && hour < 6.5 ? 0.34 : 0.14;
  }
  const factor = season === 'WINTER' ? 1.08 : season === 'SUMMER' ? 0.84 : 1.0;
  return ratedKw * Math.max(0, Math.min(1, shape * factor));
}

function parseKwFromLabel(label: string): number {
  const m = label.match(/([\d,.]+)\s*kW/i);
  if (!m) return 0;
  return Number(m[1].replace(/,/g, '')) || 0;
}

export function computeCampusUtilization(sim: CampusSimulationResponse | undefined): CampusUtilizationMetrics {
  if (!sim || typeof sim.campusTotalDemandKw !== 'number') {
    return {
      hasTelemetry: false,
      demandKw: 0,
      solarKw: 0,
      gridImportKw: 0,
      gridExportKw: 0,
      signedGridKw: 0,
      gridCapacityKw: 0,
      availableCapacityKw: 0,
      utilizationPct: 0,
      status: 'UNAVAILABLE',
    };
  }

  const demandKw = sim.campusTotalDemandKw;
  const solarKw = sim.solarGenerationKw;
  const gridImportKw = sim.netGridImportKw;
  const gridExportKw = sim.netGridExportKw;
  const signedGridKw = gridExportKw > 0.05 ? -gridExportKw : gridImportKw;
  const gridCapacityKw = sim.gridImportCapacityKw;
  const availableCapacityKw = Math.max(0, sim.gridCapacityMarginKw ?? gridCapacityKw - gridImportKw);
  const utilizationPct =
    gridCapacityKw > 0 ? Math.max(0, Math.min(100, (gridImportKw / gridCapacityKw) * 100)) : 0;

  let status: GridOperatingStatus = 'NORMAL';
  if (gridExportKw > 0.05) status = 'EXPORTING';
  else if (utilizationPct >= 90) status = 'HIGH';
  else if (utilizationPct >= 75) status = 'ELEVATED';

  return {
    hasTelemetry: true,
    demandKw,
    solarKw,
    gridImportKw,
    gridExportKw,
    signedGridKw,
    gridCapacityKw,
    availableCapacityKw,
    utilizationPct,
    status,
  };
}

export function computeBuildingUtilization(b: CampusBuildingStateDto): AssetUtilizationSummary {
  const pct = b.ratedLoadKw > 0 ? Math.max(0, Math.min(100, (b.totalDemandKw / b.ratedLoadKw) * 100)) : 0;
  return {
    label: 'Demand utilization',
    currentText: `${b.totalDemandKw.toFixed(1)} kW`,
    capacityText: `${Math.round(b.ratedLoadKw).toLocaleString('en-US')} kW rated`,
    pct,
    tone: pct >= 85 ? 'amber' : 'green',
  };
}

export function computeEnergyAssetUtilization(
  sim: CampusSimulationResponse | undefined,
  asset: CampusEnergyAssetStateDto,
): AssetUtilizationSummary | null {
  if (asset.category === 'SOLAR_PV') {
    const ratedKw = parseKwFromLabel(asset.ratedCapacityLabel);
    const pct = ratedKw > 0 ? Math.max(0, Math.min(100, (asset.currentPowerKw / ratedKw) * 100)) : 0;
    return {
      label: 'Solar output ratio',
      currentText: `${asset.currentPowerKw.toFixed(1)} kW`,
      capacityText: asset.ratedCapacityLabel,
      pct,
      tone: 'green',
    };
  }
  if (asset.category === 'BATTERY_STORAGE') {
    const soc = parseBatterySocPct(sim) ?? 0;
    return {
      label: 'Seeded SoC',
      currentText: `${soc}%`,
      capacityText: asset.ratedCapacityLabel,
      pct: Math.max(0, Math.min(100, soc)),
      tone: 'violet',
      note: 'Seeded initial SoC (stationary in Phase 3A)',
    };
  }
  if (asset.category === 'EV_CHARGING') {
    const stats = parseEvHubStats(sim, asset.assetId as 'ev-west-hub' | 'ev-south-hub');
    const pct = stats.total > 0 ? (stats.active / stats.total) * 100 : 0;
    return {
      label: 'Occupied ports',
      currentText: `${stats.active}/${stats.total} ports`,
      capacityText: asset.ratedCapacityLabel,
      pct: Math.max(0, Math.min(100, pct)),
      tone: stats.active > 0 ? 'green' : 'neutral',
      note: stats.waiting > 0 ? `${stats.charging} charging · ${stats.waiting} waiting` : `${stats.charging} charging`,
    };
  }
  return null;
}

export function buildRecordedSampleFromSim(sim: CampusSimulationResponse): RecordedSessionSample {
  const signedGridKw = sim.netGridExportKw > 0.05 ? -sim.netGridExportKw : sim.netGridImportKw;
  const bucketMin = Math.round(sim.timeOfDayMinutes / 15) * 15;
  return {
    key: `${sim.season}|${sim.weatherCondition}|${bucketMin}`,
    minutes: sim.timeOfDayMinutes,
    season: sim.season,
    weatherCondition: sim.weatherCondition,
    demandKw: sim.campusTotalDemandKw,
    solarKw: sim.solarGenerationKw,
    signedGridKw,
    provenance: 'SIMULATED',
  };
}

/**
 * Computes a deterministic 24-hour calculated scenario profile using the active backend
 * simulation state (season, weather attenuation, sunrise/sunset, manual lighting overrides)
 * and pins the active simulation minute strictly to the authoritative backend KPIs.
 */
export function buildScenarioProfile24h(sim: CampusSimulationResponse): EnergyTrendPoint[] {
  const seasonParams = SEASON_PARAMS[sim.season];
  const sunrise = sim.sunriseMinutes;
  const sunset = sim.sunsetMinutes;
  const dayLen = Math.max(60, sunset - sunrise);
  const peakSolarElevDeg =
    sim.season === 'SUMMER' ? 73 : sim.season === 'SPRING' ? 61 : sim.season === 'FALL' ? 49 : 27;

  // Compute rated solar PV capacity from authoritative energy assets list (defaults to 1,200 kW)
  const totalSolarRatedKw =
    sim.energyAssets
      .filter((a) => a.category === 'SOLAR_PV')
      .reduce((acc, a) => acc + parseKwFromLabel(a.ratedCapacityLabel), 0) || 1200;

  // Split lighting zones into manual overrides (kept constant across the 24h profile) vs AUTO zones
  let fixedOverrideLightKw = 0;
  let autoDayLightKw = 0;
  let autoNightLightKw = 0;
  for (const z of sim.zones) {
    if (z.isManualOverride) {
      fixedOverrideLightKw += z.activePowerKw;
    } else if (z.assetId !== null && z.zoneType === 'INTERIOR') {
      autoDayLightKw += z.ratedPowerKw * 0.65;
      autoNightLightKw += z.ratedPowerKw * 0.85;
    } else {
      autoDayLightKw += sim.weatherCondition === 'CLEAR' || sim.weatherCondition === 'PARTLY_CLOUDY' ? 0 : z.ratedPowerKw * 0.7;
      autoNightLightKw += z.ratedPowerKw;
    }
  }

  const points: EnergyTrendPoint[] = [];
  for (let h = 0; h <= 24; h += 1) {
    const minutes = Math.min(1439, h * 60);
    const hour = h % 24;
    const tempWave = 0.5 - 0.5 * Math.cos((2 * Math.PI * (hour - 5)) / 24);
    const tempC =
      sim.hasExternalWeather && Math.abs(minutes - sim.timeOfDayMinutes) <= 90
        ? sim.outdoorTempC
        : seasonParams.tempLowC +
          (seasonParams.tempHighC - seasonParams.tempLowC) * tempWave +
          WEATHER_TEMP_OFFSET_C[sim.weatherCondition];

    const deltaC = Math.abs(tempC - 19.5);
    const hvacFactor = Math.max(0.75, Math.min(1.55, seasonParams.baseHvac * (0.84 + deltaC * 0.013)));

    let nonLightingKw = 0;
    for (const b of sim.buildings) {
      const shape = buildingShape(b.assetId, hour);
      const isRes = b.assetId === 'bld-north-residence' || b.assetId === 'bld-south-residence';
      const occMult = isRes ? 0.94 + 0.06 * seasonParams.occupancy : 0.45 + 0.55 * seasonParams.occupancy;
      const ratio = Math.max(0.1, Math.min(1.0, 0.62 * shape * occMult + 0.38 * (hvacFactor / 1.55)));
      nonLightingKw += b.nonLightingRatedKw * ratio;
    }

    // Use authoritative rated EV hub limits (350 kW Hub A, 220 kW Hub B) for calculated 24h reference envelope;
    // the active simulation minute is pinned strictly to live backend vehicle-charging demand below.
    const evKw =
      evDemandAtHour('ev-west-hub', 350.0, hour, sim.season) * 0.55 +
      evDemandAtHour('ev-south-hub', 220.0, hour, sim.season) * 0.55;

    const isDay = minutes >= sunrise && minutes <= sunset;
    const elevDeg = isDay ? Math.sin(((minutes - sunrise) / dayLen) * Math.PI) * peakSolarElevDeg : -15;
    const autoLightKw = isDay && elevDeg > 6 ? autoDayLightKw : autoNightLightKw;

    const demandKw = nonLightingKw + evKw + fixedOverrideLightKw + autoLightKw;

    let solarKw = 0;
    if (elevDeg > 0) {
      const sinElev = Math.sin((Math.min(90, elevDeg) * Math.PI) / 180);
      const tempFactor = Math.max(0.86, Math.min(1.06, 1.0 - (tempC - 25.0) * 0.0035));
      solarKw = totalSolarRatedKw * Math.max(0, Math.min(1, sinElev * sim.weatherSolarAttenuation * tempFactor * 0.92));
    }

    const signedGridKw = demandKw - solarKw;

    points.push({
      minutes: h * 60,
      hourLabel: `${String(h).padStart(2, '0')}:00`,
      demandKw,
      solarKw,
      signedGridKw,
      provenance: 'CALCULATED_PROFILE',
    });
  }

  // Pin the nearest active point strictly to authoritative live backend KPIs so marker === live readout
  const activeHourIdx = Math.max(0, Math.min(24, Math.round(sim.timeOfDayMinutes / 60)));
  const authSignedGrid = sim.netGridExportKw > 0.05 ? -sim.netGridExportKw : sim.netGridImportKw;
  points[activeHourIdx] = {
    minutes: sim.timeOfDayMinutes,
    hourLabel: sim.timeLabel,
    demandKw: sim.campusTotalDemandKw,
    solarKw: sim.solarGenerationKw,
    signedGridKw: authSignedGrid,
    provenance: 'RECORDED_SAMPLE',
  };

  return points;
}
