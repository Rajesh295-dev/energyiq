import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiClient,
  isRecoverableSessionError,
  recoverSessionCredential,
  resetSessionStateForTests,
} from '../api/client';

describe('Visitor session recovery and restart resilience', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_BASE_URL', 'http://127.0.0.1:8081');
    resetSessionStateForTests();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('distinguishes recoverable visitor session 401s from Origin Auth and Access 401s', () => {
    expect(isRecoverableSessionError(401, 'UNAUTHORIZED', 'Invalid or expired session credential.')).toBe(true);
    expect(isRecoverableSessionError(401, 'UNAUTHORIZED', 'Session credential has expired.')).toBe(true);
    expect(isRecoverableSessionError(401, 'UNAUTHORIZED', 'Authorized session credential is required.')).toBe(true);
    expect(isRecoverableSessionError(401, 'UNAUTHORIZED', 'Valid origin authentication is required.')).toBe(false);
    expect(isRecoverableSessionError(401, 'UNAUTHORIZED', 'Verified Cloudflare Access authentication is required.')).toBe(false);
    expect(isRecoverableSessionError(403, 'FORBIDDEN', 'Invalid or expired session credential.')).toBe(false);
  });

  it('recovers stale session on GET 401, re-registers once, and retries with fresh token', async () => {
    let sessionCount = 0;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/sessions')) {
        sessionCount += 1;
        return new Response(
          JSON.stringify({ sessionId: 's-tab-1', sessionToken: `st_fresh_${sessionCount}` }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (headers['X-Session-Token'] === 'st_fresh_1') {
        return new Response(
          JSON.stringify({ code: 'UNAUTHORIZED', message: 'Invalid or expired session credential.' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ season: 'WINTER', sequence: 1 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const res = await apiClient.getCampusSimulation();
    expect(res.season).toBe('WINTER');
    expect(sessionCount).toBe(2);
    expect(fetchSpy).toHaveBeenCalledTimes(4); // initial session + stale GET + recovery session + retry GET
  });

  it('does NOT auto-replay non-idempotent PUT mutations on session 401', async () => {
    let sessionCount = 0;
    let putCount = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/sessions')) {
        sessionCount += 1;
        return new Response(
          JSON.stringify({ sessionId: 's-tab-1', sessionToken: `st_mut_${sessionCount}` }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (init?.method === 'PUT') {
        putCount += 1;
        return new Response(
          JSON.stringify({ code: 'UNAUTHORIZED', message: 'Invalid or expired session credential.' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 200 });
    });

    await expect(apiClient.updateCampusSimulation({ season: 'WINTER' })).rejects.toMatchObject({
      status: 401,
    });
    expect(putCount).toBe(1); // never replayed!
    expect(sessionCount).toBe(2); // fresh session registered for next user action
  });

  it('coalesces concurrent recovery calls and bounds retries to prevent storms', async () => {
    let sessionCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      sessionCalls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return new Response(
        JSON.stringify({ sessionId: 's-tab-1', sessionToken: `st_conc_${sessionCalls}` }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const results = await Promise.all([
      recoverSessionCredential(),
      recoverSessionCredential(),
      recoverSessionCredential(),
    ]);
    expect(sessionCalls).toBe(1);
    expect(results).toEqual(['st_conc_1', 'st_conc_1', 'st_conc_1']);

    // Exhaust remaining 2 allowed recoveries in window, then 4th is blocked
    expect(await recoverSessionCredential()).toBe('st_conc_2');
    expect(await recoverSessionCredential()).toBe('st_conc_3');
    expect(await recoverSessionCredential()).toBeNull();
    expect(sessionCalls).toBe(3);
  });

  it('never triggers session recovery on Origin Auth 401', async () => {
    let sessionCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).endsWith('/api/v1/sessions')) {
        sessionCalls += 1;
        return new Response(
          JSON.stringify({ sessionId: 's-tab-1', sessionToken: 'st_origin_test' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ code: 'UNAUTHORIZED', message: 'Valid origin authentication is required.' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      );
    });

    await expect(apiClient.getCampusSimulation()).rejects.toMatchObject({ status: 401 });
    expect(sessionCalls).toBe(1); // initial only; zero recovery attempts
  });

  it('surfaces real session bootstrap failure without sending unauthenticated sim_get requests', async () => {
    let simGetCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).endsWith('/api/v1/sessions')) {
        return new Response(
          JSON.stringify({
            code: 'CSRF_ORIGIN_REJECTED',
            message: 'Cross-origin state-changing request rejected.',
            correlationId: 'corr-bootstrap-403',
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        );
      }
      simGetCalls += 1;
      return new Response('{}', { status: 401 });
    });

    await expect(apiClient.getCampusSimulation()).rejects.toMatchObject({
      status: 403,
      code: 'CSRF_ORIGIN_REJECTED',
      correlationId: 'corr-bootstrap-403',
    });
    expect(simGetCalls).toBe(0);
  });

  it('does not clear a freshly rotated token when a late concurrent 401 arrives with an old token', async () => {
    let sessionCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      sessionCalls += 1;
      return new Response(
        JSON.stringify({ sessionId: 's-tab-1', sessionToken: `st_rot_${sessionCalls}` }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const first = await recoverSessionCredential('st_stale_0');
    expect(first).toBe('st_rot_1');
    expect(sessionCalls).toBe(1);

    // Late 401 referencing the older st_stale_0 must reuse st_rot_1 without wiping it or re-registering
    const late = await recoverSessionCredential('st_stale_0');
    expect(late).toBe('st_rot_1');
    expect(sessionCalls).toBe(1);

    // A 401 referencing the current st_rot_1 DOES rotate to st_rot_2
    const next = await recoverSessionCredential('st_rot_1');
    expect(next).toBe('st_rot_2');
    expect(sessionCalls).toBe(2);
  });
});
