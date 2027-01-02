// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { clearGatewayCachesForTests, handleWorkerRequest, type WorkerEnv } from '../../../worker';

const TEAM_DOMAIN = 'energyiq-test.cloudflareaccess.com';
const ACCESS_AUD = 'test-access-aud-123456';
const ORIGIN_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef';
const UPSTREAM_ORIGIN = 'https://core-api.energyiq.invalid';
const STAGING_BASE = 'https://energyiq.rajeshgautam766.workers.dev';

let keyPair: CryptoKeyPair;
let publicJwk: JsonWebKey & { kid: string; alg: string; use: string };

function b64url(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  return Buffer.from(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function signAccessJwt(overrides: Record<string, unknown> = {}, kid = 'test-kid-1'): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }));
  const payload = b64url(
    JSON.stringify({
      aud: [ACCESS_AUD],
      iss: `https://${TEAM_DOMAIN}`,
      exp: now + 300,
      nbf: now - 10,
      email: 'operator@example.com',
      sub: 'user-1',
      ...overrides,
    }),
  );
  const sig = await webcrypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    keyPair.privateKey,
    new TextEncoder().encode(`${header}.${payload}`),
  );
  return `${header}.${payload}.${b64url(new Uint8Array(sig))}`;
}

function makeEnv(overrides: Partial<WorkerEnv> = {}): WorkerEnv {
  return {
    ASSETS: {
      fetch: vi.fn(async (req: RequestInfo | URL) => {
        const u = typeof req === 'string' ? req : req instanceof URL ? req.toString() : req.url;
        return new Response(`asset:${new URL(u).pathname}`, { status: 200 });
      }),
    },
    CORE_API_ORIGIN: UPSTREAM_ORIGIN,
    ORIGIN_AUTH_SECRET: ORIGIN_SECRET,
    CF_ACCESS_TEAM_DOMAIN: TEAM_DOMAIN,
    CF_ACCESS_AUD: ACCESS_AUD,
    ALLOWED_OPERATOR_EMAIL: 'operator@example.com',
    ALLOWED_ORIGINS: STAGING_BASE,
    JWKS_FETCHER: vi.fn(async () => new Response(JSON.stringify({ keys: [publicJwk] }), { status: 200 })),
    UPSTREAM_FETCHER: vi.fn(async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Set-Cookie': 'JSESSIONID=leak; Path=/',
          Server: 'railway-internal',
          'X-Powered-By': 'Spring',
        },
      }),
    ),
    ...overrides,
  };
}

describe('Cloudflare Worker API Gateway', () => {
  beforeAll(async () => {
    keyPair = (await webcrypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair;
    const exported = await webcrypto.subtle.exportKey('jwk', keyPair.publicKey);
    publicJwk = { ...exported, kid: 'test-kid-1', alg: 'RS256', use: 'sig' };
  });

  beforeEach(() => {
    clearGatewayCachesForTests();
  });

  it('preserves static assets and SPA routing without requiring API auth', async () => {
    const env = makeEnv();
    const res = await handleWorkerRequest(new Request(`${STAGING_BASE}/monitor`), env);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('asset:/monitor');
    expect(env.UPSTREAM_FETCHER).not.toHaveBeenCalled();

    const assetsRoute = await handleWorkerRequest(new Request(`${STAGING_BASE}/assets`), env);
    expect(assetsRoute.status).toBe(200);
    expect(await assetsRoute.text()).toBe('asset:/index.html');

    const assetsSlash = await handleWorkerRequest(new Request(`${STAGING_BASE}/assets/`), env);
    expect(assetsSlash.status).toBe(200);
    expect(await assetsSlash.text()).toBe('asset:/index.html');

    const staticBundle = await handleWorkerRequest(new Request(`${STAGING_BASE}/assets/index-abc123.js`), env);
    expect(staticBundle.status).toBe(200);
    expect(await staticBundle.text()).toBe('asset:/assets/index-abc123.js');
  });

  it('fails closed when ALLOWED_OPERATOR_EMAIL is missing or invalid', async () => {
    const missingEnv = makeEnv({ ALLOWED_OPERATOR_EMAIL: '' });
    const res1 = await handleWorkerRequest(new Request(`${STAGING_BASE}/api/v1/system/status`), missingEnv);
    expect(res1.status).toBe(503);

    const invalidEnv = makeEnv({ ALLOWED_OPERATOR_EMAIL: 'not-an-email' });
    const res2 = await handleWorkerRequest(new Request(`${STAGING_BASE}/api/v1/system/status`), invalidEnv);
    expect(res2.status).toBe(503);
  });

  it('rejects missing, invalid, expired, wrong-claims, and wrong-operator Access authentication', async () => {
    const env = makeEnv();

    const missing = await handleWorkerRequest(new Request(`${STAGING_BASE}/api/v1/system/status`), env);
    expect(missing.status).toBe(401);

    const invalid = await handleWorkerRequest(
      new Request(`${STAGING_BASE}/api/v1/system/status`, {
        headers: { 'Cf-Access-Jwt-Assertion': 'not.a.jwt' },
      }),
      env,
    );
    expect(invalid.status).toBe(401);

    const expiredJwt = await signAccessJwt({ exp: Math.floor(Date.now() / 1000) - 60 });
    expect(
      (
        await handleWorkerRequest(
          new Request(`${STAGING_BASE}/api/v1/system/status`, {
            headers: { 'Cf-Access-Jwt-Assertion': expiredJwt },
          }),
          env,
        )
      ).status,
    ).toBe(401);

    const wrongIssJwt = await signAccessJwt({ iss: 'https://evil.cloudflareaccess.com' });
    expect(
      (
        await handleWorkerRequest(
          new Request(`${STAGING_BASE}/api/v1/system/status`, {
            headers: { 'Cf-Access-Jwt-Assertion': wrongIssJwt },
          }),
          env,
        )
      ).status,
    ).toBe(401);

    const wrongAudJwt = await signAccessJwt({ aud: ['other-aud'] });
    expect(
      (
        await handleWorkerRequest(
          new Request(`${STAGING_BASE}/api/v1/system/status`, {
            headers: { 'Cf-Access-Jwt-Assertion': wrongAudJwt },
          }),
          env,
        )
      ).status,
    ).toBe(401);

    const wrongOperatorJwt = await signAccessJwt({ email: 'other@example.com' });
    const forbidden = await handleWorkerRequest(
      new Request(`${STAGING_BASE}/api/v1/system/status`, {
        headers: { 'Cf-Access-Jwt-Assertion': wrongOperatorJwt },
      }),
      env,
    );
    expect(forbidden.status).toBe(403);
  });

  it('forwards authorized requests, strips spoofed/infra headers, injects origin secret, and blocks upstream redirects', async () => {
    const env = makeEnv();
    const jwt = await signAccessJwt();
    const req = new Request(`${STAGING_BASE}/api/v1/simulation/campus`, {
      method: 'GET',
      headers: {
        'Cf-Access-Jwt-Assertion': jwt,
        'X-EnergyIQ-Origin-Auth': 'spoofed-secret',
        'X-Forwarded-Host': 'evil.example',
        Cookie: 'CF_Authorization=secret-cookie; other=1',
        Authorization: 'Bearer browser-token',
        'X-Session-Id': 's-valid_session_1234',
        'X-Correlation-Id': 'corr-12345678',
      },
    });

    const res = await handleWorkerRequest(req, env);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.has('Set-Cookie')).toBe(false);
    expect(res.headers.has('Server')).toBe(false);
    expect(res.headers.has('X-Powered-By')).toBe(false);

    const upstreamMock = env.UPSTREAM_FETCHER as ReturnType<typeof vi.fn>;
    expect(upstreamMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = upstreamMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toBe(`${UPSTREAM_ORIGIN}/api/v1/simulation/campus`);

    const sentHeaders = calledInit.headers as Headers;
    expect(sentHeaders.get('X-EnergyIQ-Origin-Auth')).toBe(ORIGIN_SECRET);
    expect(sentHeaders.get('X-Session-Id')).toBe('s-valid_session_1234');
    expect(sentHeaders.get('X-Correlation-Id')).toBe('corr-12345678');
    expect(sentHeaders.has('Cookie')).toBe(false);
    expect(sentHeaders.has('Authorization')).toBe(false);
    expect(sentHeaders.has('Cf-Access-Jwt-Assertion')).toBe(false);
    expect(sentHeaders.has('X-Forwarded-Host')).toBe(false);

    const redirectEnv = makeEnv({
      UPSTREAM_FETCHER: vi.fn(async () =>
        new Response(null, { status: 302, headers: { Location: 'https://evil.example/steal' } }),
      ),
    });
    const redirectRes = await handleWorkerRequest(
      new Request(`${STAGING_BASE}/api/v1/campus`, { headers: { 'Cf-Access-Jwt-Assertion': jwt } }),
      redirectEnv,
    );
    expect(redirectRes.status).toBe(502);
  });

  it('preserves supported query parameters for assets and lighting zones and rejects invalid params', async () => {
    const env = makeEnv();
    const jwt = await signAccessJwt();
    const upstreamMock = env.UPSTREAM_FETCHER as ReturnType<typeof vi.fn>;

    const assetsRes = await handleWorkerRequest(
      new Request(`${STAGING_BASE}/api/v1/assets?category=SOLAR_PV&ignored=1`, {
        headers: { 'Cf-Access-Jwt-Assertion': jwt },
      }),
      env,
    );
    expect(assetsRes.status).toBe(200);
    expect(upstreamMock.mock.calls[0][0]).toBe(`${UPSTREAM_ORIGIN}/api/v1/assets?category=SOLAR_PV`);

    const zonesRes = await handleWorkerRequest(
      new Request(`${STAGING_BASE}/api/v1/lighting/zones?assetId=bld-library&scope=all`, {
        headers: { 'Cf-Access-Jwt-Assertion': jwt },
      }),
      env,
    );
    expect(zonesRes.status).toBe(200);
    expect(upstreamMock.mock.calls[1][0]).toBe(`${UPSTREAM_ORIGIN}/api/v1/lighting/zones?assetId=bld-library&scope=all`);

    const badZoneRes = await handleWorkerRequest(
      new Request(`${STAGING_BASE}/api/v1/lighting/zones?scope=invalid`, {
        headers: { 'Cf-Access-Jwt-Assertion': jwt },
      }),
      env,
    );
    expect(badZoneRes.status).toBe(400);
  });

  it('blocks unapproved routes, legacy lighting, fixtures, actuator, unapproved methods, and path traversal', async () => {
    const env = makeEnv();
    const jwt = await signAccessJwt();

    for (const path of [
      '/api/v1/simulation/ev/fixture',
      '/api/v1/simulation/lighting',
      '/api/v1/actuator/prometheus',
      '/api/v1/unknown',
    ]) {
      const res = await handleWorkerRequest(
        new Request(`${STAGING_BASE}${path}`, { headers: { 'Cf-Access-Jwt-Assertion': jwt } }),
        env,
      );
      expect(res.status).toBe(403);
    }

    const delRes = await handleWorkerRequest(
      new Request(`${STAGING_BASE}/api/v1/campus`, {
        method: 'DELETE',
        headers: { 'Cf-Access-Jwt-Assertion': jwt },
      }),
      env,
    );
    expect(delRes.status).toBe(405);

    const traversal = await handleWorkerRequest(
      new Request(`${STAGING_BASE}/api/v1/assets/..%2factuator`, {
        headers: { 'Cf-Access-Jwt-Assertion': jwt },
      }),
      env,
    );
    expect(traversal.status).toBe(400);

    const wsRes = await handleWorkerRequest(new Request(`${STAGING_BASE}/ws/v1/simulation/campus`), env);
    expect(wsRes.status).toBe(426);
  });

  it('rejects cross-origin state-changing requests, supports configured custom domains, and enforces streaming 16 KiB limit without Content-Length', async () => {
    const env = makeEnv({ ALLOWED_ORIGINS: 'https://twin.example.com' });
    const jwt = await signAccessJwt();

    const crossOrigin = await handleWorkerRequest(
      new Request('https://twin.example.com/api/v1/simulation/campus', {
        method: 'PUT',
        headers: {
          'Cf-Access-Jwt-Assertion': jwt,
          Origin: 'https://evil.example',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ season: 'FALL' }),
      }),
      env,
    );
    expect(crossOrigin.status).toBe(403);

    const customOriginOk = await handleWorkerRequest(
      new Request('https://twin.example.com/api/v1/simulation/campus', {
        method: 'PUT',
        headers: {
          'Cf-Access-Jwt-Assertion': jwt,
          Origin: 'https://twin.example.com',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ season: 'FALL' }),
      }),
      env,
    );
    expect(customOriginOk.status).toBe(200);

    // Streamed >16 KiB payload without Content-Length header
    const chunkedStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(10 * 1024));
        controller.enqueue(new Uint8Array(8 * 1024));
        controller.close();
      },
    });
    const oversized = await handleWorkerRequest(
      new Request('https://twin.example.com/api/v1/simulation/campus', {
        method: 'PUT',
        headers: {
          'Cf-Access-Jwt-Assertion': jwt,
          Origin: 'https://twin.example.com',
          'Content-Type': 'application/json',
        },
        body: chunkedStream,
        // @ts-expect-error duplex required by Node undici Request for ReadableStream bodies
        duplex: 'half',
      }),
      env,
    );
    expect(oversized.status).toBe(413);
  });

  it('enforces bounded rate limiting and JWKS unknown-kid refresh cooldown', async () => {
    const env = makeEnv({ RATE_LIMIT_MAX_REQUESTS: '2' });
    const jwt = await signAccessJwt();

    expect((await handleWorkerRequest(new Request(`${STAGING_BASE}/api/v1/campus`, { headers: { 'Cf-Access-Jwt-Assertion': jwt } }), env)).status).toBe(200);
    expect((await handleWorkerRequest(new Request(`${STAGING_BASE}/api/v1/campus`, { headers: { 'Cf-Access-Jwt-Assertion': jwt } }), env)).status).toBe(200);
    const limited = await handleWorkerRequest(new Request(`${STAGING_BASE}/api/v1/campus`, { headers: { 'Cf-Access-Jwt-Assertion': jwt } }), env);
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBeTruthy();

    clearGatewayCachesForTests();
    const jwksMock = vi.fn(async () => new Response(JSON.stringify({ keys: [publicJwk] }), { status: 200 }));
    const cooldownEnv = makeEnv({ JWKS_FETCHER: jwksMock });

    const unknownKid1 = await signAccessJwt({}, 'unknown-kid-1');
    const unknownKid2 = await signAccessJwt({}, 'unknown-kid-2');
    await handleWorkerRequest(new Request(`${STAGING_BASE}/api/v1/campus`, { headers: { 'Cf-Access-Jwt-Assertion': unknownKid1 } }), cooldownEnv);
    await handleWorkerRequest(new Request(`${STAGING_BASE}/api/v1/campus`, { headers: { 'Cf-Access-Jwt-Assertion': unknownKid2 } }), cooldownEnv);
    // Initial fetch + at most 1 forced refresh within 30s cooldown
    expect(jwksMock).toHaveBeenCalledTimes(2);
  });

  it('routes reserved actuator/OpenAPI/Swagger paths through wrangler run_worker_first and blocks them with 403 JSON instead of SPA HTML', async () => {
    const wranglerRaw = readFileSync(resolve(process.cwd(), 'wrangler.jsonc'), 'utf8');
    const wranglerCfg = JSON.parse(wranglerRaw) as {
      assets: { run_worker_first: string[]; not_found_handling: string };
    };
    expect(wranglerCfg.assets.not_found_handling).toBe('single-page-application');

    const matchesRunWorkerFirst = (pathname: string): boolean =>
      wranglerCfg.assets.run_worker_first.some((pattern) => {
        if (pattern.endsWith('/*')) {
          const prefix = pattern.slice(0, -1);
          return pathname.startsWith(prefix);
        }
        return pathname === pattern;
      });

    const env = makeEnv({
      ASSETS: {
        fetch: vi.fn(async (req: RequestInfo | URL) => {
          const u = typeof req === 'string' ? req : req instanceof URL ? req.toString() : req.url;
          return new Response(`<html><body>SPA:${new URL(u).pathname}</body></html>`, {
            status: 200,
            headers: { 'Content-Type': 'text/html' },
          });
        }),
      },
    });

    const dispatchViaWranglerRouting = async (rawPath: string): Promise<Response> => {
      const req = new Request(`${STAGING_BASE}${rawPath}`);
      const url = new URL(req.url);
      if (matchesRunWorkerFirst(url.pathname)) {
        return handleWorkerRequest(req, env);
      }
      return env.ASSETS.fetch(req);
    };

    for (const reservedPath of [
      '/actuator',
      '/actuator/',
      '/actuator/health',
      '/actuator/prometheus',
      '/internal',
      '/internal/observability/ai-engine/metrics',
      '/internal/observability/postgres/metrics',
      '/api-docs',
      '/v3/api-docs',
      '/v3/api-docs/',
      '/v3/api-docs/swagger-config',
      '/swagger-ui',
      '/swagger-ui/',
      '/swagger-ui/index.html',
      '/swagger-ui.html',
    ]) {
      const res = await dispatchViaWranglerRouting(reservedPath);
      expect(res.status, `Expected 403 for ${reservedPath}`).toBe(403);
      expect(res.headers.get('Content-Type')).toContain('application/json');
      const body = (await res.json()) as { code: string };
      expect(body.code).toBe('RESERVED_ENDPOINT_BLOCKED');
    }

    // Direct worker normalization catches encoded/double-slash/trailing-slash variants
    for (const encodedVariant of ['/%61ctuator/health', '//actuator/health/', '/V3/API-DOCS/']) {
      const res = await handleWorkerRequest(new Request(`${STAGING_BASE}${encodedVariant}`), env);
      expect(res.status, `Expected 403 for ${encodedVariant}`).toBe(403);
    }

    // Legitimate SPA routes and static bundles go directly to ASSETS without hitting Worker
    for (const spaPath of ['/', '/campus', '/monitor', '/operations', '/assets/index.js']) {
      expect(matchesRunWorkerFirst(spaPath)).toBe(false);
      const res = await dispatchViaWranglerRouting(spaPath);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain(`SPA:${spaPath}`);
    }

    // Exact /assets and /assets/ route through run_worker_first to serve /index.html without colliding with dist/assets/
    for (const assetsRoute of ['/assets', '/assets/']) {
      expect(matchesRunWorkerFirst(assetsRoute)).toBe(true);
      const res = await dispatchViaWranglerRouting(assetsRoute);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain('SPA:/index.html');
    }
    expect(env.UPSTREAM_FETCHER).not.toHaveBeenCalled();
  });

  it('allows Phase 8A/8B session, AI, and proposal routes, forwards validated X-Session-Token, sets frame/CSP headers, and blocks internal /api/v1/ai/tools', async () => {
    const env = makeEnv();
    const jwt = await signAccessJwt();
    const upstreamMock = env.UPSTREAM_FETCHER as ReturnType<typeof vi.fn>;
    const validToken = `st_${'a1b2c3d4'.repeat(8)}`;
    const propId = `prop-${'01234567'.repeat(4)}`;

    const allowedPostPaths = [
      '/api/v1/sessions',
      '/api/v1/ai/forecast',
      '/api/v1/ai/anomalies',
      '/api/v1/ai/optimize',
      '/api/v1/ai/advisor/chat',
      `/api/v1/ai/proposals/${propId}/approve`,
      `/api/v1/ai/proposals/${propId}/dismiss`,
    ];

    for (const path of allowedPostPaths) {
      const res = await handleWorkerRequest(
        new Request(`${STAGING_BASE}${path}`, {
          method: 'POST',
          headers: {
            'Cf-Access-Jwt-Assertion': jwt,
            Origin: STAGING_BASE,
            'Content-Type': 'application/json',
            'X-Session-Id': 's-valid_session_1234',
            'X-Session-Token': validToken,
          },
          body: JSON.stringify({}),
        }),
        env,
      );
      expect(res.status, `Expected 200 for POST ${path}`).toBe(200);
      expect(res.headers.get('X-Frame-Options')).toBe('DENY');
      expect(res.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
      expect(res.headers.get('Cache-Control')).toBe('no-store');
    }

    const lastHeaders = upstreamMock.mock.calls.at(-1)?.[1].headers as Headers;
    expect(lastHeaders.get('X-Session-Token')).toBe(validToken);

    const getProp = await handleWorkerRequest(
      new Request(`${STAGING_BASE}/api/v1/ai/proposals/${propId}`, {
        headers: {
          'Cf-Access-Jwt-Assertion': jwt,
          'X-Session-Token': 'invalid-token-format',
        },
      }),
      env,
    );
    expect(getProp.status).toBe(200);
    const getPropHeaders = upstreamMock.mock.calls.at(-1)?.[1].headers as Headers;
    expect(getPropHeaders.has('X-Session-Token')).toBe(false);

    for (const blockedPath of ['/api/v1/ai/tools', '/api/v1/ai/proposals/not-a-valid-id']) {
      const blocked = await handleWorkerRequest(
        new Request(`${STAGING_BASE}${blockedPath}`, {
          headers: { 'Cf-Access-Jwt-Assertion': jwt },
        }),
        env,
      );
      expect(blocked.status).toBe(403);
    }
  });
  it('opts in to anonymous API access without weakening the protected default or upstream authentication', async () => {
    const path = `${STAGING_BASE}/api/v1/system/status`;
    const request = () => new Request(path, {
      headers: { 'CF-Connecting-IP': '192.0.2.10', 'X-EnergyIQ-Origin-Auth': 'spoofed', Cookie: 'test=1' },
    });
    const protectedEnv = makeEnv();
    expect((await handleWorkerRequest(request(), protectedEnv)).status).toBe(401);
    expect(protectedEnv.UPSTREAM_FETCHER).not.toHaveBeenCalled();
    const env = makeEnv({
      PUBLIC_VISITOR_ACCESS: 'true', CF_ACCESS_TEAM_DOMAIN: undefined,
      CF_ACCESS_AUD: undefined, ALLOWED_OPERATOR_EMAIL: undefined,
    });
    expect((await handleWorkerRequest(request(), env)).status).toBe(200);
    expect(env.JWKS_FETCHER).not.toHaveBeenCalled();
    const headers = vi.mocked(env.UPSTREAM_FETCHER!).mock.calls[0][1]!.headers as Headers;
    expect(headers.get('X-EnergyIQ-Origin-Auth')).toBe(ORIGIN_SECRET);
    expect(headers.has('Cookie')).toBe(false);
    expect((await handleWorkerRequest(request(), { ...env, ORIGIN_AUTH_SECRET: undefined })).status).toBe(503);
    expect((await handleWorkerRequest(new Request(path), env)).status).toBe(403);
  });

  it('requires visitor credentials on scoped routes and preserves CSRF and private endpoint protection', async () => {
    const env = makeEnv({ PUBLIC_VISITOR_ACCESS: 'true' });
    const headers = { 'CF-Connecting-IP': '192.0.2.11', Origin: STAGING_BASE };
    const chat = `${STAGING_BASE}/api/v1/ai/advisor/chat`;
    expect((await handleWorkerRequest(new Request(chat, { method: 'POST', headers }), env)).status).toBe(401);
    const scoped = { ...headers, 'X-Session-Id': 'visitor-test-1', 'X-Session-Token': 'st_' + 'a'.repeat(64) };
    expect((await handleWorkerRequest(new Request(chat, {
      method: 'POST', headers: { ...scoped, Origin: 'https://other.invalid' },
    }), env)).status).toBe(403);
    expect((await handleWorkerRequest(new Request(chat, { method: 'POST', headers: scoped }), env)).status).toBe(200);
    for (const path of ['/actuator/prometheus', '/internal/observability/postgres/metrics', '/api/v1/ai/tools']) {
      expect((await handleWorkerRequest(new Request(STAGING_BASE + path, { headers }), env)).status).toBe(403);
    }
    expect((await handleWorkerRequest(new Request(STAGING_BASE + '/ws/ev', { headers }), env)).status).toBe(426);
    expect(env.UPSTREAM_FETCHER).toHaveBeenCalledTimes(1);
  });

  it('bounds public session issuance and expensive requests per IP with retry hints', async () => {
    const env = makeEnv({ PUBLIC_VISITOR_ACCESS: 'true' });
    const headers = { 'CF-Connecting-IP': '192.0.2.12', Origin: STAGING_BASE };
    const post = (path: string, extra = {}) => handleWorkerRequest(new Request(STAGING_BASE + path, {
      method: 'POST', headers: { ...headers, ...extra },
    }), env);
    for (let i = 0; i < 5; i++) expect((await post('/api/v1/sessions')).status).toBe(200);
    const limited = await post('/api/v1/sessions');
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('Retry-After'))).toBeGreaterThan(0);
    const scoped = { 'X-Session-Id': 'visitor-test-1', 'X-Session-Token': 'st_' + 'a'.repeat(64) };
    for (let i = 0; i < 10; i++) expect((await post('/api/v1/ai/advisor/chat', scoped)).status).toBe(200);
    expect((await post('/api/v1/ai/advisor/chat', scoped)).status).toBe(429);
    expect(env.UPSTREAM_FETCHER).toHaveBeenCalledTimes(15);
  });

  it('bounds aggregate public API requests and rejects new identities when active buckets are full', async () => {
    const env = makeEnv({ PUBLIC_VISITOR_ACCESS: 'true' });
    const get = (ip: string) => handleWorkerRequest(new Request(STAGING_BASE + '/api/v1/system/status', {
      headers: { 'CF-Connecting-IP': ip },
    }), env);
    for (let i = 0; i < 600; i++) {
      expect((await get('192.0.2.' + (1 + Math.floor(i / 100)))).status).toBe(200);
    }
    expect((await get('192.0.2.99')).status).toBe(429);
    clearGatewayCachesForTests();
    for (let i = 0; i < 255; i++) {
      expect((await get('2001:db8::' + i.toString(16))).status).toBe(200);
    }
    expect((await get('2001:db8::aaaa')).status).toBe(429);
  });

  it('allows Advisor SSE streaming route with non-buffering headers and preserves auth guards', async () => {
    const streamEnv = makeEnv({
      PUBLIC_VISITOR_ACCESS: 'true',
      UPSTREAM_FETCHER: vi.fn(async () =>
        new Response('event: meta\ndata: {"mode":"GROQ_CLOUD"}\n\nevent: done\ndata: {}\n\n', {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
        }),
      ),
    });
    const streamUrl = `${STAGING_BASE}/api/v1/ai/advisor/chat/stream`;
    const baseHeaders = { 'CF-Connecting-IP': '192.0.2.25', Origin: STAGING_BASE };

    // Missing session credentials rejected with 401
    expect(
      (await handleWorkerRequest(new Request(streamUrl, { method: 'POST', headers: baseHeaders }), streamEnv)).status,
    ).toBe(401);

    const scopedHeaders = {
      ...baseHeaders,
      'Content-Type': 'application/json',
      'X-Session-Id': 'visitor-stream-1',
      'X-Session-Token': `st_${'b'.repeat(64)}`,
    };
    const res = await handleWorkerRequest(
      new Request(streamUrl, {
        method: 'POST',
        headers: scopedHeaders,
        body: JSON.stringify({ message: 'Summarize grid peak' }),
      }),
      streamEnv,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/event-stream');
    expect(res.headers.get('Cache-Control')).toBe('no-cache, no-transform');
    expect(res.headers.get('X-Accel-Buffering')).toBe('no');
    expect(await res.text()).toContain('event: done');

    const sentHeaders = vi.mocked(streamEnv.UPSTREAM_FETCHER!).mock.calls[0][1]!.headers as Headers;
    expect(sentHeaders.get('X-EnergyIQ-Origin-Auth')).toBe(ORIGIN_SECRET);
    expect(sentHeaders.get('X-Session-Token')).toBe(scopedHeaders['X-Session-Token']);
  });

});
