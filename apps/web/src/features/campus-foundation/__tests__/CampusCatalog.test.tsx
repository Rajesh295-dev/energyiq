import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from '../../../app/App';

function renderApp(initialPath = '/assets') {
  window.history.pushState(null, '', initialPath);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  );
}

describe('EnergyIQ Phase 1 Foundation UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders fictional SIMULATED provenance, campus catalog, scenarios, and asset details', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/campus')) {
        return new Response(
          JSON.stringify({
            id: 'gautam-university',
            name: 'Gautam University',
            isFictional: true,
            provenance: 'SIMULATED',
            timezone: 'America/New_York',
            currencyCode: 'USD',
            canvasWidth: 1000,
            canvasHeight: 650,
            schemaVersion: '1.0.0',
            assetCount: 1,
            linkCount: 1,
            scenarioCount: 1,
            categoryCounts: { BATTERY_STORAGE: 1 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/v1/assets/bess-central-01')) {
        return new Response(
          JSON.stringify({
            schemaVersion: '1.0.0',
            asset: {
              id: 'bess-central-01',
              campusId: 'gautam-university',
              name: 'Central Campus Battery Bank',
              category: 'BATTERY_STORAGE',
              description: 'Four-hour campus battery.',
              schematicX: 240,
              schematicY: 420,
              ratedLoadKw: null,
              ratedGenerationKw: null,
              energyCapacityKwh: 2000,
              maxChargeKw: 500,
              maxDischargeKw: 500,
              socMinPct: 10,
              socMaxPct: 95,
              initialSocPct: 50,
              roundTripEfficiency: 0.9,
              chargerCount: null,
              flexibleLoadRatio: null,
              maxImportKw: null,
              maxExportKw: null,
              provenance: 'SIMULATED',
              unitSystem: 'SI',
            },
            inboundLinks: [
              {
                id: 'lnk-grid-bess',
                campusId: 'gautam-university',
                sourceAssetId: 'grid-main-substation',
                targetAssetId: 'bess-central-01',
                tier: 'MV_FEEDER',
                capacityKw: 1000,
                lineLossFactor: 0.008,
                provenance: 'SIMULATED',
              },
            ],
            outboundLinks: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/v1/assets')) {
        return new Response(
          JSON.stringify({
            schemaVersion: '1.0.0',
            provenance: 'SIMULATED',
            unitSystem: 'SI',
            assets: [
              {
                id: 'bess-central-01',
                campusId: 'gautam-university',
                name: 'Central Campus Battery Bank',
                category: 'BATTERY_STORAGE',
                description: 'Four-hour campus battery.',
                schematicX: 240,
                schematicY: 420,
                ratedLoadKw: null,
                ratedGenerationKw: null,
                energyCapacityKwh: 2000,
                maxChargeKw: 500,
                maxDischargeKw: 500,
                socMinPct: 10,
                socMaxPct: 95,
                initialSocPct: 50,
                roundTripEfficiency: 0.9,
                chargerCount: null,
                flexibleLoadRatio: null,
                maxImportKw: null,
                maxExportKw: null,
                provenance: 'SIMULATED',
                unitSystem: 'SI',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/v1/lighting/zones')) {
        return new Response(
          JSON.stringify({ schemaVersion: '1.1.0', provenance: 'SIMULATED', unitSystem: 'SI', zones: [], totalRatedPowerKw: 0 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/v1/simulation/campus')) {
        return new Response(
          JSON.stringify({ schemaVersion: '1.2.0', buildings: [], zones: [], energyAssets: [] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/v1/scenarios')) {
        return new Response(
          JSON.stringify({
            schemaVersion: '1.0.0',
            provenance: 'SIMULATED',
            scenarios: [
              {
                id: 'normal-weekday',
                campusId: 'gautam-university',
                name: 'Normal University Weekday',
                description: 'Baseline academic day.',
                randomSeed: 1001,
                timestepMinutes: 15,
                horizonHours: 24,
                loadMultiplier: 1,
                solarMultiplier: 1,
                evMultiplier: 1,
                tariffMultiplier: 1,
                optimizationEnabled: false,
                provenance: 'SIMULATED',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          schemaVersion: '1.0.0',
          overallStatus: 'DEGRADED',
          checkedAt: '2026-12-22T05:00:00Z',
          dataClassification: 'OPERATIONAL_STATUS',
          services: [
            { service: 'core-api', status: 'UP', latencyMs: 1, checkedAt: '2026-12-22T05:00:00Z', message: 'Core API operational.' },
            { service: 'database', status: 'UP', latencyMs: 4, checkedAt: '2026-12-22T05:00:00Z', message: 'Database connection valid.' },
            { service: 'ai-engine', status: 'DEGRADED', latencyMs: 25, checkedAt: '2026-12-22T05:00:00Z', message: 'AI service unavailable.' },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    renderApp('/assets');

    await waitFor(() => {
      expect(screen.getByText(/Central Campus Battery Bank/)).toBeInTheDocument();
    });

    expect(screen.getAllByTestId('provenance-badge').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Fictional • SIM • Simulated/)).toBeInTheDocument();
    expect(screen.getByText(/2,000 kWh \/ 500 kW/)).toBeInTheDocument();
    expect(screen.getByText(/Normal University Weekday/)).toBeInTheDocument();

    // Ensure zero unimplemented future-phase controls appear
    expect(screen.queryByRole('button', { name: /play|pause|forecast|optimize|assistant/i })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Central Campus Battery Bank' }));
    await waitFor(() => {
      expect(screen.getByText(/10% – 95%/)).toBeInTheDocument();
    });

    // Primary navigation retains Campus, Assets, and Monitor, with Operations removed
    expect(screen.getByRole('link', { name: 'Campus' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Assets' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Monitor' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Operations' })).not.toBeInTheDocument();

    // Verify Monitor -> System Health retains degraded-mode status panel
    await userEvent.click(screen.getByRole('link', { name: 'Monitor' }));
    await userEvent.click(await screen.findByTestId('monitor-tab-system-health'));
    await waitFor(() => {
      expect(screen.getAllByText('DEGRADED').length).toBeGreaterThanOrEqual(2);
    });
    expect(fetchMock).toHaveBeenCalled();
  });

  it('redirects /operations to Monitor System Health and shows accessible error state with retry when backend is unreachable', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    renderApp('/operations');

    await waitFor(() => {
      expect(window.location.pathname).toBe('/monitor');
      expect(window.location.search).toBe('?tab=system-health');
      expect(screen.getByTestId('monitor-tab-system-health')).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByText('Core backend unreachable')).toBeInTheDocument();
    });
    expect(screen.getAllByRole('button', { name: 'Retry' }).length).toBeGreaterThanOrEqual(1);
  });
});
