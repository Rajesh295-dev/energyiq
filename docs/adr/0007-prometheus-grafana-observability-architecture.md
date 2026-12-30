# ADR-0007: Prometheus & Grafana OSS Observability Architecture (Amended to Dark `/monitor` Theme)

- **Status**: Accepted & Amended (`005-monitor-observability`)
- **Date**: 2026-12-23
- **Extends**: [ADR-0001](./0001-monorepo-and-service-boundaries.md), [ADR-0003](./0003-websocket-protocol-and-contract-strategy.md)

## Context

EnergyIQ previously exposed Micrometer Prometheus metrics on `core-api` (`/actuator/prometheus` in `local` profile) and a narrow vertical `/monitor` page. To modernize `/monitor` around industry-standard **Grafana OSS (Light Theme) backed by Prometheus** without duplicating historical time-series, system telemetry charts, or alerting in React, and without weakening container or session isolation boundaries:

1. Monitoring infrastructure must remain **optional and loopback-isolated** (`docker-compose.observability.yml` overlay) while preserving host workloads (`open-webui` on port `3000`).
2. Public `/monitor` visitors should access curated, **public-safe Grafana views** directly inside Monitor navigation while administrative Grafana login, Explore, and internal engineering dashboards remain private.
3. React `/monitor` retains interactive domain controls Grafana cannot replace: 26-port hub matrix & FIFO queues, searchable/filterable EV fleet with **"Follow in 3D Campus"** camera selection, deterministic test fixtures, and browser-local WebGL renderer diagnostics.

## Decisions

### 1. Optional Docker Compose Observability Overlay (ARM64 Pinned, Light Theme)
Create `docker-compose.observability.yml` joining `energyiq_net` with pinned ARM64-compatible OSS images:
- **Prometheus OSS (`prom/prometheus:v3.2.1`)** at `127.0.0.1:9090` (15d / 1 GB TSDB retention, `5s` local scrape/evaluation interval across `core-api:8081/actuator/prometheus`, `ai-engine:8000/metrics`, `postgres-exporter:9187/metrics`, and Prometheus itself, plus alert rules in `observability/prometheus/rules/energyiq-alerts.yml`; `15s` recommended for resource-constrained cloud VMs).
- **Grafana OSS (`grafana/grafana-oss:11.6.0`)** at `127.0.0.1:3001` (preserving `open-webui:3000`), configured with:
  - `GF_USERS_DEFAULT_THEME=dark` for the dedicated dark Monitor workspace (`timeInterval: 5s`, `now-15m` default range, `5s` auto-refresh).
  - `GF_AUTH_ANONYMOUS_ENABLED=false` to keep admin UI, folders, Explore, and datasource proxies strictly authenticated.
  - `GF_SECURITY_ALLOW_EMBEDDING=true` and `GF_PUBLIC_DASHBOARDS_ENABLED=true` so `grafana-public-init` (`observability/grafana/bootstrap-public-dashboards.sh`) enables deterministic read-only `/public-dashboards/<32-hex>` links exclusively for the 3 curated public-safe dashboards (`RFC 4122` UUIDs + 32-char hex tokens).
- **PostgreSQL Exporter (`quay.io/prometheuscommunity/postgres-exporter:v0.16.0`)** on internal `energyiq_net` only, preceded by idempotent `postgres-exporter-init` (`observability/postgres/prepare-exporter.sh` + `init-exporter-role.sql`), which reconciles the non-superuser `energyiq_exporter` (`pg_monitor` role, zero `V1`–`V5` edits) on fresh or existing persistent volumes and writes a `0600` `PGPASSFILE` owned by UID `65534`. `postgres-exporter` uses a passwordless `DATA_SOURCE_NAME` (`postgresql://<user>@postgres:5432/<db>?sslmode=disable`) so authentication failures cannot expose credentials in the structured `dsn` log field.

### 2. Seven Provisioned Dashboards (Public-Safe vs Private Engineering)
- **Public-Safe Folder (`EnergyIQ Public` → Embedded in `/monitor`)**:
  1. `campus-energy.json` (`energyiq-campus-energy` → `/public-dashboards/e1900001000040008000000000000001`)
  2. `ev-operations.json` (`energyiq-ev-operations` → `/public-dashboards/e1900002000040008000000000000002`)
  3. `system-health.json` (`energyiq-system-health` → `/public-dashboards/e1900003000040008000000000000003`, labels aggregated to strip internal `instance` hostnames/ports)
- **Private Engineering Folder (`EnergyIQ Engineering` → Admin Login Required at `127.0.0.1:3001`)**:
  4. `spring-boot-jvm.json` (`energyiq-spring-boot-jvm`)
  5. `python-ai-engine.json` (`energyiq-python-ai-engine`)
  6. `postgresql-performance.json` (`energyiq-postgresql`)
  7. `websocket-simulation.json` (`energyiq-ws-simulation`)

### 3. Global-Aggregate Instrumentation & Public Embed Catalog (Zero Duplicate React Analytics)
- `EvTelemetryMetrics` & `CampusSimulationService` publish global-aggregate metrics (`scope="global_aggregate"`, tick p50/p95/p99, arrivals/departures, active sessions, WebSocket frames/errors, campus demand/solar/grid/conservation error) summed cleanly across active visitor sessions without leaking between sessions or emitting high-cardinality tags.
- `services/ai-engine` exposes FastAPI request counters/latency histograms/5xx errors + readiness + process resources at `/metrics` via `prometheus-client` (zero fabricated Phase 4–5 ML metrics).
- Instead of building a custom PromQL API or duplicate React Grafana charts, `core-api` exposes `GET /api/v1/system/dashboards` (`ObservabilityDashboardsController`) returning the 3 static public-safe embed paths and live Grafana health probe status so Monitor degrades gracefully when the Docker observability overlay is not running.

### 4. Browser-Local Renderer & Interactive Twin Preservation
Monitor retains existing `Live Twin & EV` features (session KPI strip, `CampusEnergyActivityPanel`, `EvHubMatrixCard` 26 ports, searchable fleet + `"Follow in 3D Campus"` link, 8-building breakdown, fixtures) alongside the dedicated `3D Renderer` tab (`monitor-renderer-diagnostics`).

### 5. Sanitized Structured Logging via Grafana Loki OSS (`3.4.2`)
- **Optional Loki Service (`docker-compose.observability.yml`)**: `grafana/loki:3.4.2` joins internal `energyiq_net` only (no host port, no Docker socket mount, non-privileged) with `168h` (7-day) bounded retention and `200`-line query cap (`observability/loki/loki-config.yml`), provisioned as `energyiq-loki` in Grafana `11.6.0`.
- **Isolated Sanitized Event Stream**: `PublicEventLogPublisher` pushes only allowlisted, state-transition domain events (`stream="public_events"`, channels `campus-energy`, `ev-operations`, `system-health`) when `LOKI_PUSH_URL` is configured—never raw container logs, session IDs, IPs, credentials, DSNs, or stack traces. `OperationalSummaryPublisher` (`15s` default System Health) and `EvTelemetryMetrics` (`10s` default active Campus Energy, both configurable via `SYSTEM_HEALTH_SUMMARY_INTERVAL_MS` / `CAMPUS_SUMMARY_INTERVAL_MS` for `60s`/`30s` cloud settings) emit deduplicated summaries alongside scenario-transition events. Each of the 3 public dashboards includes an expanded `logs` panel beneath its charts.

### 6. Separate Evaluation: cAdvisor & Distributed Tracing
- **cAdvisor (Deferred)**: Deferred per security/macOS Docker Desktop LinuxKit constraints (requires Docker socket `/var/run/docker.sock` / privileged cgroup mounts). Compose resource limits plus JVM/Python process metrics cover resource telemetry without elevating container privileges.
- **OpenTelemetry Distributed Tracing (Deferred)**: Deferred to Phase 6+ deployment qualification; `X-Correlation-Id` JSON logging handles cross-service request correlation.
