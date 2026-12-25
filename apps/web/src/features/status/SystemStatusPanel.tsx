import { useState } from 'react';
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

interface SystemStatusPanelProps {
  compact?: boolean;
}

export function SystemStatusPanel({ compact = false }: SystemStatusPanelProps) {
  const { data, error, isLoading, isFetching, refetch } = useSystemStatus();
  const [manualExpanded, setManualExpanded] = useState(false);

  if (compact) {
    const isDegradedOrDown = Boolean(error) || (data && data.overallStatus !== 'UP');
    const isExpanded = manualExpanded || Boolean(isDegradedOrDown);

    return (
      <section
        aria-labelledby="system-status-heading"
        data-testid="system-readiness-compact"
        className="border-b border-[var(--mon-border)] bg-[var(--mon-bar-bg)] px-3 py-1.5 sm:px-5"
      >
        <div className="mx-auto grid max-w-[1680px] grid-cols-1 items-center gap-2 md:grid-cols-[1fr_auto_1fr]">
          <div className="flex flex-wrap items-center gap-2.5 text-xs md:justify-self-start">
            <h2 id="system-status-heading" className="font-semibold tracking-wide text-[var(--mon-ink)]">
              System Readiness
            </h2>
            {data && <StatusPill status={data.overallStatus} />}
            {isLoading && <span className="text-[var(--mon-ink-muted)]">Checking…</span>}
            {error && !isLoading && (
              <span className="inline-flex items-center rounded border border-[var(--mon-red-border)] bg-[var(--mon-red-bg)] px-2 py-0.5 text-[11px] font-semibold tracking-wider text-[var(--mon-red)] eiq-mono">
                UNREACHABLE
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 md:justify-self-center" aria-label="Service availability indicators">
            {data && !isLoading && !error &&
              [...(data.services ?? [])]
                .sort((a, b) => {
                  const order: Record<string, number> = { 'core-api': 0, 'ai-engine': 1, database: 2 };
                  return (order[a.service] ?? 99) - (order[b.service] ?? 99);
                })
                .map((s) => {
                  const dotColor =
                    s.status === 'UP'
                      ? 'bg-[var(--mon-green)]'
                      : s.status === 'DEGRADED'
                        ? 'bg-[var(--mon-amber)]'
                        : 'bg-[var(--mon-red)]';
                  const label =
                    s.service === 'core-api'
                      ? 'Core API'
                      : s.service === 'database'
                        ? 'PostgreSQL'
                        : s.service === 'ai-engine'
                          ? 'AI Engine'
                          : s.service;
                  return (
                    <span
                      key={s.service}
                      className="inline-flex items-center gap-1.5 rounded border border-[var(--mon-border)] bg-[var(--mon-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--mon-ink-secondary)]"
                    >
                      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
                      <span>{label}</span>
                      <span className="eiq-mono text-[10px] text-[var(--mon-ink-muted)]">{s.status}</span>
                    </span>
                  );
                })}
          </div>

          <div className="flex items-center gap-2 md:justify-self-end">
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching}
              className="cursor-pointer rounded border border-[var(--mon-border)] bg-[var(--mon-surface)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--mon-ink)] hover:bg-[var(--mon-surface-hover)] disabled:opacity-60"
            >
              {isFetching ? 'Checking…' : 'Refresh status'}
            </button>
            <button
              type="button"
              aria-expanded={isExpanded}
              onClick={() => setManualExpanded((prev) => !prev)}
              className="cursor-pointer rounded border border-[var(--mon-border)] bg-[var(--mon-surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--mon-ink-secondary)] hover:bg-[var(--mon-surface-hover)]"
            >
              {isExpanded ? 'Hide details' : 'Diagnostics'}
            </button>
          </div>
        </div>

        {isExpanded && (
          <div className="mx-auto mt-2 max-w-[1680px] pb-1.5">
            {error && !isLoading && (
              <ErrorPanel
                title="Core backend unreachable"
                message={error.message}
                correlationId={error instanceof ApiRequestError ? error.correlationId : undefined}
                onRetry={() => void refetch()}
              />
            )}
            {data && !error && (
              <div className="space-y-2">
                <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                  {(data.services ?? []).map((svc) => (
                    <article
                      key={svc.service}
                      className="rounded border border-[var(--mon-border)] bg-[var(--mon-surface)] px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold eiq-mono text-[var(--mon-ink)]">
                          {svc.service}
                        </h3>
                        <StatusPill status={svc.status} />
                      </div>
                      <p className="mt-1 text-[11px] text-[var(--mon-ink-muted)]">{svc.message}</p>
                      <p className="mt-1 text-[11px] text-[var(--mon-ink-muted)] eiq-mono">
                        Latency: {svc.latencyMs} ms
                      </p>
                    </article>
                  ))}
                </div>
                <p className="text-[11px] text-[var(--mon-ink-muted)] eiq-mono">
                  Last checked: {new Date(data.checkedAt).toLocaleString()} • Classification: {data.dataClassification}
                </p>
              </div>
            )}
          </div>
        )}
      </section>
    );
  }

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
              {(data.services ?? []).map((svc) => (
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
