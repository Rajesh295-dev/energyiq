import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  apiClient,
  ensureSessionCredential,
  getCurrentSessionToken,
  isSameOriginApiMode,
  recoverSessionCredential,
  resolveWsUrl,
} from '../../../lib/api/client';
import type { CampusSimulationResponse, WsTelemetryEnvelope } from '../../../types/api';

export type TelemetryStreamStatus =
  | 'CONNECTING'
  | 'LIVE'
  | 'RECONNECTING'
  | 'STALE'
  | 'POLLING_FALLBACK'
  | 'DISCONNECTED';

const STALE_AFTER_MS = 4500;
const POLL_INTERVAL_MS = 2000;
const MAX_BACKOFF_MS = 12_000;

/**
 * Plain RFC 6455 WebSocket telemetry stream (ADR-0003) feeding authoritative backend snapshots
 * into the shared TanStack Query cache (`['campus-simulation']`).
 * - Handles invalid frames safely without crashing.
 * - Detects stale frames (> 4.5s) and triggers REST resync on sequence gaps or reconnect.
 * - Falls back cleanly to bounded 2s polling if WebSocket upgrade fails repeatedly.
 */
export function useCampusTelemetryStream(enabled = true): {
  status: TelemetryStreamStatus;
  lastFrameAt: number | null;
} {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<TelemetryStreamStatus>('CONNECTING');
  const [lastFrameAt, setLastFrameAt] = useState<number | null>(null);
  const lastSeqRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number>(0);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pollTimer: number | null = null;
    let staleTimer: number | null = null;
    let attempt = 0;
    let consecutiveFailures = 0;
    let restFailures = 0;
    let authRecoveryAttempts = 0;
    const MAX_WS_AUTH_RECOVERIES = 3;

    const applySnapshot = (sim: CampusSimulationResponse) => {
      if (cancelled) return;
      queryClient.setQueryData(['campus-simulation'], sim);
      lastSeqRef.current = sim.sequence;
      const now = Date.now();
      lastFrameRef.current = now;
      restFailures = 0;
      setLastFrameAt(now);
    };

    const resyncViaRest = async () => {
      try {
        const snap = await apiClient.getCampusSimulation();
        applySnapshot(snap);
        if (!cancelled) {
          setStatus(pollTimer !== null ? 'POLLING_FALLBACK' : 'LIVE');
        }
      } catch {
        if (cancelled) return;
        restFailures += 1;
        if (lastFrameRef.current === 0 || restFailures >= 2) {
          setStatus('DISCONNECTED');
        } else if (Date.now() - lastFrameRef.current > STALE_AFTER_MS) {
          setStatus('STALE');
        }
      }
    };

    const stopPolling = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const startPollingFallback = () => {
      if (pollTimer !== null || cancelled) return;
      setStatus('POLLING_FALLBACK');
      void resyncViaRest();
      pollTimer = window.setInterval(() => {
        if (!cancelled) {
          void resyncViaRest();
        }
      }, POLL_INTERVAL_MS);
    };

    const connect = async () => {
      if (cancelled) return;
      if (typeof WebSocket !== 'function') {
        startPollingFallback();
        return;
      }

      // Acquire server-issued session credential before opening WS (zero token in URL)
      await ensureSessionCredential();
      if (cancelled) return;

      let wsUrl: string;
      try {
        wsUrl = resolveWsUrl();
      } catch {
        startPollingFallback();
        return;
      }

      setStatus(attempt === 0 ? 'CONNECTING' : 'RECONNECTING');
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        consecutiveFailures += 1;
        if (consecutiveFailures >= 3) {
          startPollingFallback();
        } else {
          scheduleReconnect();
        }
        return;
      }

      let wsAuthToken: string | null = null;

      ws.onopen = () => {
        if (cancelled) return;
        const token = getCurrentSessionToken();
        if (token && ws && ws.readyState === WebSocket.OPEN) {
          wsAuthToken = token;
          ws.send(JSON.stringify({ type: 'AUTH', sessionToken: token }));
        }
        attempt = 0;
        consecutiveFailures = 0;
        stopPolling();
        if (lastFrameRef.current > 0) {
          setStatus('LIVE');
        }
      };

      ws.onmessage = (event) => {
        if (cancelled || typeof event.data !== 'string') return;
        let frame: WsTelemetryEnvelope;
        try {
          frame = JSON.parse(event.data) as WsTelemetryEnvelope;
        } catch {
          return;
        }
        if (
          frame?.schemaVersion !== '1.0.0' ||
          frame?.provenance !== 'SIMULATED' ||
          typeof frame?.sequence !== 'number'
        ) {
          if ((frame as unknown as { type?: string })?.type === 'AUTH_OK') {
            authRecoveryAttempts = 0;
          }
          return;
        }
        authRecoveryAttempts = 0;
        const now = Date.now();
        lastFrameRef.current = now;
        setLastFrameAt(now);
        setStatus('LIVE');

        if (frame.eventType === 'SNAPSHOT' && frame.payload?.campusSimulation) {
          const prevSeq = lastSeqRef.current;
          if (prevSeq !== null && frame.sequence > prevSeq + 5) {
            void resyncViaRest();
          } else {
            applySnapshot(frame.payload.campusSimulation);
          }
        }
      };

      ws.onerror = () => {
        // onclose handles backoff & fallback
      };

      ws.onclose = (event) => {
        if (cancelled) return;
        const closeReason = typeof event?.reason === 'string' ? event.reason : '';
        const isSessionAuthClose =
          event?.code === 1008 && /\b(session|unauthorized|expired)\b/i.test(closeReason);
        if (isSessionAuthClose) {
          if (authRecoveryAttempts >= MAX_WS_AUTH_RECOVERIES) {
            setStatus('DISCONNECTED');
            return;
          }
          authRecoveryAttempts += 1;
          setStatus('RECONNECTING');
          void recoverSessionCredential(wsAuthToken).then((freshToken) => {
            if (cancelled) return;
            if (!freshToken) {
              setStatus('DISCONNECTED');
              return;
            }
            scheduleReconnect();
          });
          return;
        }
        consecutiveFailures += 1;
        if (consecutiveFailures >= 3) {
          startPollingFallback();
        } else {
          setStatus('RECONNECTING');
        }
        scheduleReconnect();
      };
    };

    const scheduleReconnect = () => {
      if (cancelled || reconnectTimer !== null) return;
      attempt += 1;
      const delay = Math.min(MAX_BACKOFF_MS, 700 * 2 ** Math.min(attempt, 4));
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        const usePollingOnly =
      isSameOriginApiMode() ||
      import.meta.env.VITE_TELEMETRY_TRANSPORT?.trim().toLowerCase() === 'polling';

    if (usePollingOnly) {
      startPollingFallback();
    } else {
      void connect();
    }
      }, delay);
    };

    staleTimer = window.setInterval(() => {
      if (cancelled) return;
      if (lastFrameRef.current > 0 && Date.now() - lastFrameRef.current > STALE_AFTER_MS) {
        setStatus((prev) => (prev === 'DISCONNECTED' ? prev : 'STALE'));
      }
    }, 1500);

    const usePollingOnly =
      isSameOriginApiMode() ||
      import.meta.env.VITE_TELEMETRY_TRANSPORT?.trim().toLowerCase() === 'polling';

    if (usePollingOnly) {
      startPollingFallback();
    } else {
      void connect();
    }

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (staleTimer !== null) window.clearInterval(staleTimer);
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close();
      }
    };
  }, [enabled, queryClient]);

  return { status, lastFrameAt };
}
