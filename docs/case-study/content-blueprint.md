# Inside EnergyIQ — Phase 1 Seven-Chapter Content Blueprint

- **Status**: Phase 1 Editorial & Structural Blueprint (`2026-12-25`)
- **Evidence Mapping**: Every claim in this blueprint maps to stable IDs (`EIQ-EV-01`..`EIQ-EV-12`) in [evidence-matrix.md](./evidence-matrix.md). **Zero fictional metrics, zero unverified impact claims, and zero invented owner motivations.**

---

## 1. Strongest Authentic Engineering Stories (Prioritized Narrative Anchors)

1. **Zero Double-Counting Campus Lighting & Seasonal Physics Calibration (`EIQ-EV-02`)**: Fixing clamped Winter HVAC curves and carves out `total_building_kw = non_lighting_base_kw + lighting_kw` (`0.0 kW` reconciliation drift across `14` assets / `20` lighting zones), plus live Open-Meteo `WMO 1` / `FOG` accuracy fixes.
2. **Closed-Loop Real-Time 3D Digital Twin (`EIQ-EV-03`)**: Cutting draw calls by `46.8%` (`1,360 → 724`) using Blender Meshopt `.glb`s (`60+ fps` M4 Pro), fixing a `40.19 m` EV turnoff spline jump across Java/TS (`< 0.05 m` parity), and WebGL unmount context-loss hardening (`EIQ-EV-05`).
3. **Zero-Trust Free-Tier Gateway vs. WebSocket Reality (`EIQ-EV-05`, `EIQ-EV-10`)**: Why Cloudflare Worker Access cannot upgrade WebSockets (`HTTP 426` → `2s` gzip REST fallback at `84.6%` reduction / `10.69 MB/v-hr`), closing `200` SPA fallback leaks on `/actuator*`/`/v3/api-docs*` via `run_worker_first`, stripping duplicate `evSimulation` WS frames (`-39.4%` raw), and fitting Java 21 + FastAPI + PG16 inside Railway `512 MiB` caps (`483.8 MiB` idle / `542.5 MiB` at `25` visitors).
4. **Honest Applied ML & Forecast-Driven OR-Tools (`EIQ-EV-06`, `EIQ-EV-07`)**: Discovering why naïve ML optimization cost `$8,560` vs `$11,511` was an apples-to-oranges cold-start bug (`2,150 kW` seed!), rebuilding a causal `168h` held-out replay against identical actuals (`6/6` oracle bounds, `96×15m` rolling, `$12,742.85` ML vs `$12,788.07` Det Fall Clear), and adding `CpuAdmissionGuard(2)` to cut `25x` optimization saturation from `63.9s` to `74.9 ms`.
5. **Bounded Agentic AI Under `7,200 TPM` Free-Tier Constraints (`EIQ-EV-08`, `EIQ-EV-09`)**: Two-phase quota reserve/reconcile, `L05` `MAX_ITERATIONS_REACHED` mislabeling fix, partial-quota fallback completion (`07541bf`), SI unit slip sanitization (`5 kW → 5,000 kW / 5 MW`), Flyway `V6` single-use human-in-the-loop proposals, and stdio MCP (`mcp==1.30.0`).
6. **Production-Like Failure Debugging (`EIQ-EV-04`, `EIQ-EV-11`, `EIQ-EV-12`)**: Grafana duplicate `refId: "A"` `UNKNOWN` readiness, epoch-ms Loki `400`, Compose shell `CORS_ALLOWED_ORIGINS` precedence leak (`energyiq-test.example.com`), CI missing locked extras / stale `V5` IT, and bounded in-memory session `401`/WS `1008` recovery.

---

## 2. Three-Depth Reading Paths

| Persona | Target Time | Entry / Navigation Path | Key Outcome Takeaways |
|---|---|---|---|
| **Technical Recruiter** | `60–90 s` | Hero + Executive Summary + Quick System Cards | Full-stack monorepo (`React 19`, `Java 21`, `Python 3.12`, `PG 16`), measured AI/cloud discipline (`$5/mo` Railway, `$0` Groq free tier), honest `SIMULATED` twin. |
| **Engineering Hiring Manager** | `5–10 m` | Ch 1–2 highlights → Ch 5–6 Failure Stories → Ch 7 Outcomes | Ownership under constraints, debugging real integration failures (WS/Access, Compose precedence, session restarts, CI drift), AI safety & cost discipline. |
| **Senior Engineer / Architect** | `15–25 m+` | Continuous Chapters 1–7 + Contextual Evidence Sidebar + `/engineering/architecture` & `/engineering/journal` | Exact ADRs (`0001`–`0010`), contracts (`V1–V6`), `decision_eval_v1.json` tables, `CpuAdmissionGuard`, Worker security rules, and limitations. |

---

## 3. Seven-Chapter Content Blueprint (Preserving All 15 Original Topics)

### Chapter 1 — The Idea
- **Covers**: Executive summary, *[OWNER INPUT: personal motivation & why EnergyIQ was chosen]*, university microgrid visibility problem (demand peaks, solar offset, battery scheduling, EV hub bottlenecks), target personas, scope (portfolio twin vs. commercial SCADA), `SIMULATED` provenance discipline, and why a map-first 3D campus digital twin works better than raw charts (`EIQ-EV-02`).

### Chapter 2 — The Blueprint
- **Covers**: Constitution `v2.0.1` & Spec Kit `1.5.1` (`Specify → Implement → Owner Review → Checkpoint`), free-tier & local-first rules, modular monorepo (`apps/web`, `services/core-api`, `services/ai-engine`, `contracts/`), technology selection (React 19 / R3F v9, Java 21 Spring Boot, Python 3.12 FastAPI, PG16 Flyway), ADR-0001 service boundaries, ADR-0002 → ADR-0004 (2D SVG → 3D R3F) → ADR-0006 (GLB/PBR) architecture evolution, and considered tradeoffs (no Kafka/K8s/Terraform/microservices) (`EIQ-EV-01`, `EIQ-EV-02`, `EIQ-EV-03`).

### Chapter 3 — Building the Platform
- **Covers**: React 19 / Vite / Tailwind / TanStack Query frontend, Three.js campus geometry + procedural 4-season trees + Blender Meshopt `.glb`s (`3.1 MB`, `724` calls, `60+ fps` M4 Pro), zero-double-counting building lighting + Winter HVAC model, 8-state deterministic EV simulation across 26 ports, plain RFC 6455 WS streaming vs cloud `2s` gzip polling, PostgreSQL `V1`–`V6` schema, request lifecycle, and responsive UI engineering (including Deep Forest Green footer & in-flow Advisor placement) (`EIQ-EV-02`, `EIQ-EV-03`, `EIQ-EV-12`).

### Chapter 4 — Making It Intelligent
- **Covers**: `35,040`-row deterministic `SIMULATED` dataset & strict chronological split, HGB demand/solar + IF residual anomaly models vs baselines (`MAE 72.58 kW` / `2.821 kW`, honest `69.9%` rollout coverage & `83` Winter FPs), OR-Tools CBC MILP (`24h` + rolling `6h×15m`), causal `168h` held-out replay (`6/6` oracle bounds), provider-independent Advisor (`openai/gpt-oss-20b` + deterministic fallback), `7` bounded MCP tools (`mcp==1.30.0`), battery dispatch (`15m`/`60m` windows) & grid capacity (`gross` vs `net` distinction), two-phase quota reserve/reconcile, `CpuAdmissionGuard(2)`, and `V6` human-in-the-loop proposal approval (`EIQ-EV-06`, `EIQ-EV-07`, `EIQ-EV-08`, `EIQ-EV-09`).

### Chapter 5 — Running the Platform
- **Covers**: Isolated local toolchain (`.tools/node`, `uv` Py 3.12, Temurin 21, host-executed Docker preserving `open-webui:3000`), Cloudflare Worker gateway (`worker.ts`, Access JWT, `run_worker_first`, `keep_vars: true`), Railway Hobby (`$5/mo`, `512 MiB` headroom, private DB/AI networking, Oracle Always Free deferral), GitHub Actions CI (`ci.yml` contracts/web/PG16/python/OSV-Scanner/docker-build), fail-closed `OriginAuthFilter` + session tokens + CORS, and local-only Prometheus/Grafana/Loki (`7` dashboards, `0600` `PGPASSFILE`, `5s` scrape, Loki `public_events`) vs honest cloud unavailability (`EIQ-EV-04`, `EIQ-EV-05`, `EIQ-EV-10`, `EIQ-EV-11`).

### Chapter 6 — What Went Wrong *(Structured Failure Postmortems)*
Every failure follows the 7-part schema: **Expected → Happened → Investigation → Root Cause → Solution → Regression Prevention → Remaining Unresolved**:
1. **Node.js `node@24` Homebrew `libsimdjson` crash** (`EIQ-EV-01`) → `.tools/node` project-isolated runtime.
2. **Weather WMO `1` misclassified & Winter HVAC clamped** (`EIQ-EV-02`) → `mapWmoCode(code, cloudCover)` + `V5 FOG` + widened HVAC curve (`WeatherSeasonalMatrixTest`).
3. **EV turnoff `40.19 m` spline jump** (`EIQ-EV-03`) → trimmed `campus-road-graph-v1.json` + `<0.05 m` cross-language parity test.
4. **Cloud `/actuator*` returning `200` SPA HTML + `WebGL Unavailable` on navigation** (`EIQ-EV-05`) → `wrangler.jsonc` `run_worker_first` + `CampusCanvas` unmount disposal guard.
5. **Grafana `UNKNOWN` readiness & Stage 6 `HTTP 400`** (`EIQ-EV-04`) → duplicate `refId: "A"` removal + epoch-ms query fix.
6. **ML cold-start cost illusion & `MAX_ITERATIONS_REACHED` / `GLOBAL_TPM_LIMIT` Advisor bugs** (`EIQ-EV-07`, `EIQ-EV-08`) → causal `168h` replay, two-phase quota accounting, bounded partial-tool completion, SI `5,000 kW` guard.
7. **25x Optimization Saturation (`63.9s`)** (`EIQ-EV-10`) → `CpuAdmissionGuard(2)` + `SetTimeLimit(4000)` (`74.9 ms`).
8. **CI PG16 `V5` failure & missing Python locked extras** (`EIQ-EV-11`) → `V6` IT assertions + `ci.yml` `--extra` + `--no-sync`.
9. **Local CORS shell precedence leak (`energyiq-test.example.com`)**, **Advisor fixed-button overlap**, & **in-memory session `401`/WS `1008` after `core-api` restart** (`EIQ-EV-12`) → overlay var rename, in-flow `AiAdvisorButton`, bounded `recoverSessionCredential()`.

### Chapter 7 — What I Learned
- **Covers**: Aggregated test/runtime benchmarks (`54` Java, `40` Python, `67` Vitest, `6/6` contracts, `512 MiB` Gate A), architectural tradeoffs that paid off vs decisions to reconsider (e.g. persistent session store vs in-memory map, Worker-only Access WS limit, semantic UTC timestamp label in `tools.py`), what changes with enterprise budget (Redis sessions, durable queues, TimescaleDB, multi-region WAF, real SCADA telemetry), and future roadmap (including Phase 2 Case Study polish, Gate B final live capture, Grafana Cloud optional).

---

## 4. Mapping of All 15 Original Technical Topics

| # | Original Technical Topic | Primary Chapter | Supporting Evidence IDs |
|---|---|---|---|
| 1 | Problem framing, digital twin vision & `SIMULATED` honesty taxonomy | Ch 1 | `EIQ-EV-01`, `EIQ-EV-02` |
| 2 | Spec Kit SDD + Constitution governance + AI-assisted workflow | Ch 2 & Ch 7 | `EIQ-EV-01`, `EIQ-EV-08` |
| 3 | Modular monorepo, Contract-First OpenAPI/WS/MCP schemas & Flyway PG16 | Ch 2 & Ch 3 | `EIQ-EV-01`, `EIQ-EV-09`, `EIQ-EV-11` |
| 4 | Deterministic microgrid physics & zero-double-counting lighting | Ch 3 & Ch 6 | `EIQ-EV-02` |
| 5 | Procedural 3D campus + Blender Meshopt GLB optimization (`724` calls) | Ch 3 | `EIQ-EV-02`, `EIQ-EV-03` |
| 6 | Real-time 8-state EV simulation & plain RFC 6455 WebSocket vs gzip REST polling | Ch 3 & Ch 5 | `EIQ-EV-03`, `EIQ-EV-09`, `EIQ-EV-10` |
| 7 | Synthetic dataset provenance, chronological splits & HGB demand/solar + IF anomalies | Ch 4 | `EIQ-EV-06` |
| 8 | OR-Tools CBC MILP optimization & causal held-out replay evaluation | Ch 4 | `EIQ-EV-07` |
| 9 | Provider-independent Agentic AI (`openai/gpt-oss-20b`), fallback & quota accounting | Ch 4 & Ch 6 | `EIQ-EV-08` |
| 10 | Official MCP interoperability & server-enforced `V6` confirmation gates | Ch 4 | `EIQ-EV-09` |
| 11 | Zero-trust Cloudflare Worker gateway, Access JWT, Origin Auth & CORS | Ch 5 & Ch 6 | `EIQ-EV-05`, `EIQ-EV-12` |
| 12 | Visitor session auth, first-frame WS `AUTH` & restart recovery | Ch 5 & Ch 6 | `EIQ-EV-09`, `EIQ-EV-12` |
| 13 | Free-tier cloud feasibility (`512 MiB` Railway, `CpuAdmissionGuard`, Oracle deferral) | Ch 5 & Ch 7 | `EIQ-EV-10` |
| 14 | Local Prometheus / Grafana OSS / Loki boundaries vs cloud honest degradation | Ch 5 & Ch 6 | `EIQ-EV-04` |
| 15 | Production-like failure postmortems, CI parity & engineering tradeoffs | Ch 6 & Ch 7 | `EIQ-EV-01`–`EIQ-EV-12` |

---

## 5. Questions Requiring Owner Input (Before Final Public Prose)

1. **Personal motivation & origin**: What originally sparked selecting a campus energy digital twin (over standard SaaS/CRUD portfolio ideas), and how does it reflect your background/career goals?
2. **Owner-driven pivotal calls**: Beyond spec documents, which two or three architectural calls felt hardest for you personally (e.g., dropping Hallmark/AWS/Terraform early, pausing public release at Gate A/B, or holding off Oracle retry)?
3. **AI-assisted workflow reflections**: Which specific AI suggestions did you reject or send back for correction during Phases 0–8C that best illustrate human technical ownership? *(Repo records show e.g. cold-start cost illusion catch, Gate A `HOLD` until `512m` Docker verification, `CORS` local runtime catch, `NO_API_KEY` mislabeling catch.)*
4. **Lessons & future priority**: If another engineer clones EnergyIQ tomorrow or a hiring manager asks "what would you rebuild first with enterprise budget?", what is your #1 takeaway?

---

## 6. Public-Content Sanitization Checklist

Before publishing any static fixture, trace, or screenshot inside `/engineering*`:
- [x] **No secrets / keys**: Never print `GROQ_API_KEY`, `ORIGIN_AUTH_SECRET`, `CF_ACCESS_*`, `POSTGRES_PASSWORD`, `X-Session-Token` (`st_*`), or bearer/Access JWTs (`Cf-Access-Jwt-Assertion`).
- [x] **No private filesystem paths**: Strip `/Users/<username>/...` and local `.gemini` brain paths from all public snippets/traces; use repo-relative paths only (`apps/web/...`, `services/core-api/...`).
- [x] **No sensitive infra details**: Omit internal Railway service IDs, OCI tenancy/compartment OCIDs, IP addresses (`127.0.0.1` ok only in local setup context, never host LAN IPs), or operator personal emails (`ALLOWED_OPERATOR_EMAIL`).
- [x] **Explicit provenance & test scope**: Label every campus/ML figure `SIMULATED`, distinguish local `512 MiB` sim (`30s`, `25` visitors) from deployed cloud observations, and state synthetic-only ML caveats honestly.
- [x] **Verified source links**: Ensure GitHub blob links point to real committed files at `main` (exclude internal Grafana secrets or `.env`).
