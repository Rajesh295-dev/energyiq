import type { ServiceStatus } from '../types/api';

interface StatusPillProps {
  status: ServiceStatus;
}

const STYLES: Record<ServiceStatus, { bg: string; fg: string; border: string; label: string }> = {
  UP: {
    bg: 'var(--eiq-up-bg)',
    fg: 'var(--eiq-up)',
    border: 'rgba(15, 107, 71, 0.35)',
    label: 'UP',
  },
  DEGRADED: {
    bg: 'var(--eiq-degraded-bg)',
    fg: 'var(--eiq-degraded)',
    border: 'rgba(140, 82, 6, 0.35)',
    label: 'DEGRADED',
  },
  DOWN: {
    bg: 'var(--eiq-down-bg)',
    fg: 'var(--eiq-down)',
    border: 'rgba(161, 32, 32, 0.35)',
    label: 'DOWN',
  },
};

export function StatusPill({ status }: StatusPillProps) {
  const s = STYLES[status];
  return (
    <span
      className="inline-flex items-center gap-1.5 border px-2 py-0.5 text-xs font-semibold tracking-wider eiq-mono"
      style={{ backgroundColor: s.bg, color: s.fg, borderColor: s.border }}
    >
      <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10" fill="currentColor">
        {status === 'UP' && <circle cx="5" cy="5" r="4" />}
        {status === 'DEGRADED' && <polygon points="5,1 9,9 1,9" />}
        {status === 'DOWN' && <rect x="1.5" y="1.5" width="7" height="7" />}
      </svg>
      {s.label}
    </span>
  );
}
