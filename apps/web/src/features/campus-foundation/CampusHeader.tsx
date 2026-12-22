import type { CampusResponse } from '../../types/api';
import { ProvenanceBadge } from '../../components/ProvenanceBadge';

interface CampusHeaderProps {
  campus?: CampusResponse;
}

export function CampusHeader({ campus }: CampusHeaderProps) {
  return (
    <header className="border-b border-[var(--eiq-border)] bg-[var(--eiq-surface)]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-bold tracking-tight text-[var(--eiq-ink)]">
              EnergyIQ
            </h1>
            <ProvenanceBadge
              provenance={campus?.provenance ?? 'SIMULATED'}
              isFictional={campus?.isFictional ?? true}
            />
          </div>
          <p className="mt-1 text-sm text-[var(--eiq-ink-muted)]">
            {campus ? `${campus.name} Energy Digital Twin — Foundation Catalog` : 'Gautam University Energy Digital Twin — Foundation Catalog'}
          </p>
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
            <div>
              <dt className="uppercase tracking-wider text-[var(--eiq-ink-muted)]">Currency / Units</dt>
              <dd className="text-lg font-semibold text-[var(--eiq-ink)] eiq-mono">{campus.currencyCode} / SI</dd>
            </div>
          </dl>
        )}
      </div>
    </header>
  );
}
