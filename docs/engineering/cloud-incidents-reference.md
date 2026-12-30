# Cloud & Observability Incident Reference (All 12 Investigations)

- **Purpose**: Canonical technical reference holding all **12** complete cloud/observability incident investigations to feed the **Engineering Log** (`/engineering/journal`), keeping the public **Cloud & Ops** narrative ([cloud-and-ops-draft.md](../case-study/cloud-and-ops-draft.md)) focused and readable (~1,700 words).
- **Provenance Legend**:
  - **Repo/CLI-verified**: Directly observed in repository code, automated tests, GitHub API, or CLI output.
  - **Owner-verified deployed (`2026-12-30`)**: Directly verified by the project owner in live environments; raw redacted transcripts remain pending archival in Git.
- **Sanitization Note**: Zero secrets, tokens, IP addresses, account IDs, or private keys.

---

### Incident 1 — Loki Endpoint Misconfiguration *(Owner-Verified Confirmed Root Cause)*
- **Observed symptom**: No EnergyIQ application events appeared in Grafana Cloud Loki despite `LOKI_PUSH_URL`, `LOKI_USERNAME`, and `LOKI_WRITE_TOKEN` being configured on Railway.
- **Initial hypothesis**: Basic auth encoding mismatch, `RestClient` URL concatenation bug, Java Alpine TLS trust failure, tight `500/1000 ms` timeouts, or an incorrect Loki push endpoint.
- **Diagnostic commands & experiments**: Direct authenticated `POST` probes from Oracle and the running Railway `core-api` container, followed by Loki query API checks for `stream="public_events"`.
- **Evidence collected** (*Owner-verified `2026-12-30`*):
  - Initial push against the misconfigured endpoint returned **`HTTP 302`**.
  - After correcting the endpoint, direct authenticated pushes from both Oracle and Railway returned **`HTTP 204 No Content`** with verified **TLS certificate-chain validation** and explicit **hostname verification**.
  - Subsequent Loki query API calls returned **`HTTP 200`** containing genuine `campus-energy` and `system-health` public events.
- **Root cause (confirmed)**: Incorrect Loki endpoint configuration — **not** Java TLS trust, Basic auth encoding, or the earlier `500/1000 ms` timeouts.
- **Corrective action**: Updated `LOKI_PUSH_URL` to the active Grafana Cloud Loki push endpoint.
- **Verification**: `HTTP 204` ingestion + `HTTP 200` query returning real public events (*owner-verified `2026-12-30`*).
- **Lesson**: Probe the exact endpoint directly before modifying transport code.
- **Remaining uncertainty**: Sanitized raw push/query transcripts pending archival in Git.

### Incident 2 — Silent `PublicEventLogPublisher` Failures (`a67a2f5`) *(Preventive Hardening)*
- **Observed symptom**: `PublicEventLogPublisher` emitted zero startup confirmation and zero error logs during the Loki investigation.
- **Initial hypothesis**: Silent `catch (Exception ignored)` and unguarded `ScheduledExecutorService` masked failures; tight `500/1000 ms` timeouts could cause intermittent cross-region drops.
- **Diagnostic commands & experiments**: Audited `PublicEventLogPublisher.java` and `RestClientConfig.java`; added JDK `HttpServer` integration test (`deliversBatchToExactFullPushPathOverHttp`) exercising the real Spring `RestClient`.
- **Evidence collected** (*Repo/CLI-verified*): Pre-`a67a2f5` code swallowed all exceptions and relied on implicit `baseUrl`. `eclipse-temurin:21-jre-alpine` ships standard JDK `cacerts`. Integration test verified exact `POST /loki/api/v1/push`, `Content-Type: application/json`, Basic auth, payload, and counters.
- **Confirmed findings**: Publisher lacked diagnostics, counters, and scheduler resilience. **Timeout increases (`2000/5000 ms`) were preventive hardening — NOT proven necessary to fix Loki ingestion** (Incident 1 was the confirmed root cause).
- **Corrective action**: Added startup `INFO` (`basicAuth`, timeouts), explicit `URI`, rate-limited `WARN` failure classification (`httpStatus` or exception class names only), recovery `INFO`, `successfulFlushes`/`deliveredEvents`/`droppedEvents` counters, and `runFlushSafely()` catching `Throwable`.
- **Verification**: Core API suite `73` run / `0` fail / `0` error / `1` skipped (`PostgresMigrationIT`); Railway deployment `8950921176` `success`.
- **Lesson**: Never swallow exceptions in background workers.
- **Remaining uncertainty**: Sanitized Railway startup `INFO` log line pending archival (no local `railway` CLI).

### Incident 3 — Direct Oracle & Railway Connectivity Tests *(Owner-Verified `2026-12-30`)*
- **Observed symptom**: Needed to isolate application bugs from outbound egress, DNS, TLS certificate-chain, hostname verification, or credential failures across both hosts.
- **Initial hypothesis**: Either Railway or Oracle could have egress blocks, cert-chain errors, hostname mismatches, or invalid credentials.
- **Diagnostic commands & experiments**: Independent direct authenticated Loki pushes from both Oracle and Railway `core-api`, plus Loki query API checks.
- **Evidence collected**: Both hosts returned **`HTTP 204 No Content`** with verified **TLS certificate chain** and explicit **hostname verification**; query API returned **`HTTP 200`** with genuine events.
- **Confirmed findings**: Outbound HTTPS egress, DNS, TLS verification (chain + hostname), and Basic auth worked from both hosts once the endpoint was corrected.
- **Corrective action**: None needed; TLS verification remained strict.
- **Verification**: Confirmed end-to-end (*owner-verified `2026-12-30`*).
- **Lesson**: Minimal container-shell probes isolate infrastructure from code quickly.
- **Remaining uncertainty**: Redacted raw probe transcripts pending archival.

### Incident 4 — Session Bootstrap Masking & Concurrent Recovery Races (`8b39d39`) *(Repo/CLI-Verified)*
- **Observed symptom**: Post-redeploy UI displayed `Authoritative campus simulation unavailable — Invalid or expired session credential.` (internal ref: `c474fde957e14326a2ae6bb2589937fb`) even in incognito mode, with repeated `SESSION_UNREGISTERED_REJECTED context=sim_get` warnings in Railway.
- **Initial hypothesis**: Stale `sessionStorage`, Worker stripping `X-Session-Token`, silent `POST /api/v1/sessions` failure, or concurrent token-rotation race.
- **Diagnostic commands & experiments**: Audited `VisitorSessionAuthService.java`, `VisitorSessionController.java`, `CampusSimulationController.java`, `client.ts`, `useCampusTelemetryStream.ts`, and `worker.ts`; ran frontend tests.
- **Evidence collected**: Worker regexes matched Core API exactly (forwarding ruled out). `ensureSessionCredential()` returned `null` on failure while `requestJson()` still sent unauthenticated `sim_get`. `recoverSessionCredential()` lacked `failedToken`, risking `409` on concurrent `401`/WS `1008`. Backend holds hashed tokens in `ConcurrentHashMap` (`2h` TTL).
- **Root cause (confirmed)**: Silent session bootstrap failure + untracked concurrent recovery, compounded by in-memory session registry reset on Railway redeploy.
- **Corrective action**: Captured `lastSessionInitError`, stopped sending unauthenticated `useSession` requests on bootstrap failure, added `failedToken` & `wsAuthToken` guards, updated 3 legacy test fetch mocks.
- **Verification**: Frontend suite `25/25` files, `96/96` tests PASS (`8b39d39`). Live simulation and embedded dashboards **owner-verified working** (`2026-12-30`); individually untested recovery scenarios remain **pending**.
- **Lesson**: Fail loudly at bootstrap and tie recovery to the specific token that failed.
- **Remaining uncertainty**: Original incognito upstream status was discarded pre-fix; individual restart-under-load recovery scenarios remain untested.

### Incident 5 — Cloudflare `Workers Builds` Green vs. Stale Live Deployment *(Repo/CLI-Verified)*
- **Observed symptom**: `Workers Builds: energyiq` reported `success` on GitHub while production stayed on older code.
- **Initial hypothesis**: Build check validated without promoting to 100% live traffic.
- **Diagnostic commands & experiments**: Compared `gh api .../commits/8b39d39/check-runs` with `npx wrangler deployments list`.
- **Evidence collected**: Live Worker remained at `541d28d9-24c8-40a8-85dd-d8488597d9f1` (`2026-12-26T01:35:18Z`) after green check. Direct `wrangler deploy` promoted `79c1b4a6-034b-466c-9478-0a3c3c840e0f` and then `ee45cf9f-e6d7-4073-ad13-568448cb0100` (`2026-12-30T05:47:55Z`).
- **Root cause (confirmed)**: Green `Workers Builds` check did not promote production traffic.
- **Corrective action**: Deployed directly via `npx wrangler deploy` (`keep_vars: true`).
- **Verification**: `wrangler deployments list` confirmed `ee45cf9f-e6d7-4073-ad13-568448cb0100` at 100%; edge curl returned `HTTP 302` to Access login.
- **Lesson**: Verify the live platform version ID directly, not just CI badges.
- **Remaining uncertainty**: Cloudflare dashboard promotion settings not yet audited in repo.

### Incident 6 — Missing `VITE_API_BASE_URL` Production Build Failure (`client-config`) *(Repo/CLI-Verified)*
- **Observed symptom**: Live frontend on `79c1b4a6` displayed `Missing VITE_API_BASE_URL configuration for production build.` (`client-config`).
- **Initial hypothesis**: Local build omitted `VITE_API_BASE_URL=same-origin`.
- **Diagnostic commands & experiments**: Audited `apps/web/.env*`, `.github/workflows/ci.yml`, `ADR-0008`, and `vite.config.ts`; rebuilt with `VITE_API_BASE_URL=same-origin`; inspected `dist/assets/index-*.js`.
- **Evidence collected**: No `apps/web/.env*` files exist. Rebuilt `dist/assets/index-BxnsM6Xq.js` confirmed `"same-origin"` present and zero `railway.app` URLs. New `vite.config.ts` guard blocked unconfigured build.
- **Root cause (confirmed)**: Omitted build-time `VITE_API_BASE_URL=same-origin` + no Vite-level build guard.
- **Corrective action**: Rebuilt with `same-origin`, redeployed (`ee45cf9f`), added `validateProductionApiBaseUrl(...)` to `apps/web/vite.config.ts` (uncommitted pending separate commit).
- **Verification**: Guard verified blocking missing var; `21/21` client/worker tests PASS.
- **Lesson**: Enforce required build vars inside the build tool itself.
- **Remaining uncertainty**: `vite.config.ts` guard awaits its own commit.

### Incident 7 — Grafana Public Dashboard Panel Layout Defects (`gridPos`) *(Owner-Verified `2026-12-30`)*
- **Observed symptom**: *System Health* rendered publicly, while *Campus Energy* and *EV Operations* errored in public view.
- **Initial hypothesis**: Datasource permissions, missing series, or panel layout schema defect.
- **Diagnostic commands & experiments**: Compared panel properties across the three deployed public dashboards.
- **Evidence collected**: Missing panel `gridPos` entries in deployed *Campus Energy* and *EV Operations*.
- **Root cause (confirmed)**: Missing `gridPos` definitions in the deployed Grafana instance.
- **Corrective action**: Corrected missing `gridPos` entries in deployed Grafana.
- **Verification**: All 3 public dashboards rendered inside deployed EnergyIQ Monitor (*owner-verified `2026-12-30`*).
- **Lesson**: Test every dashboard in the actual public embed renderer.
- **Remaining uncertainty**: Corrections must be reconciled into `observability/grafana/dashboards/public/*.json`.

### Incident 8 — OCI Network Connectivity & ACME Reachability *(Owner-Verified `2026-12-30`)*
- **Observed symptom**: Inbound HTTPS requests to the Oracle Cloud Ubuntu VM timed out before TLS issuance and dashboard embedding could complete.
- **Initial hypothesis**: Blocked listener, host firewall rule, or missing OCI VCN ingress rule.
- **Diagnostic commands & experiments**: Inspected Nginx listener state, reviewed host firewall configuration, adjusted OCI ingress rules, and retried the HTTP ACME challenge (*owner-verified `2026-12-30`*).
- **Evidence collected**: Connection timeout cleared after aligning host firewall and OCI ingress rules with the Nginx listener; ACME challenge succeeded (*owner-verified `2026-12-30`*).
- **Confirmed findings**: Both host-level firewall rules and OCI ingress rules must allow the required inbound ports to the active Nginx listener.
- **Corrective action**: Aligned host firewall and OCI ingress rules; kept administrative ports restricted.
- **Verification**: ACME challenge succeeded, TLS certificate issued, and public dashboard HTTPS routes responded (*owner-verified `2026-12-30`*).
- **Lesson**: Check listener → host firewall → cloud security list in order when connections time out.
- **Remaining uncertainty**: Redacted OCI ingress rules, firewall summary, and raw listener output pending archival.

### Incident 9 — IP-Based Let's Encrypt TLS Issuance & Renewal *(Owner-Verified `2026-12-30`)*
- **Observed symptom**: Embedded Grafana dashboards required valid public TLS by IP without waiting for a custom DNS domain.
- **Initial hypothesis**: IP-based issuance, renewal automation, and Nginx reload hooks required explicit verification.
- **Diagnostic commands & experiments**: Issued IP-based Let's Encrypt certificate after Incident 8 resolved ACME reachability; ran renewal dry-run and checked Nginx reload hook.
- **Evidence collected**: Issuance, renewal dry-run, and Nginx reload hook all succeeded (*owner-verified `2026-12-30`*).
- **Confirmed findings**: IP-based Let's Encrypt TLS with automated renewal works on the current single-VM setup.
- **Corrective action**: Enabled automated renewal + reload hook; zero keys committed.
- **Verification**: HTTPS embeds load without TLS warnings (*owner-verified `2026-12-30`*).
- **Lesson**: Verify renewal dry-run and reload hook immediately at issuance time.
- **Remaining uncertainty**: Redacted Certbot dry-run output and timer config pending archival.

### Incident 10 — Public Endpoint Security Validation *(Mixed Repo/CLI-Verified & Owner-Verified)*
- **Observed symptom**: Needed verification that curated dashboards are publicly accessible while administrative/internal endpoints remain restricted across Cloudflare, Railway, and Oracle Nginx.
- **Initial hypothesis**: Overly broad proxy or filter rules could expose login, datasource admin, Actuator, or API endpoints.
- **Diagnostic commands & experiments**: Ran `ObservabilityScrapeAuthTest`, `OriginAuthSecurityTest`, `workerGateway.test.ts`, live Cloudflare edge curl checks, and live Oracle Nginx route probes.
- **Evidence collected**: Bearer scrape token restricted strictly to `GET /actuator/prometheus` (`401` elsewhere); Cloudflare edge returned `HTTP 302` to Access login; Nginx returned `HTTP 404` on login, root, and datasource admin routes while allowing curated dashboards, **restricted `POST` panel query routes**, and scoped `GET` annotation routes.
- **Confirmed findings**: Read-only dashboard **query semantics** are enforced even though Grafana's public panel query API uses **restricted `POST` routes**; administrative routes remain blocked.
- **Corrective action**: None needed beyond targeted allowlisting; `application-cloud.yml` keeps Prometheus disabled by default.
- **Verification**: Automated security tests + live boundary probes passed.
- **Lesson**: Test negative cases (`401`/`403`/`404`/`302`) and distinguish HTTP method (`POST` query) from privilege semantics (read-only).
- **Remaining uncertainty**: Redacted Nginx config and raw probe transcript pending archival.

### Incident 11 — Transient Annotation-Related `404` Notifications *(Owner-Verified `2026-12-30`)*
- **Observed symptom**: Temporary Grafana `404` toast notifications appeared inside rendered public dashboards.
- **Initial hypothesis**: Strict Nginx allowlist blocked a benign read-only background call made by Grafana's public dashboard UI.
- **Diagnostic commands & experiments**: Inspected failing sub-resource requests in browser network trace / Nginx logs while loading public dashboards.
- **Evidence collected**: Blocked public dashboard annotation **`GET`** requests returned `404`.
- **Root cause (confirmed)**: Nginx omitted the scoped read-only annotation `GET` route queried automatically by Grafana.
- **Corrective action**: Added a narrowly scoped, read-only **`GET` annotation route** (leaving restricted `POST` panel queries intact and keeping login, root, datasource admin, and write routes blocked).
- **Verification**: Transient `404` notifications cleared; admin/login/root remained `HTTP 404` (*owner-verified `2026-12-30`*).
- **Lesson**: Allowlist the exact read-only route and method rather than widening Nginx with wildcards.
- **Remaining uncertainty**: Redacted Nginx `location` block pending archival.

### Incident 12 — Private Metrics and Misleading Aggregate Fallbacks (2026-12-30)

- **Symptom**: Missing private AI/PG infrastructure metrics and combined CPU/memory queries substituting zero for absent AI series.
- **Root cause**: Private network reachability plus dashboard assumptions about missing series and the local database label.
- **Fix**: Opt-in asynchronous Core API relay with bounded collection, dedicated exact-GET Bearer auth, freshness timestamps, separate Alloy allowlists; removed zero fallbacks and corrected the database selectors.
- **Verification**: Local qualification EIQ-EV-17; owner-verified live EIQ-EV-18, all three jobs up, fresh private-source timestamps and populated charts.
- **Trade-off**: A Core API outage now interrupts all three scrape targets; no new service provisioned, but extended cloud failure and usage validation remain pending.
