import type { ObservabilityDashboardsResponse, PublicDashboardDescriptor } from '../../types/api';
import { isSameOriginApiMode } from '../../lib/api/client';

interface GrafanaDashboardPanelProps {
  descriptor: PublicDashboardDescriptor;
  catalog?: ObservabilityDashboardsResponse;
  isLoading: boolean;
  onRetry: () => void;
}

const PRIVATE_DASHBOARDS = [
  'Spring Boot & JVM Performance',
  'Python AI Engine',
  'PostgreSQL Performance',
  'WebSocket & Simulation Performance',
];

function isLocalhostUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(\/|$)/i.test(url.trim());
}

function isCloudHttpsOrigin(): boolean {
  if (typeof window === 'undefined' || !window.location) return false;
  return window.location.protocol === 'https:' && !isLocalhostUrl(window.location.origin);
}

/**
 * Renders a curated, public-safe Grafana OSS Light-Theme dashboard (`/public-dashboards/:token`)
 * inside Monitor navigation, while keeping administrative Grafana UI and Explore queries private.
 */
export function GrafanaDashboardPanel({
  descriptor,
  catalog,
  isLoading,
  onRetry,
}: GrafanaDashboardPanelProps) {
  const isCloudMode = isSameOriginApiMode() || isCloudHttpsOrigin();
  const rawBaseUrl =
    catalog?.publicBaseUrl ??
    ((import.meta.env.VITE_GRAFANA_PUBLIC_BASE_URL as string | undefined)?.replace(/\/+$/, '') ?? '');
  const blockedLocalhostInCloud = Boolean(rawBaseUrl && isCloudMode && isLocalhostUrl(rawBaseUrl));
  const baseUrl = blockedLocalhostInCloud ? '' : rawBaseUrl;
  const embedUrl = baseUrl ? `${baseUrl}${descriptor.publicPath}` : '';
  const available = Boolean(catalog?.grafanaReachable && baseUrl && !blockedLocalhostInCloud);

  return (
    <section
      data-testid={`grafana-panel-${descriptor.id}`}
      aria-label={`${descriptor.title} dashboard`}
      className="space-y-4 rounded-2xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-4 shadow-[var(--eiq-shadow-sm)] sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#e5e3d6] pb-3">
        <div>
          <h2 className="text-lg font-bold text-[#1a241b]">{descriptor.title}</h2>
          <p className="mt-0.5 text-xs text-[#546054]">
            Global aggregate telemetry across all active visitor sessions &middot; Powered by Grafana OSS
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {available ? (
            <a
              href={embedUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-[#145a32] bg-[#145a32] px-3 py-1 font-semibold text-white no-underline hover:bg-[#114b29]"
            >
              Open in Grafana
            </a>
          ) : (
            <button
              type="button"
              onClick={onRetry}
              className="cursor-pointer rounded-full border border-[var(--eiq-border)] bg-white px-3 py-1 font-semibold text-[#1a241b] hover:bg-[#f2f0e6]"
            >
              Re-check Grafana
            </button>
          )}
        </div>
      </div>

      {isLoading && !catalog ? (
        <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-[var(--eiq-border)] bg-[#faf9f4] text-xs text-[#546054]">
          Checking Grafana OSS observability availability&hellip;
        </div>
      ) : available ? (
        <div className="overflow-hidden rounded-xl border border-[#dcd9ca] bg-white">
          <iframe
            title={`${descriptor.title} — Grafana OSS Public Dashboard`}
            src={embedUrl}
            loading="lazy"
            className="h-[74vh] min-h-[620px] w-full border-0 bg-white"
            referrerPolicy="no-referrer"
          />
        </div>
      ) : (
        <div
          data-testid={`grafana-offline-${descriptor.id}`}
          className="grid grid-cols-1 gap-4 lg:grid-cols-3"
        >
          <div className="space-y-2.5 rounded-xl border border-[#e3dec8] bg-[#faf8ef] p-4 lg:col-span-2">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#e6cc93] bg-[#fdf1d4] px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-[#7c4908]">
              {isCloudMode ? 'Cloud Observability Unavailable' : 'Observability Overlay Offline'}
            </div>
            <h3 className="text-sm font-bold text-[#1a241b]">
              {isCloudMode
                ? `${descriptor.title} is not provisioned in cloud staging`
                : `Start Prometheus & Grafana OSS to stream ${descriptor.title}`}
            </h3>
            <p className="text-xs text-[#4f5b50]">
              {isCloudMode
                ? 'Prometheus and Grafana OSS are intentionally omitted from the zero-cost cloud staging footprint. Interactive campus energy telemetry, 26-port EV operations, and browser-local 3D diagnostics remain active in Live Twin & EV and 3D Renderer.'
                : descriptor.description}
            </p>
            {!isCloudMode && (
              <pre className="overflow-x-auto rounded-lg border border-[#dedbc8] bg-white p-2.5 text-[11px] text-[#1c261d]">
                docker compose -f docker-compose.yml -f docker-compose.observability.yml up -d
              </pre>
            )}
          </div>

          <div className="space-y-2 rounded-xl border border-[var(--eiq-border)] bg-[#faf9f4] p-4 text-xs">
            <h3 className="font-bold text-[#1a241b]">Private Admin Boundary</h3>
            <p className="text-[11.5px] text-[#546054]">
              Anonymous Grafana access (<span className="eiq-code">GF_AUTH_ANONYMOUS_ENABLED=false</span>) and raw
              PromQL Explore remain disabled publicly.
            </p>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#5c685c]">
              Admin-Only Engineering Dashboards ({isCloudMode ? 'Private Grafana instance' : baseUrl || 'Grafana private instance'})
            </div>
            <ul className="list-disc space-y-1 pl-4 text-[11.5px] text-[#3d493e]">
              {PRIVATE_DASHBOARDS.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
