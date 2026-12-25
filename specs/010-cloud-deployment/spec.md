# Spec 010 — Phase 8C: Secure Cloud Deployment & Operational Acceptance

- **Status**: Approval Gate A **`PASS`** (Local Qualification Closed `2026-12-25`; `G7` private staging awaiting owner Railway account/budget check & execution)
- **Baseline**: `797e19b` on `main`
- **Constitution**: `.specify/memory/constitution.md` **`v2.0.1`**
- **Extends**: `ADR-0008` (Secure Cloud Integration), `ADR-0009` (Server-Enforced Proposals & MCP), `ADR-0010` (Forecast-Driven Optimization)

## 1. Objective

Qualify EnergyIQ for secure, reliable, cost-controlled cloud deployment as a recruiter-ready Applied AI portfolio project without feature expansion, paid upgrades, or weakened security controls.

## 2. Deployment Architecture & Resource Inventory

| Layer | Resource (Reuse Existing) | Ingress / Network | Replicas | Purpose |
|---|---|---|---|---|
| Frontend + API Gateway | Cloudflare Worker `energyiq` (`energyiq.rajeshgautam766.workers.dev`) | Public HTTPS gated by Cloudflare Access in staging | Edge | Static React/Vite assets (`37` files, `8.3 MB` incl. `.glb` + decoders), SPA routing, JWT-verified API proxy, `403` reserved-route blocking |
| Core API | Railway `core-api` (Java 21 Spring Boot, `SPRING_PROFILES_ACTIVE=cloud`) | Public Railway HTTPS protected by fail-closed `X-EnergyIQ-Origin-Auth` | `1` (required for in-memory sessions) | REST API, Flyway `V1`–`V6`, session auth, proposal lifecycle, WS locally / `2s` gzip REST polling in cloud |
| AI Engine | Railway `ai-engine` (Python 3.12 FastAPI, non-root) | **Private networking only** (`http://ai-engine.railway.internal:8000`) | `1` (required for in-memory quota budget) | ML forecasting (`1.4 MB` models), OR-Tools CBC MILP, Advisor + backend-only `GROQ_API_KEY` |
| Database | Railway `energyiq-db` (PostgreSQL 16) | **Private networking only** | `1` | Seeded campus model, simulation runs, `advisor_action_proposals` (`V6`) |
| Observability | Local Docker Compose only (`Prometheus` / `Grafana` / `Loki`) | `127.0.0.1` local only | Excluded in cloud | Zero-cost cloud staging uses Railway logs/metrics + sanitized `/actuator/health` |

## 3. Free-Tier Feasibility & Budget Assessment

- **Cloudflare Workers Free Plan** *(verified 2026-12-25)*: `100,000` Worker req/day, `10 ms` CPU/invocation (I/O wait excluded), unlimited static asset requests (`20,000` files, `25 MiB`/file), `128 MB` isolate memory. **FIT ($0/mo).**
- **GroqCloud Free Tier (`openai/gpt-oss-20b`)** *(verified 2026-12-25)*: `10 RPM`, `100 RPD`, `8,000 TPM`, `200,000 TPD` org-wide; app budget `10 / 100 / 7,200 / 190,000` with deterministic fallback. **FIT ($0/mo).**
- **Railway Free Plan vs. Trial vs. Hobby** *(verified 2026-12-25)*:
  - **Trial** (temporary, non-recurring): 30 days, `$5` one-time credit, up to `2 vCPU / 1 GB RAM`/service.
  - **Free Plan** *(recurring, no CC)*: **`$5/mo` usage credit**, max **`1` project / `3` services**, max **`1 vCPU / 0.5 GB RAM` per service**, **idle-sleeps after 5–10 min** without outbound traffic.
  - **Hobby Plan** *(paid, CC required)*: `$5/mo` base floor including `$5` usage, always-on (no sleep), up to `48 vCPU / 48 GB RAM`.
  - **Metered rates**: RAM `~$10/GB-mo`, CPU `~$20/vCPU-mo`, Egress `$0.05/GB`, Volume `~$0.15/GB-mo`.
  - **Critical Feasibility Finding (`PASS` — Measured Host Evidence `2026-12-25`)**:
    - EnergyIQ's 3 Railway services (`core-api`, `ai-engine`, `energyiq-db`) match the **3-service Free Plan cap**.
    - **Measured `512 MiB` Railway simulation (`docker-compose.railway-sim.yml`)**: All 3 services healthy — `core-api` **`281.2 MiB`** (`54.9%` of cap), `ai-engine` **`178.4 MiB`** (`34.8%`), `postgres` **`24.24 MiB`** (`4.7%`); **combined steady RAM = `483.84 MiB` (`0.4725 GiB`)**.
    - **Measured cloud-profile gzip REST polling**: **`5,927 B` compressed** vs. **`38,632 B` uncompressed** (`84.7%` reduction) → **`10.67 MB / visitor-hour`** at `2s` polling (`1,800 req/visitor-hr`). *(Replaces prior modeled DTO estimate of `3.7 MB/visitor-hr` preserved in journal history.)*
    - **Revised monthly Railway cost projection** (`$10/GB-mo` RAM, `$20/vCPU-mo` CPU, `$0.15/GB-mo` vol, `$0.05/GB` egress): `2h/day` idle-sleep **`~$0.84/mo`**, `6h/day` idle-sleep **`~$2.25/mo`** *(fit `$5/mo` Free credit)*; `24/7` always-on **`~$5.65–$6.05/mo`** *(exceeds `$5/mo` Free credit — idle-sleep recommended)*.
    - **Decision**: Free Plan + idle-sleep fits the `$5/mo` recurring allowance with significant memory and cost headroom; **do NOT upgrade to Hobby or incur overages without explicit owner approval.**

## 4. Security Acceptance Criteria (`G3`)

1. Fail-closed `ORIGIN_AUTH_ENABLED=true`, `>=32`-char `ORIGIN_AUTH_SECRET`, `EV_FIXTURES_ENABLED=false`, `REQUIRE_SESSION_TOKEN=true`, explicit HTTPS `CORS_ALLOWED_ORIGINS`.
2. Worker allowlist covers all Phase 8A/8B routes (`/api/v1/sessions`, `/api/v1/ai/{forecast,anomalies,optimize,advisor/chat}`, `/api/v1/ai/proposals/prop-<32hex>/{approve,dismiss}`), forwards strictly validated `X-Session-Token` (`/^st_[0-9a-f]{64}$/`), blocks `/api/v1/ai/tools`, `/actuator*`, `/v3/api-docs*`, `/swagger-ui*`, encoded traversal, and unknown paths (`403`/`400`).
3. `X-Frame-Options: DENY` and `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` on API responses; `Cache-Control: no-store` on all API responses; static asset headers via `apps/web/public/_headers`.
4. `server.compression.enabled: true` (`application/json`), `management.endpoint.prometheus.enabled: false`, `springdoc.api-docs.enabled: false`, `ai-engine.read-timeout-ms: 12000` in `application-cloud.yml`.
5. Zero secrets/credentials/private URLs in `apps/web/src/`, `apps/web/dist/`, logs, or Git.
6. Staging remains behind Cloudflare Access; **WebSocket upgrades remain disabled (`426`)** on Worker-level Access staging until custom-domain hostname-level Access is approved (`2s` gzip REST polling active).

## 5. Rollback & Emergency Shutdown Criteria

- **Frontend/Gateway**: `npx wrangler rollback` (restores prior Worker version while keeping secrets/vars; **never** rolls back below Phase 8A auth rules without disabling upstream access).
- **Backend**: Disable Railway public networking on `core-api`, or rotate `ORIGIN_AUTH_SECRET` to sever unauthorized ingress. Zero destructive Flyway down-migrations (`V1`–`V6` are forward-only).
- **Budget / Incident Kill Switch**: Stop `core-api` public domain / remove Worker `CORE_API_ORIGIN` binding; set `AI_ENGINE_LLM_PROVIDER=none` to stop GroqCloud calls while preserving ML/OR-Tools.
