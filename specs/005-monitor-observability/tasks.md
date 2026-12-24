# Tasks: Monitor Modernization & Observability Foundation (`005-monitor-observability`)

## Phase A — Governance & ADR
- [x] **T001** Create & amend `specs/005-monitor-observability/{spec.md,plan.md,tasks.md}` and [ADR-0007](../../docs/adr/0007-prometheus-grafana-observability-architecture.md) for Grafana OSS Light Theme primary analytics

## Phase B — Observability Stack & 7 Light-Theme Dashboards
- [x] **T002** Create `docker-compose.observability.yml` (ARM64 pinned Prometheus `127.0.0.1:9090`, Grafana Light Theme `127.0.0.1:3001`, PostgreSQL Exporter internal, `grafana-public-init`, `GF_AUTH_ANONYMOUS_ENABLED=false`) and update `.env.example`
- [x] **T003** Create `observability/prometheus/prometheus.yml`, `observability/prometheus/rules/energyiq-alerts.yml`, and `observability/postgres/init-exporter-role.sql`
- [x] **T004** Provision `EnergyIQ Public` (3 public-safe dashboards) + `EnergyIQ Engineering` (4 private admin dashboards) + `bootstrap-public-dashboards.sh` + `observability/README.md` (incl. cAdvisor deferral evaluation)

## Phase C — Instrumentation, Embed Catalog & Contracts
- [x] **T005** Add `prometheus-client` to `services/ai-engine`, expose `/metrics`, update `uv.lock`, and add `pytest` coverage
- [x] **T006** Upgrade `EvTelemetryMetrics`, `CampusSimulationService`, `EvSimulationEngine`, and `AiEngineClient` for low-cardinality global-aggregate metrics + simulation tick duration & AI probe telemetry
- [x] **T007** Implement `ObservabilityDashboardsController` (`GET /api/v1/system/dashboards`, zero PromQL proxy) & `ObservabilityDashboardsControllerTest`
- [x] **T008** Additively update `contracts/openapi/core-api-v1.yaml` (`1.6.0`) and `scripts/validate_live_contracts.py`

## Phase D — Full-Width Monitor Integration (`apps/web`)
- [x] **T009** Add `ObservabilityDashboardsResponse` types & `apiClient.getPublicDashboards()`
- [x] **T010** Modularize `MonitorPage.tsx` (`Live Twin & EV`, 3 public-safe Grafana tabs via `GrafanaDashboardPanel.tsx`, and `RendererDiagnosticsTab.tsx`) + lift **"Follow in 3D Campus"** selection between `/monitor` and `/` in `App.tsx`/`CampusPage.tsx`
- [x] **T011** Add `MonitorPage.test.tsx` verifying 26 ports, vehicle search/filter, Follow-in-3D, public-safe Grafana offline/online iframe embed, and 3D Renderer diagnostics

## Phase E — Final Verification & Owner Stop Gate
- [x] **T012** Verify contracts, observability YAMLs/JSONs, Python (`ruff`, `pytest`), Java (`./mvnw test`), and Web (`lint`, `typecheck`, `vitest`, `build`) cleanly with zero errors/skips
- [x] **T013** Capture live Chromium screenshots of all 5 Monitor tabs + 3D Follow EV + non-regression checks, update `DESIGN.md`/`ROADMAP.md`/`PROGRESS.md`, and stop for owner review
- [x] **T014** Remediate PostgreSQL exporter role idempotency (`postgres-exporter-init`), eliminate DSN plaintext logging via passwordless `DATA_SOURCE_NAME` + `0600` `PGPASSFILE`, convert Grafana public accessTokens to 32-char lowercase hex, sanitize public `system-health.json` labels, and prepare host-side closeout runbook
