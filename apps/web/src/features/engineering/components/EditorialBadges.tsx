import type { ProvenanceLabel, VerificationScope } from '../data/types';

const SCOPE_STYLES: Record<VerificationScope, { bg: string; fg: string; border: string }> = {
  'verified-local': {
    bg: 'bg-[#e3f1e1]',
    fg: 'text-[#165327]',
    border: 'border-[#b3d9ae]',
  },
  'verified-deployed': {
    bg: 'bg-[#dcf1ea]',
    fg: 'text-[#0f5841]',
    border: 'border-[#9ed6c3]',
  },
  partial: {
    bg: 'bg-[#fbf0da]',
    fg: 'text-[#874807]',
    border: 'border-[#e7c78e]',
  },
  'pending-qa': {
    bg: 'bg-[#f4efe4]',
    fg: 'text-[#5b4d34]',
    border: 'border-[#d6cab2]',
  },
  planned: {
    bg: 'bg-[#efeee6]',
    fg: 'text-[#434e44]',
    border: 'border-[#d2d0c3]',
  },
};

export function VerificationScopeBadge({
  scope,
  label,
}: {
  scope: VerificationScope;
  label: string;
}) {
  const s = SCOPE_STYLES[scope];
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold tracking-tight ${s.bg} ${s.fg} ${s.border}`}
    >
      {label}
    </span>
  );
}

const PROVENANCE_STYLES: Record<ProvenanceLabel, { bg: string; fg: string; label: string }> = {
  MEASURED: { bg: 'bg-[#e6efe7]', fg: 'text-[#164b25]', label: 'MEASURED' },
  SIMULATED: { bg: 'bg-[#eaf3eb]', fg: 'text-[#1a5e2d]', label: 'SIMULATED DATA' },
  CONCEPTUAL: { bg: 'bg-[#eef1f5]', fg: 'text-[#314155]', label: 'CONCEPTUAL FUTURE' },
  REFLECTION: { bg: 'bg-[#edf2ec]', fg: 'text-[#1B3528]', label: 'AUTHOR PERSPECTIVE' },
};

export function EditorialProvenanceTag({ provenance }: { provenance: ProvenanceLabel }) {
  const s = PROVENANCE_STYLES[provenance];
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wider ${s.bg} ${s.fg}`}
    >
      {s.label}
    </span>
  );
}

export function EvidenceChip({ id }: { id: string }) {
  return (
    <span className="eiq-code inline-flex items-center rounded border border-[var(--eiq-border)] bg-[var(--eiq-surface-muted)] px-1.5 py-0.5 text-[11px] font-semibold text-[#1d3f26]">
      {id}
    </span>
  );
}
