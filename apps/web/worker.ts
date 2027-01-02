export interface AssetFetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface WorkerEnv {
  ASSETS: AssetFetcher;
  CORE_API_ORIGIN?: string;
  ORIGIN_AUTH_SECRET?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  ALLOWED_OPERATOR_EMAIL?: string;
  PUBLIC_VISITOR_ACCESS?: string;
  ALLOWED_ORIGINS?: string;
  RATE_LIMIT_MAX_REQUESTS?: string;
  JWKS_FETCHER?: (url: string) => Promise<Response>;
  UPSTREAM_FETCHER?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

interface JwkKey extends JsonWebKey {
  kid?: string;
  alg?: string;
  kty?: string;
  use?: string;
}

interface JwksResponse {
  keys?: JwkKey[];
}

interface AccessJwtPayload {
  aud?: string | string[];
  iss?: string;
  exp?: number;
  nbf?: number;
  email?: string;
  sub?: string;
}

const MAX_BODY_BYTES = 16 * 1024;
const UPSTREAM_TIMEOUT_MS = 15_000;
const UPSTREAM_STREAM_TIMEOUT_MS = 45_000;
const JWKS_CACHE_TTL_MS = 5 * 60_000;
const JWKS_REFRESH_COOLDOWN_MS = 30_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const DEFAULT_RATE_LIMIT_MAX = 120;
const MAX_RATE_LIMIT_ENTRIES = 256;
// Public edge budgets are per Worker isolate, not globally distributed quotas.
const PUBLIC_GLOBAL_RATE_LIMIT = 600;
const PUBLIC_SESSION_RATE_LIMIT = 5;
const PUBLIC_AI_RATE_LIMIT = 10;

const CORRELATION_ID_RE = /^[A-Za-z0-9._-]{8,64}$/;
const SESSION_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const SESSION_TOKEN_RE = /^st_[0-9a-f]{64}$/;
const ASSET_PATH_RE = /^\/api\/v1\/assets\/[a-z0-9-]+$/;
const PROPOSAL_PATH_RE = /^\/api\/v1\/ai\/proposals\/prop-[0-9a-f]{32}$/;
const PROPOSAL_ACTION_PATH_RE = /^\/api\/v1\/ai\/proposals\/prop-[0-9a-f]{32}\/(approve|dismiss)$/;
const ASSET_CATEGORY_RE = /^[A-Z_]{1,32}$/;
const ASSET_ID_PARAM_RE = /^[a-z0-9-]{1,64}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const RESERVED_PREFIXES = ['/actuator', '/v3/api-docs', '/swagger-ui', '/api-docs', '/internal'];
const RESERVED_EXACT = new Set(['/swagger-ui.html']);

const ROUTE_METHODS = new Map<string, ReadonlySet<string>>([
  ['/api/v1/system/status', new Set(['GET'])],
  ['/api/v1/system/dashboards', new Set(['GET'])],
  ['/api/v1/sessions', new Set(['POST'])],
  ['/api/v1/campus', new Set(['GET'])],
  ['/api/v1/assets', new Set(['GET'])],
  ['/api/v1/links', new Set(['GET'])],
  ['/api/v1/scenarios', new Set(['GET'])],
  ['/api/v1/lighting/zones', new Set(['GET'])],
  ['/api/v1/simulation/campus', new Set(['GET', 'PUT'])],
  ['/api/v1/simulation/campus/sync', new Set(['POST'])],
  ['/api/v1/simulation/campus/reset', new Set(['POST'])],
  ['/api/v1/simulation/campus/cities', new Set(['GET'])],
  ['/api/v1/simulation/ev', new Set(['GET'])],
  ['/api/v1/ai/forecast', new Set(['POST'])],
  ['/api/v1/ai/anomalies', new Set(['POST'])],
  ['/api/v1/ai/optimize', new Set(['POST'])],
  ['/api/v1/ai/advisor/chat', new Set(['POST'])],
  ['/api/v1/ai/advisor/chat/stream', new Set(['POST'])],
]);

const STRIPPED_RESPONSE_HEADERS = [
  'set-cookie',
  'server',
  'x-powered-by',
  'via',
  'x-aspnet-version',
  'location',
  'www-authenticate',
];

let cachedJwks: { teamDomain: string; expiresAt: number; keys: JwkKey[] } | null = null;
let lastJwksForceRefreshAt = 0;
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

export function clearGatewayCachesForTests(): void {
  cachedJwks = null;
  lastJwksForceRefreshAt = 0;
  rateLimitBuckets.clear();
}

function jsonError(
  status: number,
  code: string,
  message: string,
  correlationId: string,
  extraHeaders?: Record<string, string>,
): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Pragma: 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'Referrer-Policy': 'no-referrer',
    'X-Correlation-Id': correlationId,
    ...extraHeaders,
  };
  return new Response(JSON.stringify({ code, message, correlationId }), { status, headers });
}

function resolveCorrelationId(request: Request): string {
  const incoming = request.headers.get('X-Correlation-Id')?.trim();
  if (incoming && CORRELATION_ID_RE.test(incoming)) {
    return incoming;
  }
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `gw-${Date.now()}`;
}

function validateUpstreamOrigin(raw: string | undefined): URL | null {
  if (!raw) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.pathname !== '/' && parsed.pathname !== '') return null;
  if (parsed.search || parsed.hash) return null;
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]') {
    return null;
  }
  return parsed;
}

function isMalformedRawUrl(rawUrl: string): boolean {
  const lower = rawUrl.toLowerCase();
  if (
    lower.includes('..') ||
    lower.includes('%2e') ||
    lower.includes('%2f') ||
    lower.includes('%5c') ||
    rawUrl.includes('\\')
  ) {
    return true;
  }
  for (let i = 0; i < rawUrl.length; i += 1) {
    const code = rawUrl.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function normalizePathname(rawPath: string): string {
  let decoded = rawPath;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    decoded = rawPath;
  }
  const collapsed = decoded.replace(/\/{2,}/g, '/').toLowerCase();
  if (collapsed.length > 1 && collapsed.endsWith('/')) {
    return collapsed.slice(0, -1);
  }
  return collapsed;
}

function isReservedAdminOrDocsPath(pathname: string): boolean {
  const normalized = normalizePathname(pathname);
  if (RESERVED_EXACT.has(normalized)) return true;
  return RESERVED_PREFIXES.some((prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`));
}

function matchAllowedRoute(pathname: string, method: string): 'OK' | 'METHOD_NOT_ALLOWED' | 'FORBIDDEN' {
  const allowedMethods =
    ROUTE_METHODS.get(pathname) ??
    (ASSET_PATH_RE.test(pathname) || PROPOSAL_PATH_RE.test(pathname)
      ? new Set(['GET'])
      : PROPOSAL_ACTION_PATH_RE.test(pathname)
        ? new Set(['POST'])
        : undefined);
  if (!allowedMethods) {
    return 'FORBIDDEN';
  }
  return allowedMethods.has(method) ? 'OK' : 'METHOD_NOT_ALLOWED';
}

function buildSanitizedQuery(pathname: string, searchParams: URLSearchParams): { ok: true; query: string } | { ok: false } {
  if (pathname === '/api/v1/assets') {
    const category = searchParams.get('category')?.trim();
    if (!category) return { ok: true, query: '' };
    if (!ASSET_CATEGORY_RE.test(category)) return { ok: false };
    return { ok: true, query: `?category=${encodeURIComponent(category)}` };
  }
  if (pathname === '/api/v1/lighting/zones') {
    const out = new URLSearchParams();
    const assetId = searchParams.get('assetId')?.trim();
    const scope = searchParams.get('scope')?.trim();
    if (assetId) {
      if (!ASSET_ID_PARAM_RE.test(assetId)) return { ok: false };
      out.set('assetId', assetId);
    }
    if (scope) {
      if (scope !== 'vertical-slice' && scope !== 'all') return { ok: false };
      out.set('scope', scope);
    }
    const qs = out.toString();
    return { ok: true, query: qs ? `?${qs}` : '' };
  }
  return { ok: true, query: '' };
}

function checkRateLimit(key: string, maxRequests: number, rejectWhenFull = false): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const existing = rateLimitBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    if (rateLimitBuckets.size >= MAX_RATE_LIMIT_ENTRIES) {
      for (const [k, v] of rateLimitBuckets) {
        if (v.resetAt <= now) rateLimitBuckets.delete(k);
      }
      if (rateLimitBuckets.size >= MAX_RATE_LIMIT_ENTRIES) {
        // Don't allow public clients to evict active rate-limit buckets by churning IPs.
        if (rejectWhenFull) return { allowed: false, retryAfterSec: 60 };
        const oldestKey = rateLimitBuckets.keys().next().value;
        if (oldestKey !== undefined) rateLimitBuckets.delete(oldestKey);
      }
    }
    rateLimitBuckets.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (existing.count >= maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return { allowed: false, retryAfterSec };
  }
  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

function decodeBase64Url(segment: string): Uint8Array {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(segment.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function extractAccessJwt(request: Request): string | null {
  const headerJwt = request.headers.get('Cf-Access-Jwt-Assertion')?.trim();
  if (headerJwt) return headerJwt;
  const cookieHeader = request.headers.get('Cookie');
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = part.slice(0, eqIdx).trim();
    if (name === 'CF_Authorization') {
      const value = part.slice(eqIdx + 1).trim();
      return value || null;
    }
  }
  return null;
}

async function fetchJwksKeys(teamDomain: string, env: WorkerEnv, forceRefresh = false): Promise<JwkKey[]> {
  const now = Date.now();
  if (!forceRefresh && cachedJwks && cachedJwks.teamDomain === teamDomain && cachedJwks.expiresAt > now) {
    return cachedJwks.keys;
  }
  if (forceRefresh && now - lastJwksForceRefreshAt < JWKS_REFRESH_COOLDOWN_MS) {
    return cachedJwks?.teamDomain === teamDomain ? cachedJwks.keys : [];
  }
  if (forceRefresh) {
    lastJwksForceRefreshAt = now;
  }
  const fetcher = env.JWKS_FETCHER ?? ((u: string) => fetch(u, { signal: AbortSignal.timeout(5_000) }));
  const res = await fetcher(`https://${teamDomain}/cdn-cgi/access/certs`);
  if (!res.ok) {
    throw new Error(`JWKS fetch failed (${res.status})`);
  }
  const body = (await res.json()) as JwksResponse;
  const keys = Array.isArray(body.keys) ? body.keys.slice(0, 32) : [];
  cachedJwks = { teamDomain, expiresAt: now + JWKS_CACHE_TTL_MS, keys };
  return keys;
}

async function verifyAccessJwt(
  token: string,
  teamDomain: string,
  expectedAud: string,
  env: WorkerEnv,
): Promise<AccessJwtPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  let header: { alg?: unknown; kid?: unknown };
  let payload: AccessJwtPayload;
  try {
    const parsedHeader = JSON.parse(new TextDecoder().decode(decodeBase64Url(headerB64)));
    const parsedPayload = JSON.parse(new TextDecoder().decode(decodeBase64Url(payloadB64)));
    if (!parsedHeader || typeof parsedHeader !== 'object' || Array.isArray(parsedHeader)) return null;
    if (!parsedPayload || typeof parsedPayload !== 'object' || Array.isArray(parsedPayload)) return null;
    header = parsedHeader as { alg?: unknown; kid?: unknown };
    payload = parsedPayload as AccessJwtPayload;
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || header.kid.length === 0 || header.kid.length > 128) {
    return null;
  }

  let keys = await fetchJwksKeys(teamDomain, env, false);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    keys = await fetchJwksKeys(teamDomain, env, true);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) return null;

  let cryptoKey: CryptoKey;
  try {
    cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
  } catch {
    return null;
  }

  const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signature = decodeBase64Url(sigB64);
  const validSig = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signature as unknown as BufferSource,
    signingInput,
  );
  if (!validSig) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= nowSec) return null;
  if (payload.nbf !== undefined && (typeof payload.nbf !== 'number' || !Number.isFinite(payload.nbf) || payload.nbf > nowSec)) {
    return null;
  }
  if (typeof payload.sub !== 'string' || payload.sub.trim().length === 0) return null;
  if (typeof payload.email !== 'string' || !EMAIL_RE.test(payload.email.trim())) return null;

  const expectedIss = `https://${teamDomain}`;
  if (typeof payload.iss !== 'string' || payload.iss.replace(/\/+$/, '') !== expectedIss) return null;

  const audList = Array.isArray(payload.aud)
    ? payload.aud.filter((a): a is string => typeof a === 'string')
    : typeof payload.aud === 'string'
      ? [payload.aud]
      : [];
  if (!audList.includes(expectedAud)) return null;

  return payload;
}

function parseAllowedOrigins(raw: string | undefined): Set<string> | null {
  if (!raw || !raw.trim()) return null;
  const set = new Set<string>();
  for (const item of raw.split(',')) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' && parsed.pathname === '/' && !parsed.search && !parsed.hash) {
        set.add(parsed.origin);
      }
    } catch {
      // Ignore malformed entries
    }
  }
  return set.size > 0 ? set : null;
}

function isAllowedStateChangeOrigin(request: Request, url: URL, env: WorkerEnv): boolean {
  const secFetchSite = request.headers.get('Sec-Fetch-Site')?.trim().toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin') {
    return false;
  }
  const origin = request.headers.get('Origin')?.trim();
  if (!origin || url.protocol !== 'https:') {
    return false;
  }
  const configured = parseAllowedOrigins(env.ALLOWED_ORIGINS);
  if (configured) {
    return configured.has(origin) && origin === url.origin;
  }
  return origin === url.origin;
}

async function readBoundedBody(request: Request, maxBytes: number): Promise<Uint8Array | null> {
  if (!request.body) {
    return new Uint8Array(0);
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value || value.byteLength === 0) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

export async function handleWorkerRequest(request: Request, env: WorkerEnv): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const correlationId = resolveCorrelationId(request);

  // Block reserved administrative, actuator, and OpenAPI/Swagger endpoints before asset fallback
  if (isReservedAdminOrDocsPath(pathname)) {
    return jsonError(
      403,
      'RESERVED_ENDPOINT_BLOCKED',
      'Administrative, actuator, and API documentation endpoints are not exposed.',
      correlationId,
    );
  }

  // Serve the SPA entrypoint for /assets so the static dist/assets/ directory never causes a redirect/403
  if (
    (pathname === '/assets' || pathname === '/assets/') &&
    (request.method === 'GET' || request.method === 'HEAD')
  ) {
    const indexUrl = new URL('/index.html', request.url);
    return env.ASSETS.fetch(new Request(indexUrl, { method: request.method, headers: request.headers }));
  }

  // Preserve static assets and SPA routing for all non-API / non-WS routes
  if (
    pathname !== '/api' &&
    !pathname.startsWith('/api/') &&
    pathname !== '/ws' &&
    !pathname.startsWith('/ws/')
  ) {
    return env.ASSETS.fetch(request);
  }

  if (pathname === '/ws' || pathname.startsWith('/ws/')) {
    return jsonError(
      426,
      'WEBSOCKET_NOT_SUPPORTED_IN_STAGING',
      'WebSocket upgrades are disabled in cloud staging; use REST polling.',
      correlationId,
    );
  }

  if (isMalformedRawUrl(request.url)) {
    return jsonError(400, 'BAD_REQUEST', 'Malformed request path.', correlationId);
  }

  const method = request.method.toUpperCase();
  const routeCheck = matchAllowedRoute(pathname, method);
  if (routeCheck === 'FORBIDDEN') {
    return jsonError(403, 'ROUTE_NOT_ALLOWED', 'Requested API route is not exposed by the gateway.', correlationId);
  }
  if (routeCheck === 'METHOD_NOT_ALLOWED') {
    return jsonError(405, 'METHOD_NOT_ALLOWED', 'HTTP method is not allowed on this route.', correlationId);
  }

  const queryCheck = buildSanitizedQuery(pathname, url.searchParams);
  if (!queryCheck.ok) {
    return jsonError(400, 'BAD_REQUEST', 'Invalid query parameter value.', correlationId);
  }

  const upstreamOrigin = validateUpstreamOrigin(env.CORE_API_ORIGIN);
  const originSecret = env.ORIGIN_AUTH_SECRET?.trim();
  const publicAccess = env.PUBLIC_VISITOR_ACCESS?.trim() === 'true';
  const teamDomain = env.CF_ACCESS_TEAM_DOMAIN?.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const accessAud = env.CF_ACCESS_AUD?.trim();
  const allowedOperator = env.ALLOWED_OPERATOR_EMAIL?.trim().toLowerCase();

  if (
    !upstreamOrigin ||
    !originSecret ||
    originSecret.length < 32 ||
    (!publicAccess && (!teamDomain || !accessAud || !allowedOperator || !EMAIL_RE.test(allowedOperator)))
  ) {
    return jsonError(503, 'GATEWAY_MISCONFIGURED', 'Cloud gateway security configuration is incomplete.', correlationId);
  }

  const parsedLimit = Number(env.RATE_LIMIT_MAX_REQUESTS ?? DEFAULT_RATE_LIMIT_MAX);
  const rateLimitMax = Number.isFinite(parsedLimit) && parsedLimit >= 1 ? Math.floor(parsedLimit) : DEFAULT_RATE_LIMIT_MAX;

  if (publicAccess) {
    // Cloudflare supplies this trusted ingress header; never use client-supplied X-Forwarded-For.
    const clientIp = request.headers.get('CF-Connecting-IP')?.trim();
    if (!clientIp) {
      return jsonError(403, 'PUBLIC_INGRESS_REQUIRED', 'Public API access requires Cloudflare ingress.', correlationId);
    }

    const budgets: [string, number][] = [
      ['public:all', PUBLIC_GLOBAL_RATE_LIMIT],
      [`public:ip:${clientIp}`, Math.min(rateLimitMax, DEFAULT_RATE_LIMIT_MAX)],
    ];
    if (pathname === '/api/v1/sessions') budgets.push([`public:session:${clientIp}`, PUBLIC_SESSION_RATE_LIMIT]);
    if (pathname.startsWith('/api/v1/ai/')) budgets.push([`public:ai:${clientIp}`, PUBLIC_AI_RATE_LIMIT]);

    for (const [key, limit] of budgets) {
      const result = checkRateLimit(key, limit, true);
      if (!result.allowed) {
        return jsonError(429, 'RATE_LIMITED', 'Public API rate limit exceeded.', correlationId, {
          'Retry-After': String(result.retryAfterSec),
        });
      }
    }

    const sessionScoped = pathname.startsWith('/api/v1/ai/') ||
      (pathname.startsWith('/api/v1/simulation/') && pathname !== '/api/v1/simulation/campus/cities');
    if (sessionScoped) {
      const id = request.headers.get('X-Session-Id')?.trim() ?? '';
      const token = request.headers.get('X-Session-Token')?.trim() ?? '';
      if (!SESSION_ID_RE.test(id) || !SESSION_TOKEN_RE.test(token)) {
        return jsonError(401, 'SESSION_REQUIRED', 'A visitor session credential is required.', correlationId);
      }
      // Core API still validates actual ownership, expiration and authorization.
    }
  } else {
    const jwt = extractAccessJwt(request);
    if (!jwt) {
      const clientIp = request.headers.get('CF-Connecting-IP')?.trim() || 'anonymous';
      const rl = checkRateLimit(`unauth:${clientIp}`, Math.min(30, rateLimitMax));
      if (!rl.allowed) {
        return jsonError(429, 'RATE_LIMITED', 'Too many unauthenticated requests.', correlationId, {
          'Retry-After': String(rl.retryAfterSec),
        });
      }
      return jsonError(401, 'UNAUTHORIZED', 'Verified Cloudflare Access authentication is required.', correlationId);
    }

    let jwtPayload: AccessJwtPayload | null = null;
    try {
      jwtPayload = await verifyAccessJwt(jwt, teamDomain!, accessAud!, env);
    } catch {
      return jsonError(503, 'AUTH_VERIFICATION_UNAVAILABLE', 'Unable to verify Access signing keys.', correlationId);
    }

    if (!jwtPayload) {
      return jsonError(401, 'UNAUTHORIZED', 'Invalid or expired Cloudflare Access token.', correlationId);
    }

    const email = jwtPayload.email!.trim().toLowerCase();
    if (email !== allowedOperator) {
      return jsonError(403, 'FORBIDDEN', 'Authenticated user is not authorized for staging access.', correlationId);
    }

    const rateResult = checkRateLimit(`op:${email}`, rateLimitMax);
    if (!rateResult.allowed) {
      return jsonError(429, 'RATE_LIMITED', 'Rate limit exceeded for staging operator.', correlationId, {
        'Retry-After': String(rateResult.retryAfterSec),
      });
    }
  }

  if (method === 'PUT' || method === 'POST') {
    if (!isAllowedStateChangeOrigin(request, url, env)) {
      return jsonError(403, 'CSRF_ORIGIN_REJECTED', 'Cross-origin state-changing request rejected.', correlationId);
    }
  }

  let bodyBytes: Uint8Array | undefined;
  if (method === 'PUT' || method === 'POST') {
    const declaredLen = request.headers.get('Content-Length');
    if (declaredLen !== null) {
      const parsedLen = Number(declaredLen);
      if (!Number.isFinite(parsedLen) || parsedLen < 0 || parsedLen > MAX_BODY_BYTES) {
        return jsonError(413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds 16 KiB limit.', correlationId);
      }
    }
    const streamed = await readBoundedBody(request, MAX_BODY_BYTES);
    if (streamed === null) {
      return jsonError(413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds 16 KiB limit.', correlationId);
    }
    bodyBytes = streamed;
  }

  // Construct sanitized upstream headers (strip cookies, browser auth, forwarded, and origin auth headers)
  const upstreamHeaders = new Headers();
  const accept = request.headers.get('Accept');
  upstreamHeaders.set('Accept', accept && accept.trim() ? accept : 'application/json');
  upstreamHeaders.set('X-Correlation-Id', correlationId);
  upstreamHeaders.set('X-EnergyIQ-Origin-Auth', originSecret);

  const sessionId = request.headers.get('X-Session-Id')?.trim();
  if (sessionId && SESSION_ID_RE.test(sessionId)) {
    upstreamHeaders.set('X-Session-Id', sessionId);
  }

  const sessionToken = request.headers.get('X-Session-Token')?.trim();
  if (sessionToken && SESSION_TOKEN_RE.test(sessionToken)) {
    upstreamHeaders.set('X-Session-Token', sessionToken);
  }

  if (method === 'PUT' || method === 'POST') {
    const contentType = request.headers.get('Content-Type')?.trim();
    if (contentType) {
      upstreamHeaders.set('Content-Type', contentType);
    }
  }

  const upstreamUrl = new URL(`${pathname}${queryCheck.query}`, upstreamOrigin);
  if (upstreamUrl.origin !== upstreamOrigin.origin) {
    return jsonError(400, 'BAD_REQUEST', 'Upstream origin mismatch.', correlationId);
  }

  const upstreamFetcher = env.UPSTREAM_FETCHER ?? globalThis.fetch;
  const isStreamRoute = pathname === '/api/v1/ai/advisor/chat/stream';
  let upstreamResponse: Response;
  try {
    upstreamResponse = await upstreamFetcher(upstreamUrl.toString(), {
      method,
      headers: upstreamHeaders,
      body: bodyBytes as BodyInit | undefined,
      redirect: 'manual',
      signal: isStreamRoute ? AbortSignal.timeout(UPSTREAM_STREAM_TIMEOUT_MS) : AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    return jsonError(
      isTimeout ? 504 : 502,
      isTimeout ? 'GATEWAY_TIMEOUT' : 'BAD_GATEWAY',
      isTimeout ? 'Upstream backend request timed out.' : 'Unable to reach upstream backend.',
      correlationId,
    );
  }

  if (upstreamResponse.status >= 300 && upstreamResponse.status < 400) {
    return jsonError(502, 'UPSTREAM_REDIRECT_BLOCKED', 'Upstream redirects are not permitted.', correlationId);
  }

  const responseHeaders = new Headers(upstreamResponse.headers);
  for (const headerName of STRIPPED_RESPONSE_HEADERS) {
    responseHeaders.delete(headerName);
  }
  const respContentType = responseHeaders.get('Content-Type')?.toLowerCase() ?? '';
  if (respContentType.includes('text/event-stream')) {
    responseHeaders.set('Cache-Control', 'no-cache, no-transform');
    responseHeaders.set('X-Accel-Buffering', 'no');
  } else {
    responseHeaders.set('Cache-Control', 'no-store');
  }
  responseHeaders.set('Pragma', 'no-cache');
  responseHeaders.set('X-Content-Type-Options', 'nosniff');
  responseHeaders.set('X-Frame-Options', 'DENY');
  responseHeaders.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  responseHeaders.set('Referrer-Policy', 'no-referrer');
  if (!responseHeaders.has('X-Correlation-Id')) {
    responseHeaders.set('X-Correlation-Id', correlationId);
  }

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  });
}

export default {
  fetch(request: Request, env: WorkerEnv): Promise<Response> {
    return handleWorkerRequest(request, env);
  },
};
