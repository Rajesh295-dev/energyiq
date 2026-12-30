# Inside EnergyIQ — Cloud & Ops Editorial Draft (`/engineering/cloud`)

- **Status**: Refined Editorial Draft & Interactive Blueprint (`2026-12-30`) — **Frontend route `/engineering/cloud` NOT yet implemented.**
- **Navigation**: `Case Study` (`/engineering`) → `Architecture` (`/engineering/architecture`) → **`Cloud & Ops` (`/engineering/cloud`)** → `Engineering Log` (`/engineering/journal`).
- **Editorial Scope**: Primary narrative targets ~1,700 words in a consistent first-person engineering voice. Detailed configuration commands, full operational checklists, and all **12** complete incident postmortems live separately in [cloud-incidents-reference.md](../engineering/cloud-incidents-reference.md) and [CLOUD_OBSERVABILITY.md](../../observability/CLOUD_OBSERVABILITY.md).
- **Provenance Rule**: Distinguishes **repository-verified** facts (code, automated tests, CI), **owner-verified deployed-environment evidence** (`2026-12-30`, not independently reproduced in repo tests), and **pending** checks. Zero secrets, tokens, IPs, account identifiers, or private keys.

---

## Chapter 06 Bridge Copy (`/engineering`)

> "Moving EnergyIQ out of Docker Compose meant splitting traffic across Cloudflare Workers, Railway, Oracle Cloud, and Grafana Cloud without exposing private services or exceeding free-tier limits. The standalone [Cloud & Ops](/engineering/cloud) page covers the hybrid architecture, authenticated telemetry pipelines, five production investigations, and the trade-offs that stayed unresolved."

---

## 1. From Local to Cloud

Inside local Docker Compose, convenience and trust align by default. My React client talks to Spring Boot over loopback, Prometheus scrapes `/actuator/prometheus` over internal container DNS without authentication, and Grafana OSS reads local Prometheus and Loki on a single machine. Everything shares one memory budget, one private network, and one lifecycle.

Moving EnergyIQ into a publicly reachable environment broke every one of those assumptions.

First, I no longer had a shared private network across providers. Once the frontend and API gateway ran on Cloudflare Workers, application services ran on Railway, and observability ran on an Oracle Cloud Ubuntu VM, every cross-provider call crossed the public internet and had to be explicitly authenticated, encrypted, and fail-closed.

Second, free-tier resource ceilings forced real separation of concerns. Earlier `512 MiB` container simulations (`2026-12-25`) showed that Core API, AI Engine, and PostgreSQL fit comfortably on Railway only when they were not competing with stateful monitoring storage. Co-locating Prometheus, Grafana OSS, and Loki inside the same small application project would have crowded out the product itself.

Third, I wanted EnergyIQ's three curated monitoring dashboards—*System Health*, *Campus Energy*, and *EV Operations*—to remain **publicly accessible** inside the deployed Monitor interface without exposing Grafana login, root routes, Explore, datasource administration, raw container logs, or private backend services.

My goal was not to claim enterprise scale or zero operational cost. It was to build a small, honest, well-bounded deployment where every exposed route had a clear reason to exist.

---

## 2. Distributed Deployment

I split application hosting, data and observability across four focused infrastructure roles instead of adding extra backend infrastructure:

- **Cloudflare Workers** serves the React frontend (`VITE_API_BASE_URL=same-origin`) and acts as the same-origin API gateway. Production opts into anonymous visitor APIs with session credentials and bounded per-isolate request budgets; protected mode verifies Cloudflare Access JWTs. It enforces same-origin CSRF checks on state-changing requests, blocks reserved paths (`/actuator*`, `/v3/api-docs*`, `/swagger-ui*`) with `HTTP 403` before SPA fallback, strips browser cookies and auth headers, and injects `X-EnergyIQ-Origin-Auth` server-to-server. For the current deployment design, the gateway returns `HTTP 426` on `/ws/*` and the client uses bounded `2s` gzip REST polling rather than WebSocket streaming.
- **Railway** hosts Spring Boot Core API, Python FastAPI AI Engine, and PostgreSQL 16. Core API is the only service accepting external traffic (from the Worker, plus dedicated Bearer scrape requests on `GET /actuator/prometheus` when explicitly enabled). AI Engine and PostgreSQL remain private with no public proxy.
- **Oracle Cloud Ubuntu VM** hosts Grafana OSS, Grafana Alloy, and Nginx. Alloy scrapes Core API every `5s` (`4s` timeout) using a dedicated Bearer token and an 18-metric allowlist, then remote-writes to Grafana Cloud. Nginx terminates TLS with an IP-based Let's Encrypt certificate and restricts public access to the three curated public dashboards and their required supporting endpoints (*owner-verified `2026-12-30`*; raw VM configs remain pending repo archival).
- **Grafana Cloud** stores managed Prometheus metrics and Loki logs so the small VM does not carry long-term time-series or log retention state. Core API pushes sanitized public domain events directly to Grafana Cloud Loki using HTTP Basic authentication, and Grafana OSS queries Grafana Cloud through dedicated read credentials.

**External conversational inference — GroqCloud:** The private FastAPI AI Engine supports server-side calls to GroqCloud (`openai/gpt-oss-20b`), with optional local Ollama and deterministic fallback. The provider supplies language interpretation and explanation grounded in bounded tools; scikit-learn, OR-Tools and Core API own prediction, optimization and validated control execution respectively. Provider quota and outages can degrade the Advisor to grounded local tools without permitting LLM writes. The bounded owner-executed Dec 25 evaluation is recorded in EIQ-EV-08, not a fresh production inference load test.

### Why this architecture?

- **Why keep Railway for app/DB instead of consolidating onto Oracle?** Earlier in the project, Oracle Always Free compute provisioning hit capacity throttling. Keeping Core API, AI Engine, and PostgreSQL on Railway insulated the core application while letting me add a small Oracle VM solely for Grafana OSS, Alloy, and Nginx later.
- **Why run Grafana OSS behind Nginx instead of putting monitoring inside Railway?** Putting Nginx in front of Grafana OSS gave me explicit route-level control over what is publicly accessible (curated dashboards) versus blocked (`HTTP 404` on login, root, and datasource administration) without adding stateful monitoring containers to Railway's `512 MiB` budget.
- **Why pull metrics with Alloy instead of pushing from Java?** Spring Boot already exposes Micrometer metrics in Prometheus text format. Pulling with Alloy keeps a narrow 18-metric allowlist, preserves `job="core-api"` and `service="core-api"`, and avoids adding a push-metrics client or extra telemetry dependencies inside Core API.

---

## 3. Engineering for Observability

I kept **one dashboard and metric contract** across local Docker and cloud deployment instead of maintaining forked dashboards. Auditing *System Health*, *Campus Energy*, and *EV Operations* identified 18 required Core API metrics (including scraper-generated `up`), their label selectors, and three Loki channels (`campus-energy`, `ev-operations`, `system-health` under `stream="public_events"`).

For logs, `PublicEventLogPublisher` emits only allowlisted, sanitized domain events and bounded operational summaries—never raw container logs, session IDs, IP addresses, credentials, connection strings, or stack traces. When both `LOKI_USERNAME` and `LOKI_WRITE_TOKEN` are present alongside `LOKI_PUSH_URL`, it attaches HTTP Basic authentication. When both are blank, unauthenticated local Docker Loki keeps working unchanged. If only one credential variable is set, the publisher fails safely without crashing startup or sending unauthenticated traffic.

For metrics, `application-cloud.yml` still defaults to `health,info` with Prometheus disabled. Enabling cloud scraping requires an explicit Railway opt-in and a dedicated `>=32`-character `OBSERVABILITY_SCRAPE_TOKEN`.

---

## 4. Secure by Design

My core security rule for this migration was simple: **an observability credential must never become an application credential.**

- **Edge to application**: Public production uses opt-in visitor sessions and bounded requests; previews retain operator Access. The Worker injects `X-EnergyIQ-Origin-Auth` server-to-server.
- **Collector to metrics**: `OriginAuthFilter` accepts `Authorization: Bearer <OBSERVABILITY_SCRAPE_TOKEN>` **only** on exact `GET /actuator/prometheus`. Missing, blank, non-Bearer, or origin-secret-only requests fail closed with `401 Unauthorized` and `WWW-Authenticate`. The scrape token is rejected on every other Actuator endpoint, API route, WebSocket, and non-`GET` method.
- **Log shipping**: Core API uses write-only Loki Basic credentials; client-side sanitization runs before enqueueing.
- **Dashboard reading**: Grafana OSS queries Grafana Cloud with dedicated read credentials.
- **Public dashboard boundary**: Curated dashboards are **publicly accessible** through Nginx over TLS, while login, root, and datasource administration routes return `HTTP 404`. Crucially, "read-only" describes **data semantics**, not just HTTP verbs: Grafana's public panel queries use **restricted `POST` routes** (matching the public dashboard API), while public dashboard annotations use a **scoped `GET` route**.

---

## 5. Four Featured Production Investigations

Most failures during this migration surfaced at integration boundaries rather than inside isolated business logic. Below are five condensed investigations; all **12** complete postmortems live in the [Engineering Log](/engineering/journal) (source: [cloud-incidents-reference.md](../engineering/cloud-incidents-reference.md)).

### 1. Loki Ingestion: Wrong Endpoint Masked by Silent Failure
- **Symptom**: No EnergyIQ events appeared in Grafana Cloud Loki despite all three environment variables being set on Railway, and Core API logs showed neither startup confirmation nor errors.
- **Investigation**: I checked both the Java publisher and direct authenticated pushes from Oracle and the running Railway container. Early probes against the initially configured URL returned **`HTTP 302`** rather than ingestion success. After correcting the Loki push endpoint, direct pushes from both Oracle and Railway returned **`HTTP 204 No Content`** with verified **TLS certificate chain** and explicit **hostname verification**. A subsequent Loki query returned **`HTTP 200`** with genuine `campus-energy` and `system-health` events (*owner-verified `2026-12-30`*).
- **Confirmed root cause vs. hardening**: The confirmed cause of missing logs was the **incorrect Loki endpoint configuration**. Separately, `PublicEventLogPublisher` swallowed exceptions (`catch (Exception ignored)`) and lacked startup/failure logs, delivery/drop counters, and a `Throwable` guard on its scheduler. Raising default timeouts (`2000/5000 ms`) and adding diagnostics were **preventive hardening**—they were not proven necessary to fix the endpoint defect.
- **Lesson**: Probe the target endpoint directly before changing transport code, and never swallow exceptions inside background workers.

### 2. Session Recovery: Silent Bootstrap Errors & Concurrent Races
- **Symptom**: After a Railway redeploy, the live UI reported an invalid or expired session credential even in incognito mode, alongside `SESSION_UNREGISTERED_REJECTED` warnings in Railway.
- **Investigation**: Worker header regexes matched Core API exactly, ruling out forwarding loss. Reading `client.ts` revealed two defects: `ensureSessionCredential()` silently returned `null` when `POST /api/v1/sessions` failed, letting `requestJson()` still send unauthenticated `GET` requests with only `X-Session-Id`; and `recoverSessionCredential()` did not track *which* token failed, so a late `401` could wipe a newer rotated token and cause `409 Conflict`.
- **Fix & status**: `client.ts` now stops at a failed bootstrap and surfaces the real HTTP status, code, and correlation ID. Passing `failedToken` (and `wsAuthToken` on WebSocket `1008` closes) prevents stale failures from clearing fresh tokens. Live simulation and embedded dashboards are **owner-verified working** in production, while **individually untested session recovery scenarios** (such as full restart-under-load browser replays) remain **pending**.
- **Lesson**: Fail loudly at the bootstrap boundary, and tie every retry/rotation decision to the specific credential that failed.

### 3. Cloudflare Worker: Green Build, Stale Deploy & Missing Env Var
- **Symptom**: `Workers Builds` reported success on GitHub, yet production kept serving an older Worker version. Immediately after a direct `wrangler deploy`, the frontend failed with a missing `VITE_API_BASE_URL` error.
- **Investigation**: Comparing platform deployment state directly showed the live Worker had not moved past an earlier Dec 26 deployment despite the green build check. Inspecting the local build confirmed `VITE_API_BASE_URL=same-origin` had been omitted, embedding `undefined` in the JS bundle.
- **Fix**: Rebuilt explicitly with `VITE_API_BASE_URL=same-origin`, verified the output bundle referenced `"same-origin"` (and contained zero Railway URLs), and deployed directly with `wrangler deploy` (`keep_vars: true`). I also added a build-time guard in `vite.config.ts` (currently pending its own separate commit).
- **Lesson**: A green build check is not proof of live activation—verify the active platform version and the built artifact, and enforce required build vars inside the build tool itself.

### 4. Secure Public Grafana Integration: OCI Network, TLS, `gridPos` & Annotations
- **Symptom**: Bringing public Grafana dashboards online on Oracle surfaced four stacked boundary issues: inbound HTTPS connection timeouts, two public dashboards (*Campus Energy* and *EV Operations*) failing to render while *System Health* worked, and transient `404` toast notifications inside rendered views.
- **Investigation**: I inspected the Nginx listener state, host firewall configuration, and OCI ingress rules (*owner-verified `2026-12-30`*). Adjusting host firewall and OCI ingress unblocked inbound HTTPS, allowing an IP-based Let's Encrypt **ACME challenge** to succeed, followed by a verified renewal dry-run and Nginx reload hook. Next, comparing deployed dashboard definitions traced the rendering failures on *Campus Energy* and *EV Operations* to missing panel `gridPos` entries. Finally, browser network checks traced the temporary `404` toasts to blocked public dashboard annotation requests.
- **Fix**: Restored missing `gridPos` entries in the deployed Grafana instance (reconciliation into repo JSON remains pending) and added a narrowly scoped, read-only **`GET` annotation route** alongside the **restricted `POST` panel-query routes**. All three public dashboards now render cleanly in deployed Monitor while login, root, and datasource admin routes return `HTTP 404` (*owner-verified `2026-12-30`*).
- **Lesson**: Work strictly layer by layer—network/firewall, TLS/ACME, dashboard schema, then sub-resource routes—and never replace a tight allowlist with a wildcard to silence a UI warning.

---

## 6. Engineering Under Constraints

I chose to keep this architecture candid about what it does not cover yet:

- **Shared monitoring failure domain.** Private AI Engine and PostgreSQL infrastructure metrics are now relayed via Core API without public service proxies. If Core API fails, all three scrape jobs fail; sustained production outage testing remains open.
- **In-memory visitor sessions.** `VisitorSessionAuthService` stores hashed tokens in memory (`2h` TTL, max `500` sessions). Flyway `V7` persists simulation *controls*, not session *credentials*, so Railway redeployments invalidate active sessions.
- **Free-tier capacity and quotas.** Railway `512 MiB` caps, GroqCloud free-tier rate/token budgets, per-isolate Worker rate limiting, Oracle VM availability, and Grafana Cloud quotas all bound throughput. I make no production SLA claim and no zero-cost claim without billing evidence.
- **Pending repository reconciliations.** The deployed `gridPos` dashboard fixes need to be synced into `observability/grafana/dashboards/public/*.json`, the `vite.config.ts` build guard is now committed (8df95a8), and redacted Oracle/Nginx/Alloy configs are still pending archival in Git.

---

## 7. What Production Taught Me

Building EnergyIQ locally taught me how the domain fit together; deploying it across four providers taught me where real systems actually fail. Every meaningful setback happened at a boundary—an unverified endpoint, a silent catch block, a green build badge that never promoted live traffic, a missing build variable, or a firewall rule blocking an ACME challenge.

Three habits stuck with me from this migration. First, **isolate layers with minimal probes** before rewriting code: confirming `HTTP 302 → 204 → 200` on Loki and tracing OCI ingress before touching Grafana saved hours of guessing. Second, **separate confirmed root causes from useful hardening**: improving Java diagnostics and timeouts made the system better, but it would have been dishonest to claim they fixed an endpoint mistake. Third, **keep public interfaces as narrow as possible without breaking observability**: dedicated scrape tokens, restricted `POST` query routes, scoped `GET` annotations, and `HTTP 404` on admin endpoints let me expose live system behavior without opening the control plane.

---

## Interactive Content Blueprint (`/engineering/cloud`)

Designed to match EnergyIQ's existing editorial tokens (warm ivory canvas `--pub-bg` / `--pub-paper`, Deep Forest Green `#1B3528` / `#1a5229`, serif headings `eiq-pub-serif`, monospace labels `eiq-code`, dark `#111217` stage for telemetry/validation captures, zero external charting dependencies, `prefers-reduced-motion` compliant):

| Interactive Module | Visual Pattern | Underlying Engineering Concept / Evidence Visualized |
|---|---|---|
| **1. Hybrid Cloud Topology** | Keyboard-navigable SVG node diagram (matching `EngineeringDiagrams.tsx`) | Four-provider split (Cloudflare Worker, Railway, Oracle VM, Grafana Cloud), trust boundaries, private unexposed `ai-engine`/PG16, and owner-verified vs. repo-verified badges. |
| **2. Prometheus & Loki Telemetry Flows** | Dual-lane animated SVG flow toggle (`Metrics Pull` vs. `Events Push`) | Alloy `5s`/`4s` Bearer scrape → 18-metric allowlist → Grafana Cloud Prometheus vs. Core API client-side sanitizer → Basic auth `HTTP 204` push → Loki `public_events` (`HTTP 200` query). |
| **3. Authentication & Trust Boundaries** | Interactive boundary selector highlighting allowed vs. rejected status codes | Least-privilege isolation: Access JWT, `X-EnergyIQ-Origin-Auth`, `OBSERVABILITY_SCRAPE_TOKEN` (`GET /actuator/prometheus` only), Loki Basic auth, Grafana Cloud read creds, Nginx restricted `POST` queries + scoped `GET` annotations + `404` admin blocks. |
| **4. Five Featured Investigation Steppers** | Expandable step-through cards (*Symptom → Hypothesis → Probe → Evidence → Root Cause vs. Hardening → Fix → Verification*) | Condenses Loki `302→204→200`, Session Recovery (`lastSessionInitError` + `failedToken`), Worker build-vs-deploy + Vite guard, Oracle/Nginx/TLS/`gridPos`/annotations, and private telemetry relay. Links out to all **12** full records on `/engineering/journal`. |
| **5. Five-Layer Validation Matrix** | Filterable status table (`Automated` / `Infrastructure` / `Integration` / `Security` / `Browser`) | Separates repo/CLI-verified checks (`73` Java run / `1` skipped, `96` Vitest, `9/9` contracts, `512 MiB` sim, `HttpServer` test) from owner-verified deployed checks (`2026-12-30`) and pending checks. |
| **6. Infrastructure Trade-Offs** | Compact comparison cards (Alternative Considered → Chosen → Trade-Off → Revisit Trigger) | Railway vs. single Oracle VM, Grafana OSS behind Nginx vs. co-located in Railway, Alloy pull vs. Java push, IP-based Let's Encrypt vs. waiting for custom DNS, in-memory sessions vs. PostgreSQL/Redis, REST polling design vs. WS. |
| **7. Personal Engineering Reflection** | Editorial pull-quote + first-person closing column (matching Ch 06/Closing Reflection style) | First-person takeaways on isolating layers, honest root-cause attribution, verifying live deployments beyond CI badges, and narrow public boundaries. |

### Private telemetry follow-up (2026-12-30)

The initial deployment could not observe private AI/PG infrastructure metrics. Some combined resource queries substituted zero for absent AI data. An opt-in asynchronous relay through the existing Core API closed this gap without exposing private services or provisioning another cloud service. Exact GET Bearer-only endpoints return bounded cached samples or 503 when unavailable/stale. Cloud Alloy scrapes the two logical relay jobs at 10s; local direct scrapes remain unchanged. Source timestamps distinguish collection age from scrape success.

The 512 MiB local comparison returned 60/60 HTTP 200 in each mode, p95 22.08 vs 22.00 ms and sampled peak memory 293.3 vs 293.8 MiB, no OOM. This is a short qualification, not a production SLA. Owner verified deployed authentication probes, three up=1 jobs, private-source age ~0–16s and populated Monitor charts. PostgreSQL selectors now cover energyiq and railway; aggregate CPU/memory no longer substitutes zero for missing AI telemetry. See EIQ-EV-17/18 and the operational record. The primary trade-off remains Core API availability as a monitoring dependency.


## Public Release Security Qualification (2026-12-30)

Production is now owner-reported accessible without the email login on desktop and mobile, with previews still Access-restricted. The Worker opt-in flag is dashboard managed; code defaults to protected mode. Local qualification for the release recorded 233 passing application tests (83 Java, 48 Python, 102 frontend; one skipped). Strict Advisor tool schemas reject unexpected parameters before execution; the system does not expose SQL or shell tools to the model. Rate limits and concurrent session safeguards protect resource budgets, but are per isolate or process and cannot promise distributed abuse resistance. Post-switch endpoint probes, sustained load qualification and a comprehensive penetration test remain open. See EIQ-EV-19/20 in [the evidence index](../engineering/evidence-index.md).
