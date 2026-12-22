import type { Provenance } from '../types/api';

interface ProvenanceBadgeProps {
  provenance: Provenance;
  isFictional?: boolean;
}

const LABELS: Record<Provenance, string> = {
  SIMULATED: 'SIM • Simulated',
  HISTORICAL: 'HIST • Historical',
  PREDICTED: 'FCST • Predicted',
  EXTERNAL: 'EXT • External',
  OPTIMIZED_RECOMMENDATION: 'OPT • Optimized',
};

export function ProvenanceBadge({ provenance, isFictional = false }: ProvenanceBadgeProps) {
  return (
    <span
      className="inline-flex items-center gap-1.5 border border-[var(--eiq-sim)]/30 bg-[var(--eiq-sim-bg)] px-2 py-0.5 text-xs font-semibold tracking-wide text-[var(--eiq-sim)]"
      data-testid="provenance-badge"
    >
      <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10" fill="none">
        <rect x="1" y="1" width="8" height="8" stroke="currentColor" strokeWidth="1.5" />
        <rect x="3.5" y="3.5" width="3" height="3" fill="currentColor" />
      </svg>
      <span>
        {isFictional ? 'Fictional • ' : ''}
        {LABELS[provenance]}
      </span>
    </span>
  );
}
