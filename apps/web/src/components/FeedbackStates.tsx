interface FeedbackStateProps {
  label: string;
}

export function LoadingState({ label }: FeedbackStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="border border-[var(--eiq-border)] bg-[var(--eiq-surface)] px-4 py-6 text-sm text-[var(--eiq-ink-muted)]"
    >
      {label}
    </div>
  );
}

export function EmptyState({ label }: FeedbackStateProps) {
  return (
    <div className="border border-dashed border-[var(--eiq-border-strong)] bg-[var(--eiq-surface-muted)] px-4 py-6 text-sm text-[var(--eiq-ink-muted)]">
      {label}
    </div>
  );
}

interface ErrorPanelProps {
  title: string;
  message: string;
  correlationId?: string;
  onRetry?: () => void;
}

export function ErrorPanel({ title, message, correlationId, onRetry }: ErrorPanelProps) {
  return (
    <div
      role="alert"
      className="border border-[var(--eiq-down)]/40 bg-[var(--eiq-down-bg)] px-4 py-4 text-sm text-[var(--eiq-down)]"
    >
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-[var(--eiq-ink)]">{message}</p>
      {correlationId && (
        <p className="mt-1 text-xs text-[var(--eiq-ink-muted)] eiq-mono">
          Correlation ID: {correlationId}
        </p>
      )}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 border border-[var(--eiq-border-strong)] bg-[var(--eiq-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--eiq-ink)] hover:bg-[var(--eiq-surface-muted)] cursor-pointer"
        >
          Retry
        </button>
      )}
    </div>
  );
}
