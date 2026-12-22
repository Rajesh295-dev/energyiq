---
description: "Dependency-ordered Phase 1 implementation tasks for EnergyIQ Foundation"
---

# Tasks: EnergyIQ Phase 1 — Architecture & Runnable Foundation

**Input**: Design documents from `/specs/001-energyiq-foundation/`
**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/README.md](./contracts/README.md), [quickstart.md](./quickstart.md)

**Tests**: Included where required by `.specify/memory/constitution.md` (`v2.0.1`, Principle V) and `spec.md` (`FR-014`, `SC-001`–`SC-007`).

**Organization**: Organized by Spec Kit phases and User Stories (`US1`–`US4`), mapped cleanly to 6 practical implementation batches so work proceeds smoothly without unnecessary micro-approvals.

## Format: `[ID] [P?] [Story?] Description`

- **[P]**: Parallelizable (different files, no dependencies on incomplete tasks).
- **[Story]**: Maps task to user story (`[US1]`, `[US2]`, `[US3]`, `[US4]`) in `spec.md`.
- Field citations reference canonical definitions in `data-model.md` (`Entity.field`).

## Practical Implementation Batches Overview

| Batch | Maps To | Deliverable | Primary Validation |
|---|---|---|---|
| **Batch 1 — Contracts & Repo Skeleton** | Phase 1 (Setup) + US4 | Monorepo dirs, `.env.example`, root `contracts/` (active + reserved), `scripts/validate_contracts.py` | `validate_contracts.py` passes (`SC-004`) |
| **Batch 2 — Service Scaffolds & Shared Plumbing** | Phase 2 (Foundational) | Spring Boot (`./mvnw`), FastAPI (`uv`), React/Vite (`.tools/node`), correlation ID, error envelope, CORS, Flyway `V1`+`V2` | Builds succeed; lint/typecheck clean |
| **Batch 3 — Campus Model & Catalog API + UI** | US1 (P1 — MVP) | Campus/Asset/Link/Scenario entities, services, REST endpoints, tests, read-only catalog UI shell | `./mvnw test`, Vitest, `SC-001`/`SC-002` |
| **Batch 4 — Health, Diagnostics & Degraded Mode** | US2 (P1) | `ai-engine` health/capabilities, `core-api` timeout-bounded proxy & `/api/v1/system/status`, UI status panel & error/degraded states | `pytest`, `MockRestServiceServer`, `SC-003` |
| **Batch 5 — Docker Compose & CI Foundation** | US3 (P2) | Slim Dockerfiles, isolated `energyiq` `docker-compose.yml`, PG IT profile, `.github/workflows/ci.yml` | CI config check + owner host Compose checks (`SC-006`/`SC-007`) |
| **Batch 6 — Polish & Verification Handoff** | Final Phase | Docs update (`PROGRESS.md`, `README.md`), accessibility/reduced-motion audit, `quickstart.md` verification pass | Full checklist + truthful evidence log (`SC-005`) |

---

## Phase 1: Setup & Shared Contracts (Batch 1 — Includes US4 Contracts)

**Goal**: Create monorepo directory scaffolding, safe configuration template, and single-source-of-truth versioned contracts (`US4`).

**Independent Test (`US4`)**: `scripts/validate_contracts.py` validates syntax, required provenance/unit fields, and schema references across all 5 files under `contracts/`.

- [ ] T001 Create monorepo directory skeleton (`apps/web/`, `services/core-api/`, `services/ai-engine/`, `contracts/openapi/`, `contracts/schemas/`, `scripts/`, `.github/workflows/`) per `plan.md`
- [ ] T002 [P] Create safe `.env.example` at repo root with non-secret local placeholders (`POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `CORS_ALLOWED_ORIGINS`, `AI_ENGINE_BASE_URL`, `VITE_API_BASE_URL`, optional `EXPOSE_DB_PORT`) and verify `.env` remains git-ignored
- [ ] T003 [P] [US4] Author canonical public REST OpenAPI contract in `contracts/openapi/core-api-v1.yaml` covering `/api/v1/campus`, `/api/v1/assets`, `/api/v1/assets/{assetId}`, `/api/v1/links`, `/api/v1/scenarios`, `/api/v1/system/status`, `ErrorResponse`, `X-Correlation-Id`, explicit SI units, and `provenance` enum
- [ ] T004 [P] [US4] Author canonical internal analytics OpenAPI contract in `contracts/openapi/ai-engine-v1.yaml` covering `/health/live`, `/health/ready`, `/api/v1/capabilities` (`requiresPaidLlm: false`), and `X-Correlation-Id`
- [ ] T005 [P] [US4] Author reserved Phase 3 WebSocket JSON event envelope schema in `contracts/schemas/ws-telemetry-v1.schema.json` (with `schemaVersion`, `eventType`, `runId`, `sequence`, `simulationTime`, `emittedAt`, `provenance`, asset/link flow payload bounds)
- [ ] T006 [P] [US4] Author reserved Phases 4–5 forecast/anomaly/optimization JSON schema in `contracts/schemas/ai-forecast-optimize-v1.schema.json` (explicit horizons, SI units, baseline metrics, constraint-violation count, `provenance`)
- [ ] T007 [P] [US4] Author reserved Phase 5 bounded MCP tool JSON schema in `contracts/schemas/mcp-tools-v1.schema.json` (read-only + proposal-only tools, strict arg bounds, no silent mutation/hardware control)
- [ ] T008 [US4] Create `scripts/validate_contracts.py` validating YAML syntax, OpenAPI required top-level fields (`openapi`, `info`, `paths`), JSON Schema validity across all 5 files, and mandatory `provenance` / unit fields—explicitly tagging `core-api-v1.yaml` and `ai-engine-v1.yaml` as **active Phase 1** contracts and the 3 JSON schemas as **reserved future drafts** (no Phase 3–5 runtime endpoints implemented) (depends on T003–T007)

**Validation (Batch 1)**:
```bash
uv run --no-project --python 3.12 --with jsonschema --with pyyaml python scripts/validate_contracts.py
```

---

## Phase 2: Foundational Service Scaffolds & Database Schema (Batch 2)

**Purpose**: Blocking cross-service prerequisites—build toolchains, middleware, config validation, Flyway migrations, and idempotent Gautam University seed data.

**⚠️ CRITICAL**: Complete before User Story implementation phases (`US1`–`US3`).

- [ ] T009 Scaffold Java 21 Spring Boot Maven project with committed Maven Wrapper (`services/core-api/mvnw`, `mvnw.cmd`, `.mvn/wrapper/`, `pom.xml`, `CoreApiApplication.java`) pinning Java 21, Spring Boot 3.x (latest stable 3.4/3.5), JPA, Validation, Actuator, Flyway + PostgreSQL driver, `springdoc-openapi`, H2 (`test` scope only), and `postgres-it` Maven profile
- [ ] T010 [P] Scaffold Python 3.12 FastAPI project managed by `uv` (`services/ai-engine/pyproject.toml`, `uv.lock`, `app/main.py`, `app/core/config.py`, reserved `app/forecasting/__init__.py`, `app/optimization/__init__.py`, `app/mcp/__init__.py`) with Phase 1 runtime deps only and Phase 4–5 optional extras (`numpy`, `pandas`, `scikit-learn`, `ortools`, `mcp`) declared separately (uninstalled in Phase 1)
- [ ] T011 [P] Scaffold React + TypeScript + Vite frontend using `.tools/node/bin` (`apps/web/package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `eslint.config.js`, `index.html`, `src/main.tsx`, `src/styles/index.css`) with Tailwind CSS, TanStack Query, Vitest + React Testing Library, `engines.node` pinned to `>=24 <25`, and preliminary `DESIGN.md` tokens + `prefers-reduced-motion` rules
- [ ] T012 [P] Implement `services/core-api` configuration & error plumbing in `src/main/java/com/energyiq/core/config/` (`CorsConfig.java` explicit origin allowlist, `CorrelationIdFilter.java` validating/generating `X-Correlation-Id`, `RestClientConfig.java` with `1000 ms` connect / `2000 ms` read timeouts, `OpenApiConfig.java`), `common/` (`Provenance.java`, `UnitSystem.java`, `ErrorResponse.java`, `GlobalExceptionHandler.java`), and `application.yml` / `application-local.yml` (Actuator restricted to `health` liveness/readiness + `info`; structured JSON logs)
- [ ] T013 [P] Implement `services/ai-engine` correlation ID middleware, structured JSON secret-free logging, fail-fast `pydantic-settings` config, and standardized error handler in `services/ai-engine/app/main.py` and `services/ai-engine/app/core/config.py`
- [ ] T014 Create Flyway schema migration `services/core-api/src/main/resources/db/migration/V1__init_campus_foundation.sql` defining all constrained columns and indexes cited from `data-model.md`: `Campus.id`, `Campus.name`, `Campus.isFictional`, `Campus.provenance`, `Campus.timezone`, `Campus.currencyCode`, `Campus.canvasWidth`, `Campus.canvasHeight`, `Campus.schemaVersion`, `Campus.createdAt`; `EnergyAsset.id`, `EnergyAsset.campusId`, `EnergyAsset.name`, `EnergyAsset.category`, `EnergyAsset.description`, `EnergyAsset.schematicX`, `EnergyAsset.schematicY`, `EnergyAsset.ratedLoadKw`, `EnergyAsset.ratedGenerationKw`, `EnergyAsset.energyCapacityKwh`, `EnergyAsset.maxChargeKw`, `EnergyAsset.maxDischargeKw`, `EnergyAsset.socMinPct`, `EnergyAsset.socMaxPct`, `EnergyAsset.initialSocPct`, `EnergyAsset.roundTripEfficiency`, `EnergyAsset.chargerCount`, `EnergyAsset.flexibleLoadRatio`, `EnergyAsset.maxImportKw`, `EnergyAsset.maxExportKw`, `EnergyAsset.provenance`, `EnergyAsset.unitSystem`; `DistributionLink.id`, `DistributionLink.campusId`, `DistributionLink.sourceAssetId`, `DistributionLink.targetAssetId`, `DistributionLink.tier`, `DistributionLink.capacityKw`, `DistributionLink.lineLossFactor`, `DistributionLink.provenance`; `ScenarioDefinition.id`, `ScenarioDefinition.campusId`, `ScenarioDefinition.name`, `ScenarioDefinition.description`, `ScenarioDefinition.randomSeed`, `ScenarioDefinition.timestepMinutes`, `ScenarioDefinition.horizonHours`, `ScenarioDefinition.loadMultiplier`, `ScenarioDefinition.solarMultiplier`, `ScenarioDefinition.evMultiplier`, `ScenarioDefinition.tariffMultiplier`, `ScenarioDefinition.optimizationEnabled`, `ScenarioDefinition.provenance` (depends on T009)
- [ ] T015 Create idempotent Flyway seed migration `services/core-api/src/main/resources/db/migration/V2__seed_gautam_university.sql` using `ON CONFLICT DO NOTHING` to seed 1 fictional campus (`gautam-university`), 13 assets across all 9 categories, 13 connected feeder links, and 7 starter scenarios (`normal-weekday` through `optimized-battery`) matching `data-model.md` (depends on T014)
- [ ] T016 Create placeholder package note `services/core-api/src/main/java/com/energyiq/core/simulation/README.md` documenting authoritative simulation engine deferral to Phases 2–3 (depends on T009)

**Checkpoint**: All 3 projects scaffold, lint, build cleanly; contracts validate; migrations authored.

---

## Phase 3: User Story 1 — Canonical Campus Model & Provenance (Batch 3 — P1 MVP)

**Goal**: Serve the seeded fictional Gautam University campus, 13 assets, 13 feeder links, and 7 starter scenarios with explicit SI units and `SIMULATED` provenance through REST APIs and a clean read-only UI catalog.

**Independent Test (`US1`)**: Query `/api/v1/campus`, `/api/v1/assets`, `/api/v1/assets/{id}`, `/api/v1/links`, and `/api/v1/scenarios`; verify counts, categories, graph connectivity, units, `SIMULATED` provenance, `400`/`404` error envelope, and landing view UI.

### Tests First (Write & Confirm Failure Before Implementation)
- [ ] T017 [P] [US1] Add campus topology/seed domain tests (9 categories present, undirected BFS connectivity from `grid-main-substation`, BESS SoC bounds, idempotent counts) in `services/core-api/src/test/java/com/energyiq/core/campus/CampusSeedTest.java` (H2 PG-mode test profile)
- [ ] T018 [P] [US1] Add WebMVC slice tests for `/api/v1/campus`, `/api/v1/assets` filter (`400` on invalid category), `/api/v1/assets/{id}` (`404` envelope + `X-Correlation-Id`), `/api/v1/links`, and `/api/v1/scenarios` in `services/core-api/src/test/java/com/energyiq/core/campus/CampusControllerTest.java`

### Backend Implementation
- [ ] T019 [P] [US1] Create JPA entities & Spring Data repositories in `services/core-api/src/main/java/com/energyiq/core/campus/` (`CampusEntity.java`, `EnergyAssetEntity.java`, `DistributionLinkEntity.java`, repositories) mapping constrained fields cited in `data-model.md`: `Campus.id`, `Campus.name`, `Campus.isFictional`, `Campus.provenance`, `Campus.timezone`, `Campus.currencyCode`, `Campus.canvasWidth`, `Campus.canvasHeight`, `Campus.schemaVersion`, `Campus.createdAt`, `EnergyAsset.id`, `EnergyAsset.campusId`, `EnergyAsset.name`, `EnergyAsset.category`, `EnergyAsset.description`, `EnergyAsset.schematicX`, `EnergyAsset.schematicY`, `EnergyAsset.ratedLoadKw`, `EnergyAsset.ratedGenerationKw`, `EnergyAsset.energyCapacityKwh`, `EnergyAsset.maxChargeKw`, `EnergyAsset.maxDischargeKw`, `EnergyAsset.socMinPct`, `EnergyAsset.socMaxPct`, `EnergyAsset.initialSocPct`, `EnergyAsset.roundTripEfficiency`, `EnergyAsset.chargerCount`, `EnergyAsset.flexibleLoadRatio`, `EnergyAsset.maxImportKw`, `EnergyAsset.maxExportKw`, `EnergyAsset.provenance`, `EnergyAsset.unitSystem`, `DistributionLink.id`, `DistributionLink.campusId`, `DistributionLink.sourceAssetId`, `DistributionLink.targetAssetId`, `DistributionLink.tier`, `DistributionLink.capacityKw`, `DistributionLink.lineLossFactor`, `DistributionLink.provenance`
- [ ] T020 [P] [US1] Create JPA entity & repository in `services/core-api/src/main/java/com/energyiq/core/scenario/` (`ScenarioDefinitionEntity.java`, `ScenarioDefinitionRepository.java`) mapping constrained fields cited in `data-model.md`: `ScenarioDefinition.id`, `ScenarioDefinition.campusId`, `ScenarioDefinition.name`, `ScenarioDefinition.description`, `ScenarioDefinition.randomSeed`, `ScenarioDefinition.timestepMinutes`, `ScenarioDefinition.horizonHours`, `ScenarioDefinition.loadMultiplier`, `ScenarioDefinition.solarMultiplier`, `ScenarioDefinition.evMultiplier`, `ScenarioDefinition.tariffMultiplier`, `ScenarioDefinition.optimizationEnabled`, `ScenarioDefinition.provenance`
- [ ] T021 [US1] Implement `CampusQueryService.java`, DTOs, and `CampusController.java` under `services/core-api/src/main/java/com/energyiq/core/campus/` implementing `contracts/openapi/core-api-v1.yaml` (depends on T019)
- [ ] T022 [US1] Implement `ScenarioQueryService.java`, DTOs, and `ScenarioController.java` under `services/core-api/src/main/java/com/energyiq/core/scenario/` implementing `GET /api/v1/scenarios` (depends on T020)

### Frontend Implementation (Read-Only Foundation Shell — Zero Future Controls)
- [ ] T023 [P] [US1] Define TypeScript API types matching `contracts/openapi/core-api-v1.yaml` and typed fetch client (propagating/reading `X-Correlation-Id`, structured error handling, explicit `VITE_API_BASE_URL` env config with no hardcoded production `localhost` fallback and no secrets in `VITE_*`) in `apps/web/src/types/api.ts` and `apps/web/src/lib/api/client.ts`
- [ ] T024 [P] [US1] Build accessible shared UI primitives (`ProvenanceBadge.tsx`, `StatusPill.tsx`, `LoadingState.tsx`, `EmptyState.tsx`, `ErrorPanel.tsx`) in `apps/web/src/components/` honoring `DESIGN.md` non-color-only encoding and `prefers-reduced-motion`
- [ ] T025 [US1] Build `CampusHeader.tsx`, `AssetCatalog.tsx` (category filter + asset detail expansion), and `ScenarioList.tsx` in `apps/web/src/features/campus-foundation/` and wire into `apps/web/src/app/App.tsx` (depends on T023, T024; zero unimplemented future-phase buttons)
- [ ] T026 [US1] Add frontend unit tests verifying `SIMULATED` provenance banner, category filtering, asset detail units, empty/error states, and absence of inert future controls in `apps/web/src/features/campus-foundation/__tests__/CampusCatalog.test.tsx` (depends on T025)

**Checkpoint (`US1` MVP)**: Campus model, REST APIs, and read-only catalog UI work end-to-end independently.

---

## Phase 4: User Story 2 — Service Health & Graceful Degradation (Batch 4 — P1)

**Goal**: Provide live liveness/readiness checks and aggregated `/api/v1/system/status` with bounded timeouts and clean `DEGRADED` reporting when `ai-engine` is stopped or slow.

**Independent Test (`US2`)**: Test `ai-engine` endpoints via `pytest`; test `core-api` proxy against healthy, `500`, malformed, and hanging responses (`MockRestServiceServer`); test UI `UP` / `DEGRADED` / `DOWN` / unreachable error + retry states.

### Tests First
- [ ] T027 [P] [US2] Add `pytest` suite covering `/health/live`, `/health/ready`, `/api/v1/capabilities` (`requiresPaidLlm: false`), `X-Correlation-Id` echo, and `ai-engine-v1.yaml` schema parity in `services/ai-engine/tests/test_health.py`
- [ ] T028 [P] [US2] Add `AiEngineClient` + `SystemStatusController` tests (`UP`, `DEGRADED` on timeout/connection refused/malformed payload, catalog endpoints unaffected) in `services/core-api/src/test/java/com/energyiq/core/health/SystemStatusTest.java`

### Implementation
- [ ] T029 [P] [US2] Implement FastAPI health & capabilities router (`app/contracts/schemas.py`, `app/api/health.py`, wired in `app/main.py`) matching `contracts/openapi/ai-engine-v1.yaml`
- [ ] T030 [US2] Implement `AiEngineClient.java` (`services/core-api/src/main/java/com/energyiq/core/ai/`) with timeout-bounded `RestClient`, `X-Correlation-Id` forwarding, and safe secret-free error mapping (depends on T012)
- [ ] T031 [US2] Implement `SystemStatusService.java` and `SystemStatusController.java` (`services/core-api/src/main/java/com/energyiq/core/health/`) returning transient `ServiceHealthSnapshot` fields cited in `data-model.md`: `ServiceHealthSnapshot.service`, `ServiceHealthSnapshot.status`, `ServiceHealthSnapshot.latencyMs`, `ServiceHealthSnapshot.checkedAt`, `ServiceHealthSnapshot.message` (depends on T030)
- [ ] T032 [US2] Build `SystemStatusPanel.tsx` + TanStack Query hook (`useSystemStatus.ts`) in `apps/web/src/features/status/` with explicit Refresh button, `UP`/`DEGRADED`/`DOWN` non-color badges, latency/timestamp display, error+retry state when `core-api` unreachable, and Vitest test in `apps/web/src/features/status/__tests__/SystemStatusPanel.test.tsx` (depends on T023, T024)

**Checkpoint (`US2`)**: Both `US1` and `US2` work independently, including degraded-mode resilience.

---

## Phase 5: User Story 3 — Local Orchestration, PostgreSQL IT & CI Foundation (Batch 5 — P2)

**Goal**: Deliver slim multi-stage containers, isolated `energyiq` Docker Compose stack (preserving `open-webui:3000`), authoritative PostgreSQL + Flyway IT suite, and parallel GitHub Actions CI.

**Independent Test (`US3`)**: CI YAML parses cleanly; owner runs `docker compose -p energyiq up --build -d` and confirms healthy stack, idempotent restart, degraded mode, and `open-webui:3000` untouched; GitHub Actions runs full matrix including PostgreSQL 16 service container.

- [ ] T033 [P] [US3] Create slim multi-stage non-root `services/core-api/Dockerfile` (`eclipse-temurin:21-jdk-alpine` → `eclipse-temurin:21-jre-alpine`) and `.dockerignore`
- [ ] T034 [P] [US3] Create slim non-root `services/ai-engine/Dockerfile` (`python:3.12-slim` with `uv` locked runtime deps only) and `.dockerignore`
- [ ] T035 [P] [US3] Create slim multi-stage unprivileged `apps/web/Dockerfile` (`node:24-alpine` → `nginx:1.27-alpine` on port `8080`, accepting build-time `ARG VITE_API_BASE_URL` with empty-fail guard for prod builds and zero hardcoded prod `localhost`) with `apps/web/nginx.conf` (SPA fallback + security headers) and `.dockerignore`
- [ ] T036 [US3] Create `docker-compose.yml` for isolated project `energyiq` (`postgres:16-alpine` internal by default with optional `db-host` profile on `127.0.0.1:5432`, `ai-engine` on `127.0.0.1:8000`, `core-api` on `127.0.0.1:8081`, `web` on `127.0.0.1:5173` passing `VITE_API_BASE_URL` via build `args:`, healthchecks, `depends_on: condition: service_healthy`, resource limits, zero binding to port `3000`) (depends on T033–T035)
- [ ] T037 [P] [US3] Create **mandatory authoritative** PostgreSQL 16 + Flyway integration test (`services/core-api/src/test/java/com/energyiq/core/campus/PostgresMigrationIT.java`, executed via `-Ppostgres-it` in GitHub Actions and owner terminal; H2 never substitutes for acceptance) verifying `V1`+`V2`, check constraints (`soc_max_pct > soc_min_pct`, negative load rejection, duplicate link rejection), graph connectivity, and idempotent re-run
- [ ] T038 [US3] Create `.github/workflows/ci.yml` with `permissions: contents: read` and parallel jobs: `contracts` (active + reserved syntax/schema), `web` (Node 24, `npm ci`, lint, typecheck, Vitest, build), `core-api` (Temurin 21, `./mvnw test` + `-Ppostgres-it` on `postgres:16-alpine`), `ai-engine` (`uv` 3.12, `ruff`, `pytest`), `security` (non-paid vulnerability scans for npm via `npm audit --audit-level=high`, Python via `pip-audit`, and Java/Maven via `osv-scanner` or OWASP Dependency-Check, plus secret scan—distinguishing confirmed vulnerabilities from scanner/advisory failures), and `docker-build` (`push: false`) (depends on T008, T033–T037)

**Validation (Batch 5 — In-Sandbox + Owner Terminal)**:
- In-sandbox: Run Batch 1–4 non-Docker commands (`quickstart.md` Section 2) + validate `docker-compose.yml` / `.github/workflows/ci.yml` YAML syntax.
- Owner regular Mac terminal: Run `quickstart.md` Section 3 (port check avoiding `3000`, `docker compose -p energyiq up --build -d`, catalog/status/restart/degraded-mode checks, confirm `open-webui` untouched).

---

## Phase 6: Polish, Accessibility & Evidence Handoff (Batch 6)

**Purpose**: Final cross-cutting verification, documentation sync, and Phase 1 exit report.

- [ ] T039 [P] Audit `apps/web` landing shell for WCAG 2.1 AA fundamentals (landmarks, heading hierarchy, labels, keyboard Tab/Enter focus, contrast, non-color-only badges, `prefers-reduced-motion`) and confirm zero dead/placeholder controls (`SC-005`)
- [ ] T040 [P] Update `docs/PROGRESS.md` with actual recorded command results, verified test counts, known limitations (distinguishing in-sandbox H2 vs. mandatory PostgreSQL checks), and Phase 1 completion status; update only verified status/setup/evidence lines in the owner-provided product `README.md` without replacing its narrative (never fabricate unrun checks)
- [ ] T041 Execute full `quickstart.md` Section 2 validation suite in sandbox and prepare owner-executable Docker verification block (`quickstart.md` Section 3) for Phase 1 sign-off

---

## Dependencies & Execution Order

- **Batch 1 (T001–T008)**: No blockers; starts immediately once owner approves Phase 1 implementation.
- **Batch 2 (T009–T016)**: Depends on T001–T002 (scaffolds can run in parallel across `core-api`, `ai-engine`, `web`).
- **Batch 3 (`US1`, T017–T026)**: Depends on Batch 2 (T014–T015, T011–T012). Delivers **MVP** read-only campus model & UI.
- **Batch 4 (`US2`, T027–T032)**: Depends on Batch 2 (T010, T012–T013) + `apps/web` primitives from T023–T024. Runs mostly in parallel with Batch 3 backend work.
- **Batch 5 (`US3`, T033–T038)**: Dockerfiles & PG IT depend on Batch 2–4; CI workflow ties together all checks.
- **Batch 6 (T039–T041)**: Depends on Batches 1–5.

## Suggested MVP Scope

Deliver **Batch 1 → Batch 2 → Batch 3 (`US1`)** first to get a verified, contract-backed Gautam University campus catalog running end-to-end, then immediately add **Batch 4 (`US2`)** and **Batch 5 (`US3`)** to complete the runnable Phase 1 foundation ready for Phase 2's interactive SVG digital twin.

## Notes

- Zero tasks install Hallmark, AWS CLI, Terraform, Kafka, Redis, Kubernetes, or paid LLM SDKs.
- Heavy ML/OR-Tools wheels (`numpy`, `pandas`, `scikit-learn`, `ortools`, `mcp`) and Playwright Chromium binaries are intentionally NOT installed during Phase 1 to protect disk headroom (`44 GiB` free / `90%` used).
- Never modify `open-webui` (port `3000`), Homebrew, Node `26`, AgentFlow, or Antigravity sandbox restrictions.
