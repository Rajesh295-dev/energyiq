# Quickstart & Validation Guide: Phase 3A — EV Movement & Charging Simulation

**Feature**: `003-ev-movement-charging` | **Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

## 1. Completed Prerequisite Gate & Phase 2 Checkpoint

Owner verified host-executed Docker acceptance (`2026-12-22`):
- `./scripts/phase1-runtime-acceptance.sh` reported `ALL_PHASE1_AND_PHASE2_V4_LOCAL_RUNTIME_CHECKS=PASS` *(banners subsequently updated to `V5` / OpenAPI `1.4.0` with assertions unchanged)*.
- Independent PostgreSQL inspection confirmed all five Flyway migrations (`V1`–`V5`, incl. `V5__add_fog_weather_condition.sql`).
- Live Open-Meteo probe returned `EXTERNAL_OPEN_METEO`, `CLEAR`, `weatherStale=false`, `outdoorTempC=4.9`.
- `open-webui` remained unchanged.

**Next step before Phase 3A code**: Review and commit the clean Phase 2 Git checkpoint (leaving `specs/003-ev-movement-charging/` unstaged for Phase 3A), then set `.specify/feature.json` to `specs/003-ev-movement-charging`.

## 2. Phase 3A Automated Regression Commands *(After Implementation)*

```bash
# Contract & road-graph schema validation
services/ai-engine/.venv/bin/python scripts/validate_contracts.py

# Backend Java 21 (Temurin) unit + WebMVC + WS + EV physics tests (H2 isolated)
JAVA_HOME=/Library/Java/JavaVirtualMachines/temurin-21.jdk/Contents/Home \
  bash -c 'cd services/core-api && ./mvnw -B test'

# Python ai-engine regression check (unchanged)
bash -c 'cd services/ai-engine && uv run ruff check . && uv run pytest'

# Frontend Node 24 LTS lint, typecheck, unit/integration tests, and production build
PATH="$PWD/.tools/node/bin:$PATH" bash -c '
  cd apps/web && npm run lint && npm run typecheck && npm test && npm run build
'
```

## 3. Real PostgreSQL 16 IT Check

Re-run `./scripts/phase1-runtime-acceptance.sh` on host Docker after Phase 3A completes to confirm `V1`–`V5` migrations stay untouched, all seed counts match, and zero regressions exist against real PostgreSQL 16.

## 4. Browser Full-Lifecycle Deterministic Test Fixture Verification

1. Open the campus homepage in normal `LIVE` mode: verify immediate moving/parked EV activity across all **26 configured ports** (`16` Hub A + `10` Hub B), visitor-local clock (`1×`), **inline expandable activity rows** with **zero repeated asset names or duplicate status badges** (preserving lighting switches, `Show lighting modes`, asset selection, and camera focus), compact **`Campus · Energy Activity`** (horizontal meter, current/available capacity, miniature synchronized trend graph) above **`Live EV Activity`** (up to `4` active/recent vehicles showing identifier, destination, lifecycle status), contained sidebar scrolling at smaller viewports (zero clipping), synchronized feeder/header KPIs, nighttime headlights/taillights (`Night` preset), and 2D fallback parity.
2. Navigate to **`Monitor`** (`/monitor`): verify comprehensive analytics, larger synchronized Demand/Solar/Grid trend graph, full-size campus grid capacity utilization meter, and EV Hub A (`16` ports / `350 kW`) + EV Hub B (`10` ports / `220 kW`) matrix stay strictly synchronized with the homepage. Confirm **`Assets`** (`/assets`) and **`Operations`** (`/operations`) remain preserved.
3. Verify `/actuator/prometheus` locally emits low-cardinality `energyiq_ev_*` metrics (no `sessionId`/`vehicleId`/`portId` tags) and remains non-public in deployed configs.
4. Activate the clearly labeled **deterministic test fixture** (`full-lifecycle-single`) in an isolated session: confirm the **`SIMULATED TEST FIXTURE · ACCELERATED`** banner is clearly visible, then step deterministically while capturing screenshots (and recording if disk headroom allows) showing a single vehicle:
   - Entering through the Gautam University main gate (`ARRIVING` → `EN_ROUTE`).
   - Turning smoothly along campus roads to its assigned EV hub.
   - Parking at an exclusive port (`PARKING` → `CHARGING`), incrementing occupied-port count & campus demand (`+kW`).
   - Progressing SoC to target (`CHARGE_COMPLETE`), dropping power (`-kW`), and releasing the port.
   - Exiting via the road network through the main gate (`DEPARTING` → `EXITED`).
5. Activate `full-hub-queue` fixture and verify `WAITING` queuing with zero double-booked ports across all 26 ports.
6. Disconnect backend briefly during live WS session to verify stale/reconnecting banner, frozen vehicle interpolation, automatic reconnect, and REST resync.
