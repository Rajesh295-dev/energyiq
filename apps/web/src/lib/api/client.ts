import type { AdvisorChatRequest, AdvisorChatResponse } from '../../features/advisor/types';
import type {
  ApiErrorPayload,
  AssetCategory,
  AssetDetailResponse,
  AssetListResponse,
  CampusResponse,
  CampusSimulationResponse,
  CityPresetDto,
  EvFixtureRequest,
  EvFixtureStepRequest,
  EvSimulationSnapshotDto,
  LightingZoneListResponse,
  ObservabilityDashboardsResponse,
  ScenarioListResponse,
  SyncEnvironmentRequest,
  SystemStatusResponse,
  UpdateCampusSimulationRequest,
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

export function isSameOriginApiMode(): boolean {
  return import.meta.env.VITE_API_BASE_URL?.trim().toLowerCase() === 'same-origin';
}

export function resolveApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim();
  if (configured) {
    if (configured.toLowerCase() === 'same-origin') {
      return typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin.replace(/\/+$/, '')
        : '';
    }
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

const SESSION_KEY = 'energyiq.session.id';

/**
 * Per-tab isolated visitor session ID (stored in sessionStorage only — never cross-tab shared).
 * Keeps concurrent visitors' locations, clocks, seasons, weather, and lighting independent.
 */
export function getOrCreateVisitorSessionId(): string {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const existing = window.sessionStorage.getItem(SESSION_KEY);
      if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
        return existing;
      }
      const fresh = `s-${createCorrelationId()}`.slice(0, 36);
      window.sessionStorage.setItem(SESSION_KEY, fresh);
      return fresh;
    }
  } catch {
    // Fall back to ephemeral in-memory ID if sessionStorage is unavailable/blocked
  }
  return `s-${createCorrelationId()}`.slice(0, 36);
}

const EPHEMERAL_SESSION_ID = getOrCreateVisitorSessionId();
const SESSION_TOKEN_KEY = 'energyiq.session.token';
let inMemorySessionToken: string | null = (() => {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage.getItem(SESSION_TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
  return null;
})();
let sessionInitPromise: Promise<string | null> | null = null;
let lastSessionInitError: ApiRequestError | null = null;
const SESSION_RECOVERY_WINDOW_MS = 30_000;
const MAX_SESSION_RECOVERIES_PER_WINDOW = 3;
let recoveryTimestamps: number[] = [];

export function isRecoverableSessionError(status: number, code: string, message: string): boolean {
  return status === 401 && code === 'UNAUTHORIZED' && /\bsession credential\b/i.test(message);
}

export function clearSessionCredential(): void {
  inMemorySessionToken = null;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function resetSessionStateForTests(): void {
  clearSessionCredential();
  sessionInitPromise = null;
  lastSessionInitError = null;
  recoveryTimestamps = [];
}

function getSessionHeader(): Record<string, string> {
  const headers: Record<string, string> = { 'X-Session-Id': EPHEMERAL_SESSION_ID };
  if (inMemorySessionToken) {
    headers['X-Session-Token'] = inMemorySessionToken;
  }
  return headers;
}

export function getCurrentSessionToken(): string | null {
  return inMemorySessionToken;
}

export async function ensureSessionCredential(): Promise<string | null> {
  if (inMemorySessionToken) {
    return inMemorySessionToken;
  }
  if (!sessionInitPromise) {
    sessionInitPromise = (async () => {
      const correlationId = createCorrelationId();
      try {
        const res = await fetch(`${resolveApiBaseUrl()}/api/v1/sessions`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'X-Correlation-Id': correlationId,
            'X-Session-Id': EPHEMERAL_SESSION_ID,
          },
          credentials: 'same-origin',
        });
        if (!res.ok) {
          let payload: ApiErrorPayload | null = null;
          try {
            payload = (await res.json()) as ApiErrorPayload;
          } catch {
            payload = null;
          }
          const echoedCorrelation = res.headers.get('X-Correlation-Id') ?? correlationId;
          lastSessionInitError = new ApiRequestError(
            payload?.message ?? `Session bootstrap failed with status ${res.status}.`,
            res.status,
            payload?.code ?? 'SESSION_BOOTSTRAP_FAILED',
            payload?.correlationId ?? echoedCorrelation,
          );
          return null;
        }
        const data = (await res.json()) as { sessionToken?: string };
        if (typeof data.sessionToken === 'string' && data.sessionToken.length > 0) {
          inMemorySessionToken = data.sessionToken;
          lastSessionInitError = null;
          try {
            if (typeof window !== 'undefined' && window.sessionStorage) {
              window.sessionStorage.setItem(SESSION_TOKEN_KEY, data.sessionToken);
            }
          } catch {
            // ignore storage errors
          }
          return data.sessionToken;
        }
        lastSessionInitError = new ApiRequestError(
          'Session bootstrap response did not include a session credential.',
          res.status,
          'SESSION_BOOTSTRAP_INVALID',
          res.headers.get('X-Correlation-Id') ?? correlationId,
        );
      } catch {
        lastSessionInitError = new ApiRequestError(
          'Unable to reach the EnergyIQ core backend to establish a session.',
          0,
          'BACKEND_UNREACHABLE',
          correlationId,
        );
      } finally {
        sessionInitPromise = null;
      }
      return null;
    })();
  }
  return sessionInitPromise;
}

/**
 * Bounded, single-flight re-registration triggered only on verified expired/unregistered
 * visitor-session errors (never on Origin Auth or Cloudflare Access 401s).
 * Passing `failedToken` prevents a late 401 from clearing a newer token already rotated
 * by a concurrent request.
 */
export async function recoverSessionCredential(failedToken?: string | null): Promise<string | null> {
  if (failedToken && inMemorySessionToken && inMemorySessionToken !== failedToken) {
    return inMemorySessionToken;
  }
  if (sessionInitPromise) {
    return sessionInitPromise;
  }
  const now = Date.now();
  recoveryTimestamps = recoveryTimestamps.filter((ts) => now - ts < SESSION_RECOVERY_WINDOW_MS);
  if (recoveryTimestamps.length >= MAX_SESSION_RECOVERIES_PER_WINDOW) {
    clearSessionCredential();
    return null;
  }
  recoveryTimestamps.push(now);
  clearSessionCredential();
  return ensureSessionCredential();
}

async function requestJson<T>(
  path: string,
  options: {
    method?: 'GET' | 'PUT' | 'POST';
    body?: unknown;
    signal?: AbortSignal;
    useSession?: boolean;
    _isSessionRetry?: boolean;
  } = {},
): Promise<T> {
  const baseUrl = resolveApiBaseUrl();
  const correlationId = createCorrelationId();
  const method = options.method ?? 'GET';
  let requestSessionToken: string | null = null;
  if (options.useSession) {
    requestSessionToken = await ensureSessionCredential();
    if (!requestSessionToken) {
      throw (
        lastSessionInitError ??
        new ApiRequestError(
          'Unable to establish a visitor session credential.',
          0,
          'SESSION_BOOTSTRAP_FAILED',
          correlationId,
        )
      );
    }
  }
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Correlation-Id': correlationId,
    ...(options.useSession ? getSessionHeader() : {}),
  };
  let body: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body,
      credentials: 'same-origin',
      signal: options.signal,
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
    const errCode = payload?.code ?? 'HTTP_ERROR';
    const errMessage = payload?.message ?? `Request failed with status ${response.status}.`;
    if (
      options.useSession &&
      !options._isSessionRetry &&
      isRecoverableSessionError(response.status, errCode, errMessage)
    ) {
      const freshToken = await recoverSessionCredential(requestSessionToken);
      // Only auto-retry idempotent GET requests; never silently replay PUT/POST mutations.
      if (freshToken && method === 'GET') {
        return requestJson<T>(path, { ...options, _isSessionRetry: true });
      }
    }
    throw new ApiRequestError(
      errMessage,
      response.status,
      errCode,
      payload?.correlationId ?? echoedCorrelation,
    );
  }
  return (await response.json()) as T;
}

export function resolveWsUrl(): string {
  const base = resolveApiBaseUrl();
  const wsBase = base.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://');
  const sid = encodeURIComponent(EPHEMERAL_SESSION_ID);
  return `${wsBase}/ws/v1/simulation/campus?sessionId=${sid}`;
}

export const apiClient = {
  getCampus: (signal?: AbortSignal) => requestJson<CampusResponse>('/api/v1/campus', { signal }),
  getAssets: (category?: AssetCategory | 'ALL', signal?: AbortSignal) => {
    const query = category && category !== 'ALL' ? `?category=${encodeURIComponent(category)}` : '';
    return requestJson<AssetListResponse>(`/api/v1/assets${query}`, { signal });
  },
  getAssetDetail: (assetId: string, signal?: AbortSignal) =>
    requestJson<AssetDetailResponse>(`/api/v1/assets/${encodeURIComponent(assetId)}`, { signal }),
  getScenarios: (signal?: AbortSignal) =>
    requestJson<ScenarioListResponse>('/api/v1/scenarios', { signal }),
  getSystemStatus: (signal?: AbortSignal) =>
    requestJson<SystemStatusResponse>('/api/v1/system/status', { signal }),
  getPublicDashboards: (signal?: AbortSignal) =>
    requestJson<ObservabilityDashboardsResponse>('/api/v1/system/dashboards', { signal }),
  getLightingZones: (params?: { assetId?: string; scope?: 'vertical-slice' | 'all' }, signal?: AbortSignal) => {
    const qs = new URLSearchParams();
    if (params?.assetId) qs.set('assetId', params.assetId);
    if (params?.scope) qs.set('scope', params.scope);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<LightingZoneListResponse>(`/api/v1/lighting/zones${suffix}`, { signal });
  },
  getCampusSimulation: (signal?: AbortSignal) =>
    requestJson<CampusSimulationResponse>('/api/v1/simulation/campus', { signal, useSession: true }),
  syncCampusEnvironment: (payload: SyncEnvironmentRequest, signal?: AbortSignal) =>
    requestJson<CampusSimulationResponse>('/api/v1/simulation/campus/sync', {
      method: 'POST',
      body: payload,
      signal,
      useSession: true,
    }),
  listLocationCities: (signal?: AbortSignal) =>
    requestJson<CityPresetDto[]>('/api/v1/simulation/campus/cities', { signal }),
  updateCampusSimulation: (payload: UpdateCampusSimulationRequest, signal?: AbortSignal) =>
    requestJson<CampusSimulationResponse>('/api/v1/simulation/campus', {
      method: 'PUT',
      body: payload,
      signal,
      useSession: true,
    }),
  resetCampusSimulation: (payload?: SyncEnvironmentRequest, signal?: AbortSignal) =>
    requestJson<CampusSimulationResponse>('/api/v1/simulation/campus/reset', {
      method: 'POST',
      body: payload ?? {},
      signal,
      useSession: true,
    }),
  getEvSimulation: (signal?: AbortSignal) =>
    requestJson<EvSimulationSnapshotDto>('/api/v1/simulation/ev', { signal, useSession: true }),
  initEvFixture: (payload: EvFixtureRequest, signal?: AbortSignal) =>
    requestJson<CampusSimulationResponse>('/api/v1/simulation/ev/fixture', {
      method: 'POST',
      body: payload,
      signal,
      useSession: true,
    }),
  stepEvFixture: (payload: EvFixtureStepRequest, signal?: AbortSignal) =>
    requestJson<CampusSimulationResponse>('/api/v1/simulation/ev/fixture/step', {
      method: 'POST',
      body: payload,
      signal,
      useSession: true,
    }),
  advisorChat: async (payload: AdvisorChatRequest, signal?: AbortSignal) => {
    await ensureSessionCredential();
    return requestJson<AdvisorChatResponse>('/api/v1/ai/advisor/chat', {
      method: 'POST',
      body: payload,
      signal,
      useSession: true,
    });
  },
  advisorChatStream: async (
    payload: AdvisorChatRequest,
    handlers: {
      onMeta?: (meta: { mode?: string; model?: string; inferenceMode?: string }) => void;
      onTool?: (tool: { toolName: string; status: string }) => void;
      onToken?: (text: string) => void;
      onDone: (response: AdvisorChatResponse) => void;
    },
    signal?: AbortSignal,
  ): Promise<void> => {
    const token = await ensureSessionCredential();
    if (!token) {
      throw (
        lastSessionInitError ??
        new ApiRequestError(
          'Unable to establish a visitor session credential.',
          0,
          'SESSION_BOOTSTRAP_FAILED',
          createCorrelationId(),
        )
      );
    }
    const baseUrl = resolveApiBaseUrl();
    const correlationId = createCorrelationId();
    let response: Response;
    try {
      response = await fetch(`${baseUrl}/api/v1/ai/advisor/chat/stream`, {
        method: 'POST',
        headers: {
          Accept: 'text/event-stream',
          'Content-Type': 'application/json',
          'X-Correlation-Id': correlationId,
          ...getSessionHeader(),
        },
        body: JSON.stringify(payload),
        credentials: 'same-origin',
        signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      // Fall back cleanly if streaming fetch fails due to network/proxy quirk
      const fallback = await apiClient.advisorChat(payload, signal);
      if (fallback.answer) handlers.onToken?.(fallback.answer);
      handlers.onDone(fallback);
      return;
    }

    // Backwards compatibility with older backends that do not expose /stream yet
    if (response.status === 404 || response.status === 405) {
      const fallback = await apiClient.advisorChat(payload, signal);
      if (fallback.answer) handlers.onToken?.(fallback.answer);
      handlers.onDone(fallback);
      return;
    }

    if (!response.ok) {
      let errPayload: ApiErrorPayload | null = null;
      try {
        errPayload = (await response.json()) as ApiErrorPayload;
      } catch {
        errPayload = null;
      }
      throw new ApiRequestError(
        errPayload?.message ?? `Request failed with status ${response.status}.`,
        response.status,
        errPayload?.code ?? 'HTTP_ERROR',
        errPayload?.correlationId ?? response.headers.get('X-Correlation-Id') ?? correlationId,
      );
    }

    const contentType = response.headers.get('Content-Type')?.toLowerCase() ?? '';
    if (!contentType.includes('text/event-stream') || !response.body) {
      const jsonRes = (await response.json()) as AdvisorChatResponse;
      if (jsonRes.answer) handlers.onToken?.(jsonRes.answer);
      handlers.onDone(jsonRes);
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let completed = false;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
        let sepIdx = buffer.indexOf('\n\n');
        while (sepIdx >= 0) {
          const frame = buffer.slice(0, sepIdx);
          buffer = buffer.slice(sepIdx + 2);
          sepIdx = buffer.indexOf('\n\n');

          let eventName = 'message';
          const dataLines: string[] = [];
          for (const line of frame.split('\n')) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          }
          if (dataLines.length === 0) continue;
          const rawData = dataLines.join('\n');
          let parsed: unknown;
          try {
            parsed = JSON.parse(rawData);
          } catch {
            continue;
          }
          if (eventName === 'meta' && parsed && typeof parsed === 'object') {
            handlers.onMeta?.(parsed as { mode?: string; model?: string; inferenceMode?: string });
          } else if (eventName === 'tool' && parsed && typeof parsed === 'object') {
            handlers.onTool?.(parsed as { toolName: string; status: string });
          } else if (eventName === 'token' && parsed && typeof parsed === 'object') {
            const text = (parsed as { text?: unknown }).text;
            if (typeof text === 'string' && text.length > 0) {
              handlers.onToken?.(text);
            }
          } else if (eventName === 'done' && parsed && typeof parsed === 'object') {
            completed = true;
            handlers.onDone(parsed as AdvisorChatResponse);
          } else if (eventName === 'error' && parsed && typeof parsed === 'object') {
            const errObj = parsed as { message?: string; code?: string };
            throw new ApiRequestError(
              errObj.message ?? 'Advisor stream interrupted.',
              502,
              errObj.code ?? 'STREAM_ERROR',
              correlationId,
            );
          }
        }
      }
      if (!completed && !signal?.aborted) {
        throw new ApiRequestError(
          'Advisor response stream ended before completion.',
          502,
          'STREAM_TRUNCATED',
          correlationId,
        );
      }
    } finally {
      try {
        await reader.cancel();
      } catch {
        // Ignore cancel errors on closed stream
      }
    }
  },
  approveProposal: async (proposalId: string, payload?: UpdateCampusSimulationRequest, signal?: AbortSignal) => {
    await ensureSessionCredential();
    return requestJson<{
      proposalId: string;
      status: 'APPLIED';
      decidedAt: string;
      payload: UpdateCampusSimulationRequest;
      simulation: CampusSimulationResponse;
    }>(`/api/v1/ai/proposals/${encodeURIComponent(proposalId)}/approve`, {
      method: 'POST',
      body: payload ? { payload } : {},
      signal,
      useSession: true,
    });
  },
  dismissProposal: async (proposalId: string, signal?: AbortSignal) => {
    await ensureSessionCredential();
    return requestJson<{
      proposalId: string;
      status: 'DISMISSED';
      decidedAt: string;
    }>(`/api/v1/ai/proposals/${encodeURIComponent(proposalId)}/dismiss`, {
      method: 'POST',
      signal,
      useSession: true,
    });
  },
};
