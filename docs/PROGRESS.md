# EnergyIQ — Project Progress Log

## Current Status Summary

- **Current Phase**: Phase 1 — Architecture & Runnable Foundation (**Local Runtime Acceptance: `PASS`**; `T038` hosted GitHub Actions CI & Maven `osv-scanner` pending push)
- **Initial Git Checkpoint**: `7cc2248` (`chore: establish EnergyIQ product specification and engineering foundation`)
- **Constitution**: `.specify/memory/constitution.md` **`v2.0.1`**
- **Phase 2–3 Specification**: Frozen in [`specs/002-campus-twin-lighting/spec.md`](../specs/002-campus-twin-lighting/spec.md) (`Three.js` + `React Three Fiber v9` target architecture; ADR-0004 deferred to Phase 2 planning; implementation not started).

## Milestone Ledger

| Milestone | Status | Evidence / Notes |
|---|---|---|
| Phase 0 — Governance & environment | `PASS` (Accepted) | Constitution `v2.0.1`, `.tools/node` (`v24.22.3` / `npm 11.19.1`), Temurin `21.0.13.1`, Python `3.12.16` (`uv 0.14.0`), Docker host-executed model. |
| Phase 1 Batch 1 — Contracts & repo skeleton (`T001`–`T008`) | `PASS` | Root `contracts/` (2 active OpenAPI + 3 reserved drafts), `.env.example`, `scripts/validate_contracts.py` (`5/5 PASS`), `scripts/validate_live_contracts.py` (`10/10 PASS` live). |
| Phase 1 Batch 2 — Scaffolds & Flyway (`T009`–`T016`) | `PASS` | Spring Boot `3.4.5` (`./mvnw`), FastAPI (`uv.lock`), React `19` / Vite `7.3.8` (`package-lock.json`), `V1`+`V2` migrations applied cleanly to PostgreSQL `16.16` (Flyway schema v`2`). |
| Phase 1 Batch 3 — Campus Model & Catalog (`T017`–`T026`) | `PASS` | `CampusSeedTest` (`2/2`), `CampusControllerTest` (`4/4`), Vitest catalog test (`2/2`); live counts verified (`1` campus, `13` assets, `13` feeders, `7` scenarios). |
| Phase 1 Batch 4 — Health & Degraded Mode (`T027`–`T032`) | `PASS` | `ai-engine` `pytest` (`4/4`) & `ruff` clean; `SystemStatusTest` (`3/3`); `SystemStatusPanel.test.tsx` (`1/1`); live degraded-mode full HTTP response `1026.7 ms` (`<= 3000 ms`) with `13/13` assets available. |
| Phase 1 Batch 5 — Docker Compose, PG IT & CI (`T033`–`T037` / `T038`) | `PARTIAL` (`T036`–`T037 PASS`; `T038 PENDING`) | Isolated `energyiq` Compose runtime accepted (`open-webui` unchanged); `PostgresMigrationIT` `1/1` passed on real PostgreSQL `16.16` with disposable DB cleanup; `.github/workflows/ci.yml` YAML-validated (hosted CI + Maven `osv-scanner` pending push). |
| Phase 1 Batch 6 — Polish & Handoff (`T039`–`T041`) | `PASS` | README diagram updated (`AI --> MCP` per ADR-0001) + concise verified evidence added; accessibility/reduced-motion/no-dead-controls reviewed; `npm audit` (`0` vulns), `pip-audit` (`0` vulns), secret scan clean. |
| Phases 2–7 | `NOT STARTED` | Spec `002` frozen; awaits explicit Phase 2 implementation authorization. |

## Recorded Verification Evidence (2026-12-22)

### Owner-Executed Local Runtime Acceptance (`./scripts/phase1-runtime-acceptance.sh`)
- **Overall result**: `ALL_PHASE1_LOCAL_RUNTIME_CHECKS=PASS`
- **Surefire (ordinary H2 suite)**: `9/9` passed (`0` failures, `0` errors, `0` skipped) — isolated from `-Dit.*` properties.
- **Failsafe (`PostgresMigrationIT`)**: `1/1` passed (`0` failures, `0` errors, `0` skipped) on real **PostgreSQL `16.16`**, Flyway schema version **`2`**, disposable DB cleaned successfully (`DROP DATABASE`).
- **Seeded counts**: `1` campus, `13` assets, `13` feeders, `7` scenarios.
- **Live active API contract validation** (`scripts/validate_live_contracts.py`): **`10/10`** endpoint contract checks passed **before and after** `core-api` restart (persistence & idempotency verified).
- **Degraded-mode resilience**: Full HTTP response (including body read) **`1026.7 ms`** (`<= 3000 ms` limit) with `overallStatus=DEGRADED`; **`13/13`** assets remained available during `ai-engine` failure; `ai-engine` and `core-api` recovered to `UP`.
- **Frontend & host protection**: `http://127.0.0.1:5173` availability passed; `open-webui` container identity, health, and start time remained unchanged.

### Previously Verified Non-Docker & Security Checks
- `scripts/validate_contracts.py`: `5/5 [PASS]` (2 active OpenAPI + 3 reserved future drafts).
- `services/ai-engine`: `uv sync` (`35` packages locked), `ruff check .` (`All checks passed!`), `pytest` (`4 passed`), `pip-audit` (`No known vulnerabilities found`).
- `apps/web` (`.tools/node/bin`, `v24.22.3` / `npm 11.19.1`): `npm audit --audit-level=high` (`0 vulnerabilities`), `eslint .` (`0` errors, `0` warnings), `tsc --noEmit` (`0` errors), `vitest run` (`2/2` files, `3/3` tests), `VITE_API_BASE_URL=https://api.energyiq.invalid npm run build` (`364ms`, `dist/` clean of localhost leaks).
- YAML syntax (`docker-compose.yml`, `docker-compose.db-host.yml`, `.github/workflows/ci.yml`): `PASS`.

## Remaining Pending Items

- **`T038` — Hosted GitHub Actions CI**: `.github/workflows/ci.yml` is authored and YAML-validated, **NOT yet executed on GitHub** (pending push).
- **`T038` — Java/Maven vulnerability scan (`osv-scanner`)**: Configured in CI (`google/osv-scanner-action@v1.9.2`), **NOT executed locally** (`osv-scanner` not installed on host).
- **Playwright Chromium E2E screenshots**: Deferred past Phase 1 to conserve disk headroom (`44 GiB` free / `90%` used); component checks covered by Vitest + React Testing Library.
- **Original external prompt collection**: Not present in repository; `docs/PRODUCT.md` reflects the `2026-12-22` brief baseline plus the approved `002` campus/lighting additions.
