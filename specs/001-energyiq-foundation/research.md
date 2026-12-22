# Phase 1 Technical Research & Trade-Off Resolutions

**Feature**: `001-energyiq-foundation` | **Date**: 2026-12-22

Resolves all material architectural and implementation choices for Phase 1 so `plan.md` and
`tasks.md` contain zero open ambiguities.

## 1. Service Communication (`core-api` ↔ `ai-engine`)

- **Decision**: Synchronous internal HTTP/JSON using Spring `RestClient` with explicit connect
  timeout (`1000 ms`) and read timeout (`2000 ms` for health checks; configurable higher timeout in
  Phases 4–5 for solver runs), propagating `X-Correlation-Id`.
- **Rationale**: Zero message-broker overhead, native Java 21 / Spring Boot support, simple mock
  testing via `MockRestServiceServer`, and bounded failure isolation so `core-api` degrades cleanly.
- **Alternatives considered**: Reactive `WebClient` (adds Netty/WebFlux complexity unneeded for
  low-concurrency portfolio traffic); gRPC (extra protobuf toolchain overhead across Java/Python).

## 2. Database Testing Without Docker Inside Antigravity Sandbox

- **Decision**: Split backend verification cleanly into two profiles/layers:
  1. **In-sandbox fast suite (`./mvnw test`)**: Unit tests, domain/JSON contract tests, `RestClient`
     timeout/degraded-mode tests (`MockRestServiceServer`), WebMVC slice tests, and JPA repository
     validation against **H2 in PostgreSQL compatibility mode** (only in `test` scope, explicitly
     flagged as non-authoritative for PostgreSQL-specific DDL).
  2. **Authoritative PostgreSQL + Flyway integration suite (`./mvnw verify -Ppostgres-it`)**:
     Runs Flyway `V1`+`V2` migrations and idempotency/constraint tests against **real PostgreSQL 16**
     in GitHub Actions (`services: postgres:16-alpine`) and in the owner's regular Mac terminal
     (using the isolated `energyiq` Compose DB).
- **Rationale**: Respects the accepted host-executed Docker model (sandbox never weakened) while
  never falsely claiming H2 equals PostgreSQL.
- **Alternatives considered**: Relying solely on H2 (misses PostgreSQL syntax/constraint bugs);
  weakening sandbox for Testcontainers (explicitly disallowed).

## 3. Java & Python Dependency Version Pinning Strategy

- **Decision**: Pin exact stable compatible versions at scaffold execution time (Batch 1) rather
  than fabricating unverified patch numbers during planning:
  - Backend: Spring Boot `3.4.x` or `3.5.x` (latest stable Spring Boot 3.x supporting Java 21 LTS;
    Maven Wrapper `./mvnw` committed).
  - Frontend: React `19.x` (or `18.x` if any ECharts peer dep flags issues), TypeScript `5.x`,
    Vite `6.x`, Tailwind CSS `4.x` (or `3.4.x` if cleaner with PostCSS), ECharts `5.x`,
    TanStack Query `5.x`, Vitest, Playwright (with `package-lock.json` committed; Playwright browser
    binary installation deferred/optional locally to preserve `44 GiB` disk unless owner approves).
  - AI service: FastAPI, Pydantic v2, Uvicorn, `httpx`, `pytest`, `ruff`, `jsonschema` in Phase 1;
    reserve `numpy`, `pandas`, `scikit-learn`, `ortools` in optional/phase-4–5 dependency groups so
    Phase 1 container stays slim and fast on constrained disk space! *(Note: document these groups
    in `pyproject.toml` clearly as Phase 4/5 extras so Phase 1 respects YAGNI and disk headroom.)*
- **Rationale**: Prevents guessing unverified patch versions offline and avoids downloading
  hundreds of MB of unused ML/OR-Tools wheels during Phase 1 foundation.
- **Alternatives considered**: Pre-installing OR-Tools/scikit-learn/Chromium in Phase 1 (wastes disk
  and slows CI before Phases 2–5 use them).

## 4. Campus Topology & Seed Data Realism

- **Decision**: Model **13 fictional assets** across all **9 required categories** connected by
  **13 directed feeder links** (single connected undirected microgrid graph) plus **7 starter
  scenarios** (`normal-weekday`, `weekend-operation`, `summer-heatwave`, `high-ev-demand`,
  `reduced-solar`, `peak-pricing`, `optimized-battery`), using virtual schematic coordinates on a
  `1000 x 650` canvas.
- **Rationale**: Physically proportional (`4700 kW` non-coincident max load, `5000 kW` grid import
  ceiling, `1200 kW` PV capacity, `2000 kWh / 500 kW` 4-hour BESS), rich enough for compelling
  Phase 2 SVG map and Phase 4–5 optimization, small enough to inspect visually in seconds.
- **Alternatives considered**: 50+ asset mega-campus (clutters SVG and obscures storytelling);
  3-asset toy model (too simplistic to showcase realistic dispatch/feeder constraints).

## 5. Single-Owner PostgreSQL & Portable Migrations

- **Decision**: Flyway migrations under `services/core-api/src/main/resources/db/migration/` using
  plain portable PostgreSQL 16 SQL (`V1__init_campus_foundation.sql`,
  `V2__seed_gautam_university.sql` with `ON CONFLICT DO NOTHING` for idempotent seed safety).
- **Rationale**: Portable across local Docker Compose `postgres:16-alpine`, GitHub Actions Postgres
  service container, and Railway PostgreSQL.

## 6. Container Image Slimness & Host Workload Protection

- **Decision**: Multi-stage builds with non-root runtime users:
  - `services/core-api`: build stage `eclipse-temurin:21-jdk-alpine` → runtime
    `eclipse-temurin:21-jre-alpine`.
  - `services/ai-engine`: `python:3.12-slim` with `uv` locked export (`--no-dev`).
  - `apps/web`: build stage `node:24-alpine` → runtime `nginx:1.27-alpine` (non-root /
    unprivileged port `8080`, mapped to `127.0.0.1:5173` locally).
  - Compose project name: `energyiq`. All host bindings use `127.0.0.1:<port>` (`5173`, `8081`,
    `8000`, optional `5432` via Compose profile or documented env toggle). Never bind `3000`
    (`open-webui`).
- **Rationale**: Minimal disk footprint (`44 GiB` available / `90%` used), secure non-root defaults,
  zero interference with existing Docker workloads.

## 7. Public Dataset Shortlist *(Evaluation Criteria for Phase 4 — Not Downloaded Yet)*

- **Building Data Genome Project 2 (BDGP2)**: Candidate hourly metered building profiles (check
  MIT/open licensing, campus building type match, and subsetting size).
- **DOE Commercial/Residential Reference Building Load Profiles**: Candidate load shapes for
  academic/office/residence archetypes (verify OEDI/NREL license & temporal resolution).
- **EIA Open Data**: Candidate electricity demand/generation benchmarks (verify API key terms &
  attribution; cache normalized extracts locally so runtime never depends on live external API).
- **Open-Meteo**: Candidate irradiance/temperature weather observations for solar & cooling load
  realism (verify CC-BY/non-commercial attribution terms).
- **Public TOU Tariff Schedules**: Reference tariff bands clearly labeled `EXTERNAL` with source
  and effective date.
- *All datasets remain shortlisted only in Phase 1; none are fetched, assumed licensed, or bundled.*
