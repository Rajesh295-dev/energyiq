import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { apiClient, isSameOriginApiMode, resolveApiBaseUrl } from '../api/client';
import { useCampusTelemetryStream } from '../../features/campus-twin/lib/useCampusTelemetryStream';
import { GrafanaDashboardPanel } from '../../features/monitor/GrafanaDashboardPanel';

function StreamHarness() {
  const { status } = useCampusTelemetryStream(true);
  return <div data-testid="stream-status">{status}</div>;
}

describe('Cloud same-origin API, polling fallback, and Grafana guard', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('resolves same-origin API base URL from browser origin and forwards all active frontend API calls', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'same-origin');
    expect(isSameOriginApiMode()).toBe(true);
    expect(resolveApiBaseUrl()).toBe(window.location.origin);

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/sessions')) {
        return new Response(
          JSON.stringify({ sessionId: 's-test', sessionToken: 'st_test_token_001', expiresAt: '2026-12-25T20:00:00Z' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    await apiClient.getCampus();
    await apiClient.getAssets('SOLAR_PV');
    await apiClient.getLightingZones({ assetId: 'bld-library', scope: 'all' });
    await apiClient.getCampusSimulation();
    await apiClient.updateCampusSimulation({ season: 'FALL' });
    await apiClient.syncCampusEnvironment({ timezone: 'America/New_York', latitudeDeg: 40.7, useLiveWeather: true });
    await apiClient.resetCampusSimulation();
    await apiClient.getEvSimulation();
    await apiClient.getPublicDashboards();

    const calledUrls = fetchSpy.mock.calls.map(([u]) => String(u));
    expect(calledUrls).toEqual([
      `${window.location.origin}/api/v1/campus`,
      `${window.location.origin}/api/v1/assets?category=SOLAR_PV`,
      `${window.location.origin}/api/v1/lighting/zones?assetId=bld-library&scope=all`,
      `${window.location.origin}/api/v1/sessions`,
      `${window.location.origin}/api/v1/simulation/campus`,
      `${window.location.origin}/api/v1/simulation/campus`,
      `${window.location.origin}/api/v1/simulation/campus/sync`,
      `${window.location.origin}/api/v1/simulation/campus/reset`,
      `${window.location.origin}/api/v1/simulation/ev`,
      `${window.location.origin}/api/v1/system/dashboards`,
    ]);

    const firstInit = fetchSpy.mock.calls[0][1] as RequestInit;
    expect(firstInit.credentials).toBe('same-origin');
    const headers = firstInit.headers as Record<string, string>;
    expect(headers['X-Correlation-Id']).toBeTruthy();

    const simInit = fetchSpy.mock.calls[4][1] as RequestInit;
    const simHeaders = simInit.headers as Record<string, string>;
    expect(simHeaders['X-Session-Token']).toBe('st_test_token_001');
    expect(simHeaders['X-Session-Id']).toMatch(/^[a-zA-Z0-9_-]{8,64}$/);
  });

  it('uses REST polling fallback without opening WebSocket when VITE_API_BASE_URL=same-origin', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'same-origin');
    const wsSpy = vi.fn();
    vi.stubGlobal('WebSocket', wsSpy);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          schemaVersion: '1.5.0',
          sequence: 1,
          provenance: 'SIMULATED',
          campusTotalDemandKw: 1200,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <StreamHarness />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('stream-status')).toHaveTextContent('POLLING_FALLBACK');
    });
    expect(wsSpy).not.toHaveBeenCalled();
  });

  it('blocks localhost Grafana embeds on HTTPS cloud origins and shows offline fallback', () => {
    vi.spyOn(window, 'location', 'get').mockReturnValue({
      ...window.location,
      protocol: 'https:',
      origin: 'https://energyiq.rajeshgautam766.workers.dev',
    } as Location);

    render(
      <GrafanaDashboardPanel
        descriptor={{
          id: 'campus-energy',
          title: 'Campus Energy',
          category: 'Energy & Grid',
          description: 'Desc',
          publicPath: '/public-dashboards/e1900001000040008000000000000001?kiosk&theme=dark',
        }}
        catalog={{
          schemaVersion: '1.0.0',
          checkedAt: '2026-12-24T00:00:00Z',
          grafanaConfigured: true,
          grafanaReachable: true,
          publicBaseUrl: 'http://127.0.0.1:3001',
          theme: 'light',
          privateAdminNote: 'Private',
          publicDashboards: [],
        }}
        isLoading={false}
        onRetry={() => {}}
      />,
    );

    expect(screen.getByTestId('grafana-offline-campus-energy')).toBeInTheDocument();
    expect(screen.queryByTitle(/Grafana OSS Public Dashboard/)).not.toBeInTheDocument();
    expect(screen.getByText('Cloud Observability Unavailable')).toBeInTheDocument();
    expect(screen.getByText(/is not provisioned in cloud staging/i)).toBeInTheDocument();
    expect(screen.queryByText(/docker compose/i)).not.toBeInTheDocument();
  });

  it('preserves local Docker Compose guidance when Grafana is offline in local mode', () => {
    vi.stubEnv('VITE_API_BASE_URL', 'http://127.0.0.1:8081');

    render(
      <GrafanaDashboardPanel
        descriptor={{
          id: 'campus-energy',
          title: 'Campus Energy',
          category: 'Energy & Grid',
          description: 'Desc',
          publicPath: '/public-dashboards/e1900001000040008000000000000001?kiosk&theme=dark',
        }}
        catalog={{
          schemaVersion: '1.0.0',
          checkedAt: '2026-12-24T00:00:00Z',
          grafanaConfigured: false,
          grafanaReachable: false,
          publicBaseUrl: 'http://127.0.0.1:3001',
          theme: 'light',
          privateAdminNote: 'Private',
          publicDashboards: [],
        }}
        isLoading={false}
        onRetry={() => {}}
      />,
    );

    expect(screen.getByText('Observability Overlay Offline')).toBeInTheDocument();
    expect(screen.getByText(/docker compose -f docker-compose\.yml -f docker-compose\.observability\.yml up -d/)).toBeInTheDocument();
  });
});
