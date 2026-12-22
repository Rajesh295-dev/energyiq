import type {
  ApiErrorPayload,
  AssetCategory,
  AssetDetailResponse,
  AssetListResponse,
  CampusResponse,
  ScenarioListResponse,
  SystemStatusResponse,
} from '../../types/api';

export class ApiRequestError extends Error {
  readonly status: number;
  readonly correlationId: string;
  readonly code: string;

  constructor(message: string, status: number, code: string, correlationId: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.correlationId = correlationId;
  }
}

export function resolveApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (import.meta.env.DEV) {
    return 'http://127.0.0.1:8081';
  }
  throw new ApiRequestError(
    'Missing VITE_API_BASE_URL configuration for production build.',
    0,
    'CONFIG_ERROR',
    'client-config',
  );
}

function createCorrelationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `eiq-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

async function fetchJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const baseUrl = resolveApiBaseUrl();
  const correlationId = createCorrelationId();
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-Correlation-Id': correlationId,
      },
      signal,
    });
  } catch {
    throw new ApiRequestError(
      'Unable to reach the EnergyIQ core backend. Verify it is running and retry.',
      0,
      'BACKEND_UNREACHABLE',
      correlationId,
    );
  }

  const echoedCorrelation = response.headers.get('X-Correlation-Id') ?? correlationId;
  if (!response.ok) {
    let payload: ApiErrorPayload | null = null;
    try {
      payload = (await response.json()) as ApiErrorPayload;
    } catch {
      payload = null;
    }
    throw new ApiRequestError(
      payload?.message ?? `Request failed with status ${response.status}.`,
      response.status,
      payload?.code ?? 'HTTP_ERROR',
      payload?.correlationId ?? echoedCorrelation,
    );
  }
  return (await response.json()) as T;
}

export const apiClient = {
  getCampus: (signal?: AbortSignal) => fetchJson<CampusResponse>('/api/v1/campus', signal),
  getAssets: (category?: AssetCategory | 'ALL', signal?: AbortSignal) => {
    const query = category && category !== 'ALL' ? `?category=${encodeURIComponent(category)}` : '';
    return fetchJson<AssetListResponse>(`/api/v1/assets${query}`, signal);
  },
  getAssetDetail: (assetId: string, signal?: AbortSignal) =>
    fetchJson<AssetDetailResponse>(`/api/v1/assets/${encodeURIComponent(assetId)}`, signal),
  getScenarios: (signal?: AbortSignal) => fetchJson<ScenarioListResponse>('/api/v1/scenarios', signal),
  getSystemStatus: (signal?: AbortSignal) =>
    fetchJson<SystemStatusResponse>('/api/v1/system/status', signal),
};
