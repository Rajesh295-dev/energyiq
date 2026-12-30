# ADR-0003: Plain Typed WebSocket JSON Frames and Root `contracts/` Source of Truth

- **Status**: Accepted (Phase 1 contracts; WS runtime implemented in Phase 3A; first-frame AUTH added in Phase 8A)
- **Date**: 2026-12-22
- **Applies To**: Cross-service APIs, Phase 3 real-time streaming, Phases 4–5 schemas

## Context

EnergyIQ requires versioned contracts before cross-service implementation (Constitution Principle
II). Phase 3 will stream authoritative simulation snapshots from `services/core-api` to `apps/web`
with monotonic sequence numbers, simulation clock timestamps, provenance labels, and reconnect/
stale-data detection.

## Decision

1. **Single source of truth at `contracts/`** (repository root):
   - `contracts/openapi/core-api-v1.yaml` — Public REST API (`core-api`).
   - `contracts/openapi/ai-engine-v1.yaml` — Internal HTTP API (`ai-engine`).
   - `contracts/schemas/ws-telemetry-v1.schema.json` — Reserved Phase 3 WebSocket event envelope.
   - `contracts/schemas/ai-forecast-optimize-v1.schema.json` — Reserved Phases 4–5 payloads.
   - `contracts/schemas/mcp-tools-v1.schema.json` — Reserved Phase 5 bounded MCP tool schemas.
   Planning docs under `specs/001-energyiq-foundation/contracts/README.md` reference `contracts/`
   rather than duplicating schema files.
2. **Plain RFC 6455 WebSocket with versioned JSON envelopes** (using Spring `WebSocketHandler`)
   instead of STOMP over SockJS for Phase 3 real-time streaming. Every message carries
   `schemaVersion`, `eventType`, `runId`, `sequence`, `simulationTime`, `emittedAt`, `provenance`,
   and typed `payload`.

## Alternatives Considered

- **STOMP + SockJS over WebSocket**: Adds protocol framing, pub/sub topic semantics, and client
  library weight designed for multi-broker routing—unnecessary for single-node authoritative state
  broadcast in a portfolio platform without Kafka/RabbitMQ.
- **Server-Sent Events (SSE)**: Simpler unidirectional streaming, but WebSocket aligns explicitly
  with the approved stack and supports clean bidirectional simulation control acknowledgements
  if desired in Phase 3.
- **Duplicating OpenAPI/JSON schemas inside `specs/` and `contracts/`**: Rejected—creates drift.

## Consequences

- Zero broker overhead, straightforward JSON Schema validation in CI, clean TypeScript parsing,
  and deterministic Playwright WS mocking in Phases 3–6.
- Native `WebSocket` API works everywhere without SockJS shims.
- Reconnect logic (exponential backoff + snapshot resync via REST if `sequence` gap detected) is
  explicit and testable inside `apps/web`.
