import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../lib/api/client';
import type { CampusResponse } from '../types/api';
import { AssetCatalog } from '../features/campus-foundation/AssetCatalog';
import { ScenarioList } from '../features/campus-foundation/ScenarioList';
import { ProvenanceBadge } from '../components/ProvenanceBadge';
import { AiAdvisorButton } from '../features/advisor/AiAdvisorButton';

interface AssetsPageProps {
  campus?: CampusResponse;
  onOpenAdvisor?: () => void;
  advisorOpen?: boolean;
}

export function AssetsPage({ campus, onOpenAdvisor, advisorOpen = false }: AssetsPageProps) {
  const simQuery = useQuery({
    queryKey: ['campus-simulation'],
    queryFn: ({ signal }) => apiClient.getCampusSimulation(signal),
  });

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--eiq-border)] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--eiq-ink)]">
            Campus Assets &amp; Scenarios
          </h1>
          <p className="mt-1 text-sm text-[var(--eiq-ink-muted)]">
            Canonical inventory, feeder associations, lighting allocations, and deterministic scenario baselines for fictional Gautam University.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <ProvenanceBadge provenance={campus?.provenance ?? 'SIMULATED'} isFictional={campus?.isFictional ?? true} />
            {onOpenAdvisor && (
              <AiAdvisorButton onClick={onOpenAdvisor} open={advisorOpen} />
            )}
          </div>
        </div>
        {campus && (
          <dl className="flex flex-wrap gap-6 text-right text-xs">
            <div>
              <dt className="uppercase tracking-wider text-[var(--eiq-ink-muted)]">Assets</dt>
              <dd className="text-lg font-semibold text-[var(--eiq-ink)] tabular-nums">{campus.assetCount}</dd>
            </div>
            <div>
              <dt className="uppercase tracking-wider text-[var(--eiq-ink-muted)]">Feeders</dt>
              <dd className="text-lg font-semibold text-[var(--eiq-ink)] tabular-nums">{campus.linkCount}</dd>
            </div>
            <div>
              <dt className="uppercase tracking-wider text-[var(--eiq-ink-muted)]">Scenarios</dt>
              <dd className="text-lg font-semibold text-[var(--eiq-ink)] tabular-nums">{campus.scenarioCount}</dd>
            </div>
          </dl>
        )}
      </div>

      {/* Full 8-Building Lighting Carve-Out & Substation Capacity Audit */}
      {simQuery.data && typeof simQuery.data.campusRatedNonCoincidentKw === 'number' && (
        <section
          aria-labelledby="lighting-allocation-heading"
          className="rounded-2xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-5 shadow-[var(--eiq-shadow-sm)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id="lighting-allocation-heading"
                className="text-sm font-semibold uppercase tracking-wider text-[var(--eiq-ink)]"
              >
                Full-Campus Lighting Allocation ({simQuery.data.zones.length} Zones)
              </h2>
              <p className="text-xs text-[var(--eiq-ink-muted)]">
                Non-coincident peak <span className="eiq-mono">{simQuery.data.campusRatedNonCoincidentKw.toFixed(2)} kW</span> /{' '}
                <span className="eiq-mono">{simQuery.data.gridImportCapacityKw.toFixed(0)} kW</span> utility limit —{' '}
                <span className="eiq-mono">{simQuery.data.campusDoubleCountErrorKw.toFixed(1)} kW</span> double-counting drift.
              </p>
            </div>
            <ProvenanceBadge provenance="SIMULATED" />
          </div>
          <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--eiq-border)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-[var(--eiq-surface-muted)] text-[11px] uppercase tracking-wider text-[var(--eiq-ink-muted)]">
                <tr>
                  <th className="px-3 py-2 font-semibold">Building</th>
                  <th className="px-3 py-2 font-semibold text-right">Rated (kW)</th>
                  <th className="px-3 py-2 font-semibold text-right">Base Non-Light (kW)</th>
                  <th className="px-3 py-2 font-semibold text-right">Active Int. (kW)</th>
                  <th className="px-3 py-2 font-semibold text-right">Active Ext. (kW)</th>
                  <th className="px-3 py-2 font-semibold text-right">Current Total (kW)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--eiq-border)] eiq-mono tabular-nums">
                {simQuery.data.buildings.map((b) => (
                  <tr key={b.assetId}>
                    <td className="px-3 py-1.5 font-sans font-medium text-[var(--eiq-ink)]">{b.name}</td>
                    <td className="px-3 py-1.5 text-right">{b.ratedLoadKw.toFixed(1)}</td>
                    <td className="px-3 py-1.5 text-right">{b.nonLightingRatedKw.toFixed(1)}</td>
                    <td className="px-3 py-1.5 text-right">{b.interiorLightingKw.toFixed(1)}</td>
                    <td className="px-3 py-1.5 text-right">{b.exteriorLightingKw.toFixed(1)}</td>
                    <td className="px-3 py-1.5 text-right font-semibold">{b.totalDemandKw.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <AssetCatalog categoryCounts={campus?.categoryCounts} />
      <ScenarioList />
    </div>
  );
}
