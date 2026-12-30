# EnergyIQ — Project Architecture & Engineering Context

Concise technical overview complementing (not duplicating) [`.specify/memory/constitution.md`](../.specify/memory/constitution.md),
[`AGENTS.md`](../AGENTS.md), and [`DESIGN.md`](../DESIGN.md).

## 1. System Topology (Modular Monorepo)

```text
Browser (React + TypeScript + Vite)
   │  REST (HTTPS/JSON)   │  WebSocket (WSS/JSON, Phase 3+)
   ▼                      ▼
services/core-api  (Java 21 LTS + Spring Boot)  ◄── Authoritative state, domain rules,
   │        │                                        simulation loop (Phases 2–3), WS,
   │        │  Internal HTTP/JSON (private net)      public APIs, Flyway/JPA
   │        ▼
   │   services/ai-engine (Python 3.12 + FastAPI) ◄── Forecasting, anomaly detection (Phase 4),
   │                                                   OR-Tools optimization & bounded MCP (Phase 5)
   ▼
PostgreSQL (owned exclusively by core-api via Flyway)
```

### Engineering Inspiration (Conceptual Only)
Informed by the systems design of `rides.jurajmajerik.com/map` and `github.com/jurajmajerik/rides`:
- Authoritative backend simulation state (client never invents operational physics).
- Predictable, deterministic tick-based state transitions.
- Real-time snapshot publication separated from heavy analytics/optimization compute.
- Smooth frontend interpolation between authoritative snapshots.
- Zero copied source code, maps, visual assets, branding, or UI design.

## 2. Planned Monorepo Layout

```text
energyiq/
├── .github/workflows/       # CI pipelines (Phase 1+)
├── .specify/                # Spec Kit 1.5.1 config, templates, scripts, constitution v2.0.1
├── .agents/skills/          # Spec Kit Antigravity (agy) skills
├── .tools/                  # Git-ignored local Node.js v24.22.3 runtime
├── apps/web/                # React + TypeScript + Vite frontend (3D campus twin, ECharts later)
├── services/core-api/       # Java 21 + Spring Boot control plane, JPA, Flyway, WS, OpenAPI
├── services/ai-engine/      # Python 3.12 + FastAPI (uv), NumPy, pandas, scikit-learn, OR-Tools
├── contracts/               # Single source of truth for versioned OpenAPI & JSON schemas
├── docs/                    # PRODUCT.md, ROADMAP.md, PROJECT.md, PROGRESS.md, adr/
├── specs/                   # Consolidated Spec Kit feature specs, plans, data models, tasks
├── docker-compose.yml       # Local isolated `energyiq` stack (Phase 1+)
├── .env.example             # Safe configuration template (zero secrets)
├── AGENTS.md / GEMINI.md / DESIGN.md / README.md
```

## 3. Service Ownership Boundaries

| Component | Owns | Does NOT Own |
|---|---|---|
| `apps/web` | Lazy-loaded 3D campus digital twin (ADR-0004) + accessible 2D SVG fallback, `Assets`/`Monitor` views (`/operations` redirects to `/monitor?tab=system-health`), snapshot interpolation, provenance labels, UX state handling | Simulation physics, database access, direct calls to `ai-engine`, secret keys |
| `services/core-api` | Campus topology, scenarios, authoritative deterministic simulation (Phases 2–3), PostgreSQL schema & Flyway migrations, REST/OpenAPI, WebSocket broadcast, input validation & rate limits, graceful proxy to `ai-engine` | ML model training/inference, OR-Tools solver internals, LLM orchestration |
| `services/ai-engine` | Dataset processing, forecasting & anomaly detection (Phase 4), OR-Tools optimization (Phase 5), bounded MCP tool execution, optional provider-independent LLM adapter | Authoritative simulation loop, PostgreSQL DDL/direct DB writes, public browser CORS exposure |
| `contracts/` | Versioned OpenAPI specs, WebSocket event schemas, AI/optimizer payload schemas, MCP tool JSON schemas | Runtime business logic |

## 4. Architecture Decision Records (ADRs)

| ADR | Title | Status |
|---|---|---|
| [ADR-0001](adr/0001-monorepo-and-service-boundaries.md) | Modular Monorepo, Service Boundaries, and Single-Owner Database | Accepted (Phase 1) |
| [ADR-0002](adr/0002-campus-map-rendering-svg.md) | Interactive SVG for Fictional Gautam University Campus Twin | Superseded by ADR-0004 *(2D SVG fallback)* |
| [ADR-0003](adr/0003-websocket-protocol-and-contract-strategy.md) | Plain Typed WebSocket JSON Frames and Root `contracts/` Source of Truth | Accepted (Phase 1 contracts; WS runtime Phase 3A; first-frame AUTH Phase 8A) |
| [ADR-0004](adr/0004-procedural-3d-campus-rendering.md) | Lightweight Procedural 3D Rendering for Gautam University Campus Twin | Accepted (Phase 2) |
| [ADR-0005](adr/0005-location-aware-session-environment.md) | Location-Aware, Session-Isolated Environment & Open-Meteo Weather Proxy | Accepted (Phase 2) |
| [ADR-0006](adr/0006-hybrid-glb-pbr-campus-rendering.md) | Hybrid Blender GLB, Native Three.js PBR & Unified Adaptive Rendering | Accepted (Phase M0–M2) |
| [ADR-0007](adr/0007-prometheus-grafana-observability-architecture.md) | Prometheus & Grafana OSS Observability Architecture (Dark `/monitor` Theme) | Accepted & Amended (`005`) |
| [ADR-0008](adr/0008-secure-cloud-integration.md) | Zero-Trust Cloudflare Worker Gateway & Fail-Closed Origin Auth | Accepted (`006` / `8C`) |
| [ADR-0009](adr/0009-server-enforced-proposals-and-mcp.md) | Server-Enforced Advisor Action Approvals, Session Credentials & Stdio MCP | Accepted (Phase 8A) |
| [ADR-0010](adr/0010-forecast-driven-optimization-qualification.md) | Forecast-Driven Optimization, Rolling 6h Dispatch & Causal Replay | Accepted (Phase 8B) |

## 5. Deployment & Cost Context

- **Target / Staging Architecture**: Cloudflare Workers (`apps/web/worker.ts` + static assets, Access JWT gateway; initial plan evaluated Vercel), Railway (`core-api`, `ai-engine`, PostgreSQL), Docker Compose locally (`energyiq` project, `127.0.0.1` bindings, `open-webui:3000` preserved), GitHub Actions CI/CD.
- **Cost rule**: Prioritize free-tier hosting, validate locally first, evaluate actual costs in
  Phase 7 (do not assume Railway/Vercel offer unlimited free resources), avoid idle simulation
  compute, and never provision billable resources without owner approval.
- **Deferred**: AWS, Terraform, Kafka, Redis, Kubernetes, vector DBs, enterprise SSO, multi-tenancy.

## 6. Key Local Runtime References

See [`AGENTS.md`](../AGENTS.md) for full verified paths and host-executed Docker rules:
- Node.js `v24.22.3` / npm `11.19.1` via `.tools/node/bin` (`PATH="$PWD/.tools/node/bin:$PATH"`)
- Java Temurin `21.0.13.1` LTS (`JAVA_HOME=/Library/Java/JavaVirtualMachines/temurin-21.jdk/Contents/Home`)
- Python `3.12.16` via `uv 0.14.0`
- Docker Engine `29.9.3` / Compose `v5.7.0` (owner host-executed; sandbox stays restricted)
- Proposed local ports (pending availability check & owner approval): Web `5173`, `core-api` `8081`,
  `ai-engine` `8000`, PostgreSQL `5432` (host-bound only if required); port `3000` reserved by
  existing `open-webui` container.

## 7. Campus Simulation Assumptions

- **Fictional campus & simulated telemetry**: Gautam University is fictional; all building loads,
  lighting states, EV charging loads, solar generation, and grid import/export values are
  `SIMULATED` reference telemetry, never physical hardware measurements.
- **Solar geometry & location-aware weather**: Solar elevation and sunrise/sunset calculations use
  synthetic mid-latitude `40.0° N` local solar time (`America/New_York` default), while
  `LocationCatalog` and `syncCampusEnvironment` (`ADR-0005`) support visitor timezone
  initialization, 10 global city presets, and optional `Open-Meteo` weather sync (explicitly
  labeled `EXTERNAL_OPEN_METEO` vs. `SIMULATED_FALLBACK`).
- **EV fleet & stationary battery (BESS)**: Campus EV demand equals the exact sum of active
  `CHARGING` vehicles across `EV Hub A` (`16` ports) and `EV Hub B` (`10` ports). Stationary
  battery `bess-central-01` (`2.0 MWh / 500 kW`) stays at its seeded initial `50%` SoC (`0.0 kW`
  live dispatch) in the real-time 3D twin; dynamic 24h and rolling 6h×15m BESS dispatch is modeled
  inside the Advisor optimization engine (`services/ai-engine/app/optimization/solver.py`).
- **Degraded-mode independence**: The 3D campus (and accessible 2D SVG fallback) renders on demand
  and operates independently when `ai-engine` is unavailable; live service readiness (`core-api`,
  `database`, `ai-engine`) is surfaced under `Monitor → System Health`.
