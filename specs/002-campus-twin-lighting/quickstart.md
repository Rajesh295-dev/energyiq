# Quickstart & Validation Guide: Phase 2A — 3D Campus Vertical Slice

**Feature**: `002-campus-twin-lighting` (Phase 2A) | **Date**: 2026-12-22

## 1. Pre-Implementation Gate (`T038` Hosted CI Verification)

Execute in the owner's regular Mac terminal (sandbox blocks `~/.config/gh/config.yml`):

```bash
cd ~/Projects/energyiq
gh run list --limit 5
# Replace <RUN_ID> with the latest run for main:
gh run view <RUN_ID>
# Only if any job failed:
gh run view <RUN_ID> --log-failed
```

Expected: All 6 jobs (`contracts`, `web`, `core-api`, `ai-engine`, `security` including Maven `osv-scanner`, `docker-build`) show `completed / success`.

## 2. Phase 2A Regression & Build Commands *(Run After Implementation)*

```bash
# 1. Contracts (active + reserved drafts)
uv run --no-project --python 3.12 --with jsonschema --with pyyaml python scripts/validate_contracts.py

# 2. Core API unit tests (H2 PG-mode; pin Temurin 21)
cd services/core-api
JAVA_HOME=/Library/Java/JavaVirtualMachines/temurin-21.jdk/Contents/Home ./mvnw -B test
cd ../..

# 3. AI Engine regression (unchanged Phase 1 baseline)
cd services/ai-engine
uv run ruff check . && uv run pytest
cd ../..

# 4. Web lint, typecheck, unit tests & production build (project-local Node v24.22.3)
cd apps/web
PATH="$PWD/../../.tools/node/bin:$PATH" npm run lint
PATH="$PWD/../../.tools/node/bin:$PATH" npm run typecheck
PATH="$PWD/../../.tools/node/bin:$PATH" npm test
PATH="$PWD/../../.tools/node/bin:$PATH" VITE_API_BASE_URL=https://api.energyiq.invalid npm run build
cd ../..
```

## 3. Lazy-Chunk Bundle Size & Runtime Inspection

Inspect actual Vite output chunks (raw and gzip) — verify the 3D `CampusTwin` chunk loads **separately** from the initial shell and `Assets`/`Operations` views. Record exact KB output directly from `vite build` (zero estimated numbers).

## 4. End-to-End Runtime, PostgreSQL V3 & Visual Day/Night Review

1. Run authoritative PostgreSQL integration test against an isolated disposable DB (`PostgresMigrationIT` verifying Flyway schema version `3`, `18` `lighting_zone` rows, zero double-counting CHECK constraints, `simulation_run` / `lighting_zone_state` persistence, and clean DB drop).
2. Confirm local preview URLs:
   - `http://127.0.0.1:5173/` → **Campus** (3D vertical slice default homepage)
   - `http://127.0.0.1:5173/assets` → **Assets** (Phase 1 catalog, filters, details, scenarios, `bld-engineering` lighting breakdown)
   - `http://127.0.0.1:5173/operations` → **Operations** (Phase 1 service readiness & degraded-mode diagnostics)
3. Capture **actual rendered screenshots** at **Day (`12:00`, `AUTO`)** and **Night (`22:00`, `AUTO` and `OFF`)**, desktop (`1280×720`) and mobile (`390×844`), plus **non-WebGL 2D fallback**. Visually inspect entrance signage, Raman Engineering Hall articulation, window/streetlight illumination parity, contrast, and layout before Phase 2A sign-off.
4. Confirm `open-webui` (port `3000`) remains untouched and zero unimplemented controls appear.
