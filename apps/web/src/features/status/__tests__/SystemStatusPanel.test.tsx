import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SystemStatusPanel } from '../SystemStatusPanel';

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SystemStatusPanel />
    </QueryClientProvider>,
  );
}

describe('SystemStatusPanel', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('displays UP and DEGRADED service cards and refreshes on click', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            schemaVersion: '1.0.0',
            overallStatus: 'DEGRADED',
            checkedAt: '2026-12-22T05:00:00Z',
            dataClassification: 'OPERATIONAL_STATUS',
            services: [
              { service: 'core-api', status: 'UP', latencyMs: 1, checkedAt: '2026-12-22T05:00:00Z', message: 'Core API operational.' },
              { service: 'database', status: 'UP', latencyMs: 3, checkedAt: '2026-12-22T05:00:00Z', message: 'Database connection valid.' },
              { service: 'ai-engine', status: 'DEGRADED', latencyMs: 1200, checkedAt: '2026-12-22T05:00:00Z', message: 'AI service unavailable.' },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            schemaVersion: '1.0.0',
            overallStatus: 'UP',
            checkedAt: '2026-12-22T05:01:00Z',
            dataClassification: 'OPERATIONAL_STATUS',
            services: [
              { service: 'core-api', status: 'UP', latencyMs: 1, checkedAt: '2026-12-22T05:01:00Z', message: 'Core API operational.' },
              { service: 'database', status: 'UP', latencyMs: 2, checkedAt: '2026-12-22T05:01:00Z', message: 'Database connection valid.' },
              { service: 'ai-engine', status: 'UP', latencyMs: 6, checkedAt: '2026-12-22T05:01:00Z', message: 'Ready (phase1-foundation).' },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    renderPanel();
    await waitFor(() => expect(screen.getByText('ai-engine')).toBeInTheDocument());
    expect(screen.getAllByText('DEGRADED').length).toBe(2);

    await userEvent.click(screen.getByRole('button', { name: 'Refresh status' }));
    await waitFor(() => expect(screen.queryByText('DEGRADED')).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
