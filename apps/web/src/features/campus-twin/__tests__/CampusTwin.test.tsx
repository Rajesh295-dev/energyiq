import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from '../../../app/App';
import type { CampusSimulationResponse, Season, WeatherCondition } from '../../../types/api';

function makeSim(overrides: {
  season?: Season;
  weather?: WeatherCondition;
  timeOfDayMinutes?: number;
  campusLightingMode?: 'AUTO' | 'ON' | 'OFF' | 'DIM';
  zoneOverrides?: Record<string, 'AUTO' | 'ON' | 'OFF' | 'DIM'>;
  simulationMode?: 'LIVE' | 'EXPLORE';
  timezone?: string;
  hemisphere?: 'NORTH' | 'SOUTH';
} = {}): CampusSimulationResponse {
  const season = overrides.season ?? 'SPRING';
  const weather = overrides.weather ?? 'CLEAR';
  const time = overrides.timeOfDayMinutes ?? 720;
  const mode = overrides.campusLightingMode ?? 'AUTO';
  const simMode = overrides.simulationMode ?? 'LIVE';
  const isNight = time >= 1200 || time < 300;
  const ov = overrides.zoneOverrides ?? {};

  const libMode = ov['lzn-lib-interior'] ?? mode;
  const libIntKw = libMode === 'OFF' ? 0 : libMode === 'ON' ? 84 : libMode === 'DIM' ? 42 : isNight ? 84 : 54.6;
  const engIntKw = mode === 'OFF' ? 0 : mode === 'ON' ? 136 : mode === 'DIM' ? 68 : isNight ? 13.6 : 88.4;
  const streetKw = mode === 'OFF' ? 0 : mode === 'ON' ? 24 : mode === 'DIM' ? 12 : isNight ? 24 : 0;
  const temp = season === 'SUMMER' ? 29.0 : season === 'WINTER' ? 1.0 : season === 'FALL' ? 16.0 : 15.0;
  const solarKw = isNight ? 0 : season === 'SUMMER' ? 920 : season === 'WINTER' ? 480 : 760;
  const bldLitKw = Number((libIntKw + engIntKw).toFixed(1));
  const nonLightKw = 2100;
  const evKw = 180;
  const totalDemandKw = Number((nonLightKw + evKw + bldLitKw + streetKw).toFixed(1));

  return {
    schemaVersion: '1.4.0',
    runId: 'session:test',
    sequence: 1,
    provenance: 'SIMULATED',
    unitSystem: 'SI',
    isFictionalCampus: true,
    latitudeDeg: overrides.hemisphere === 'SOUTH' ? -33.9 : 40.7,
    longitudeDeg: overrides.hemisphere === 'SOUTH' ? 151.2 : -74.0,
    timezone: overrides.timezone ?? 'America/New_York',
    timezoneAbbr: overrides.hemisphere === 'SOUTH' ? 'AEDT' : 'EST',
    localDateLabel: '2026-12-22',
    dstActive: overrides.hemisphere === 'SOUTH',
    hemisphere: overrides.hemisphere ?? 'NORTH',
    locationLabel: overrides.hemisphere === 'SOUTH' ? 'Sydney, Australia' : 'New York, USA',
    simulationMode: simMode,
    weatherSource: simMode === 'EXPLORE' ? 'MANUAL_SCENARIO' : 'SIMULATED_FALLBACK',
    weatherObservedAt: null,
    weatherMessage: 'Simulated fallback weather active.',
    hasExternalWeather: false,
    season,
    weatherCondition: weather,
    dayOfYear: season === 'SUMMER' ? 172 : season === 'WINTER' ? 355 : 110,
    timeOfDayMinutes: time,
    timeLabel: isNight ? '22:00' : '12:00',
    sunriseMinutes: season === 'WINTER' ? 440 : 324,
    sunsetMinutes: season === 'WINTER' ? 1000 : 1116,
    daylightDurationHours: season === 'SUMMER' ? 15.0 : season === 'WINTER' ? 9.3 : 13.2,
    solarElevationDeg: isNight ? -30 : season === 'SUMMER' ? 73 : 55,
    solarAzimuthDeg: 180,
    ambientLuxProxy: isNight ? 0 : 0.85,
    isDaylight: !isNight,
    daylightBand: isNight ? 'NIGHT' : 'DAY',
    outdoorTempC: temp,
    occupancyFactor: season === 'SUMMER' ? 0.78 : 1.0,
    hvacLoadFactor: season === 'SUMMER' ? 1.18 : 0.95,
    weatherSolarAttenuation: weather === 'OVERCAST' ? 0.3 : 1.0,
    activeTariffUsdPerKwh: isNight ? 0.09 : 0.15,
    estimatedHourlyCostUsd: Number(((Math.max(0, totalDemandKw - solarKw)) * (isNight ? 0.09 : 0.15)).toFixed(2)),
    campusLightingMode: mode,
    campusLightingDimPct: 100,
    campusRatedNonCoincidentKw: 4975.44,
    campusNonLightingKw: nonLightKw + evKw,
    campusBuildingLightingKw: bldLitKw,
    campusOutdoorLightingKw: streetKw,
    campusTotalLightingKw: bldLitKw + streetKw,
    evChargingKw: evKw,
    campusTotalDemandKw: totalDemandKw,
    solarGenerationKw: solarKw,
    netGridImportKw: Math.max(0, totalDemandKw - solarKw),
    netGridExportKw: 0,
    gridImportCapacityKw: 5000,
    gridCapacityMarginKw: 5000 - Math.max(0, totalDemandKw - solarKw),
    campusDoubleCountErrorKw: 0,
    buildings: [
      {
        assetId: 'bld-engineering',
        name: 'Raman Engineering Hall',
        category: 'ACADEMIC',
        ratedLoadKw: 850,
        nonLightingRatedKw: 697,
        nonLightingDemandKw: 500,
        interiorLightingKw: engIntKw,
        exteriorLightingKw: 0,
        totalDemandKw: 500 + engIntKw,
        doubleCountErrorKw: 0,
        interiorZoneId: 'lzn-eng-interior',
        exteriorZoneId: 'lzn-eng-exterior',
        feederLinkIds: ['lnk-admin-eng'],
        provenance: 'SIMULATED',
      },
      {
        assetId: 'bld-library',
        name: 'Central Knowledge Library',
        category: 'LIBRARY',
        ratedLoadKw: 420,
        nonLightingRatedKw: 323.4,
        nonLightingDemandKw: 220,
        interiorLightingKw: libIntKw,
        exteriorLightingKw: 0,
        totalDemandKw: 220 + libIntKw,
        doubleCountErrorKw: 0,
        interiorZoneId: 'lzn-lib-interior',
        exteriorZoneId: 'lzn-lib-exterior',
        feederLinkIds: ['lnk-admin-library'],
        provenance: 'SIMULATED',
      },
      {
        assetId: 'bld-sports-center',
        name: 'Sports & Recreation Center',
        category: 'RECREATION',
        ratedLoadKw: 220,
        nonLightingRatedKw: 176,
        nonLightingDemandKw: 110,
        interiorLightingKw: 0,
        exteriorLightingKw: 0,
        totalDemandKw: 110,
        doubleCountErrorKw: 0,
        interiorZoneId: 'lzn-sports-interior',
        exteriorZoneId: 'lzn-sports-exterior',
        feederLinkIds: ['lnk-grid-sports'],
        provenance: 'SIMULATED',
      },
    ],
    energyAssets: [],
    zones: [
      {
        zoneId: 'lzn-lib-interior',
        assetId: 'bld-library',
        name: 'Central Knowledge Library Interior Lighting',
        zoneType: 'INTERIOR',
        feederLinkId: 'lnk-admin-library',
        fixtureCount: 420,
        fixtureRatedW: 200,
        ratedPowerKw: 84,
        overrideMode: libMode,
        dimOverridePct: null,
        isManualOverride: libMode !== 'AUTO',
        effectiveMode: libIntKw === 0 ? 'OFF' : 'ON',
        activeDimPct: libMode === 'OFF' ? 0 : 100,
        activePowerKw: libIntKw,
        triggerReason: libMode === 'OFF' ? 'MANUAL_OFF' : 'DUSK_SCHEDULE',
        provenance: 'SIMULATED',
      },
      {
        zoneId: 'lzn-lib-exterior',
        assetId: 'bld-library',
        name: 'Central Knowledge Library Exterior Lighting',
        zoneType: 'EXTERIOR',
        feederLinkId: 'lnk-admin-library',
        fixtureCount: 63,
        fixtureRatedW: 200,
        ratedPowerKw: 12.6,
        overrideMode: 'AUTO',
        dimOverridePct: null,
        isManualOverride: false,
        effectiveMode: isNight ? 'ON' : 'OFF',
        activeDimPct: isNight ? 100 : 0,
        activePowerKw: isNight ? 12.6 : 0,
        triggerReason: isNight ? 'DUSK_SCHEDULE' : 'DAYLIGHT_SUFFICIENT',
        provenance: 'SIMULATED',
      },
      {
        zoneId: 'lzn-campus-streets',
        assetId: null,
        name: 'Campus Avenue Streetlights',
        zoneType: 'STREETLIGHT',
        feederLinkId: 'lnk-grid-admin',
        fixtureCount: 120,
        fixtureRatedW: 200,
        ratedPowerKw: 24,
        overrideMode: mode,
        dimOverridePct: null,
        isManualOverride: mode !== 'AUTO',
        effectiveMode: streetKw === 0 ? 'OFF' : 'ON',
        activeDimPct: streetKw === 0 ? 0 : 100,
        activePowerKw: streetKw,
        triggerReason: isNight ? 'DUSK_SCHEDULE' : 'DAYLIGHT_SUFFICIENT',
        provenance: 'SIMULATED',
      },
    ],
    assumptions: ['40.0 deg N synthetic'],
  };
}

function mockFetch() {
  let state: {
    season: Season;
    weather: WeatherCondition;
    timeOfDayMinutes: number;
    campusLightingMode: 'AUTO' | 'ON' | 'OFF' | 'DIM';
    zoneOverrides: Record<string, 'AUTO' | 'ON' | 'OFF' | 'DIM'>;
    simulationMode: 'LIVE' | 'EXPLORE';
    timezone: string;
    hemisphere: 'NORTH' | 'SOUTH';
  } = {
    season: 'SPRING',
    weather: 'CLEAR',
    timeOfDayMinutes: 720,
    campusLightingMode: 'AUTO',
    zoneOverrides: {},
    simulationMode: 'LIVE',
    timezone: 'America/New_York',
    hemisphere: 'NORTH',
  };

  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = init?.method ?? 'GET';
    const json = (data: unknown) =>
      new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });

    if (url.endsWith('/api/v1/sessions')) {
      return json({ sessionId: 's-campus-twin-test', sessionToken: 'st_campus_twin_token_001' });
    }

    if (url.endsWith('/api/v1/campus')) {
      return json({
        id: 'gautam-university',
        name: 'Gautam University',
        isFictional: true,
        provenance: 'SIMULATED',
        timezone: 'America/New_York',
        currencyCode: 'USD',
        canvasWidth: 1000,
        canvasHeight: 650,
        schemaVersion: '1.3.0',
        assetCount: 14,
        linkCount: 14,
        scenarioCount: 7,
        categoryCounts: { RECREATION: 1 },
      });
    }
    if (url.includes('/api/v1/simulation/campus/cities')) {
      return json([
        { id: 'new-york', label: 'New York, USA', timezone: 'America/New_York', latitudeDeg: 40.7, longitudeDeg: -74.0 },
        { id: 'sydney', label: 'Sydney, Australia', timezone: 'Australia/Sydney', latitudeDeg: -33.9, longitudeDeg: 151.2 },
      ]);
    }
    if (url.includes('/api/v1/simulation/campus/sync') && method === 'POST') {
      const body = JSON.parse(String(init?.body ?? '{}'));
      const isSydney = body.cityId === 'sydney';
      state = {
        season: isSydney ? 'SUMMER' : 'SPRING',
        weather: 'CLEAR',
        timeOfDayMinutes: 720,
        campusLightingMode: 'AUTO',
        zoneOverrides: {},
        simulationMode: 'LIVE',
        timezone: isSydney ? 'Australia/Sydney' : (body.timezone ?? 'America/New_York'),
        hemisphere: isSydney ? 'SOUTH' : 'NORTH',
      };
      return json(makeSim(state));
    }
    if (url.includes('/api/v1/simulation/campus/reset') && method === 'POST') {
      state = {
        season: 'SPRING',
        weather: 'CLEAR',
        timeOfDayMinutes: 720,
        campusLightingMode: 'AUTO',
        zoneOverrides: {},
        simulationMode: 'LIVE',
        timezone: 'America/New_York',
        hemisphere: 'NORTH',
      };
      return json(makeSim(state));
    }
    if (url.includes('/api/v1/simulation/campus') && method === 'PUT') {
      const body = JSON.parse(String(init?.body ?? '{}'));
      if (body.season) state.season = body.season;
      if (body.weatherCondition) state.weather = body.weatherCondition;
      if (typeof body.timeOfDayMinutes === 'number') state.timeOfDayMinutes = body.timeOfDayMinutes;
      if (body.campusLightingMode) state.campusLightingMode = body.campusLightingMode;
      if (body.clearZoneOverrides) state.zoneOverrides = {};
      if (body.zoneOverrides) {
        for (const [k, v] of Object.entries(body.zoneOverrides)) {
          state.zoneOverrides[k] = (v as { mode: 'AUTO' | 'ON' | 'OFF' | 'DIM' }).mode;
        }
      }
      state.simulationMode = 'EXPLORE';
      return json(makeSim(state));
    }
    if (url.includes('/api/v1/simulation/campus')) {
      return json(makeSim(state));
    }
    if (url.includes('/api/v1/assets')) {
      return json({ schemaVersion: '1.0.0', provenance: 'SIMULATED', unitSystem: 'SI', assets: [] });
    }
    if (url.includes('/api/v1/scenarios')) {
      return json({ schemaVersion: '1.0.0', provenance: 'SIMULATED', scenarios: [] });
    }
    return json({ schemaVersion: '1.0.0', overallStatus: 'UP', checkedAt: '2026-12-22T06:00:00Z', dataClassification: 'OPERATIONAL_STATUS', services: [] });
  });
}

function renderApp(initialPath = '/') {
  window.history.pushState(null, '', initialPath);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  );
}

describe('Phase 2B+2C Full Campus Twin & Seasonal Simulation', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('renders 14-asset 2D fallback, top-right Season selector, and disables Snow outside Winter', async () => {
    mockFetch();
    const user = userEvent.setup();
    renderApp('/');

    expect(await screen.findByTestId('campus-fallback-2d')).toBeInTheDocument();
    expect((await screen.findAllByText(/59°F/)).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByLabelText('Season')).toHaveValue('SPRING');
    expect(screen.getByRole('option', { name: /Snowing \(Winter only\)/i })).toBeDisabled();

    // Switch to Winter -> Snowing enabled & Fahrenheit temp updates
    await user.selectOptions(screen.getByLabelText('Season'), 'WINTER');
    await waitFor(() => expect(screen.getAllByText(/34°F/).length).toBeGreaterThanOrEqual(1));
    expect(screen.getByRole('option', { name: 'Snowing' })).not.toBeDisabled();

    // Toggle Fahrenheit -> Celsius inside Environment & Weather popover
    await user.click(screen.getByRole('button', { name: /New York/i }));
    await user.click(await screen.findByRole('button', { name: '°C' }));
    await waitFor(() => expect(screen.getAllByText(/1°C/).length).toBeGreaterThanOrEqual(1));
    await user.click(screen.getByRole('button', { name: '°F' }));
    await waitFor(() => expect(screen.getAllByText(/34°F/).length).toBeGreaterThanOrEqual(1));

    // Zero unimplemented future Forecast/Optimize/Analytics or Play/Pause/Resume controls
    expect(screen.queryByRole('button', { name: /Forecast|Optimize|Analytics|Play|Pause|Resume/i })).not.toBeInTheDocument();
  });

  it('allows independent building selection & lighting toggle without affecting unrelated buildings', async () => {
    mockFetch();
    const user = userEvent.setup();
    renderApp('/');

    await user.click(await screen.findByRole('button', { name: 'Night' }));
    await waitFor(() => expect(screen.getByText('22:00')).toBeInTheDocument());

    // Buildings starts collapsed by default with occupancy badge; expand it and select Library from dropdown
    const sidebar = screen.getByRole('complementary');
    const bldRow = within(sidebar).getByRole('button', { name: /Buildings/i });
    expect(bldRow).toHaveAttribute('aria-expanded', 'false');
    await user.click(bldRow);
    expect(bldRow).toHaveAttribute('aria-expanded', 'true');
    const bldSelect = within(sidebar).getByRole('combobox', { name: 'Select building' });
    expect(bldSelect).toHaveValue('ALL');
    await user.selectOptions(bldSelect, 'bld-library');
    expect(await screen.findByText('304.0 kW')).toBeInTheDocument(); // 220 base + 84 interior

    // Expand lighting modes and turn OFF ONLY Library interior
    await user.click(screen.getByRole('button', { name: /Show lighting modes/i }));
    const intGroup = screen.getByRole('group', { name: 'Interior Lighting lighting mode' });
    await user.click(within(intGroup).getByRole('button', { name: 'Off' }));
    await waitFor(() => expect(screen.getAllByText('220.0 kW').length).toBeGreaterThanOrEqual(1));

    // Navigate cleanly to Assets page showing 4975.44 / 5000 kW capacity check
    await user.click(screen.getByRole('link', { name: 'Assets' }));
    expect(await screen.findByText(/4975\.44 kW/)).toBeInTheDocument();
  });

  it('auto-syncs visitor session, enters EXPLORE on manual edit, supports city switch, and restores LIVE', async () => {
    const fetchSpy = mockFetch();
    const user = userEvent.setup();
    renderApp('/');

    // Auto-sync POST called with X-Session-Id header
    await waitFor(() => {
      const syncCall = fetchSpy.mock.calls.find(([u]) => String(u).includes('/api/v1/simulation/campus/sync'));
      expect(syncCall).toBeDefined();
      const hdrs = syncCall?.[1]?.headers as Record<string, string> | undefined;
      expect(hdrs?.['X-Session-Id']).toMatch(/^[a-zA-Z0-9_-]{8,64}$/);
    });
    expect(await screen.findByText(/SIMULATED · LIVE/)).toBeInTheDocument();

    // Manual override transitions session into EXPLORE mode & surfaces Sync button
    await user.selectOptions(screen.getByLabelText('Season'), 'FALL');
    expect(await screen.findByText(/SIMULATED · EXPLORE/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Sync with My Environment/i }));
    expect(await screen.findByText(/SIMULATED · LIVE/)).toBeInTheDocument();

    // Open location popover and switch to Southern Hemisphere city (Sydney)
    await user.click(screen.getByRole('button', { name: /New York/i }));
    await user.selectOptions(await screen.findByLabelText('City preset'), 'sydney');
    await waitFor(() => expect(screen.getByText(/Southern Hem\./)).toBeInTheDocument());
    expect(screen.getByLabelText('Season')).toHaveValue('SUMMER');
  });

  it('displays DISCONNECTED, UNAVAILABLE, and em-dashes while keeping campus visible when backend is unavailable', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network unavailable'));
    renderApp('/');

    expect(await screen.findByText('SIMULATED · DISCONNECTED')).toBeInTheDocument();
    expect(screen.queryByText(/SIMULATED · LIVE/)).not.toBeInTheDocument();

    const energyPanel = screen.getByTestId('campus-energy-integrated');
    expect(within(energyPanel).getByText('UNAVAILABLE')).toBeInTheDocument();
    expect(within(energyPanel).queryByText('NORMAL')).not.toBeInTheDocument();
    expect(within(energyPanel).getAllByText(/—/).length).toBeGreaterThanOrEqual(4);

    // 2D/3D campus viewport remains rendered during disconnection
    expect(screen.getByLabelText('Simulated electrical feeder legend')).toBeInTheDocument();
  });

  it('preserves genuine zero measurements (e.g. nighttime 0 kW solar) when authoritative data is present', async () => {
    mockFetch();
    renderApp('/');

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Night' }));
    await waitFor(() => {
      const solarValues = screen.getAllByText('0 kW');
      expect(solarValues.length).toBeGreaterThanOrEqual(1);
    });
  });
});
