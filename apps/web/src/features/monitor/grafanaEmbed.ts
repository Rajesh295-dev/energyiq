import type { ObservabilityDashboardsResponse, PublicDashboardDescriptor } from '../../types/api';
import { isSameOriginApiMode } from '../../lib/api/client';

function isLocalhostUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(\/|$)/i.test(url.trim());
}

function isCloudHttpsOrigin(): boolean {
  if (typeof window === 'undefined' || !window.location) return false;
  return window.location.protocol === 'https:' && !isLocalhostUrl(window.location.origin);
}

function isLocalhostBrowserOrigin(): boolean {
  if (typeof window === 'undefined' || !window.location) return false;
  return isLocalhostUrl(window.location.origin);
}

export function resolveGrafanaEmbedState(
  descriptor: PublicDashboardDescriptor,
  catalog?: ObservabilityDashboardsResponse,
) {
  const isCloudMode = isCloudHttpsOrigin() || (isSameOriginApiMode() && !isLocalhostBrowserOrigin());
  const rawBaseUrl =
    catalog?.publicBaseUrl ??
    ((import.meta.env.VITE_GRAFANA_PUBLIC_BASE_URL as string | undefined)?.replace(/\/+$/, '') ?? '');
  const blockedLocalhostInCloud = Boolean(rawBaseUrl && isCloudMode && isLocalhostUrl(rawBaseUrl));
  const baseUrl = blockedLocalhostInCloud ? '' : rawBaseUrl;
  const catalogIncludesDashboard = Boolean(
    catalog?.publicDashboards?.some((d) => d.id === descriptor.id),
  );
  const notProvisioned = Boolean(
    catalog?.grafanaReachable && baseUrl && !blockedLocalhostInCloud && !catalogIncludesDashboard,
  );
  const embedUrl = baseUrl ? `${baseUrl}${descriptor.publicPath}` : '';
  const available = Boolean(
    catalog?.grafanaReachable && baseUrl && !blockedLocalhostInCloud && catalogIncludesDashboard,
  );

  return { isCloudMode, baseUrl, embedUrl, available, notProvisioned };
}
