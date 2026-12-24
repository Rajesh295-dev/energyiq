# Feature Specification: Monitor Modernization & Observability Foundation

**Feature Branch**: `005-monitor-observability`  
**Created**: 2026-12-23  
**Amended**: 2026-12-23 *(Grafana OSS Primary Analytics & Light-Theme Integration Amendment)*  
**Status**: Active Implementation  
**Supersedes / Extends**: Monitor section of `specs/003-ev-movement-charging/spec.md` & brings forward Phase 6 observability foundation (`ADR-0007`)

## Overview

Modernize `/monitor` around **Grafana OSS (Light Theme) backed by Prometheus** as the primary monitoring, historical analytics, and alerting interface, while preserving interactive React controls where Grafana is not a replacement (interactive EV vehicle selection, 3D Follow EV camera focus, all 26 charging ports & FIFO queues, test fixtures, and browser-local WebGL 3D renderer diagnostics). Avoid duplicate React implementations of Grafana charts, historical analytics, or alerting.

All M2 3D campus architecture, homepage layout & sidebar, EV physics & routes, database migrations (`V1`–`V5`), and `Campus`/`Assets`/`Operations` pages remain untouched.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Grafana OSS Primary Monitoring & Provisioned Light-Theme Dashboards (Priority: P1)

Engineers launch `docker compose -f docker-compose.yml -f docker-compose.observability.yml up -d` to scrape `core-api`, `ai-engine`, PostgreSQL (`postgres-exporter` with non-superuser `pg_monitor` role), and Prometheus itself into Prometheus OSS (`127.0.0.1:9090`), viewing **7 purpose-built Light-Theme dashboards** in Grafana OSS (`127.0.0.1:3001`, preserving `open-webui:3000`):
- **Public-Safe Folder (`EnergyIQ Public`)**: `Campus Energy`, `EV Operations`, `System Health` — published read-only via deterministic `/public-dashboards/<32-hex>` tokens (`grafana-public-init`) with zero anonymous login, stripped internal `instance`/port labels, and zero arbitrary PromQL queries.
- **Private Engineering Folder (`EnergyIQ Engineering`)**: `Spring Boot & JVM Performance`, `Python AI Engine`, `PostgreSQL Performance`, `WebSocket & Simulation Performance` — strictly private behind authenticated Grafana login.

**Independent Test**: Validate `docker-compose.observability.yml`, `prometheus.yml`, `energyiq-alerts.yml`, `bootstrap-public-dashboards.sh`, `ai-engine` `/metrics` (`pytest`), and `core-api` global-aggregate metrics (`./mvnw test`).

### User Story 2 - Public-Safe Monitor Navigation & Interactive React Domain Controls (Priority: P1)

Visitors open full-width (`max-w-[1680px]`, `~95%` desktop) `/monitor` featuring clean Monitor tabs:
1. **`Live Twin & EV`** (default): Preserves existing session energy balance, full-scale live campus chart, all `26` charging port tiles (`Hub A` `16` + `Hub B` `10`), FIFO queues, searchable & filterable active vehicles (`search`, `status`, `hub`), interactive EV selection with **"Follow in 3D Campus"** camera navigation, recent EV events, 8-building table, and deterministic test fixtures.
2. **`Campus Energy` (Grafana)**: Embeds `/public-dashboards/e1900001000040008000000000000001?kiosk&theme=light` when Grafana is reachable (via `GET /api/v1/system/dashboards`), or displays a clear Compose overlay notice with zero fake charts when offline.
3. **`EV Operations` (Grafana)**: Embeds `/public-dashboards/e1900002000040008000000000000002?kiosk&theme=light`.
4. **`System Health` (Grafana)**: Embeds `/public-dashboards/e1900003000040008000000000000003?kiosk&theme=light`.
5. **`3D Renderer`**: Preserves browser-local WebGL `monitor-renderer-diagnostics`.

**Independent Test**: Navigate all 5 Monitor tabs in browser & Vitest; verify EV filtering and `Follow in 3D Campus` navigation; verify public-safe iframe URLs when Grafana is reachable and clean offline boundaries when stopped; verify `0` duplicate React Grafana charts/alerting.

## Functional Requirements

- **FR-001 (7 Light-Theme Grafana Dashboards + Alerting)**: Provision dashboards for `Campus Energy`, `EV Operations`, `System Health`, `Spring Boot & JVM`, `Python AI Engine`, `PostgreSQL`, and `WebSocket & Simulation` in Light Theme (`GF_USERS_DEFAULT_THEME=light`), with Prometheus alert rules.
- **FR-002 (Curated Public Embed vs Private Admin Split)**: Keep `GF_AUTH_ANONYMOUS_ENABLED=false` and `Explore`/datasources private; publish ONLY `Campus Energy`, `EV Operations`, and `System Health` via deterministic 32-char lowercase hex `/public-dashboards/<32-hex>` endpoints (`GF_SECURITY_ALLOW_EMBEDDING=true`, `GF_PUBLIC_DASHBOARDS_ENABLED=true`) with sanitized series labels.
- **FR-003 (Zero Duplicate React Analytics)**: Do not build duplicate React Grafana time-series, system telemetry charts, alerting UI, or custom PromQL proxy APIs in `core-api` / `apps/web`. Keep existing functional `Live Twin & EV` features and `3D Renderer` browser-local diagnostics intact.
- **FR-004 (Low-Cardinality Global Aggregate Backend & AI Metrics)**: Aggregate simulation/EV/energy metrics cleanly across active `CampusSimulationService` sessions (`scope="global_aggregate"`, zero `sessionId`/`vehicleId`/`portId` tags); instrument `ai-engine` with `prometheus-client` at `/metrics`. Zero fabricated Phase 4–5 ML metrics.
- **FR-005 (Security & Deferrals)**: Loopback `127.0.0.1` ports preserving `open-webui:3000`, non-superuser `pg_monitor` role (`postgres-exporter-init` idempotent across fresh & existing volumes, zero `V1`–`V5` edits), passwordless `DATA_SOURCE_NAME` paired with `0600` `PGPASSFILE` (zero plaintext DSN logging), env-var credentials, zero Docker socket mounts / privileged containers, cAdvisor & OpenTelemetry tracing explicitly deferred (`ADR-0007`).

## Success Criteria

1. Contracts (`scripts/validate_contracts.py` — OpenAPI `1.6.0`), YAML configs, and all 7 Grafana JSON dashboards validate cleanly.
2. Java (`./mvnw test`), Python (`ruff`, `pytest`), and Frontend (`lint`, `typecheck`, `vitest`, `build`) suites pass with zero failures or skipped tests.
3. Live Chromium verification captures screenshots of all 5 Monitor tabs, responsive views, single shared WebSocket stream, `Follow in 3D Campus` navigation, and preserved `Campus`/`Assets`/`Operations` pages with zero console errors.
