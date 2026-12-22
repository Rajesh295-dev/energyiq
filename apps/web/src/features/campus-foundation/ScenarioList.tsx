import { useQuery } from '@tanstack/react-query';
import { apiClient, ApiRequestError } from '../../lib/api/client';
import { EmptyState, ErrorPanel, LoadingState } from '../../components/FeedbackStates';
import { ProvenanceBadge } from '../../components/ProvenanceBadge';

export function ScenarioList() {
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ['scenarios'],
    queryFn: ({ signal }) => apiClient.getScenarios(signal),
  });

  return (
    <section aria-labelledby="scenarios-heading" className="border border-[var(--eiq-border)] bg-[var(--eiq-surface)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--eiq-border)] px-4 py-3">
        <div>
          <h2 id="scenarios-heading" className="text-sm font-semibold uppercase tracking-wider text-[var(--eiq-ink)]">
            Starter Scenario Definitions
          </h2>
          <p className="text-xs text-[var(--eiq-ink-muted)]">
            Deterministic configuration seeds prepared for future simulation execution (read-only in Phase 1).
          </p>
        </div>
        {data && <ProvenanceBadge provenance={data.provenance} />}
      </div>

      <div className="p-4">
        {isLoading && <LoadingState label="Loading seeded scenario definitions…" />}

        {error && !isLoading && (
          <ErrorPanel
            title="Unable to load scenarios"
            message={error.message}
            correlationId={error instanceof ApiRequestError ? error.correlationId : undefined}
            onRetry={() => void refetch()}
          />
        )}

        {data && data.scenarios.length === 0 && (
          <EmptyState label="No scenario definitions have been seeded." />
        )}

        {data && data.scenarios.length > 0 && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {data.scenarios.map((scenario) => (
              <article
                key={scenario.id}
                className="flex flex-col border border-[var(--eiq-border)] bg-[var(--eiq-bg)] p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--eiq-ink)]">{scenario.name}</h3>
                  <span className="border border-[var(--eiq-border-strong)] bg-[var(--eiq-surface)] px-1.5 py-0.5 text-[11px] font-medium eiq-mono text-[var(--eiq-ink-muted)]">
                    seed {scenario.randomSeed}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[var(--eiq-ink-muted)]">{scenario.description}</p>
                <dl className="mt-auto grid grid-cols-2 gap-x-2 gap-y-1 border-t border-[var(--eiq-border)] pt-2 text-[11px] eiq-mono text-[var(--eiq-ink-muted)]">
                  <div>Load: {scenario.loadMultiplier}×</div>
                  <div>Solar: {scenario.solarMultiplier}×</div>
                  <div>EV: {scenario.evMultiplier}×</div>
                  <div>Tariff: {scenario.tariffMultiplier}×</div>
                  <div>Step: {scenario.timestepMinutes} min</div>
                  <div>Horizon: {scenario.horizonHours} h</div>
                </dl>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
