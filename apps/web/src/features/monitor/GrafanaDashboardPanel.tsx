import type { ObservabilityDashboardsResponse, PublicDashboardDescriptor } from '../../types/api';
import { resolveGrafanaEmbedState } from './grafanaEmbed';

interface GrafanaDashboardPanelProps {
  descriptor: PublicDashboardDescriptor;
  catalog?: ObservabilityDashboardsResponse;
  isLoading: boolean;
  onRetry: () => void;
  iframeMinHeightClassName?: string;
}

const PRIVATE_DASHBOARDS = [
  'Spring Boot & JVM Performance',
  'Python AI Engine',
  'PostgreSQL Performance',
  'WebSocket & Simulation Performance',
];

/**
 * Renders a curated, public-safe Grafana OSS dark-theme dashboard (`/public-dashboards/:token`)
 * seamlessly inside the Monitor dark workspace, keeping admin Grafana UI and Explore private.
 */
export function GrafanaDashboardPanel({
  descriptor,
  catalog,
  isLoading,
  onRetry,
  iframeMinHeightClassName = 'min-h-[calc(100dvh-120px)] lg:min-h-0',
}: GrafanaDashboardPanelProps) {
  const { isCloudMode, baseUrl, embedUrl, available, notProvisioned } = resolveGrafanaEmbedState(
    descriptor,
    catalog,
  );

  if (isLoading && !catalog) {
    return (
      <section
        data-testid={`grafana-panel-${descriptor.id}`}
        aria-label={`${descriptor.title} dashboard`}
        className="flex flex-1 items-center justify-center bg-[#111217] p-6 text-xs text-[#9fa7b3]"
      >
        Checking Grafana OSS observability availability&hellip;
      </section>
    );
  }

  if (available) {
    return (
      <section
        data-testid={`grafana-panel-${descriptor.id}`}
        aria-label={`${descriptor.title} dashboard`}
        className="flex min-h-0 w-full min-w-0 max-w-full flex-1 flex-col bg-[#111217]"
      >
        <div className="flex w-full min-w-0 items-center justify-between gap-2 border-b border-[#22262e] bg-[#181b1f] px-3 py-1.5 text-[11px] text-[#9fa7b3] md:hidden">
          <span className="truncate">Best scrolled full-screen on mobile</span>
          <a
            href={embedUrl}
            target="_blank"
            rel="noreferrer"
            className="shrink-0 whitespace-nowrap font-semibold text-[#A3C99A] no-underline hover:underline"
          >
            Open full screen &#8599;
          </a>
        </div>
        <div className={`${iframeMinHeightClassName} relative block w-full min-w-0 max-w-full flex-1 bg-[#111217]`}>
          <iframe
            title={`${descriptor.title} — Grafana OSS Public Dashboard`}
            src={embedUrl}
            width="100%"
            height="100%"
            className="absolute inset-0 block h-full w-full border-0 bg-[#111217]"
            referrerPolicy="no-referrer"
          />
        </div>
      </section>
    );
  }

  return (
    <section
      data-testid={`grafana-panel-${descriptor.id}`}
      aria-label={`${descriptor.title} dashboard`}
      className="mx-auto w-full max-w-6xl p-4 sm:p-6"
    >
      <div
        data-testid={`grafana-offline-${descriptor.id}`}
        className="grid grid-cols-1 gap-4 rounded-md border border-[var(--mon-border)] bg-[var(--mon-surface)] p-4 shadow-[var(--mon-shadow)] lg:grid-cols-3"
      >
        <div className="space-y-2.5 rounded border border-[var(--mon-border)] bg-[var(--mon-surface-elevated)] p-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded border border-[var(--mon-amber-border)] bg-[var(--mon-amber-bg)] px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-[var(--mon-amber)]">
              {isCloudMode ? 'Cloud Observability Unavailable' : 'Observability Overlay Offline'}
            </span>
            <button
              type="button"
              onClick={onRetry}
              className="cursor-pointer rounded border border-[var(--mon-border)] bg-[var(--mon-surface)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--mon-ink)] hover:bg-[var(--mon-surface-hover)]"
            >
              Re-check Grafana
            </button>
          </div>
          <h2 className="text-sm font-bold text-[var(--mon-ink)]">
            {notProvisioned
              ? `${descriptor.title} is not yet enabled on the running backend`
              : isCloudMode
                ? `${descriptor.title} is not provisioned in cloud staging`
                : `Start Prometheus & Grafana OSS to stream ${descriptor.title}`}
          </h2>
          <p className="text-xs text-[var(--mon-ink-secondary)]">
            {notProvisioned
              ? 'Grafana is reachable, but this dashboard is not registered in the active /api/v1/system/dashboards catalog yet. Rebuild ai-engine/core-api and re-run grafana-public-init so visitors never hit the Grafana login screen.'
              : isCloudMode
                ? 'Prometheus and Grafana OSS are intentionally omitted from the zero-cost cloud staging footprint. Interactive campus energy telemetry, 26-port EV operations, and browser-local 3D diagnostics remain active in Live Twin & EV and 3D Renderer.'
                : descriptor.description}
          </p>
          {!isCloudMode && (
            <pre className="overflow-x-auto rounded border border-[var(--mon-border)] bg-[var(--mon-bg)] p-2.5 text-[11px] text-[var(--mon-ink)]">
              {notProvisioned
                ? 'docker compose -f docker-compose.yml -f docker-compose.observability.yml up -d --build ai-engine core-api && docker compose -f docker-compose.yml -f docker-compose.observability.yml up -d --force-recreate grafana-public-init'
                : 'docker compose -f docker-compose.yml -f docker-compose.observability.yml up -d'}
            </pre>
          )}
        </div>

        <div className="space-y-2 rounded border border-[var(--mon-border)] bg-[var(--mon-surface-elevated)] p-4 text-xs">
          <h3 className="font-bold text-[var(--mon-ink)]">Private Admin Boundary</h3>
          <p className="text-[11.5px] text-[var(--mon-ink-secondary)]">
            Anonymous Grafana access (<span className="eiq-code">GF_AUTH_ANONYMOUS_ENABLED=false</span>) and raw
            PromQL Explore remain disabled publicly.
          </p>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--mon-ink-muted)]">
            Admin-Only Engineering Dashboards ({isCloudMode ? 'Private Grafana instance' : baseUrl || 'Grafana private instance'})
          </div>
          <ul className="list-disc space-y-1 pl-4 text-[11.5px] text-[var(--mon-ink-secondary)]">
            {PRIVATE_DASHBOARDS.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
