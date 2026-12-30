# ADR-0011: Hybrid Cloud Observability, Authenticated Telemetry Transport & Public Dashboard Boundaries

- **Status**: Accepted (`2026-12-30` — Extends [ADR-0007](./0007-prometheus-grafana-observability-architecture.md) and [ADR-0008](./0008-secure-cloud-integration.md))
- **Date**: 2026-12-30
- **Scope**: Cloud observability plane, authenticated telemetry scraping/ingestion, public Grafana dashboard exposure, and hybrid infrastructure trade-offs. Preserves local Docker observability (`ADR-0007`) and Cloudflare Worker gateway (`ADR-0008`) unchanged.

## Context

`ADR-0007` established an optional, unauthenticated local Docker observability overlay (Prometheus OSS, Grafana OSS, Loki OSS, `postgres-exporter`), and `ADR-0008` secured the cloud application behind Cloudflare Workers + Access and Railway `OriginAuthFilter`. In early cloud deployments, `core-api` omitted Prometheus/Loki/Grafana integration and `/monitor` rendered an unavailable notice.

To enable live, sanitized cloud observability for EnergyIQ without:
1. Co-locating stateful TSDB/log storage inside Railway's `512 MiB` application containers,
2. Exposing `ai-engine`, PostgreSQL, or `postgres-exporter` publicly,
3. Weakening `X-EnergyIQ-Origin-Auth` or sharing application secrets with scrapers, or
4. Exposing Grafana admin/login/Explore/datasource endpoints to the public internet,

we needed an authenticated, least-privilege hybrid architecture that preserves **one dashboard and metric contract** across local and cloud environments.

## Decisions

### 1. Dedicated Bearer Scrape Auth Exclusively for `GET /actuator/prometheus`
- `OriginAuthFilter` authenticates **exact `GET /actuator/prometheus`** requests using constant-time `MessageDigest.isEqual` against `OBSERVABILITY_SCRAPE_TOKEN` when `ORIGIN_AUTH_ENABLED=true`.
- Fails closed (`401 Unauthorized`, `WWW-Authenticate: Bearer realm="energyiq-metrics"`, `Cache-Control: no-store`) when `OBSERVABILITY_SCRAPE_TOKEN` is missing, blank, non-Bearer, or incorrect.
- `X-EnergyIQ-Origin-Auth` alone is rejected on `GET /actuator/prometheus`, and `OBSERVABILITY_SCRAPE_TOKEN` is rejected on all other endpoints, Actuator routes, WebSockets, and non-`GET` methods.
- `OriginAuthStartupValidator` rejects weak (`<32` chars) or placeholder tokens when configured in cloud/Railway mode, while keeping the variable optional when Prometheus is disabled.
- `application-cloud.yml` keeps `MANAGEMENT_ENDPOINTS_WEB_EXPOSURE_INCLUDE=health,info` and `PROMETHEUS_ENDPOINT_ENABLED=false` by default until explicitly enabled.
- Local mode (`ORIGIN_AUTH_ENABLED=false`) retains unauthenticated Docker scraping unchanged.

### 2. Optional Grafana Cloud Loki Basic Auth & Sanitized Diagnostics
- `PublicEventLogPublisher` supports optional HTTP Basic authentication via `LOKI_USERNAME` and `LOKI_WRITE_TOKEN` alongside `LOKI_PUSH_URL`.
- Partial credentials (only username or only write token set) fail safely (`enabled=false`, single `WARN` naming only the missing variable, zero outbound requests, startup unaffected).
- Unauthenticated local Docker Loki (`LOKI_PUSH_URL` only), stream labels (`stream="public_events"`, `channel`, `level`, `provenance="SIMULATED"`), sanitization, bounded queue (`256`), batching (`32`), deduplication, and non-blocking behavior remain preserved.
- Cloud defaults raise timeouts from hardcoded `500/1000 ms` to configurable `LOKI_CONNECT_TIMEOUT_MS=2000` and `LOKI_READ_TIMEOUT_MS=5000`, pass an explicit parsed `URI`, wrap the scheduled flush in `runFlushSafely()`, add `successfulFlushes`/`deliveredEvents`/`droppedEvents` counters, and log sanitized, rate-limited failures (`httpStatus` or exception class names only — never headers, bodies, credentials, or URLs).

### 3. Hybrid Managed Storage + Self-Hosted Read-Only Public Boundary
- **Metrics Collection**: Grafana Alloy runs on an Oracle Cloud Ubuntu VM, scrapes Railway `core-api` `/actuator/prometheus` every `5s` (`4s` timeout) using `OBSERVABILITY_SCRAPE_TOKEN`, preserves `job="core-api"` and `service="core-api"`, filters strictly to the 18-metric allowlist (`observability/alloy/config.river.example`), and remote-writes to Grafana Cloud Prometheus.
- **Log Ingestion**: `core-api` pushes sanitized `public_events` directly to Grafana Cloud Loki using Basic auth.
- **Visualization & Public Boundary**: Grafana OSS on the Oracle VM queries Grafana Cloud data sources using dedicated read credentials. Nginx terminates TLS with an IP-based Let's Encrypt certificate (automated renewal dry-run + reload hook) and restricts public ingress strictly to the three designated public dashboards (*System Health*, *Campus Energy*, *EV Operations*) and required read-only supporting endpoints (including a narrowly scoped read-only annotation route). Login, root, and datasource administration routes return `HTTP 404`.
- **Private Service Isolation**: `ai-engine` and PostgreSQL/`postgres-exporter` remain private on Railway with no public exposure.

### 4. Alternatives Considered & Trade-Offs
- **Co-locating Prometheus/Grafana/Loki inside Railway**: Rejected to avoid competing with Java/Python/PG `512 MiB` caps and incurring extra stateful compute cost.
- **Direct public exposure of Grafana OSS without Nginx allowlisting**: Rejected because public dashboard embedding does not require exposing login, Explore, admin, or root routes.
- **Reusing `X-EnergyIQ-Origin-Auth` for metrics scraping**: Rejected to maintain least privilege between edge-gateway origin auth and telemetry scraping.
- **Wait for a custom domain before TLS**: Deferred; IP-based Let's Encrypt TLS provides encrypted transport and automated renewal without blocking on custom DNS.

## Verification Status & Honesty Boundary
- **Repository-verified**: `OriginAuthFilter`/`OriginAuthStartupValidator` scrape Bearer auth (`88d1383`), `PublicEventLogPublisher` Basic auth + diagnostics + JDK `HttpServer` integration test (`88d1383`, `a67a2f5`), `observability/alloy/config.river.example`, and `observability/CLOUD_OBSERVABILITY.md`.
- **Owner-verified deployed-environment evidence (`2026-12-30`, not yet reproduced in repo tests)**: Oracle Ubuntu VM running Grafana OSS + Alloy + Nginx, IP-based Let's Encrypt cert & renewal dry-run, `HTTP 204` direct Loki pushes from Oracle and Railway + Loki query API returning real events, `HTTP 404` on Nginx login/admin/root routes, scoped read-only annotation route clearing `404` toasts, and all 3 public dashboards rendering inside the deployed EnergyIQ Monitor workspace.

## Remaining Limitations & Consequences
- Private `ai-engine` and PostgreSQL metrics are disabled by default but were enabled and verified in production on 2026-12-30 using `PRIVATE_METRICS_RELAY_ENABLED=true` on Railway and Oracle Alloy configured to scrape the two Option 2B relay endpoints (`GET /internal/observability/ai-engine/metrics` and `GET /internal/observability/postgres/metrics`). In cloud mode, logical `job="postgres-exporter"` is **backed by the Core API relay, not an independent `postgres-exporter` process**, which requires no additional Railway service while introducing shared failure-domain coupling with `core-api`.
- Deployed public dashboard `gridPos` fixes (resolving *Campus Energy* and *EV Operations* public rendering errors) must be reconciled into `observability/grafana/dashboards/public/*.json`.
- Sanitized Oracle VM, Nginx, and live Alloy configs are not yet committed to the repository.
- Backend visitor session tokens (`X-Session-Token`) remain in-memory (`2h` TTL) and reset on Railway redeployment; free-tier capacity and quotas remain operational constraints with no SLA guarantees.
