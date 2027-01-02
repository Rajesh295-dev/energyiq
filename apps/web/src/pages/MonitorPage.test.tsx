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
import { App } from '../app/App';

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
        publicPath: '/public-dashboards/e1900001000040008000000000000001?kiosk&theme=dark',
      },
      {
        id: 'ev-operations',
        title: 'EV Operations',
        category: 'EV Fleet',
        description: 'Hub power, waiting queues, and EV lifecycle activity.',
        publicPath: '/public-dashboards/e1900002000040008000000000000002?kiosk&theme=dark',
      },
      {
        id: 'system-health',
        title: 'System Health',
        category: 'Platform SLA',
        description: 'Service availability and API latency.',
        publicPath: '/public-dashboards/e1900003000040008000000000000003?kiosk&theme=dark',
      },
      {
        id: 'ai-observability',
        title: 'AI Observability',
        category: 'LLMOps & AI',
        description: 'AI Engine request performance, tokens, resources, and optimization impact.',
        publicPath: '/public-dashboards/e1900004000040008000000000000004?kiosk&theme=dark',
      },
    ],
  };
}

function renderWithClient(
  grafanaReachable: boolean,
  onFocusVehicleInCampus = vi.fn(),
  onNavigate = vi.fn(),
  evFixturesEnabled = true,
) {
  const sim = makeSimResponse();
  const dash = makeDashboards(grafanaReachable);
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/api/v1/sessions')) {
      return new Response(
        JSON.stringify({ sessionId: 's-monitor-test', sessionToken: 'st_monitor_test_token_001' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    const payload = url.includes('/api/v1/system/dashboards')
      ? dash
      : url.includes('/api/v1/system/status')
        ? {
            schemaVersion: '1.0.0',
            overallStatus: 'UP',
            checkedAt: '2026-12-25T00:00:00Z',
            dataClassification: 'OPERATIONAL_STATUS',
            evFixturesEnabled,
            services: [
              { service: 'core-api', status: 'UP', latencyMs: 1, checkedAt: '2026-12-25T00:00:00Z', message: 'Core API operational.' },
              { service: 'database', status: 'UP', latencyMs: 2, checkedAt: '2026-12-25T00:00:00Z', message: 'Database connection valid.' },
              { service: 'ai-engine', status: 'UP', latencyMs: 4, checkedAt: '2026-12-25T00:00:00Z', message: 'Ready.' },
            ],
          }
        : sim;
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

  it('defaults to System Health and supports Live Twin & EV with all 26 ports, vehicle filtering, and Follow in 3D navigation', async () => {
    const user = userEvent.setup();
    const { onFocusVehicleInCampus } = renderWithClient(false);

    expect(await screen.findByTestId('monitor-page')).toBeInTheDocument();
    expect(screen.getByTestId('monitor-tab-system-health')).toHaveAttribute('aria-selected', 'true');

    // Verify exact tab order: System Health -> AI Observability -> Campus Energy -> EV Operations -> Live Twin & EV -> 3D Renderer
    const tabLabels = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(tabLabels).toEqual([
      'System Health',
      'AI Observability',
      'Campus Energy',
      'EV Operations',
      'Live Twin & EV',
      '3D Renderer',
    ]);

    await user.click(screen.getByTestId('monitor-tab-twin'));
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
    await user.click(screen.getByTestId('monitor-tab-ai-observability'));
    expect(await screen.findByTestId('grafana-offline-ai-observability')).toBeInTheDocument();

    await user.click(screen.getByTestId('monitor-tab-campus-energy'));
    expect(await screen.findByTestId('grafana-offline-campus-energy')).toBeInTheDocument();

    await user.click(screen.getByTestId('monitor-tab-system-health'));
    expect(await screen.findByTestId('grafana-offline-system-health')).toBeInTheDocument();
    expect(screen.getByText(/Spring Boot & JVM Performance/i)).toBeInTheDocument();
  });

  it('embeds public-safe Grafana OSS dark-theme iframes when Grafana is reachable and preserves 3D Renderer diagnostics tab', async () => {
    const user = userEvent.setup();
    renderWithClient(true);

    await screen.findByTestId('monitor-page');
    expect(screen.queryByRole('heading', { name: /Live Monitor/i })).not.toBeInTheDocument();

    // Keyboard navigation works across ordered tabs (System Health -> AI Observability -> Campus Energy -> EV Operations -> Live Twin & EV -> 3D Renderer)
    const healthTab = screen.getByTestId('monitor-tab-system-health');
    healthTab.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByTestId('monitor-tab-ai-observability')).toHaveAttribute('aria-selected', 'true');
    const aiIframe = await screen.findByTitle(/AI Observability — Grafana OSS Public Dashboard/i);
    expect(aiIframe).toHaveAttribute(
      'src',
      'http://127.0.0.1:3001/public-dashboards/e1900004000040008000000000000004?kiosk&theme=dark',
    );
    await user.keyboard('{ArrowRight}');
    expect(screen.getByTestId('monitor-tab-campus-energy')).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowRight}');
    expect(screen.getByTestId('monitor-tab-ev-operations')).toHaveAttribute('aria-selected', 'true');

    await user.click(screen.getByTestId('monitor-tab-twin'));
    expect(screen.getByText(/Visitor Session Scope/i)).toBeInTheDocument();

    await user.click(screen.getByTestId('monitor-tab-ev-operations'));
    expect(await screen.findByRole('button', { name: /Fullscreen/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open in Grafana/i })).toBeInTheDocument();
    expect(screen.getByText(/^Aggregated simulation data$/i)).toBeInTheDocument();
    const iframe = await screen.findByTitle(/EV Operations — Grafana OSS Public Dashboard/i);
    expect(iframe).toHaveAttribute(
      'src',
      'http://127.0.0.1:3001/public-dashboards/e1900002000040008000000000000002?kiosk&theme=dark',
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

  it('uses the shared campus header on /monitor and allows changing season, weather, and day/night without leaving Monitor', async () => {
    const user = userEvent.setup();
    let currentSim = makeSimResponse();
    const dash = makeDashboards(false);
    const patchPayloads: Array<Record<string, unknown>> = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/sessions')) {
        return new Response(
          JSON.stringify({ sessionId: 's-monitor-test', sessionToken: 'st_monitor_test_token_002' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/v1/simulation/campus') && !url.includes('/reset') && init?.method === 'PUT') {
        const body = typeof init.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
        patchPayloads.push(body);
        currentSim = {
          ...currentSim,
          ...(body as Partial<CampusSimulationResponse>),
          sequence: currentSim.sequence + 1,
        };
        return new Response(JSON.stringify(currentSim), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const payload = url.includes('/api/v1/system/dashboards')
        ? dash
        : url.includes('/api/v1/system/status')
          ? {
              schemaVersion: '1.0.0',
              overallStatus: 'UP',
              checkedAt: '2026-12-25T00:00:00Z',
              provenance: 'OPERATIONAL_STATUS',
              services: [],
            }
          : url.includes('/api/v1/campus') && !url.includes('/simulation/')
            ? { id: 'gautam-university', name: 'Gautam University', isFictional: true, provenance: 'SIMULATED', assetCount: 14, linkCount: 14, scenarioCount: 7 }
            : currentSim;
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    window.history.pushState({}, '', '/monitor');
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <App />
      </QueryClientProvider>,
    );

    expect(await screen.findByTestId('monitor-page')).toBeInTheDocument();
    expect(screen.queryByTestId('monitor-header')).not.toBeInTheDocument();
    expect(await screen.findByText('Gautam University')).toBeInTheDocument();
    expect(screen.getByText(/SIMULATED ·/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Season')).toBeInTheDocument();
    expect(screen.getByLabelText('Weather')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Day' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Night' })).toBeInTheDocument();

    // All 6 Monitor sub-navigation tabs remain intact
    expect(screen.getByTestId('monitor-tab-ai-observability')).toBeInTheDocument();
    expect(screen.getByTestId('monitor-tab-twin')).toBeInTheDocument();
    expect(screen.getByTestId('monitor-tab-campus-energy')).toBeInTheDocument();
    expect(screen.getByTestId('monitor-tab-ev-operations')).toBeInTheDocument();
    expect(screen.getByTestId('monitor-tab-system-health')).toBeInTheDocument();
    expect(screen.getByTestId('monitor-tab-renderer')).toBeInTheDocument();

    // Changing season, weather, and day/night updates simulation in place without leaving /monitor
    await user.selectOptions(screen.getByLabelText('Season'), 'WINTER');
    await user.selectOptions(screen.getByLabelText('Weather'), 'RAIN');
    await user.click(screen.getByRole('button', { name: 'Night' }));

    await waitFor(() => {
      expect(patchPayloads).toEqual([
        { season: 'WINTER' },
        { weatherCondition: 'RAIN' },
        { timeOfDayMinutes: 1320 },
      ]);
    });
    expect(window.location.pathname).toBe('/monitor');
    expect(screen.getByTestId('monitor-page')).toBeInTheDocument();

    // Primary nav contains Campus, Assets, Monitor (no Operations)
    expect(screen.getByRole('link', { name: 'Campus' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Assets' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Monitor' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Operations' })).not.toBeInTheDocument();

    // System Health tab renders compact System Readiness bar with Diagnostics toggle
    await user.click(screen.getByTestId('monitor-tab-system-health'));
    expect(await screen.findByRole('heading', { name: /System Readiness/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Refresh status/i })).toBeInTheDocument();
    const diagBtn = screen.getByRole('button', { name: /Diagnostics/i });
    expect(diagBtn).toHaveAttribute('aria-expanded', 'false');
    await user.click(diagBtn);
    expect(screen.getByRole('button', { name: /Hide details/i })).toHaveAttribute('aria-expanded', 'true');

    window.history.pushState({}, '', '/');
  });

  it('redirects legacy /operations route to /monitor?tab=system-health with System Health active', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/sessions')) {
        return new Response(
          JSON.stringify({ sessionId: 's-monitor-test', sessionToken: 'st_monitor_test_token_003' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      const payload = url.includes('/api/v1/system/dashboards')
        ? makeDashboards(false)
        : url.includes('/api/v1/system/status')
          ? {
              schemaVersion: '1.0.0',
              overallStatus: 'DEGRADED',
              checkedAt: '2026-12-25T00:00:00Z',
              dataClassification: 'OPERATIONAL_STATUS',
              services: [
                { service: 'core-api', status: 'UP', latencyMs: 1, checkedAt: '2026-12-25T00:00:00Z', message: 'Core API operational.' },
                { service: 'database', status: 'UP', latencyMs: 2, checkedAt: '2026-12-25T00:00:00Z', message: 'Database connection valid.' },
                { service: 'ai-engine', status: 'DEGRADED', latencyMs: 0, checkedAt: '2026-12-25T00:00:00Z', message: 'AI service unavailable.' },
              ],
            }
          : url.includes('/api/v1/campus') && !url.includes('/simulation/')
            ? { id: 'gautam-university', name: 'Gautam University', isFictional: true, provenance: 'SIMULATED', assetCount: 14, linkCount: 14, scenarioCount: 7 }
            : makeSimResponse();
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    window.history.pushState({}, '', '/operations');
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <App />
      </QueryClientProvider>,
    );

    expect(await screen.findByTestId('monitor-page')).toBeInTheDocument();
    await waitFor(() => {
      expect(window.location.pathname).toBe('/monitor');
      expect(window.location.search).toBe('?tab=system-health');
      expect(screen.getByTestId('monitor-tab-system-health')).toHaveAttribute('aria-selected', 'true');
      expect(screen.getAllByText('DEGRADED').length).toBeGreaterThanOrEqual(2);
    });

    window.history.pushState({}, '', '/');
  });

  it('hides QA deterministic fixture controls when backend reports evFixturesEnabled=false', async () => {
    const user = userEvent.setup();
    renderWithClient(false, vi.fn(), vi.fn(), false);
    await user.click(screen.getByTestId('monitor-tab-twin'));
    expect(await screen.findByTestId('monitor-panel-twin')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText(/Deterministic Test Fixtures/i)).not.toBeInTheDocument();
    });
  });

  it('fails closed instead of embedding an unregistered Grafana token when catalog omits ai-observability', async () => {
    const user = userEvent.setup();
    const partialDash = makeDashboards(true);
    partialDash.publicDashboards = partialDash.publicDashboards.filter(
      (d) => d.id !== 'ai-observability',
    );
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/sessions')) {
        return new Response(
          JSON.stringify({ sessionId: 's-monitor-test', sessionToken: 'st_monitor_test_token_004' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      const payload = url.includes('/api/v1/system/dashboards')
        ? partialDash
        : url.includes('/api/v1/system/status')
          ? {
              schemaVersion: '1.0.0',
              overallStatus: 'UP',
              checkedAt: '2026-12-25T00:00:00Z',
              dataClassification: 'OPERATIONAL_STATUS',
              evFixturesEnabled: false,
              services: [],
            }
          : makeSimResponse();
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MonitorPage telemetryStatus="LIVE" />
      </QueryClientProvider>,
    );

    await user.click(await screen.findByTestId('monitor-tab-ai-observability'));
    expect(await screen.findByTestId('grafana-offline-ai-observability')).toBeInTheDocument();
    expect(screen.getByText(/not yet enabled on the running backend/i)).toBeInTheDocument();
    expect(
      screen.queryByTitle(/AI Observability — Grafana OSS Public Dashboard/i),
    ).not.toBeInTheDocument();
  });
});
