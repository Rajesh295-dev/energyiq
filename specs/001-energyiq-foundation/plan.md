# Implementation Plan: EnergyIQ Phase 1 — Architecture & Runnable Foundation

**Branch**: `001-energyiq-foundation` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Summary

Establish EnergyIQ's runnable modular monorepo foundation for **Gautam University** (fictional
campus, `SIMULATED` provenance): single-source-of-truth contracts (`contracts/`), React/TypeScript/
Vite foundation UI shell (`apps/web/`), Java 21/Spring Boot core control plane with PostgreSQL +
Flyway seed catalog and graceful health proxy (`services/core-api/`), Python 3.12/FastAPI analytics
foundation (`services/ai-engine/`), isolated local Docker Compose stack (`energyiq`), automated
unit/slice/integration/contract tests, and GitHub Actions CI.

## Technical Context

**Language/Version**:
- Frontend: TypeScript `5.x`, React (`19.x` or `18.x` verified at scaffold), Vite (`6.x`), Node.js `v24.22.3` + `npm` `11.19.1` via `.tools/node/bin`
- Core Backend: Java `21.0.13.1` LTS (Temurin), Spring Boot `3.x` (latest stable 3.4/3.5 line verified at scaffold), Maven Wrapper (`./mvnw`)
- AI Engine: Python `3.12.16` via `uv` `0.14.0`, FastAPI, Pydantic v2, Uvicorn

**Primary Dependencies**:
- Frontend: Tailwind CSS, TanStack Query `5.x`, `lucide-react` (or lightweight inline SVG icons); ECharts & Playwright wired in Phase 2/6 (minimal Vitest + Testing Library in Phase 1; Playwright config stub or optional smoke test without downloading heavy Chromium locally unless approved)
- Core Backend: `spring-boot-starter-web`, `spring-boot-starter-data-jpa`, `spring-boot-starter-validation`, `spring-boot-starter-actuator`, `flyway-core`, `flyway-database-postgresql`, `postgresql`, `springdoc-openapi-starter-webmvc-ui`, structured JSON logging (Logback encoder / Boot 3.4+ native structured logging)
- AI Engine (Phase 1 runtime): `fastapi`, `uvicorn[standard]`, `pydantic`, `pydantic-settings`; dev: `pytest`, `httpx`, `ruff`, `jsonschema`; **Phase 4–5 optional extras in `pyproject.toml`** (NOT installed in Phase 1 to conserve disk): `numpy`, `pandas`, `scikit-learn`, `ortools`, `mcp`

**Storage**: PostgreSQL `16-alpine` (owned exclusively by `services/core-api` via Flyway; `ai-engine` has zero DB credentials)

**Testing**:
- **Contracts**: Python `jsonschema` + OpenAPI YAML validation script (`scripts/validate_contracts.py`) verifying syntax/schema validity across all 5 files (active Phase 1 + reserved Phases 3–5 drafts), plus automated response-contract tests verifying **active** Phase 1 contracts (`core-api-v1.yaml`, `ai-engine-v1.yaml`) match live responses without implementing draft features prematurely
- **Frontend**: ESLint, `tsc --noEmit`, Vitest + React Testing Library, `vite build`
- **Core Backend**: JUnit 5, Spring Boot slice/unit tests + `MockRestServiceServer` + H2 PostgreSQL-mode test profile in-sandbox (`./mvnw test`, **non-authoritative for PostgreSQL DDL/constraints**); **mandatory authoritative** PostgreSQL 16 + Flyway IT profile (`./mvnw verify -Ppostgres-it`) in owner terminal & GitHub Actions for Phase 1 acceptance
- **AI Engine**: `ruff check`, `pytest` (`httpx` / `TestClient`) + JSON schema assertions

**Target Platform**: Local macOS `arm64` (owner host-executed Docker Compose) + Linux `amd64` containers (GitHub Actions / future Railway + Vercel static hosting)

**Project Type**: Modular web monorepo (1 SPA + 2 backend services + 1 relational DB + shared contracts)

**Performance Goals**: Phase 1 aggregated `/api/v1/system/status` responds within `<= 3 s` even when `ai-engine` hangs (`1 s` connect / `2 s` read timeout); campus catalog endpoints respond `< 200 ms` locally against seeded PostgreSQL.

**Constraints**: Zero paid cloud APIs/services; zero AWS/Terraform/Hallmark/Kafka/Redis/K8s/vector DB; `127.0.0.1` loopback bindings avoiding host port `3000` (`open-webui`); slim multi-stage images respecting `44 GiB` free disk (`90%` used); non-root container users; zero secrets committed.

**Scale/Scope**: Single fictional campus (`13` assets across `9` categories, `13` links, `7` starter scenarios). Solo flagship portfolio project (7–12 day target window).

## Constitution Check

*Pre-design AND post-design evaluation against `.specify/memory/constitution.md` (`v2.0.1`):*

| Principle | Status | Evidence |
|---|---|---|
| I. Lightweight SDD | `PASS` | Single consolidated Phase 1 spec/plan/tasks via Spec Kit `1.5.1` (`agy`); routine tasks batched cleanly. |
| II. Modular Monorepo & Contract-First | `PASS` | Root `contracts/` holds OpenAPI (active v1) + WS/AI/MCP JSON schemas (reserved v1) before feature implementation. |
| III. Deterministic Simulation & Data Honesty | `PASS` | Explicit SI units, DB check constraints, `is_fictional=true`, `provenance=SIMULATED` on every table & payload, deterministic seeds on all 7 scenarios. |
| IV. Measurable Applied AI & Optimization | `PASS` | `ai-engine` cleanly separated; `requiresPaidLlm: false`; ML/OR-Tools/MCP explicitly staged to Phases 4–5 with no fake metrics. |
| V. Security, Accessibility & Testing by Design | `PASS` | Input validation, explicit CORS allowlist, `X-Correlation-Id` structured logs, secret-free `.env.example`, non-root containers, WCAG 2.1 AA shell, automated tests + CI scanning. |
| VI. Pragmatic Simplicity, Portability & Cost | `PASS` | No Kafka/Redis/K8s/AWS/Terraform/4th MCP service; free-tier/local-first; slim images; zero billable provisioning. |
| VII. Original, Simulation-Driven Visual Craft | `PASS` | Follows `DESIGN.md`; Hallmark excluded; zero unimplemented future controls shown; `prefers-reduced-motion` honored; non-color-only provenance/status badges. |

*Post-design re-check*: `PASS` — zero violations, zero Complexity Tracking exceptions needed.

## Project Structure

### Documentation (this feature)

```text
specs/001-energyiq-foundation/
├── spec.md                  # Phase 1 functional/NFR/SC specification
├── checklists/
│   └── requirements.md      # Spec quality validation checklist
├── research.md              # Trade-offs & architectural resolutions
├── data-model.md            # Canonical entities, Entity.field constraints & seed summary
├── plan.md                  # This file
├── contracts/
│   └── README.md            # Index referencing canonical root contracts/
├── quickstart.md            # In-sandbox & host-executed Docker validation guide
└── tasks.md                 # Dependency-ordered, batched implementation tasks
```

### Source Code (repository root — to be created only after owner approval)

```text
energyiq/
├── .github/workflows/ci.yml                 # Parallel CI: contracts, web, core-api, ai-engine, pg-it, docker-build, hygiene
├── .env.example                             # Safe local defaults (zero real secrets)
├── docker-compose.yml                       # Isolated `energyiq` project, 127.0.0.1 bindings
├── scripts/validate_contracts.py            # Zero-bloat OpenAPI YAML + JSON Schema validator
├── contracts/                               # Single source of truth for versioned contracts
│   ├── openapi/
│   │   ├── core-api-v1.yaml
│   │   └── ai-engine-v1.yaml
│   └── schemas/
│       ├── ws-telemetry-v1.schema.json
│       ├── ai-forecast-optimize-v1.schema.json
│       └── mcp-tools-v1.schema.json
├── apps/web/                                # React + TypeScript + Vite static SPA (Vercel target)
│   ├── Dockerfile                           # node:24-alpine -> nginx:1.27-alpine unprivileged
│   ├── nginx.conf                           # SPA fallback + security headers + /api optional dev proxy note
│   ├── package.json / package-lock.json
│   ├── vite.config.ts / tsconfig.json / eslint.config.js
│   ├── index.html
│   └── src/
│       ├── main.tsx
│       ├── app/App.tsx
│       ├── components/                      # ProvenanceBadge, StatusPill, ErrorPanel, LoadingState, EmptyState
│       ├── features/status/                 # SystemStatusPanel + query hook
│       ├── features/campus-foundation/      # CampusHeader, AssetCatalog, ScenarioList
│       ├── lib/api/                         # Typed fetch wrapper, correlation ID, base URL env config
│       ├── styles/index.css                 # Tailwind + DESIGN.md preliminary tokens + reduced-motion
│       └── types/api.ts                     # Types matching contracts/openapi/core-api-v1.yaml
├── services/core-api/                       # Java 21 + Spring Boot (Railway target)
│   ├── Dockerfile                           # temurin:21-jdk-alpine -> temurin:21-jre-alpine non-root
│   ├── mvnw / mvnw.cmd / .mvn/wrapper/
│   ├── pom.xml
│   └── src/
│       ├── main/java/com/energyiq/core/
│       │   ├── CoreApiApplication.java
│       │   ├── config/                      # CorsConfig, RestClientConfig, CorrelationIdFilter, OpenApiConfig
│       │   ├── common/                      # ErrorResponse, GlobalExceptionHandler, Provenance, UnitSystem
│       │   ├── campus/                      # Entity, Repository, Service, Controller, DTOs (campus, assets, links)
│       │   ├── scenario/                    # Entity, Repository, Service, Controller, DTOs
│       │   ├── health/                      # SystemStatusService, SystemStatusController
│       │   ├── ai/                          # AiEngineClient (timeout + degraded fallback)
│       │   └── simulation/                  # Package placeholder README (authoritative engine in Phases 2–3)
│       ├── main/resources/
│       │   ├── application.yml
│       │   ├── application-local.yml
│       │   └── db/migration/
│       │       ├── V1__init_campus_foundation.sql
│       │       └── V2__seed_gautam_university.sql
│       └── test/                            # Unit, WebMVC slice, RestClient degraded, H2 repo, Postgres IT
└── services/ai-engine/                      # Python 3.12 + FastAPI + uv (Railway private-net target)
    ├── Dockerfile                           # python:3.12-slim non-root, uv locked runtime deps
    ├── pyproject.toml / uv.lock
    ├── app/
    │   ├── main.py                          # FastAPI app, correlation ID middleware, structured logs
    │   ├── core/config.py                   # Pydantic Settings (env-only, fail-fast)
    │   ├── api/health.py                    # /health/live, /health/ready, /api/v1/capabilities
    │   ├── contracts/schemas.py             # Pydantic response models matching ai-engine-v1.yaml
    │   ├── forecasting/                     # Reserved package (__init__.py only; Phase 4)
    │   ├── optimization/                    # Reserved package (__init__.py only; Phase 5)
    │   └── mcp/                             # Reserved package (__init__.py only; Phase 5)
    └── tests/                               # pytest health, capabilities, correlation ID, schema checks
```

**Structure Decision**: Chosen per [ADR-0001](../../docs/adr/0001-monorepo-and-service-boundaries.md)—clean 3-unit modular monorepo with zero root npm workspace indirection, single-owner DB in `core-api`, and root `contracts/` as single source of truth.

## Architectural Details Across Key Concerns

### Future WebSocket Integration Strategy (Phase 3)
Per [ADR-0003](../../docs/adr/0003-websocket-protocol-and-contract-strategy.md), Phase 3 adds a
plain RFC 6455 JSON WebSocket endpoint (`/ws/v1/simulation`) inside `services/core-api` using
Spring `WebSocketHandler`, emitting monotonic `sequence` frames matching
`contracts/schemas/ws-telemetry-v1.schema.json` with `Origin` validation restricted to the same
explicit CORS origin list. No STOMP broker or Redis pub/sub required for single-node authoritative
broadcast.

### Service Communication & Fault Isolation
- Browser → `core-api` (`VITE_API_BASE_URL` baked at Vite **build time**):
  - Local dev (`npm run dev`): `http://127.0.0.1:8081` via `.env.local` (git-ignored) / `.env.example`.
  - Docker Compose: passed explicitly via `ARG VITE_API_BASE_URL` in `apps/web/Dockerfile` (`args:` in `docker-compose.yml`).
  - Future Vercel deployment: configured in Vercel project env vars (never hardcode `localhost` as the production fallback; fail clearly if unset in production mode).
  - Never expose secrets via `VITE_*` variables (all `VITE_*` values are embedded in public browser bundles).
  - Browser **never** calls `ai-engine` directly.
- `core-api` → `ai-engine` (`AI_ENGINE_BASE_URL`, default `http://127.0.0.1:8000` locally;
  `http://ai-engine:8000` in Compose; Railway private DNS in prod). Bounded `1 s` connect / `2 s`
  read timeouts; `X-Correlation-Id` propagated; failure yields `DEGRADED` status without affecting
  campus catalog reads.

### Local Development Workflow
- Compose project `energyiq` binds `127.0.0.1:5173` (web), `127.0.0.1:8081` (`core-api`),
  `127.0.0.1:8000` (`ai-engine`), and optional `127.0.0.1:5432` (`postgres` behind Compose
  `db-host` profile or env toggle—default internal-only on Compose bridge network so host port
  `5432` isn't even bound unless needed!). Host port `3000` (`open-webui`) is never touched.
- Non-Docker dev runs cleanly inside Antigravity sandbox (`.tools/node/bin`, Temurin `JAVA_HOME`,
  `uv` Python 3.12); Docker lifecycle runs via owner's regular Mac terminal.

### Configuration & Secrets Management
- `.env.example` provides safe non-secret local placeholder keys only (`POSTGRES_DB=energyiq`,
  `POSTGRES_USER=energyiq`, `POSTGRES_PASSWORD` set locally via `.env` with no committed real value,
  `CORS_ALLOWED_ORIGINS=http://127.0.0.1:5173,http://localhost:5173`).
- Spring Boot & FastAPI validate required env vars at startup (fail fast with secret-free message).
- Spring Actuator exposes only `health` (with liveness/readiness groups) and `info`; `env`,
  `beans`, `mappings` stay disabled.

### Testing Strategy
- Fast inner loop (in-sandbox, no Docker): contract validation (active + draft syntax/schema), web lint/typecheck/Vitest/build, `core-api` `./mvnw test` (H2 PG-mode strictly for fast isolated unit/slice checks—never substitutes for PostgreSQL acceptance), `ai-engine` `ruff` + `pytest`, and active-contract response assertions.
- **Mandatory authoritative DB integration loop** (owner terminal + GitHub Actions `postgres:16-alpine`): Flyway `V1`+`V2` migration, constraint violations, graph connectivity, and idempotent re-run via real PostgreSQL 16. Phase 1 is not fully accepted without executed PostgreSQL integration evidence.
- Manual/automated degraded-mode check: stop `ai-engine`, verify `DEGRADED` within `<= 3 s` and
  campus catalog still `200 OK`.

### CI Strategy (`.github/workflows/ci.yml`)
Parallel jobs triggered on PRs and `main` (least-privilege `permissions: contents: read`):
1. `contracts`: Python `jsonschema` + OpenAPI YAML validation.
2. `web`: Node `24`, `npm ci`, lint, typecheck, Vitest, production build.
3. `core-api`: Temurin `21`, `./mvnw test` + `./mvnw verify -Ppostgres-it` against `postgres:16-alpine` service container.
4. `ai-engine`: `uv` Python `3.12`, `ruff check`, `pytest`.
5. `security`: non-paid dependency vulnerability + secret scanning across all 3 ecosystems—`npm audit --audit-level=high` (`apps/web`), `pip-audit` (`services/ai-engine` locked export), and Maven dependency scanning (e.g., `osv-scanner` or OWASP Dependency-Check against `services/core-api/pom.xml`, with no paid SaaS keys)—plus secret regex check. Scanner jobs MUST fail or mark status unverified on scanner/network/advisory-service errors rather than reporting a clean result when a scan did not execute.
6. `docker-build`: build all 3 Dockerfiles (`push: false`) to catch packaging regressions early.

### Deployment Portability
- `apps/web`: standard static `dist/` output with `VITE_API_BASE_URL` → Vercel ready.
- `services/core-api` & `services/ai-engine`: stateless containers honoring `PORT`, `DATABASE_URL`
  / JDBC env vars, `CORS_ALLOWED_ORIGINS`, `AI_ENGINE_BASE_URL` → Railway ready (or any container
  host later). Zero Vercel/Railway SDK imports in application code.

## Complexity Tracking

*No constitution violations or exceptions required.*
