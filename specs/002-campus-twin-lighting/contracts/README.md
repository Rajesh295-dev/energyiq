# Phase 2A Interface Contracts Index

Canonical contracts continue to live strictly at repository root `contracts/` (see [ADR-0003](../../../docs/adr/0003-websocket-protocol-and-contract-strategy.md)).

## Additive Minor Extension Planned for `contracts/openapi/core-api-v1.yaml` (`1.0.0` → `1.1.0`)

All 6 existing Phase 1 REST paths remain **100% unchanged and backwards-compatible** (`10/10` live checks intact). During Phase 2A implementation (after hosted CI `T038` passes), add:

| Method & Path | Response / Body | Purpose |
|---|---|---|
| `GET /api/v1/lighting/zones` | `200 LightingZoneListResponse` | Optional `?assetId=` / `?scope=vertical-slice\|all` returning static `lighting_zone` configs + non-double-counted building summary (`SIMULATED`, explicit `W`/`kW`). |
| `GET /api/v1/simulation/lighting` | `200 VerticalSliceLightingResponse` | Current authoritative Phase 2A vertical-slice solar geometry, lighting states (4 slice zones), and `bld-engineering` non-double-counted `kW` balance. |
| `PUT /api/v1/simulation/lighting` | Req: `UpdateLightingControlRequest` → `200 VerticalSliceLightingResponse` | Validates `timeOfDayMinutes` (`0..1439`), optional `dayOfYear` (`1..366`), optional `campusLightingMode` (`AUTO\|ON\|OFF`), optional `zoneOverrides` (only valid slice zone IDs -> `AUTO\|ON\|OFF`). Persists & returns authoritative snapshot; `400` on invalid input. |
| `POST /api/v1/simulation/lighting/reset` | `200 VerticalSliceLightingResponse` | Resets vertical-slice clock (`10:00`, `dayOfYear: 110`), `campusLightingMode: AUTO`, and all manual overrides to deterministic defaults. |

*Note*: Zero WebSocket, forecasting, optimization, or MCP runtime endpoints are added in Phase 2A. Reserved drafts under `contracts/schemas/` remain unchanged.

*Note*: `contracts/openapi/core-api-v1.yaml` is NOT modified yet during this planning step—it will be updated as the first implementation task (`T002`) once hosted CI (`T038`) passes.
