# Quickstart & Validation Guide — Phase 1 Foundation

**Feature**: `001-energyiq-foundation` | **Status**: Target guide *(runnable only after Phase 1
implementation is approved and executed)*

Separates **in-sandbox checks** (runnable inside Antigravity) from **host-executed Docker checks**
(run in the owner's regular Mac terminal; `open-webui` on host port `3000` stays untouched).

## 1. Prerequisites

- Project-local Node.js `v24.22.3` / npm `11.19.1` via `PATH="$PWD/.tools/node/bin:$PATH"`
- `JAVA_HOME=/Library/Java/JavaVirtualMachines/temurin-21.jdk/Contents/Home`
- `uv` `0.14.0` + Python `3.12.16`
- Host Docker Engine `29.9.3` + Compose `v5.7.0` (owner terminal only)
- Local `.env` copied from `.env.example` (never commit `.env`)

## 2. Non-Docker Validation (Agent Sandbox or Owner Terminal)

```bash
# 1. Contracts syntax & schema validation
uv run --no-project --python 3.12 --with jsonschema --with pyyaml python scripts/validate_contracts.py

# 2. Frontend lint, typecheck, unit tests & production build
export PATH="$PWD/.tools/node/bin:$PATH"
npm --prefix apps/web ci
npm --prefix apps/web run lint
npm --prefix apps/web run typecheck
npm --prefix apps/web run test
npm --prefix apps/web run build

# 3. Core API unit, slice & H2-mode tests (explicitly non-authoritative for PG DDL)
export JAVA_HOME=/Library/Java/JavaVirtualMachines/temurin-21.jdk/Contents/Home
./services/core-api/mvnw -f services/core-api/pom.xml test

# 4. AI engine lint, schema & unit tests
uv --directory services/ai-engine run --frozen ruff check .
uv --directory services/ai-engine run --frozen pytest
```

## 3. Host-Executed Docker Stack Validation (Owner Regular Mac Terminal)

```bash
# 1. Verify proposed ports are free (DO NOT touch port 3000 / open-webui)
lsof -nP -iTCP:5173 -iTCP:8081 -iTCP:8000 -iTCP:5432 -sTCP:LISTEN || true

# 2. Prepare local env file (once)
cp -n .env.example .env

# 3. Build & start isolated `energyiq` Compose project
docker compose -p energyiq up --build -d
docker compose -p energyiq ps

# 4. Run authoritative PostgreSQL 16 + Flyway integration tests (PostgresMigrationIT)
# Expose ONLY 127.0.0.1:5432 temporarily via the optional db-host overlay:
docker compose -p energyiq -f docker-compose.yml -f docker-compose.db-host.yml up -d postgres
(
  set -euo pipefail
  set -a && source .env && set +a
  export JAVA_HOME=/Library/Java/JavaVirtualMachines/temurin-21.jdk/Contents/Home
  export SPRING_DATASOURCE_URL="jdbc:postgresql://127.0.0.1:${POSTGRES_HOST_PORT:-5432}/${POSTGRES_DB:-energyiq}"
  export AI_ENGINE_BASE_URL="http://127.0.0.1:18000"
  cd services/core-api
  ./mvnw -B verify -Ppostgres-it
)

# 5. Live active-contract validation + domain/count assertions
services/ai-engine/.venv/bin/python scripts/validate_live_contracts.py

# 6. Confirm idempotent restart
docker compose -p energyiq restart core-api
curl -fsS http://127.0.0.1:8081/api/v1/assets | jq '.assets | length'   # still 13

# 7. Degraded-mode verification (stop ONLY EnergyIQ ai-engine)
docker compose -p energyiq stop ai-engine
curl -fsS http://127.0.0.1:8081/api/v1/system/status | jq '.overallStatus' # expect "DEGRADED"
curl -fsS http://127.0.0.1:8081/api/v1/assets | jq '.assets | length'     # still 13
docker compose -p energyiq start ai-engine

# 8. Confirm open-webui on port 3000 is untouched
docker ps --filter "name=open-webui" --format "{{.Names}} {{.Status}} {{.Ports}}"

# 9. Safe cleanup (preserves open-webui and all unrelated images/volumes)
docker compose -p energyiq -f docker-compose.yml -f docker-compose.db-host.yml down
```

## 4. Expected Browser Verification (`http://127.0.0.1:5173`)

- Header clearly displays **EnergyIQ — Gautam University** and **`Fictional • SIMULATED`**.
- System Status panel shows `core-api`, `database`, and `ai-engine` states (`UP` / `DEGRADED` / `DOWN`) with latency and refresh button.
- Campus Catalog shows 13 seeded assets across 9 categories with explicit SI units and 7 starter scenarios.
- Zero broken or inert controls for unbuilt Phases 2–5 features.
- Clean loading, empty, error (when `core-api` stopped), and degraded (when `ai-engine` stopped) states.
