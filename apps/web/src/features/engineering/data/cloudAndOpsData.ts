import type { VerificationScope } from './types';

export interface CloudTopologyNode {
  id: 'browser' | 'worker' | 'core' | 'private' | 'oracle' | 'grafanaCloud' | 'groqCloud';
  label: string;
  subtitle: string;
  provider: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  stroke: string;
  textFill: string;
  role: string;
  securityRule: string;
  evidenceScope: VerificationScope;
  scopeLabel: string;
  sourceRef: string;
}

export interface TelemetryFlowSpec {
  id: 'metrics' | 'logs';
  label: string;
  title: string;
  summary: string;
  cadence: string;
  auth: string;
  boundaryRule: string;
  steps: Array<{
    step: string;
    actor: string;
    detail: string;
    statusNote?: string;
  }>;
}

export interface TrustBoundaryRow {
  id: string;
  boundary: string;
  mechanism: string;
  permits: string;
  rejects: string;
  semanticsNote: string;
  scope: VerificationScope;
  scopeLabel: string;
}

export interface FeaturedInvestigation {
  id: string;
  number: string;
  title: string;
  tag: string;
  scope: VerificationScope;
  scopeLabel: string;
  summary: string;
  steps: Array<{
    label: string;
    detail: string;
    tone?: 'neutral' | 'confirmed' | 'hardening';
  }>;
  lesson: string;
}

export type ValidationLayer =
  | 'All'
  | 'Automated'
  | 'Infrastructure'
  | 'Integration'
  | 'Security'
  | 'Browser';

export interface ValidationMatrixEntry {
  id: string;
  layer: Exclude<ValidationLayer, 'All'>;
  check: string;
  evidenceType: string;
  scope: VerificationScope;
  scopeLabel: string;
  result: string;
}

export interface TradeOffCardData {
  id: string;
  decision: string;
  alternative: string;
  chosen: string;
  tradeOff: string;
  revisitTrigger: string;
}

export const CLOUD_OPS_META = {
  eyebrow: 'Inside EnergyIQ · Cloud & Ops',
  title: 'From Local Compose to Distributed Cloud',
  subtitle:
    'How I split EnergyIQ across Cloudflare Workers, Railway, an Oracle Cloud Ubuntu VM, and Grafana Cloud—preserving strict security boundaries, honest telemetry, and free-tier discipline.',
  updatedAt: '2026-12-30',
  readingTime: '7 min read',
};

export const CLOUD_OPS_METRICS = [
  { value: '4', label: 'Cloud roles', detail: 'Workers · Railway · Oracle · Grafana Cloud' },
  { value: '18', label: 'Core API metric allowlist', detail: '5s Core · 10s relay · 4s timeout' },
  { value: '3', label: 'Public dashboards', detail: 'System Health · Campus Energy · EV Ops' },
  { value: '5', label: 'Validation layers', detail: 'Repo/CLI vs. owner-verified deployed' },
];

export const CLOUD_OPS_SECTIONS = [
  { id: 'cloud-local-to-cloud', number: '01', label: 'From Local to Cloud' },
  { id: 'cloud-topology', number: '02', label: 'Distributed Deployment' },
  { id: 'cloud-observability', number: '03', label: 'Observability Flows' },
  { id: 'cloud-security', number: '04', label: 'Secure by Design' },
  { id: 'cloud-investigations', number: '05', label: 'Production Investigations' },
  { id: 'cloud-constraints', number: '06', label: 'Constraints & Trade-Offs' },
  { id: 'cloud-reflection', number: '07', label: 'What Production Taught Me' },
] as const;

export const LOCAL_TO_CLOUD_COPY = {
  lead: 'Inside local Docker Compose, convenience and trust align by default. My React client calls Spring Boot over loopback, Prometheus scrapes unauthenticated metrics over container DNS, and Grafana OSS reads local stores on one machine.',
  paragraphs: [
    'Moving EnergyIQ into a publicly reachable environment broke every one of those assumptions at once. First, there was no shared private network across providers—once the frontend ran on Cloudflare Workers, application services ran on Railway, and observability ran on an Oracle Cloud Ubuntu VM, every cross-provider call crossed the public internet and had to be explicitly authenticated, encrypted, and fail-closed.',
    'Second, free-tier resource ceilings forced real separation of concerns. Earlier 512 MiB container simulations showed that Core API, AI Engine, and PostgreSQL fit comfortably on Railway only when they were not competing with stateful monitoring storage. Co-locating Prometheus, Grafana OSS, and Loki inside the same small project would have crowded out the product itself.',
    'Third, I wanted the three curated dashboards—System Health, Campus Energy, and EV Operations—to remain publicly accessible inside the deployed Monitor interface without exposing Grafana login, root routes, Explore, datasource administration, raw container logs, or private backend services.',
  ],
};

export const DISTRIBUTED_DEPLOYMENT_ROLES = [
  {
    name: 'Cloudflare Workers',
    role: 'Frontend & Same-Origin API Gateway',
    scope: 'verified-deployed' as VerificationScope,
    scopeLabel: 'Repo & owner-verified',
    body: 'Serves the React SPA (VITE_API_BASE_URL=same-origin) and acts as the sole public entrypoint for /api/v1/*. Production explicitly opts into anonymous APIs with bounded per-isolate request budgets and visitor credentials for scoped routes; the protected default verifies Access RS256 JWTs. It enforces same-origin CSRF checks on state-changing routes, blocks reserved /actuator* and doc routes with HTTP 403 before SPA fallback, strips browser cookies and auth headers, and injects X-EnergyIQ-Origin-Auth server-to-server. As the current deployment design, /ws/* returns HTTP 426 and the client uses bounded 2s gzip REST polling.',
  },
  {
    name: 'Railway',
    role: 'Application Compute & Database',
    scope: 'partial' as VerificationScope,
    scopeLabel: 'Deployed · private DB/AI',
    body: 'Hosts Spring Boot Core API, Python FastAPI AI Engine, and PostgreSQL 16. Only Core API accepts external traffic (from the Worker, plus dedicated Bearer-protected metric endpoints when explicitly opted in). Its asynchronous relay collects private AI Engine and PostgreSQL telemetry; neither private service has a public proxy. The AI Engine can call GroqCloud as a separate outbound inference dependency.',
  },
  {
    name: 'Oracle Cloud Ubuntu VM',
    role: 'Grafana OSS, Alloy & Nginx',
    scope: 'partial' as VerificationScope,
    scopeLabel: 'Owner-verified · config pending repo',
    body: 'Runs Grafana Alloy to scrape Core API every 5s and both private-metric relay jobs every 10s (4s timeout), with Bearer auth and source-specific allowlists before remote-writing to Grafana Cloud. Runs Grafana OSS behind Nginx with an IP-based Let’s Encrypt TLS certificate, exposing only the three curated public dashboards and their required supporting endpoints.',
  },
  {
    name: 'Grafana Cloud',
    role: 'Managed Prometheus & Loki',
    scope: 'partial' as VerificationScope,
    scopeLabel: 'Owner-verified · Basic auth in repo',
    body: 'Stores time-series metrics and sanitized public domain events (stream="public_events") so the small Oracle VM does not carry long-term retention state. Core API pushes sanitized events directly to Loki over HTTP Basic authentication, and Grafana OSS queries Grafana Cloud through dedicated read credentials.',
  },
];

export const CLOUD_TOPOLOGY_NODES: CloudTopologyNode[] = [
  {
    id: 'browser',
    label: 'Browser Visitor',
    subtitle: 'React 19 SPA · Monitor',
    provider: 'Public Internet',
    x: 16,
    y: 96,
    w: 152,
    h: 58,
    fill: '#faf8f2',
    stroke: '#8a968b',
    textFill: '#1a231c',
    role: 'Interacts with the 3D campus twin over same-origin HTTPS API calls and views the three publicly accessible Grafana dashboards embedded in /monitor.',
    securityRule: 'Production visitors need no login; temporary visitor credentials protect scoped APIs. Preview Access remains restricted; curated Grafana dashboards use scoped Nginx routes.',
    evidenceScope: 'verified-deployed',
    scopeLabel: 'Owner-verified deployed',
    sourceRef: 'apps/web/src/lib/api/client.ts',
  },
  {
    id: 'worker',
    label: 'Cloudflare Worker',
    subtitle: 'Public API · Rate limits',
    provider: 'Cloudflare Edge',
    x: 214,
    y: 34,
    w: 166,
    h: 58,
    fill: '#eef3f9',
    stroke: '#255485',
    textFill: '#173654',
    role: 'Public mode bounds per-isolate requests, requires session credentials for scoped APIs, validates mutation origins, blocks reserved actuator/internal/docs paths, and injects server-only origin authentication.',
    securityRule: 'Uses 2s gzip REST polling as the current deployment design (/ws/* returns HTTP 426).',
    evidenceScope: 'partial',
    scopeLabel: 'Local PASS · owner browser',
    sourceRef: 'apps/web/worker.ts',
  },
  {
    id: 'core',
    label: 'Core API (Java 21)',
    subtitle: 'Spring Boot · Metrics relay',
    provider: 'Railway',
    x: 428,
    y: 34,
    w: 168,
    h: 58,
    fill: '#ebf3ea',
    stroke: '#1B3528',
    textFill: '#162b20',
    role: 'Owns campus physics, EV simulation, visitor sessions, V6/V7 proposals, dedicated Bearer scrape endpoints, bounded asynchronous private telemetry collection, and sanitized Loki event publishing.',
    securityRule: 'Fails closed on Origin Auth; OBSERVABILITY_SCRAPE_TOKEN is accepted only on the three exact GET scrape endpoints; never as application auth.',
    evidenceScope: 'verified-deployed',
    scopeLabel: 'Repo & live-verified',
    sourceRef: 'OriginAuthFilter.java',
  },
  {
    id: 'private',
    label: 'AI Engine + PG 16',
    subtitle: 'FastAPI · Private Network',
    provider: 'Railway (Private)',
    x: 646,
    y: 34,
    w: 166,
    h: 58,
    fill: '#f1eef8',
    stroke: '#5335a6',
    textFill: '#2f1c61',
    role: 'Stateless Python ML/OR-Tools compute, bounded GroqCloud inference through the Advisor provider abstraction, and single-owner PostgreSQL 16 (Flyway V1–V7).',
    securityRule: 'Zero public proxy. Core API collects allowlisted AI metrics and read-only PostgreSQL catalog aggregates over the private network.',
    evidenceScope: 'verified-deployed',
    scopeLabel: 'Private · relayed telemetry',
    sourceRef: 'observability/CLOUD_OBSERVABILITY.md',
  },
  {
    id: 'oracle',
    label: 'Oracle Ubuntu VM',
    subtitle: 'Nginx · Grafana OSS · Alloy',
    provider: 'Oracle Cloud',
    x: 214,
    y: 164,
    w: 176,
    h: 58,
    fill: '#fbf3e8',
    stroke: '#874807',
    textFill: '#542c04',
    role: 'Alloy pulls Core API every 5s and AI/PG relay jobs every 10s (4s timeout) using Bearer auth and separate allowlists. Nginx terminates IP-based Let’s Encrypt TLS and exposes only the three curated dashboards.',
    securityRule: 'Restricted POST panel queries + scoped GET annotations permitted; login, root, and datasource admin return HTTP 404.',
    evidenceScope: 'partial',
    scopeLabel: 'Owner-verified · config pending repo',
    sourceRef: 'observability/alloy/config.river.example',
  },
  {
    id: 'grafanaCloud',
    label: 'Grafana Cloud',
    subtitle: 'Managed Prom & Loki',
    provider: 'Grafana Cloud',
    x: 454,
    y: 164,
    w: 176,
    h: 58,
    fill: '#eaf5f3',
    stroke: '#0f695f',
    textFill: '#0b453e',
    role: 'Holds remote-written Prometheus series and sanitized Loki public_events logs so the small Oracle VM avoids stateful retention.',
    securityRule: 'Write-only ingestion tokens separated from dedicated read credentials used by Grafana OSS.',
    evidenceScope: 'partial',
    scopeLabel: 'Owner-verified · Basic auth in repo',
    sourceRef: 'PublicEventLogPublisher.java',
  },
  {
    id: 'groqCloud',
    label: 'GroqCloud',
    subtitle: 'External · gpt-oss-20b',
    provider: 'GroqCloud (External)',
    x: 657,
    y: 164,
    w: 155,
    h: 58,
    fill: '#fbf1df',
    stroke: '#874807',
    textFill: '#5e3305',
    role: 'External conversational inference using openai/gpt-oss-20b via the private AI Engine Advisor. Tool-grounded explanations and proposals do not directly execute state changes.',
    securityRule: 'Outbound HTTPS with server-side provider credentials; bounded tools and token budgets. Optional local or deterministic fallback on provider failure. No public access to private AI Engine or PostgreSQL.',
    evidenceScope: 'verified-local',
    scopeLabel: 'Bounded live eval · Dec 25',
    sourceRef: 'EIQ-EV-08',
  },
];

export const TELEMETRY_FLOWS: TelemetryFlowSpec[] = [
  {
    id: 'metrics',
    label: 'Metrics Pull (Prometheus)',
    title: 'Core API & Private Relay → Alloy → Grafana Cloud',
    summary: 'Preserves local metric semantics and job labels; cloud postgres-exporter is a logical job backed by Core API, not a standalone exporter.',
    cadence: '5s Core · 10s relay · 4s timeout',
    auth: 'Authorization: Bearer <OBSERVABILITY_SCRAPE_TOKEN>',
    boundaryRule: 'Exact GET /actuator/prometheus and /internal/observability/{ai-engine,postgres}/metrics; opt-in only, 503 when relay source is unavailable or stale.',
    steps: [
      {
        step: '1',
        actor: 'Core API',
        detail: 'Exposes opt-in Micrometer metrics and periodically collects private AI/PG snapshots (10s poll; 25s stale cutoff). Scrapes read cached snapshots, not private services synchronously.',
        statusNote: 'Default: disabled',
      },
      {
        step: '2',
        actor: 'OriginAuthFilter',
        detail: 'Validates dedicated Bearer token in constant time (MessageDigest.isEqual); rejects missing, non-Bearer, or origin-secret-only calls.',
        statusNote: '401 on invalid',
      },
      {
        step: '3',
        actor: 'Grafana Alloy',
        detail: 'Pulls Core API every 5s and private relay endpoints every 10s; separate allowlists retain up, native metrics and source collection timestamps.',
        statusNote: '3 logical scrape jobs',
      },
      {
        step: '4',
        actor: 'Grafana Cloud',
        detail: 'Stores remote-written series; Grafana OSS reads them back via dedicated read credentials.',
        statusNote: 'Owner-verified',
      },
    ],
  },
  {
    id: 'logs',
    label: 'Events Push (Loki)',
    title: 'Core API Sanitizer → Basic Auth Push → Loki public_events',
    summary: 'Ships only allowlisted, sanitized domain transitions and bounded operational summaries across campus-energy, ev-operations, and system-health.',
    cadence: '2s batch flush · max 32/batch',
    auth: 'HTTP Basic (LOKI_USERNAME + LOKI_WRITE_TOKEN)',
    boundaryRule: 'Partial credentials fail safely (enabled=false, single WARN naming missing variable, zero outbound traffic). Unauthenticated local Docker Loki unchanged.',
    steps: [
      {
        step: '1',
        actor: 'Sanitizer & Queue',
        detail: 'Strips control chars, session IDs, IPv4 addresses, and secret/DSN patterns before enqueueing into a bounded 256-item queue.',
        statusNote: 'SIMULATED label',
      },
      {
        step: '2',
        actor: 'PublicEventLogPublisher',
        detail: 'Logs startup mode, wraps flush in runFlushSafely(), tracks successful/delivered/dropped counters, and rate-limits sanitized failure logs (30s).',
        statusNote: '2000/5000 ms',
      },
      {
        step: '3',
        actor: 'Grafana Cloud Loki',
        detail: 'Direct authenticated pushes from Oracle and Railway returned HTTP 204 No Content with verified TLS cert chain and hostname.',
        statusNote: 'HTTP 204 / 200',
      },
      {
        step: '4',
        actor: 'Grafana OSS Panels',
        detail: 'Queries stream="public_events" via dedicated read credentials and renders sanitized event logs beneath each public dashboard.',
        statusNote: '3 LogQL channels',
      },
    ],
  },
];

export const TRUST_BOUNDARIES: TrustBoundaryRow[] = [
  {
    id: 'edge-app',
    boundary: 'Browser ↔ Cloudflare Worker',
    mechanism: 'PUBLIC_VISITOR_ACCESS + session credentials + per-isolate rate limits + CSRF Origin/Sec-Fetch-Site',
    permits: 'Allowlisted anonymous catalog/session routes; valid visitor credentials for scoped APIs',
    rejects: 'Missing scoped credentials (401), cross-origin mutations/reserved routes (403), rate limits (429), /ws/* (426)',
    semanticsNote: 'Worker strips cookies and browser auth headers. Protected default uses Access JWT; production opted in, previews retain Access. Limits are per isolate, not distributed.',
    scope: 'partial',
    scopeLabel: 'Local PASS · probes pending',
  },
  {
    id: 'worker-core',
    boundary: 'Cloudflare Worker ↔ Railway Core API',
    mechanism: 'X-EnergyIQ-Origin-Auth (constant-time MessageDigest.isEqual)',
    permits: 'Authorized API and session registration calls',
    rejects: 'Missing/invalid origin header (401), GET /actuator/prometheus with origin header alone (401)',
    semanticsNote: 'Core API fails closed at startup if cloud/Railway runs without a >=32-char secret.',
    scope: 'verified-deployed',
    scopeLabel: 'Repo & live-verified',
  },
  {
    id: 'alloy-metrics',
    boundary: 'Grafana Alloy ↔ Railway Core API',
    mechanism: 'Authorization: Bearer <OBSERVABILITY_SCRAPE_TOKEN>',
    permits: 'Exact GET /actuator/prometheus and /internal/observability/{ai-engine,postgres}/metrics',
    rejects: 'Relay HEAD/POST (including valid origin credentials), origin-only or missing scrape token, and scrape-token access to application/admin routes (401)',
    semanticsNote: 'Observability scrape token can never authenticate as an application or admin credential.',
    scope: 'verified-deployed',
    scopeLabel: 'Repo & owner-verified',
  },
  {
    id: 'core-loki',
    boundary: 'Core API ↔ Grafana Cloud Loki',
    mechanism: 'HTTP Basic auth (LOKI_USERNAME + LOKI_WRITE_TOKEN)',
    permits: 'Write-only push to /loki/api/v1/push',
    rejects: 'Partial credentials (disabled safely), raw container logs, PII, DSNs, stack traces',
    semanticsNote: 'Zero credentials, headers, response bodies, or URLs are ever written to publisher logs.',
    scope: 'partial',
    scopeLabel: 'Repo & owner-verified',
  },
  {
    id: 'nginx-public',
    boundary: 'Public Browser ↔ Oracle Nginx / Grafana OSS',
    mechanism: 'Public dashboard allowlist + IP-based Let’s Encrypt TLS + read credentials',
    permits: 'Curated public dashboards, restricted POST panel-query routes, scoped GET annotation route',
    rejects: 'Login, root, datasource administration, Explore, and mutation endpoints (HTTP 404)',
    semanticsNote: 'Read-only describes query semantics, not HTTP verb: Grafana public panel queries require restricted POST routes.',
    scope: 'partial',
    scopeLabel: 'Owner-verified deployed',
  },
  {
    id: 'visitor-session',
    boundary: 'Visitor Session Isolation',
    mechanism: 'CSPRNG X-Session-Token (SHA-256 hash in memory, 2h TTL)',
    permits: 'Session-scoped simulation controls & proposal workflows',
    rejects: 'Unregistered X-Session-Id (401), cross-session access, duplicate active ID (409)',
    semanticsNote: 'Tokens remain in memory (max 500 sessions); Flyway V7 persists simulation controls, not credentials.',
    scope: 'verified-local',
    scopeLabel: 'Repo-verified',
  },
];

export const FEATURED_INVESTIGATIONS: FeaturedInvestigation[] = [
  {
    id: 'inv-loki',
    number: '01',
    title: 'Loki Ingestion: Wrong Endpoint Masked by Silent Failure',
    tag: 'Observability',
    scope: 'partial',
    scopeLabel: 'Owner-verified root cause · hardening in repo',
    summary: 'Early probes returned HTTP 302 against the wrong Loki endpoint while PublicEventLogPublisher swallowed every exception silently.',
    steps: [
      { label: 'Symptom', detail: 'No EnergyIQ events appeared in Grafana Cloud Loki despite all three environment variables being set on Railway, and Core API logged neither startup state nor errors.' },
      { label: 'Hypothesis', detail: 'Evaluated Basic auth encoding, RestClient URL construction, Alpine Java TLS trust, tight 500/1000 ms timeouts, and an incorrect push endpoint URL.' },
      { label: 'Probe & Evidence', detail: 'Early probes against the initially configured URL returned HTTP 302. After correcting the Loki push endpoint, direct pushes from both Oracle and Railway returned HTTP 204 No Content with verified TLS certificate chain and explicit hostname verification; subsequent Loki queries returned HTTP 200 with genuine campus-energy and system-health events (owner-verified).' },
      { label: 'Confirmed Root Cause', detail: 'Incorrect Loki endpoint configuration—not Java TLS trust, not Basic auth encoding, and not the earlier 500/1000 ms timeouts.', tone: 'confirmed' },
      { label: 'Preventive Hardening', detail: 'Separately hardened PublicEventLogPublisher with startup INFO logs, explicit URI handling, rate-limited sanitized failure logs, delivery/drop counters, runFlushSafely(), and configurable 2000/5000 ms defaults. These were useful resilience improvements, not proven necessary to fix the endpoint defect.', tone: 'hardening' },
    ],
    lesson: 'Probe the exact target endpoint directly before rewriting transport code, and never swallow exceptions inside background workers.',
  },
  {
    id: 'inv-session',
    number: '02',
    title: 'Session Recovery: Silent Bootstrap Errors & Concurrent Races',
    tag: 'Security & Auth',
    scope: 'partial',
    scopeLabel: 'Repo-verified fix · edge scenarios pending',
    summary: 'Post-redeploy incognito errors masked real session bootstrap failures as 401 expired-session rejections.',
    steps: [
      { label: 'Symptom', detail: 'After a Railway redeploy, the live UI reported an invalid or expired session credential even in incognito mode, alongside SESSION_UNREGISTERED_REJECTED warnings in Railway.' },
      { label: 'Probe & Evidence', detail: 'Worker header regexes matched Core API exactly, ruling out forwarding loss. In client.ts, ensureSessionCredential() returned null on any failed POST /api/v1/sessions call, yet requestJson() still sent unauthenticated GET requests with only X-Session-Id. Meanwhile recoverSessionCredential() lacked failedToken tracking, risking 409 Conflict when a late 401 wiped a freshly rotated token.' },
      { label: 'Confirmed Root Cause', detail: 'Two client-side defects (silent bootstrap failure + untracked concurrent recovery) compounded by the documented in-memory session registry resetting on Railway restarts.', tone: 'confirmed' },
      { label: 'Fix & Verification', detail: 'Captured lastSessionInitError so failed bootstraps stop immediately and surface the real status/code/correlation ID; added failedToken (and wsAuthToken on WS 1008) so stale failures reuse newer tokens. Live simulation and embedded dashboards are owner-verified working; individually untested recovery scenarios remain pending.', tone: 'hardening' },
    ],
    lesson: 'Fail loudly at the bootstrap boundary, and tie every retry or rotation decision to the specific credential that failed.',
  },
  {
    id: 'inv-worker',
    number: '03',
    title: 'Cloudflare Worker: Green Build, Stale Deploy & Missing Env Var',
    tag: 'Cloud & CI',
    scope: 'verified-deployed',
    scopeLabel: 'CLI & repo-verified',
    summary: 'A green Workers Builds badge did not promote production traffic, and a local build omitted VITE_API_BASE_URL=same-origin.',
    steps: [
      { label: 'Symptom', detail: 'Workers Builds reported success on GitHub while production kept serving older code. Immediately after a direct wrangler deploy, the live UI reported a missing VITE_API_BASE_URL configuration error.' },
      { label: 'Probe & Evidence', detail: 'Comparing live Worker deployment history showed production had not moved past an earlier Dec 26 deployment despite the green build check. Inspecting the local build confirmed VITE_API_BASE_URL=same-origin was omitted, inlining undefined into the JS bundle.' },
      { label: 'Confirmed Root Cause', detail: 'CI build status did not equal live promotion, and there was no Vite-level production guard (only the Dockerfile checked the build arg).', tone: 'confirmed' },
      { label: 'Fix & Verification', detail: 'Rebuilt explicitly with VITE_API_BASE_URL=same-origin, verified the output bundle contained "same-origin" and zero Railway URLs, deployed directly via wrangler deploy (keep_vars: true), and added a validation guard in vite.config.ts (subsequently committed in 8df95a8).', tone: 'hardening' },
    ],
    lesson: 'Always verify the active platform version and the built artifact, and enforce required build vars inside the build tool itself.',
  },
  {
    id: 'inv-grafana',
    number: '04',
    title: 'Secure Public Grafana: OCI Network, TLS, gridPos & Annotations',
    tag: 'Infrastructure',
    scope: 'partial',
    scopeLabel: 'Owner-verified deployed · JSON sync pending',
    summary: 'Stacked boundary defects across firewall, ACME challenge, panel layout schema, and background annotation requests.',
    steps: [
      { label: 'Symptom', detail: 'Inbound HTTPS timed out on the Oracle VM; Campus Energy and EV Operations failed to render publicly while System Health worked; and temporary 404 toast notifications appeared inside rendered views.' },
      { label: 'Investigation', detail: 'Inspected the Nginx listener, host firewall rules, and OCI ingress settings. After aligning firewall and OCI ingress, the HTTP ACME challenge succeeded and an IP-based Let’s Encrypt cert was issued with verified renewal dry-run and reload hook. Comparing deployed dashboard JSON traced rendering errors to missing gridPos entries, and browser network traces linked the 404 toasts to blocked public dashboard annotation GET requests.' },
      { label: 'Confirmed Root Cause', detail: 'Four distinct layer mismatches: OCI/host firewall blocking inbound traffic, missing gridPos properties on two deployed dashboards, and Nginx omitting the scoped GET annotation endpoint.', tone: 'confirmed' },
      { label: 'Fix & Verification', detail: 'Restored gridPos in deployed Grafana (repo JSON reconciliation pending) and added a narrowly scoped GET annotation route alongside restricted POST panel-query routes. All three public dashboards now render cleanly while login, root, and datasource admin return HTTP 404 (owner-verified).', tone: 'hardening' },
    ],
    lesson: 'Debug strictly layer by layer—listener, firewall, OCI ingress, TLS/ACME, dashboard schema, then sub-resource routes—never relaxing an allowlist to a wildcard.',
  },
  {
    id: 'inv-private-relay',
    number: '05',
    title: 'Private Telemetry: Closing the Observability Gap',
    tag: 'Observability',
    scope: 'verified-deployed',
    scopeLabel: 'Local tests · owner-verified cloud',
    summary: 'Private service metrics were absent, and zero fallbacks hid incomplete aggregate measurements.',
    steps: [
      { label: 'Symptom', detail: 'Cloud System Health lacked AI Engine metrics and PostgreSQL TPS; combined CPU and memory could silently show Core API alone.' },
      { label: 'Investigation', detail: 'Railway private networking prevented Oracle Alloy from directly scraping AI/PG. Later Grafana Explore confirmed the database label was railway, not energyiq.' },
      { label: 'Confirmed Root Cause', detail: 'Private network reachability and incompatible database selectors, plus zero substitution for missing AI series.', tone: 'confirmed' },
      { label: 'Fix & Verification', detail: 'Added bounded asynchronous relay, exact GET Bearer authentication, source freshness timestamps and separate allowlists. Removed zero fallback and matched energyiq|railway. Owner observed all three jobs up and populated production charts.', tone: 'hardening' },
    ],
    lesson: 'An unavailable metric is not zero; scrape success is not source freshness. A relay preserves network boundaries but couples monitoring to Core API availability.',
  },
];

export const PRIVATE_RELAY_COPY = {
  title: 'Closing the Observability Gap Without Expanding the Attack Surface',
  paragraphs: [
    'The initial deployment monitored Core API but could not see infrastructure metrics from AI Engine or PostgreSQL inside Railway’s private network. Some aggregate queries also substituted zero for missing AI telemetry, making incomplete measurements look complete.',
    'Rather than exposing private services or provisioning more infrastructure, I implemented an opt-in asynchronous relay through Core API. Dedicated Bearer credentials protect exact GET endpoints; cached snapshots, bounded workers, AI response limits and read-only PostgreSQL catalog queries constrain collection. Native counter and histogram semantics remain intact, and the dashboards distinguish source collection age from scrape availability.',
    'Local qualification under a 512 MiB container cap returned 60/60 HTTP 200 with the relay off and on: p95 22.08 ms versus 22.00 ms, with sampled peak memory 293.3 versus 293.8 MiB and no OOM. This short comparison is not a production SLA or evidence of a speedup.',
    'On December 30, the deployed Alloy-to-Grafana pipeline showed all three scrape jobs up, fresh private-source timestamps and PostgreSQL TPS and AI Engine resource charts. The core trade-off is shared monitoring dependency on Core API availability. The objective is to communicate what is measured, unavailable or stale, not simply to display more metrics.',
  ],
};

export const VALIDATION_MATRIX: ValidationMatrixEntry[] = [
  {
    id: 'val-java',
    layer: 'Automated',
    check: 'Core API Maven suite (Temurin 21, incl. ObservabilityScrapeAuthTest, OriginAuthSecurityTest, PublicEventLogPublisherTest)',
    evidenceType: 'Repo/CLI-verified',
    scope: 'verified-local',
    scopeLabel: 'Repo/CLI',
    result: '82 run · 81 passed · 0 fail · 0 error · 1 skipped (AuthoritativePhysicsExporterTest)',
  },
  {
    id: 'val-web',
    layer: 'Automated',
    check: 'Frontend Vitest (fresh run; build validated at earlier milestone)',
    evidenceType: 'Repo/CLI-verified',
    scope: 'verified-local',
    scopeLabel: 'Repo/CLI',
    result: '25/25 files · 98/98 tests PASS',
  },
  {
    id: 'val-python',
    layer: 'Automated',
    check: 'AI Engine pytest (fresh run)',
    evidenceType: 'Local CLI',
    scope: 'verified-local',
    scopeLabel: 'Repo/CLI',
    result: '45/45 passed; non-blocking warnings',
  },
  {
    id: 'val-relay-bench',
    layer: 'Integration',
    check: '512 MiB relay disabled vs enabled',
    evidenceType: 'Local CLI',
    scope: 'verified-local',
    scopeLabel: 'Local comparison',
    result: '120/120 HTTP 200; p95 22.08/22.00 ms; sampled peak memory 293.3/293.8 MiB; no OOM',
  },
  {
    id: 'val-relay-cloud',
    layer: 'Infrastructure',
    check: 'Private relay → Oracle Alloy → Grafana Cloud → Monitor',
    evidenceType: 'Owner-verified probes and charts',
    scope: 'verified-deployed',
    scopeLabel: 'Owner-verified',
    result: '401 unauthenticated; 404 disabled; 200 enabled; 3 jobs up=1; PG TPS and AI metrics visible; source age ~0–16s',
  },
  {
    id: 'val-sim',
    layer: 'Infrastructure',
    check: 'Local 512 MiB Railway-sim Compose load test (Phase 8C Gate A)',
    evidenceType: 'Host-verified (2026-12-25)',
    scope: 'verified-local',
    scopeLabel: 'Host sim',
    result: '375/375 HTTP 200 · 102.8 ms p95 · 84.6% gzip · Guard 63.9s → 74.9 ms',
  },
  {
    id: 'val-worker',
    layer: 'Infrastructure',
    check: 'Cloudflare Worker dry run, live deploy & Vite missing-var guard',
    evidenceType: 'Repo/CLI-verified (2026-12-30)',
    scope: 'verified-deployed',
    scopeLabel: 'CLI live',
    result: '21.45 KiB upload · live promoted (keep_vars) · guard blocks unset var',
  },
  {
    id: 'val-tls',
    layer: 'Infrastructure',
    check: 'OCI ingress, ACME challenge, IP-based Let’s Encrypt issuance, renewal dry-run & Nginx reload hook',
    evidenceType: 'Owner-verified (2026-12-30)',
    scope: 'partial',
    scopeLabel: 'Owner-verified',
    result: 'Succeeded (redacted transcripts pending archival)',
  },
  {
    id: 'val-contracts',
    layer: 'Integration',
    check: 'OpenAPI, WebSocket, road graph, physics & MCP schema validation',
    evidenceType: 'Repo/CLI-verified',
    scope: 'verified-local',
    scopeLabel: 'Repo/CLI',
    result: '9/9 contract/data artifacts PASS',
  },
  {
    id: 'val-httpserver',
    layer: 'Integration',
    check: 'Actual Spring RestClient + in-process JDK HttpServer Loki push test',
    evidenceType: 'Repo/CLI-verified',
    scope: 'verified-local',
    scopeLabel: 'Repo/CLI',
    result: 'Exact POST /loki/api/v1/push, Basic auth, JSON payload & counters PASS',
  },
  {
    id: 'val-loki-live',
    layer: 'Integration',
    check: 'Direct Loki push & query from Oracle & Railway; Alloy scrape → Grafana Cloud remote-write',
    evidenceType: 'Owner-verified (2026-12-30)',
    scope: 'partial',
    scopeLabel: 'Owner-verified',
    result: 'HTTP 302 → 204 (TLS chain + hostname) → HTTP 200 query returning real events',
  },
  {
    id: 'val-sec-repo',
    layer: 'Security',
    check: 'Bearer-only /actuator/prometheus tests, Worker gateway suite, secret hygiene',
    evidenceType: 'Repo/CLI-verified',
    scope: 'verified-local',
    scopeLabel: 'Repo/CLI',
    result: 'PASS (0 real secrets in tracked files; CI hygiene green)',
  },
  {
    id: 'val-sec-edge',
    layer: 'Security',
    check: 'Historical staging Access checks & Oracle Nginx route blocks',
    evidenceType: 'CLI edge + Owner Nginx',
    scope: 'partial',
    scopeLabel: 'Mixed verified',
    result: 'Historical staging edge HTTP 302 to Access login · Nginx login/root/admin HTTP 404',
  },
  {
    id: 'val-public-security',
    layer: 'Security',
    check: 'Anonymous gateway & Advisor security regressions',
    evidenceType: 'Owner local CLI (2026-12-30)',
    scope: 'verified-local',
    scopeLabel: '233 local tests PASS',
    result: '233 passed, 1 skipped, 0 failures; strict tool argument validation and bounded public admission. Post-switch live endpoint probes pending.',
  },
  {
    id: 'val-browser-public',
    layer: 'Browser',
    check: 'Anonymous production desktop and mobile access',
    evidenceType: 'Owner-verified (2026-12-30)',
    scope: 'partial',
    scopeLabel: 'Owner browser',
    result: 'Owner confirmed desktop/mobile access; preview Access retained; sustained load and negative probes remain pending.',
  },
  {
    id: 'val-browser-dash',
    layer: 'Browser',
    check: 'Deployed Monitor rendering all 3 public dashboards without 404 toasts',
    evidenceType: 'Owner-verified (2026-12-30)',
    scope: 'partial',
    scopeLabel: 'Owner-verified',
    result: 'PASS after gridPos fix + scoped GET annotation route',
  },
  {
    id: 'val-browser-recov',
    layer: 'Browser',
    check: 'Live simulation working; individual restart/concurrent recovery browser scenarios',
    evidenceType: 'Owner-verified + Pending',
    scope: 'pending-qa',
    scopeLabel: 'Partial / pending',
    result: 'Live app working · individual edge recovery scenarios pending',
  },
];

export const INFRASTRUCTURE_TRADEOFFS: TradeOffCardData[] = [
  {
    id: 'to-oracle-vs-railway',
    decision: 'Hybrid Railway + Oracle VM',
    alternative: 'Host app, DB, and observability on one Oracle VM',
    chosen: 'Keep Core API, AI Engine, and PG 16 on Railway; add a small Oracle VM solely for Grafana OSS, Alloy, and Nginx.',
    tradeOff: 'More cross-provider boundaries to secure and monitor.',
    revisitTrigger: 'Sustained VM availability and budget for a larger single-region private network.',
  },
  {
    id: 'to-nginx-oss',
    decision: 'Grafana OSS behind Nginx',
    alternative: 'Co-locate monitoring inside Railway 512 MiB project',
    chosen: 'Isolate Grafana OSS behind Nginx allowlisting on Oracle, storing long-term data in Grafana Cloud.',
    tradeOff: 'Extra TLS/ACME and Nginx route maintenance (incl. restricted POST queries and scoped GET annotations).',
    revisitTrigger: 'Dedicated managed monitoring tier or custom DNS domain.',
  },
  {
    id: 'to-alloy-pull',
    decision: 'Alloy pull + allowlist',
    alternative: 'Custom push-metrics/OTLP exporter inside Core API',
    chosen: 'Keep Micrometer pull plus two opt-in, bounded relay endpoints with dedicated Alloy allowlists.',
    tradeOff: 'Three exact Bearer-protected scrape endpoints; collection shares the Core API failure domain.',
    revisitTrigger: 'Independent private collector if monitoring must survive Core API outages or resource budgets change.',
  },
  {
    id: 'to-sessions',
    decision: 'In-memory session tokens',
    alternative: 'Redis or PostgreSQL session token store',
    chosen: 'Keep CSPRNG tokens hashed in Core API memory (2h TTL, max 500 sessions); persist only simulation controls in Flyway V7.',
    tradeOff: 'Railway redeployments invalidate active visitor sessions.',
    revisitTrigger: 'Multi-replica Core API or strict zero-interruption session continuity.',
  },
];

export const CLOUD_LIMITATIONS = [
  'Private AI Engine and PostgreSQL telemetry is deployed through Core API without public service proxies. All three scrape jobs share its failure domain; long-duration failure testing remains open.',
  'Backend visitor session credentials remain in memory (2h TTL, max 500 sessions) and reset on Railway redeployment.',
  'Free-tier capacity and service quotas (Railway 512 MiB class, GroqCloud token budgets, per-isolate Worker limits, Grafana Cloud quotas) constrain throughput. External LLM inference may fall back to grounded local tools on quota or provider failure; no SLA or zero-cost claim is made.',
  'Post-switch endpoint probes, extended public traffic testing and comprehensive penetration testing remain open. Public request limits run per Worker isolate and session issuance limits per Core API instance.',
  'Deployed public dashboard gridPos fixes must be reconciled into observability/grafana/dashboards/public/*.json.',
  'The Vite production build guard is committed (8df95a8); redacted Oracle/Nginx/Alloy configs and probe outputs remain pending repo archival.',
];

export const CLOUD_REFLECTION = {
  lead: 'Building EnergyIQ locally taught me how the domain fit together; deploying it across four providers taught me where real systems actually fail.',
  paragraphs: [
    'Every meaningful setback happened at a boundary—an unverified endpoint returning HTTP 302, a silent catch block hiding failures, a green build badge that never promoted live traffic, a missing build variable, or a firewall rule blocking an ACME challenge.',
    'Three habits stuck with me. First, isolate layers with minimal probes before rewriting code: confirming HTTP 302 → 204 → 200 on Loki and checking listener → host firewall → OCI ingress saved hours of guessing. Second, separate confirmed root causes from useful hardening: improving Java diagnostics and timeouts made the publisher better, but it would have been dishonest to claim they fixed an endpoint mistake. Third, keep public interfaces as narrow as possible without breaking observability: dedicated scrape tokens, restricted POST query routes, scoped GET annotations, and HTTP 404 on admin routes let me expose live telemetry without opening the control plane.',
  ],
  quote:
    'A green build badge is not deployment verification, and a silent catch block is just deferred guesswork. Reliable cloud operations live at the boundaries you actually test.',
};
