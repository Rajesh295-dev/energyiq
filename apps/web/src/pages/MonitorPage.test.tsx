import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen,  waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  markRendererUnavailable,
  recordRendererFrameSample,
  resetRendererMetrics,
} from '../features/campus-twin/lib/rendererMetrics';
import type {
  CampusSimulationResponse,
  EvChargingPortDto,
  EvHubStateDto,
  ObservabilityDashboardsResponse,
} from '../types/api';
import { MonitorPage } from './MonitorPage';

function makePorts(hubId: string, count: number, occupiedVehicleId: string | null): EvChargingPortDto[] {
  return Array.from({ length: count }, (_, idx) => ({
    portId: `${hubId === 'ev-west-hub' ? 'eva' : 'evb'}-${String(idx + 1).padStart(2, '0')}`,
    hubId,
    chargerTier: idx < 2 ? ('DC_FAST' as const) : ('L2_AC' as const),
    maxPowerKw: idx < 2 ? 50 : 19.2,
    efficiency: 0.92,
    bayX: -20 + idx * 2,
    bayZ: 12,
    bayHeadingRad: 0,
    status: idx === 0 && occupiedVehicleId ? ('CHARGING' as const) : ('AVAILABLE' as const),
    occupyingVehicleId: idx === 0 ? occupiedVehicleId : null,
    deliveredPowerKw: idx === 0 && occupiedVehicleId ? 44.5 : 0,
  }));
}

function makeSimResponse(): CampusSimulationResponse {
  const hubs: EvHubStateDto[] = [
    {
      hubId: 'ev-west-hub',
      displayName: 'EV Hub A',
      ratedPowerKw: 350,
      flexibleLoadRatio: 0.75,
      totalPorts: 16,
      occupiedPorts: 1,
      availablePorts: 15,
      chargingPorts: 1,
      waitingCount: 0,
      livePowerKw: 44.5,
      hubCurtailed: false,
      queueVehicleIds: [],
      ports: makePorts('ev-west-hub', 16, 'ev-101'),
    },
    {
      hubId: 'ev-south-hub',
      displayName: 'EV Hub B',
      ratedPowerKw: 220,
      flexibleLoadRatio: 0.75,
      totalPorts: 10,
      occupiedPorts: 0,
      availablePorts: 10,
      chargingPorts: 0,
      waitingCount: 0,
      livePowerKw: 0,
      hubCurtailed: false,
      queueVehicleIds: [],
      ports: makePorts('ev-south-hub', 10, null),
    },
  ];

  return {
    schemaVersion: '1.6.0',
    runId: 'session:test',
    sequence: 42,
    provenance: 'SIMULATED',
    unitSystem: 'SI',
    isFictionalCampus: true,
    latitudeDeg: 40,
    timezone: 'America/New_York',
    timezoneAbbr: 'EST',
    season: 'WINTER',
    weatherCondition: 'CLEAR',
    dayOfYear: 357,
    timeOfDayMinutes: 720,
    timeLabel: '12:00',
    sunriseMinutes: 438,
    sunsetMinutes: 1002,
    daylightDurationHours: 9.4,
    solarElevationDeg: 26.5,
    solarAzimuthDeg: 180,
    ambientLuxProxy: 0.9,
    isDaylight: true,
    daylightBand: 'DAY',
    outdoorTempC: 3.5,
    occupancyFactor: 0.78,
    hvacLoadFactor: 1.12,
    weatherSolarAttenuation: 1,
    activeTariffUsdPerKwh: 0.14,
    estimatedHourlyCostUsd: 350,
    campusLightingMode: 'AUTO',
    campusLightingDimPct: 100,
    campusRatedNonCoincidentKw: 4975.44,
    campusNonLightingKw: 2500,
    campusBuildingLightingKw: 120,
    campusOutdoorLightingKw: 0,
    campusTotalLightingKw: 120,
    evChargingKw: 44.5,
    campusTotalDemandKw: 2664.5,
    solarGenerationKw: 380,
    netGridImportKw: 2284.5,
    netGridExportKw: 0,
    gridImportCapacityKw: 5000,
    gridCapacityMarginKw: 2715.5,
    campusDoubleCountErrorKw: 0,
    buildings: [
      {
        assetId: 'bld-engineering',
        name: 'Engineering Hall',
        category: 'ACADEMIC',
        ratedLoadKw: 850,
        nonLightingRatedKw: 750,
        nonLightingDemandKw: 480,
        interiorLightingKw: 20,
        exteriorLightingKw: 0,
        totalDemandKw: 500,
        doubleCountErrorKw: 0,
        interiorZoneId: 'z-eng-int',
        exteriorZoneId: 'z-eng-ext',
        feederLinkIds: [],
        provenance: 'SIMULATED',
      },
    ],
    energyAssets: [],
    zones: [],
    assumptions: [],
    evSimulation: {
      schemaVersion: '1.0.0',
      seed: 1001,
      sequence: 42,
      provenance: 'SIMULATED',
      unitSystem: 'SI',
      isTestFixture: false,
      fixtureId: null,
      fixtureLabel: null,
      timeScale: 1,
      totalPorts: 26,
      occupiedPorts: 1,
      chargingPorts: 1,
      waitingCount: 0,
      totalActiveVehicles: 2,
      totalChargingKw: 44.5,
      evEnergyBalanceErrorKw: 0,
      hubs,
      vehicles: [
        {
          vehicleId: 'ev-101',
          displayLabel: 'EV-101',
          category: 'SEDAN',
          modelName: 'Meridian Sedan 75',
          colorHex: '#2f4f6f',
          positionX: -20,
          positionZ: 12,
          headingRad: 0,
          speedMps: 0,
          routeId: 'gate_to_hub_a',
          routeProgress: 1,
          destinationHubId: 'ev-west-hub',
          assignedPortId: 'eva-01',
          queuePosition: null,
          batteryCapacityKwh: 75,
          currentSocPct: 48.5,
          targetSocPct: 80,
          maxChargeRateKw: 50,
          chargingPowerKw: 44.5,
          energyDeliveredKwh: 4.2,
          curtailmentReason: 'NONE',
          arrivedAt: '2026-12-23T16:40:00Z',
          chargingStartedAt: '2026-12-23T16:45:00Z',
          chargingEndedAt: null,
          status: 'CHARGING',
          headlightsOn: false,
          provenance: 'SIMULATED',
        },
        {
          vehicleId: 'ev-102',
          displayLabel: 'EV-102',
          category: 'SUV',
          modelName: 'Summit SUV 90',
          colorHex: '#3e6253',
          positionX: 8,
          positionZ: 24,
          headingRad: 1.5,
          speedMps: 6.4,
          routeId: 'gate_to_hub_b',
          routeProgress: 0.45,
          destinationHubId: 'ev-south-hub',
          assignedPortId: null,
          queuePosition: null,
          batteryCapacityKwh: 90,
          currentSocPct: 35,
          targetSocPct: 80,
          maxChargeRateKw: 50,
          chargingPowerKw: 0,
          energyDeliveredKwh: 0,
          curtailmentReason: 'NONE',
          arrivedAt: '2026-12-23T16:58:00Z',
          chargingStartedAt: null,
          chargingEndedAt: null,
          status: 'EN_ROUTE',
          headlightsOn: false,
          provenance: 'SIMULATED',
        },
      ],
      recentEvents: [
        {
          eventId: 'evt-1',
          sequence: 41,
          occurredAt: '2026-12-23T16:45:00Z',
          eventType: 'CHARGING_STARTED',
          vehicleId: 'ev-101',
          hubId: 'ev-west-hub',
          portId: 'eva-01',
          powerDeltaKw: 44.5,
          summary: 'EV-101 charging at eva-01',
          provenance: 'SIMULATED',
        },
      ],
    },
  };
}

function makeDashboards(grafanaReachable: boolean): ObservabilityDashboardsResponse {
  return {
    schemaVersion: '1.0.0',
    checkedAt: '2026-12-23T17:00:00Z',
    grafanaConfigured: grafanaReachable,
    grafanaReachable,
    publicBaseUrl: 'http://127.0.0.1:3001',
    theme: 'light',
    privateAdminNote: 'Admin UI & internal runtime dashboards require authentication.',
    publicDashboards: [
      {
        id: 'campus-energy',
        title: 'Campus Energy',
        category: 'Energy & Grid',
        description: 'Campus demand, solar PV, grid import, and energy drift.',
        publicPath: '/public-dashboards/e1900001000040008000000000000001?kiosk&theme=light',
      },
      {
        id: 'ev-operations',
        title: 'EV Operations',
        category: 'EV Fleet',
        description: 'Hub power, waiting queues, and EV lifecycle activity.',
        publicPath: '/public-dashboards/e1900002000040008000000000000002?kiosk&theme=light',
      },
      {
        id: 'system-health',
        title: 'System Health',
        category: 'Platform SLA',
        description: 'Service availability and API latency.',
        publicPath: '/public-dashboards/e1900003000040008000000000000003?kiosk&theme=light',
      },
    ],
  };
}

function renderWithClient(
  grafanaReachable: boolean,
  onFocusVehicleInCampus = vi.fn(),
  onNavigate = vi.fn(),
) {
  const sim = makeSimResponse();
  const dash = makeDashboards(grafanaReachable);
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const payload = url.includes('/api/v1/system/dashboards') ? dash : sim;
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return {
    onFocusVehicleInCampus,
    onNavigate,
    ...render(
      <QueryClientProvider client={qc}>
        <MonitorPage
          telemetryStatus="LIVE"
          onNavigate={onNavigate}
          onFocusVehicleInCampus={onFocusVehicleInCampus}
        />
      </QueryClientProvider>,
    ),
  };
}

describe('MonitorPage 5-tab Grafana + interactive twin integration', () => {
  afterEach(() => {
    cleanup();
    resetRendererMetrics();
    vi.restoreAllMocks();
  });

  it('defaults to Live Twin & EV tab with all 26 ports, vehicle filtering, and Follow in 3D navigation', async () => {
    const user = userEvent.setup();
    const { onFocusVehicleInCampus } = renderWithClient(false);

    expect(await screen.findByTestId('monitor-page')).toBeInTheDocument();
    expect(screen.getByTestId('campus-energy-full')).toBeInTheDocument();
    expect(screen.getAllByTestId(/^port-tile-/)).toHaveLength(26);

    // Filter EV list by search + status
    await user.type(screen.getByLabelText(/Filter active vehicles/i), 'Summit');
    expect(screen.getByText('EV-102')).toBeInTheDocument();
    expect(screen.queryByText('EV-101')).not.toBeInTheDocument();

    // Clear search and select EV-101 from port tile to trigger 3D Follow
    await user.clear(screen.getByLabelText(/Filter active vehicles/i));
    await user.click(screen.getByTestId('port-tile-eva-01'));
    expect(await screen.findByTestId('monitor-selected-vehicle')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Follow in 3D Campus/i }));
    expect(onFocusVehicleInCampus).toHaveBeenCalledWith('ev-101');
  });

  it('renders honest offline Grafana notice when overlay is not running and avoids duplicate React system charts', async () => {
    const user = userEvent.setup();
    renderWithClient(false);

    await screen.findByTestId('monitor-page');
    await user.click(screen.getByTestId('monitor-tab-campus-energy'));
    expect(await screen.findByTestId('grafana-offline-campus-energy')).toBeInTheDocument();

    await user.click(screen.getByTestId('monitor-tab-system-health'));
    expect(await screen.findByTestId('grafana-offline-system-health')).toBeInTheDocument();
    expect(screen.getByText(/Spring Boot & JVM Performance/i)).toBeInTheDocument();
  });

  it('embeds public-safe Grafana OSS Light-Theme iframes when Grafana is reachable and preserves 3D Renderer diagnostics tab', async () => {
    const user = userEvent.setup();
    renderWithClient(true);

    await screen.findByTestId('monitor-page');
    await user.click(screen.getByTestId('monitor-tab-ev-operations'));
    const iframe = await screen.findByTitle(/EV Operations — Grafana OSS Public Dashboard/i);
    expect(iframe).toHaveAttribute(
      'src',
      'http://127.0.0.1:3001/public-dashboards/e1900002000040008000000000000002?kiosk&theme=light',
    );

    await user.click(screen.getByTestId('monitor-tab-renderer'));
    expect(await screen.findByTestId('monitor-renderer-diagnostics')).toBeInTheDocument();
    expect(screen.getByTestId('renderer-availability-badge')).toHaveTextContent(/Idle · No Samples Yet/i);

    recordRendererFrameSample({
      renderMode: 'Unified Adaptive',
      gpuRenderer: 'Test Metal GPU',
      frameDeltaMs: 16.6,
      drawCalls: 700,
      triangles: 900000,
      geometries: 290,
      textures: 70,
      programs: 50,
    });
    expect(await screen.findByText(/Last Recorded · Idle/i)).toBeInTheDocument();

    markRendererUnavailable('WebGL disabled in headless test');
    await waitFor(() => {
  expect(screen.getByTestId('renderer-availability-badge'))
    .toHaveTextContent(/WebGL Unavailable/i);
});
   
  });
});
