import { describe, expect, it } from 'vitest';
import type { CampusSimulationResponse } from '../../../types/api';
import {
  buildRecordedSampleFromSim,
  buildScenarioProfile24h,
  computeBuildingUtilization,
  computeCampusUtilization,
  computeEnergyAssetUtilization,
} from '../lib/energyActivity';
import { formatKw } from '../lib/simMetrics';

function makeSimFixture(overrides: Partial<CampusSimulationResponse> = {}): CampusSimulationResponse {
  return {
    schemaVersion: '1.4.0',
    runId: 'test-run',
    sequence: 1,
    provenance: 'SIMULATED',
    unitSystem: 'SI_METRIC',
    isFictionalCampus: true,
    latitudeDeg: 40.7,
    timezone: 'America/New_York',
    season: 'SPRING',
    weatherCondition: 'CLEAR',
    dayOfYear: 110,
    timeOfDayMinutes: 720,
    timeLabel: '12:00',
    sunriseMinutes: 360,
    sunsetMinutes: 1160,
    daylightDurationHours: 13.3,
    solarElevationDeg: 61,
    solarAzimuthDeg: 180,
    ambientLuxProxy: 0.87,
    isDaylight: true,
    daylightBand: 'DAY',
    outdoorTempC: 15.0,
    occupancyFactor: 1.0,
    hvacLoadFactor: 0.95,
    weatherSolarAttenuation: 1.0,
    activeTariffUsdPerKwh: 0.15,
    estimatedHourlyCostUsd: 296.0,
    campusLightingMode: 'AUTO',
    campusLightingDimPct: 65,
    campusRatedNonCoincidentKw: 4975.44,
    campusNonLightingKw: 2291.6,
    campusBuildingLightingKw: 373.8,
    campusOutdoorLightingKw: 0,
    campusTotalLightingKw: 373.8,
    evChargingKw: 305.2,
    campusTotalDemandKw: 2970.6,
    solarGenerationKw: 995.0,
    netGridImportKw: 1975.6,
    netGridExportKw: 0,
    gridImportCapacityKw: 5000,
    gridCapacityMarginKw: 3024.4,
    campusDoubleCountErrorKw: 0,
    buildings: [
      {
        assetId: 'bld-library',
        name: 'Central Knowledge Library',
        category: 'LIBRARY',
        ratedLoadKw: 420,
        nonLightingRatedKw: 323.4,
        nonLightingDemandKw: 225.8,
        interiorLightingKw: 54.6,
        exteriorLightingKw: 0,
        totalDemandKw: 280.4,
        doubleCountErrorKw: 0,
        interiorZoneId: 'lzn-lib-interior',
        exteriorZoneId: 'lzn-lib-exterior',
        feederLinkIds: ['lnk-1'],
        provenance: 'SIMULATED',
      },
    ],
    energyAssets: [
      {
        assetId: 'solar-west-canopy',
        name: 'West Lot Solar Canopy',
        category: 'SOLAR_PV',
        ratedCapacityLabel: '550 kW',
        currentPowerKw: 456.0,
        detailNote: 'Canopy PV',
        feederLinkIds: ['lnk-s'],
        provenance: 'SIMULATED',
      },
      {
        assetId: 'bess-central-01',
        name: 'Central Battery Bank',
        category: 'BATTERY_STORAGE',
        ratedCapacityLabel: '2,000 kWh / 500 kW',
        currentPowerKw: 0,
        detailNote: 'Standby · SoC 50%',
        feederLinkIds: ['lnk-b'],
        provenance: 'SIMULATED',
      },
      {
        assetId: 'ev-west-hub',
        name: 'West Commuter EV Hub',
        category: 'EV_CHARGING',
        ratedCapacityLabel: '16 ports (307.2 kW)',
        currentPowerKw: 268.8,
        detailNote: 'EV hub',
        feederLinkIds: ['lnk-e'],
        provenance: 'SIMULATED',
      },
    ],
    zones: [
      {
        zoneId: 'lzn-lib-interior',
        assetId: 'bld-library',
        name: 'Library Interior',
        zoneType: 'INTERIOR',
        feederLinkId: 'lnk-1',
        fixtureCount: 420,
        fixtureRatedW: 200,
        ratedPowerKw: 84,
        overrideMode: 'AUTO',
        dimOverridePct: null,
        isManualOverride: false,
        effectiveMode: 'DIM',
        activeDimPct: 65,
        activePowerKw: 54.6,
        triggerReason: 'OCCUPANCY_DAYLIGHT',
        provenance: 'SIMULATED',
      },
    ],
    assumptions: [],
    ...overrides,
  };
}

describe('Campus Energy Activity metrics, 24h profile & provenance', () => {
  it('computes utilization %, available capacity, and status thresholds accurately', () => {
    const normal = computeCampusUtilization(makeSimFixture());
    expect(normal.utilizationPct).toBeCloseTo((1975.6 / 5000) * 100, 3);
    expect(normal.availableCapacityKw).toBeCloseTo(3024.4, 2);
    expect(normal.status).toBe('NORMAL');
    expect(normal.signedGridKw).toBeCloseTo(1975.6, 2);

    const high = computeCampusUtilization(
      makeSimFixture({ netGridImportKw: 4600, gridCapacityMarginKw: 400 }),
    );
    expect(high.status).toBe('HIGH');

    const exporting = computeCampusUtilization(
      makeSimFixture({ netGridImportKw: 0, netGridExportKw: 320, gridCapacityMarginKw: 5000 }),
    );
    expect(exporting.status).toBe('EXPORTING');
    expect(exporting.signedGridKw).toBe(-320);
  });

  it('pins the active hour on the 24h profile to authoritative backend KPIs and tracks provenance', () => {
    const sim = makeSimFixture({ timeOfDayMinutes: 720, timeLabel: '12:00' });
    const profile = buildScenarioProfile24h(sim);
    expect(profile).toHaveLength(25);
    expect(profile[12].provenance).toBe('RECORDED_SAMPLE');
    expect(profile[12].demandKw).toBe(sim.campusTotalDemandKw);
    expect(profile[12].solarKw).toBe(sim.solarGenerationKw);
    expect(profile[12].signedGridKw).toBe(sim.netGridImportKw);
    expect(profile[0].provenance).toBe('CALCULATED_PROFILE');

    // Recorded session sample retains SIMULATED provenance
    const sample = buildRecordedSampleFromSim(sim);
    expect(sample.provenance).toBe('SIMULATED');
    expect(sample.key).toBe('SPRING|CLEAR|720');
  });

  it('updates calculated 24h profile measurably across weather and season changes', () => {
    const sunny = buildScenarioProfile24h(makeSimFixture({ weatherCondition: 'CLEAR', weatherSolarAttenuation: 1.0 }));
    const rainy = buildScenarioProfile24h(makeSimFixture({ weatherCondition: 'RAIN', weatherSolarAttenuation: 0.2 }));
    expect(sunny[13].solarKw).toBeGreaterThan(rainy[13].solarKw * 3);

    const winter = buildScenarioProfile24h(makeSimFixture({ season: 'WINTER', sunriseMinutes: 440, sunsetMinutes: 1000 }));
    expect(winter[13].demandKw).toBeGreaterThan(sunny[13].demandKw);
  });

  it('computes honest asset-specific utilization summaries (including seeded battery disclaimer)', () => {
    const sim = makeSimFixture();
    const bUtil = computeBuildingUtilization(sim.buildings[0]);
    expect(bUtil.pct).toBeCloseTo((280.4 / 420) * 100, 2);

    const solarUtil = computeEnergyAssetUtilization(sim, sim.energyAssets[0]);
    expect(solarUtil?.pct).toBeCloseTo((456 / 550) * 100, 2);

    const bessUtil = computeEnergyAssetUtilization(sim, sim.energyAssets[1]);
    expect(bessUtil?.label).toBe('Seeded SoC');
    expect(bessUtil?.note).toMatch(/seeded/i);

    const simWithEv = makeSimFixture({
      evSimulation: {
        schemaVersion: '1.0.0',
        seed: 1001,
        sequence: 1,
        provenance: 'SIMULATED',
        unitSystem: 'SI',
        isTestFixture: false,
        fixtureId: null,
        fixtureLabel: null,
        timeScale: 1,
        totalPorts: 26,
        occupiedPorts: 14,
        chargingPorts: 14,
        waitingCount: 0,
        totalChargingKw: 268.8,
        totalActiveVehicles: 14,
        evEnergyBalanceErrorKw: 0,
        hubs: [
          {
            hubId: 'ev-west-hub',
            displayName: 'EV Hub A',
            ratedPowerKw: 350,
            totalPorts: 16,
            occupiedPorts: 14,
            chargingPorts: 14,
            availablePorts: 2,
            waitingCount: 0,
            livePowerKw: 268.8,
            flexibleLoadRatio: 0.7,
            hubCurtailed: false,
            ports: [],
            queueVehicleIds: [],
          },
        ],
        vehicles: [],
        recentEvents: [],
      },
    });
    const evUtil = computeEnergyAssetUtilization(simWithEv, simWithEv.energyAssets[2]);
    expect(evUtil?.currentText).toBe('14/16 ports');
  });

  it('marks utilization UNAVAILABLE when simulation telemetry is missing and preserves genuine zero kW', () => {
    const unavailable = computeCampusUtilization(undefined);
    expect(unavailable.hasTelemetry).toBe(false);
    expect(unavailable.status).toBe('UNAVAILABLE');

    expect(formatKw(0)).toBe('0 kW');
    expect(formatKw(undefined)).toBe('—');
    expect(formatKw(null)).toBe('—');
  });
});
