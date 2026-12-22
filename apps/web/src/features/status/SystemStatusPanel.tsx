import { useQuery } from '@tanstack/react-query';
import { apiClient, ApiRequestError } from '../../lib/api/client';
import { StatusPill } from '../../components/StatusPill';
import { ErrorPanel, LoadingState } from '../../components/FeedbackStates';

function useSystemStatus() {
  return useQuery({
    queryKey: ['system-status'],
    queryFn: ({ signal }) => apiClient.getSystemStatus(signal),
    refetchInterval: 30_000,
  });
}

export function SystemStatusPanel() {
  const { data, error, isLoading, isFetching, refetch } = useSystemStatus();

  return (
    <section aria-labelledby="system-status-heading" className="border border-[var(--eiq-border)] bg-[var(--eiq-surface)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--eiq-border)] px-4 py-3">
        <div>
          <h2 id="system-status-heading" className="text-sm font-semibold uppercase tracking-wider text-[var(--eiq-ink)]">
            System Readiness
          </h2>
          <p className="text-xs text-[var(--eiq-ink-muted)]">
            Operational service health only — not physical grid telemetry.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {data && <StatusPill status={data.overallStatus} />}
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="border border-[var(--eiq-border-strong)] bg-[var(--eiq-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--eiq-ink)] hover:bg-[var(--eiq-surface-muted)] disabled:opacity-60 cursor-pointer"
          >
            {isFetching ? 'Checking…' : 'Refresh status'}
          </button>
        </div>
      </div>

      <div className="p-4">
        {isLoading && <LoadingState label="Checking EnergyIQ backend, database, and AI service readiness…" />}

        {error && !isLoading && (
          <ErrorPanel
            title="Core backend unreachable"
            message={error.message}
            correlationId={error instanceof ApiRequestError ? error.correlationId : undefined}
            onRetry={() => void refetch()}
          />
        )}

        {data && !isLoading && !error && (
          <>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {data.services.map((svc) => (
                <article
                  key={svc.service}
                  className="border border-[var(--eiq-border)] bg-[var(--eiq-bg)] px-3 py-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold eiq-mono text-[var(--eiq-ink)]">
                      {svc.service}
                    </h3>
                    <StatusPill status={svc.status} />
                  </div>
                  <p className="mt-2 text-xs text-[var(--eiq-ink-muted)]">{svc.message}</p>
                  <p className="mt-2 text-xs text-[var(--eiq-ink-muted)] eiq-mono">
                    Latency: {svc.latencyMs} ms
                  </p>
                </article>
              ))}
            </div>
            <p className="mt-3 text-xs text-[var(--eiq-ink-muted)] eiq-mono">
              Last checked: {new Date(data.checkedAt).toLocaleString()} • Classification: {data.dataClassification}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
