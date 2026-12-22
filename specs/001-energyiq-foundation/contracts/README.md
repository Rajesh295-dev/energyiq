# Phase 1 Interface Contracts Index

To eliminate drift between planning docs and runtime validation, **canonical versioned contract
files live in a single location at repository root `contracts/`** (see [ADR-0003](../../../docs/adr/0003-websocket-protocol-and-contract-strategy.md)).
This file defines the exact surface created during Phase 1 implementation.

## Active vs. Reserved Draft Validation Policy

- **Active Phase 1 contracts** (`core-api-v1.yaml`, `ai-engine-v1.yaml`): validated for OpenAPI
  syntax/structure AND matched against actual Phase 1 runtime API responses.
- **Reserved future drafts** (`ws-telemetry-v1.schema.json`, `ai-forecast-optimize-v1.schema.json`,
  `mcp-tools-v1.schema.json`): validated for JSON Schema syntax/structure only. Do NOT implement
  Phase 3–5 runtime endpoints merely to satisfy reserved drafts.

## Canonical Files to Create in `contracts/`

| File Path | Status in Phase 1 | Purpose |
|---|---|---|
| `contracts/openapi/core-api-v1.yaml` | **Active (Implemented)** | Public REST API served by `services/core-api` (consumed by `apps/web`). |
| `contracts/openapi/ai-engine-v1.yaml` | **Active (Implemented)** | Internal HTTP API served by `services/ai-engine` (called only by `core-api`). |
| `contracts/schemas/ws-telemetry-v1.schema.json` | **Reserved Draft (Phase 3)** | Plain JSON WebSocket event envelope (tick, `runId`, `sequence`, provenance, asset/link flows). |
| `contracts/schemas/ai-forecast-optimize-v1.schema.json` | **Reserved Draft (Phases 4–5)** | Demand/solar forecast horizon, anomaly event, and OR-Tools schedule request/response schemas. |
| `contracts/schemas/mcp-tools-v1.schema.json` | **Reserved Draft (Phase 5)** | Bounded MCP tool input/output JSON schemas (read-only + proposal actions; untrusted-arg bounds). |

## Phase 1 REST Endpoints Summary

### `core-api-v1.yaml` (Public — `127.0.0.1:8081` locally)

| Method & Path | Response | Notes |
|---|---|---|
| `GET /api/v1/campus` | `200 CampusResponse` | Returns `gautam-university` metadata, `isFictional: true`, `provenance: SIMULATED`, `schemaVersion`, summary counts. |
| `GET /api/v1/assets` | `200 AssetListResponse` | Optional `?category=<ENUM>` filter (validated; `400` on unknown category). |
| `GET /api/v1/assets/{assetId}` | `200 AssetDetailResponse` | Full physical ratings, explicit units, virtual `(x, y)`, inbound/outbound `DistributionLink` list; `404` if missing. |
| `GET /api/v1/links` | `200 LinkListResponse` | All directed feeder links for the campus with `capacityKw` and `lineLossFactor`. |
| `GET /api/v1/scenarios` | `200 ScenarioListResponse` | All 7 seeded starter scenario definitions (marked `SIMULATED` definitions, not live runs). |
| `GET /api/v1/system/status` | `200 SystemStatusResponse` | Aggregated status for `core-api`, `database`, and `ai-engine` (returns `overallStatus: UP | DEGRADED | DOWN` within timeout; never hangs). |
| `GET /actuator/health/liveness` | `200` / `503` | Spring Boot Actuator liveness probe (public safe details only). |
| `GET /actuator/health/readiness` | `200` / `503` | Spring Boot Actuator readiness probe (includes DB check). |

### `ai-engine-v1.yaml` (Internal — `127.0.0.1:8000` locally; private net on Railway)

| Method & Path | Response | Notes |
|---|---|---|
| `GET /health/live` | `200` | Lightweight liveness check (no external calls). |
| `GET /health/ready` | `200` | Readiness check returning service name, version, loaded phase capabilities (`phase1-foundation`). |
| `GET /api/v1/capabilities` | `200 CapabilitiesResponse` | Declares active vs. planned capabilities (`forecasting: planned-phase4`, `optimization: planned-phase5`, `mcp: planned-phase5`, `requiresPaidLlm: false`). |

### Shared Error Envelope (`ErrorResponse`)

```json
{
  "code": "ASSET_NOT_FOUND",
  "message": "Energy asset 'unknown-id' was not found.",
  "timestamp": "2026-12-22T00:00:00Z",
  "correlationId": "c1f8a2...",
  "fieldErrors": []
}
```

### Shared Headers

- `X-Correlation-Id`: accepted if valid (`^[A-Za-z0-9._-]{8,64}$`), otherwise generated server-side
  by `core-api`, forwarded to `ai-engine`, logged in structured JSON logs, and echoed in responses.
