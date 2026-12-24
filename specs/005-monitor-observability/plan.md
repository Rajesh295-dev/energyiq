# Implementation Plan: Monitor Modernization & Observability Foundation (`005-monitor-observability`)

**Branch**: `005-monitor-observability` | **Date**: 2026-12-23 | **Spec**: [spec.md](./spec.md)

## Architecture Summary ([ADR-0007](../../docs/adr/0007-prometheus-grafana-observability-architecture.md))

1. **Observability Overlay (`docker-compose.observability.yml` + `observability/`)**
   - Pinned ARM64 images: `prom/prometheus:v3.2.1` (`127.0.0.1:9090`), `grafana/grafana-oss:11.6.0` (`127.0.0.1:3001`, `GF_USERS_DEFAULT_THEME=light`, `GF_AUTH_ANONYMOUS_ENABLED=false`, `GF_SECURITY_ALLOW_EMBEDDING=true`, `GF_PUBLIC_DASHBOARDS_ENABLED=true`), `quay.io/prometheuscommunity/postgres-exporter:v0.16.0` (internal network, passwordless `DATA_SOURCE_NAME` + UID-`65534` `0600` `PGPASSFILE`), idempotent `postgres-exporter-init` (`prepare-exporter.sh` + `init-exporter-role.sql`), and idempotent `grafana-public-init` (`bootstrap-public-dashboards.sh` using RFC 4122 UUIDs + 32-char lowercase hex `accessToken`s).
   - **7 Light-Theme Dashboards**: 3 under `observability/grafana/dashboards/public/` (`campus-energy.json`, `ev-operations.json`, `system-health.json`) + 4 under `observability/grafana/dashboards/internal/` (`spring-boot-jvm.json`, `python-ai-engine.json`, `postgresql-performance.json`, `websocket-simulation.json`).
2. **Backend & AI Engine Instrumentation + Safe Public Descriptor**
   - `services/ai-engine`: `prometheus-client` middleware + `GET /metrics` (`pytest` verified).
   - `services/core-api`: Multi-session global-aggregate simulation/EV/energy metrics in `EvTelemetryMetrics` & `CampusSimulationService`, `AiEngineClient` probe timer/errors, histogram buckets enabled in `application.yml`, and lightweight `ObservabilityDashboardsController` (`GET /api/v1/system/dashboards`) returning static public-safe embed descriptors + Grafana health status (NO PromQL proxy).
   - `contracts/openapi/core-api-v1.yaml` (`1.6.0`) & `scripts/validate_live_contracts.py`.
3. **Full-Width 5-Tab Monitor UI (`apps/web`)**
   - `MonitorPage.tsx` (`max-w-[1680px]`, `~95%` width) + `App.tsx` + `CampusPage.tsx`:
     - `Live Twin & EV`: Preserves `CampusEnergyActivityPanel` (`variant="full"`), `EvHubMatrixCard` (26 bays + FIFO queues), searchable/filterable fleet table, vehicle inspector + **"Follow in 3D Campus"** navigation, 8-building table, fixtures.
     - `Campus Energy`, `EV Operations`, `System Health`: `GrafanaDashboardPanel.tsx` rendering light-theme `/public-dashboards/<32-hex>?kiosk&theme=light` iframes or honest offline Compose guidance (zero duplicate React charts).
     - `3D Renderer`: `RendererDiagnosticsTab.tsx` preserving `monitor-renderer-diagnostics`.
