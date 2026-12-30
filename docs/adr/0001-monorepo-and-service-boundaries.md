# ADR-0001: Modular Monorepo, Service Boundaries, and Single-Owner Database

- **Status**: Accepted (Phase 1; verified through Phase 8C)
- **Date**: 2026-12-22
- **Applies To**: Phase 1+ architecture and repository layout

## Context

EnergyIQ combines a React/TypeScript map-first UI, a Java 21/Spring Boot authoritative simulation
and control plane, a Python 3.12/FastAPI forecasting/optimization/MCP service, and PostgreSQL. It
is a single-developer flagship portfolio project targeting a 7–12 day build, with free-tier hosting
preferred and limited local disk headroom (`44 GiB` available / `90%` used before `.tools/`).

## Decision

1. Use a **single modular monorepo** with three deployable units:
   - `apps/web/` — React + TypeScript + Vite static frontend (no root npm workspace complexity
     since only one JS application exists).
   - `services/core-api/` — Java 21 LTS + Spring Boot (Maven Wrapper `./mvnw`).
   - `services/ai-engine/` — Python 3.12 + FastAPI (`uv`).
2. Keep shared versioned contracts at repository root `contracts/` as the single source of truth.
3. **Single-owner database**: Only `services/core-api` connects to PostgreSQL and owns Flyway
   migrations. `services/ai-engine` receives normalized inputs via internal HTTP/JSON and does not
   hold database credentials or execute DDL.
4. Keep the future MCP tool boundary inside `services/ai-engine/app/mcp/` (Phase 5) rather than
   creating a fourth deployable microservice.
5. Browser clients talk ONLY to `services/core-api` (never directly to `services/ai-engine`),
   allowing `ai-engine` to remain on private networking in Railway deployment.

## Alternatives Considered

- **Multi-repo**: Rejected—adds cross-repo contract drift and slows solo iteration.
- **Fourth standalone `mcp-server` container**: Rejected (Principle VI, YAGNI)—adds memory, cost,
  CI, and deployment overhead when `ai-engine` already hosts Python models and OR-Tools.
- **Shared PostgreSQL access from both Java and Python**: Rejected—couples schemas, doubles
  migration/credential surface, and breaks clean service ownership.
- **npm workspaces at repo root**: Rejected—unnecessary indirection for a single frontend app.

## Consequences

- Clean Railway private-network boundary: only `core-api` needs public ingress.
- Slightly larger internal HTTP payload when passing series to `ai-engine` (negligible at campus
  scale: 13 assets, 96 fifteen-minute steps/day).
- Clearer local testing, simpler CI matrix, and smaller container footprint.
