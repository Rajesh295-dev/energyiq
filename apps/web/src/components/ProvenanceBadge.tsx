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
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--eiq-up-border)] bg-[var(--eiq-sim-bg)] px-2.5 py-0.5 text-xs font-semibold tracking-wide text-[var(--eiq-sim)]"
      data-testid="provenance-badge"
    >
      <span className="inline-block h-2 w-2 rounded-full bg-[#1b7f37]" aria-hidden="true" />
      <span>
        {isFictional ? 'Fictional • ' : ''}
        {LABELS[provenance]}
      </span>
    </span>
  );
}
