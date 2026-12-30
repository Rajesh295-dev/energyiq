import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { App } from '../../../app/App';
import { CampusFallback2D } from '../fallback/CampusFallback2D';
import { resolveSeasonVisuals } from '../environment/seasons';
import type { CampusSimulationResponse, EvChargingPortDto, EvVehicleStateDto } from '../../../types/api';

function makePorts(hubId: 'ev-west-hub' | 'ev-south-hub', count: number, prefix: string): EvChargingPortDto[] {
  return Array.from({ length: count }, (_, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const isDc = idx >= count - 2;
    return {
      portId: `${prefix}-${num}`,
      hubId,
      chargerTier: isDc ? 'DC_FAST' : 'L2_AC',
      maxPowerKw: isDc ? 50 : 19.2,
      efficiency: isDc ? 0.9 : 0.92,
      bayX: -30 + idx * 2,
      bayZ: 12,
      bayHeadingRad: 0,
      status: idx === 0 ? 'CHARGING' : 'AVAILABLE',
      occupyingVehicleId: idx === 0 ? `ev-${prefix}-1` : null,
      deliveredPowerKw: idx === 0 ? 19.2 : 0,
    };
  });
}

function makeVehicles(count: number): EvVehicleStateDto[] {
  return Array.from({ length: count }, (_, i) => ({
    vehicleId: `ev-10${i}`,
    displayLabel: `EV-10${i}`,
    category: 'SEDAN',
    modelName: 'Meridian Sedan 75',
    colorHex: '#2f4f6f',
    status: i === 0 ? 'WAITING' : i === 1 ? 'EN_ROUTE' : i === 2 ? 'DEPARTING' : 'CHARGING',
    positionX: 0 + i * 2,
    positionZ: 30,
    headingRad: 0,
    speedMps: i === 1 ? 6.2 : 0,
    routeId: 'entrance_to_ev_hub_a',
    routeProgress: 0.4,
    destinationHubId: i % 2 === 0 ? 'ev-west-hub' : 'ev-south-hub',
    assignedPortId: i >= 3 ? `eva-0${Math.min(9, i)}` : null,
    queuePosition: i === 0 ? 1 : null,
    batteryCapacityKwh: 75,
    currentSocPct: 54,
    targetSocPct: 80,
    maxChargeRateKw: 11,
    chargingPowerKw: i >= 3 ? 11 : 0,
    energyDeliveredKwh: 4.2,
    curtailmentReason: 'NONE',
    arrivedAt: '2026-12-22T17:00:00Z',
    chargingStartedAt: i >= 3 ? '2026-12-22T17:05:00Z' : null,
    chargingEndedAt: null,
    headlightsOn: false,
    provenance: 'SIMULATED',
  }));
}

function makeSim(isTestFixture = false): CampusSimulationResponse {
  const portsA = makePorts('ev-west-hub', 16, 'eva');
  const portsB = makePorts('ev-south-hub', 10, 'evb');
  return {
    schemaVersion: '1.5.0',
    runId: 'run-p3a',
    sequence: 12,
    provenance: 'SIMULATED',
    unitSystem: 'SI',
    isFictionalCampus: true,
    latitudeDeg: 40,
    timezone: 'America/New_York',
    simulationMode: 'LIVE',
    weatherSource: 'SIMULATED_FALLBACK',
    season: 'SPRING',
    weatherCondition: 'CLEAR',
    dayOfYear: 110,
    timeOfDayMinutes: 720,
    timeLabel: '12:00',
    sunriseMinutes: 360,
    sunsetMinutes: 1080,
    daylightDurationHours: 12,
    solarElevationDeg: 55,
    solarAzimuthDeg: 180,
    ambientLuxProxy: 0.9,
    isDaylight: true,
    daylightBand: 'DAY',
    outdoorTempC: 18,
    occupancyFactor: 0.75,
    hvacLoadFactor: 0.5,
    weatherSolarAttenuation: 1,
    activeTariffUsdPerKwh: 0.14,
    estimatedHourlyCostUsd: 190,
    campusLightingMode: 'AUTO',
    campusLightingDimPct: 0,
    campusRatedNonCoincidentKw: 4975.44,
    campusNonLightingKw: 1500,
    campusBuildingLightingKw: 120,
    campusOutdoorLightingKw: 0,
    campusTotalLightingKw: 120,
    evChargingKw: 38.4,
    campusTotalDemandKw: 1658.4,
    solarGenerationKw: 420,
    netGridImportKw: 1238.4,
    netGridExportKw: 0,
    gridImportCapacityKw: 5000,
    gridCapacityMarginKw: 3761.6,
    campusDoubleCountErrorKw: 0,
    buildings: [
      {
        assetId: 'bld-engineering',
        name: 'Raman Engineering Hall',
        category: 'ACADEMIC',
        ratedLoadKw: 850,
        nonLightingRatedKw: 697,
        nonLightingDemandKw: 520,
        interiorLightingKw: 60,
        exteriorLightingKw: 0,
        totalDemandKw: 580,
        doubleCountErrorKw: 0,
        interiorZoneId: 'lzn-eng-interior',
        exteriorZoneId: 'lzn-eng-exterior',
        feederLinkIds: ['lnk-eng'],
        provenance: 'SIMULATED',
      },
      {
        assetId: 'bld-library',
        name: 'Central Knowledge Library',
        category: 'LIBRARY',
        ratedLoadKw: 420,
        nonLightingRatedKw: 314,
        nonLightingDemandKw: 220,
        interiorLightingKw: 60,
        exteriorLightingKw: 0,
        totalDemandKw: 280,
        doubleCountErrorKw: 0,
        interiorZoneId: 'lzn-lib-interior',
        exteriorZoneId: 'lzn-lib-exterior',
        feederLinkIds: ['lnk-lib'],
        provenance: 'SIMULATED',
      },
    ],
    energyAssets: [
      {
        assetId: 'solar-west-canopy',
        name: 'West Parking Solar Canopy',
        category: 'SOLAR_PV',
        ratedCapacityLabel: '550 kW DC',
        currentPowerKw: 420,
        detailNote: 'Active PV',
        feederLinkIds: ['lnk-solar'],
        provenance: 'SIMULATED',
      },
      {
        assetId: 'bess-central-01',
        name: 'Central Battery Storage',
        category: 'BATTERY_STORAGE',
        ratedCapacityLabel: '2000 kWh / 500 kW',
        currentPowerKw: 0,
        detailNote: 'SoC 50% (seeded initial state — stationary in Phase 3A)',
        feederLinkIds: ['lnk-bess'],
        provenance: 'SIMULATED',
      },
      {
        assetId: 'ev-west-hub',
        name: 'EV Hub A',
        category: 'EV_CHARGING',
        ratedCapacityLabel: '350 kW / 16 ports',
        currentPowerKw: 19.2,
        detailNote: 'Live',
        feederLinkIds: ['lnk-eva'],
        provenance: 'SIMULATED',
      },
    ],
    zones: [
      {
        zoneId: 'lzn-lib-interior',
        assetId: 'bld-library',
        name: 'Library Interior',
        zoneType: 'INTERIOR',
        feederLinkId: 'lnk-lib',
        fixtureCount: 420,
        fixtureRatedW: 200,
        ratedPowerKw: 84,
        overrideMode: 'AUTO',
        dimOverridePct: null,
        isManualOverride: false,
        effectiveMode: 'ON',
        activeDimPct: 70,
        activePowerKw: 60,
        triggerReason: 'OCCUPANCY_DAYLIGHT',
        provenance: 'SIMULATED',
      },
      {
        zoneId: 'lzn-lib-exterior',
        assetId: 'bld-library',
        name: 'Library Exterior',
        zoneType: 'EXTERIOR',
        feederLinkId: 'lnk-lib',
        fixtureCount: 110,
        fixtureRatedW: 200,
        ratedPowerKw: 22,
        overrideMode: 'AUTO',
        dimOverridePct: null,
        isManualOverride: false,
        effectiveMode: 'OFF',
        activeDimPct: 0,
        activePowerKw: 0,
        triggerReason: 'DAYLIGHT_SUFFICIENT',
        provenance: 'SIMULATED',
      },
    ],
    evSimulation: {
      schemaVersion: '1.0.0',
      seed: 4242,
      sequence: 12,
      provenance: 'SIMULATED',
      unitSystem: 'SI',
      isTestFixture,
      fixtureId: isTestFixture ? 'full-lifecycle-single' : null,
      fixtureLabel: isTestFixture ? 'SIMULATED TEST FIXTURE · ACCELERATED' : null,
      timeScale: isTestFixture ? 10 : 1,
      totalPorts: 26,
      occupiedPorts: 2,
      chargingPorts: 2,
      waitingCount: 1,
      totalChargingKw: 38.4,
      totalActiveVehicles: 8,
      evEnergyBalanceErrorKw: 0,
      hubs: [
        {
          hubId: 'ev-west-hub',
          displayName: 'EV Hub A',
          ratedPowerKw: 350,
          totalPorts: 16,
          occupiedPorts: 1,
          chargingPorts: 1,
          availablePorts: 15,
          waitingCount: 1,
          livePowerKw: 19.2,
          flexibleLoadRatio: 0.7,
          hubCurtailed: false,
          ports: portsA,
          queueVehicleIds: ['ev-100'],
        },
        {
          hubId: 'ev-south-hub',
          displayName: 'EV Hub B',
          ratedPowerKw: 220,
          totalPorts: 10,
          occupiedPorts: 1,
          chargingPorts: 1,
          availablePorts: 9,
          waitingCount: 0,
          livePowerKw: 19.2,
          flexibleLoadRatio: 0.65,
          hubCurtailed: false,
          ports: portsB,
          queueVehicleIds: [],
        },
      ],
      vehicles: makeVehicles(8),
      recentEvents: [
        {
          eventId: 'evt-1',
          sequence: 12,
          eventType: 'VEHICLE_QUEUED',
          vehicleId: 'ev-100',
          hubId: 'ev-west-hub',
          portId: null,
          summary: 'EV-100 waiting (#1) at EV Hub A',
          powerDeltaKw: 0,
          occurredAt: '2026-12-22T17:00:00Z',
          provenance: 'SIMULATED',
        },
      ],
    },
    assumptions: [],
  };
}

function mockFetch(sim: CampusSimulationResponse) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('/api/v1/sessions')) {
      return new Response(
        JSON.stringify({ sessionId: 's-ev-twin-test', sessionToken: 'st_ev_twin_token_001' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.includes('/api/v1/campus')) {
      return new Response(
        JSON.stringify({ id: 'gautam-university', name: 'Gautam University', isFictional: true, provenance: 'SIMULATED', assetCount: 14, linkCount: 14, scenarioCount: 7 }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.includes('/api/v1/system/status')) {
      return new Response(
        JSON.stringify({ overallStatus: 'UP', services: [], checkedAt: '2026-12-22T17:00:00Z', correlationId: 't-1' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.includes('/cities')) {
      return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify(sim), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
}

function renderApp(path: string) {
  window.history.pushState(null, '', path);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <App />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Phase 3A EV twin homepage, Monitor page, inline accordion & fixture honesty', () => {
  it('renders unified top energy overview, Buildings dropdown, Solar/Battery, and diverse Live EV Activity (<= 6) with Monitor link', async () => {
    const fetchSpy = mockFetch(makeSim(false));
    const user = userEvent.setup();
    renderApp('/');

    const sidebar = await screen.findByRole('complementary');
    expect(sidebar.className).toContain('overflow-y-auto');

    // 1. Top integrated energy overview under Live campus activity (zero redundant Campus · Energy Activity card)
    const energyTop = within(sidebar).getByTestId('campus-energy-integrated');
    expect(within(energyTop).getByRole('heading', { name: 'Live campus activity' })).toBeInTheDocument();
    expect(within(energyTop).getByText('NORMAL')).toBeInTheDocument();
    expect(within(energyTop).getByRole('progressbar', { name: /Campus grid capacity utilization/i })).toBeInTheDocument();
    expect(within(energyTop).getByText(/Available/i)).toBeInTheDocument();
    expect(within(sidebar).queryByRole('heading', { name: /Campus · Energy Activity/i })).not.toBeInTheDocument();

    // 2. Consolidated Buildings (collapsed by default w/ occupancy badge), Solar array (collapsed), Battery (collapsed)
    const accordionList = within(sidebar).getByTestId('asset-accordion-list');
    expect(within(accordionList).queryByRole('button', { name: /^Engineering Hall/i })).not.toBeInTheDocument();
    expect(within(accordionList).queryByRole('button', { name: /^Library/i })).not.toBeInTheDocument();
    expect(within(accordionList).queryByRole('button', { name: /^EV hub/i })).not.toBeInTheDocument();
    const buildingsToggle = within(accordionList).getByRole('button', { name: /Buildings/i });
    expect(buildingsToggle).toHaveAttribute('aria-expanded', 'false');
    expect(within(buildingsToggle).getByText(/2\/2 OCC\./i)).toBeInTheDocument();
    expect(within(sidebar).queryByRole('combobox', { name: 'Select building' })).not.toBeInTheDocument();
    expect(within(accordionList).getByRole('button', { name: /Solar array/i })).toHaveAttribute('aria-expanded', 'false');
    expect(within(accordionList).getByRole('button', { name: /Battery/i })).toHaveAttribute('aria-expanded', 'false');

    // Expanding Buildings reveals All Buildings dropdown + 8 campus buildings in exact reconciled order
    await user.click(buildingsToggle);
    expect(buildingsToggle).toHaveAttribute('aria-expanded', 'true');
    const bldRegion = await within(sidebar).findByRole('region', { name: 'Buildings details' });
    const selector = within(bldRegion).getByRole('combobox', { name: 'Select building' });
    expect(selector).toHaveValue('ALL');
    const optionLabels = within(selector)
      .getAllByRole('option')
      .map((opt) => opt.textContent);
    expect(optionLabels).toEqual([
      'All Buildings',
      'Administration Hall',
      'Engineering Hall',
      'Science & Mathematics Complex',
      'Research Laboratory',
      'Library',
      'Residence Hall North',
      'Residence Hall South',
      'Sports Center',
    ]);

    // Default All Buildings aggregate summary shows combined load, utilization, occupied count, and interior/exterior lighting statuses
    const summary = within(bldRegion).getByTestId('all-buildings-summary');
    expect(within(summary).getByText('860.0 kW')).toBeInTheDocument();
    expect(within(summary).getByText(/68% of 1,270 kW/)).toBeInTheDocument();
    expect(within(summary).getByText(/2\/2 \(OCCUPIED\)/)).toBeInTheDocument();
    expect(within(summary).getByText(/1\/2 ON/)).toBeInTheDocument();
    expect(within(summary).getByText(/0\/2 ON/)).toBeInTheDocument();

    // Selecting Library renders individual inspector directly beneath dropdown with zero duplicate heading/status badge
    await user.selectOptions(selector, 'bld-library');
    const bldInspector = await within(bldRegion).findByTestId('selected-building-inspector');
    expect(within(bldInspector).queryByRole('heading', { name: 'Library' })).not.toBeInTheDocument();
    expect(within(bldInspector).queryByText('LIGHTS ON')).not.toBeInTheDocument();
    expect(within(bldInspector).getByRole('switch', { name: /Interior Lighting switch/i })).toBeInTheDocument();
    expect(within(bldInspector).getByRole('switch', { name: /Exterior Lighting switch/i })).toBeInTheDocument();
    expect(within(bldInspector).getByRole('button', { name: /Show lighting modes/i })).toBeInTheDocument();

    // Returning to All Buildings triggers ZERO bulk lighting PUT mutations
    const putCallsBefore = fetchSpy.mock.calls.filter(([, init]) => init?.method === 'PUT').length;
    await user.selectOptions(selector, 'ALL');
    expect(await within(bldRegion).findByTestId('all-buildings-summary')).toBeInTheDocument();
    const putCallsAfter = fetchSpy.mock.calls.filter(([, init]) => init?.method === 'PUT').length;
    expect(putCallsAfter).toBe(putCallsBefore);

    // 3. Unified Live EV Activity (expanded by default), 16 + 10 port segments, combined kW, <= 6 diverse vehicles, Monitor link
    const evPanel = within(sidebar).getByTestId('live-ev-activity-panel');
    const evToggle = within(evPanel).getByRole('button', { name: /Live EV Activity/i });
    expect(evToggle).toHaveAttribute('aria-expanded', 'true');
    expect(within(evPanel).getByTestId('hub-segments-ev-west-hub').children).toHaveLength(16);
    expect(within(evPanel).getByTestId('hub-segments-ev-south-hub').children).toHaveLength(10);
    expect(within(evPanel).getByText('38.4 kW')).toBeInTheDocument();
    const evRows = within(evPanel).getAllByTestId('live-ev-activity-row');
    expect(evRows).toHaveLength(6);
    // Diverse lifecycle coverage (WAITING, EN_ROUTE, CHARGING, DEPARTING) rather than only waiting
    expect(within(evPanel).getByText('EN ROUTE')).toBeInTheDocument();
    expect(within(evPanel).getByText('WAITING')).toBeInTheDocument();
    expect(within(evPanel).getByText('DEPARTING')).toBeInTheDocument();
    expect(within(evPanel).getAllByText('CHARGING').length).toBeGreaterThanOrEqual(1);

    // Selecting a vehicle surfaces inline detail strip inside Live EV Activity
    await user.click(within(evPanel).getByRole('button', { name: /EV-100/i }));
    expect(await within(evPanel).findByTestId('selected-vehicle-detail')).toBeInTheDocument();

    // Outdoor lighting footer preserved
    expect(within(sidebar).getByRole('button', { name: /Outdoor lighting/i })).toBeInTheDocument();

    // Fixture banner MUST be hidden during live mode
    expect(screen.queryByTestId('ev-fixture-banner')).not.toBeInTheDocument();

    // View all vehicles in Monitor link navigates cleanly to /monitor
    await user.click(within(evPanel).getByRole('link', { name: /View all vehicles in Monitor/i }));
    expect(await screen.findByTestId('monitor-page')).toBeInTheDocument();
  });

  it('shows Monitor page with full chart & all 26 charging ports, removes Operations from nav, and displays fixture banner only when active', async () => {
    mockFetch(makeSim(true));
    const user = userEvent.setup();
    renderApp('/monitor');

    expect(await screen.findByTestId('ev-fixture-banner')).toBeInTheDocument();
    expect(await screen.findByTestId('monitor-page')).toBeInTheDocument();
    await user.click(screen.getByTestId('monitor-tab-twin'));
    expect(screen.getByText(/Visitor Session Scope/i)).toBeInTheDocument();
    expect(screen.getByTestId('campus-energy-full')).toBeInTheDocument();
    expect(screen.getByTestId('monitor-hub-ev-west-hub')).toBeInTheDocument();
    expect(screen.getByTestId('monitor-hub-ev-south-hub')).toBeInTheDocument();
    expect(screen.getAllByTestId(/^port-tile-/)).toHaveLength(26);

    // Primary nav omits Operations; System Health tab preserves readiness view
    expect(screen.queryByRole('link', { name: 'Operations' })).not.toBeInTheDocument();
    await user.click(screen.getByTestId('monitor-tab-system-health'));
    expect(await screen.findByRole('heading', { name: /System Readiness/i })).toBeInTheDocument();
  });

  it('renders synchronized vehicle markers in the accessible 2D fallback', () => {
    const vehicles = makeVehicles(2);
    const onSelectVehicle = vi.fn();
    render(
      <CampusFallback2D
        isNight={true}
        timeLabel="22:00"
        seasonLabel="Spring"
        seasonPalette={resolveSeasonVisuals('SPRING', 'CLEAR')}
        zoneDims={{}}
        evVehicles={vehicles}
        selectedVehicleId={null}
        onSelectVehicle={onSelectVehicle}
        selectedId={null}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByTestId('campus-fallback-2d')).toBeInTheDocument();
    expect(screen.getByLabelText(/EV-100/i)).toBeInTheDocument();
  });
});
