# EnergyIQ — Reconciled Development Roadmap

Follows `.specify/memory/constitution.md` (`v2.0.1`) and lightweight Spec Kit workflow:
`Specify → Clarify → Plan → Tasks → Implement → Validate → Owner Review → Git Checkpoint`.

Related work is consolidated by phase to preserve the 7–12 day portfolio target without creating a
separate spec for every minor task.

| Phase | Name | Primary Deliverables | Milestone Acceptance Criteria | Status |
|---|---|---|---|---|
| **0** | Governance & environment | Constitution `v2.0.1`, `AGENTS.md`, `GEMINI.md`, `DESIGN.md`, `README.md`, `.gitignore`, Spec Kit `1.5.1` (`agy`), isolated `.tools/node` (`v24.22.3`), verified Java 21 / Python 3.12 (`uv`) / Docker host-executed model. | Governance consistent; runtimes verified; zero app code; owner accepted. | **COMPLETE** *(do not reopen)* |
| **1** | Architecture & foundation | Canonical docs (`docs/`), ADRs, `specs/001-energyiq-foundation/` (`spec`, `plan`, `tasks`), versioned `contracts/`, modular monorepo (`apps/web`, `services/core-api`, `services/ai-engine`), PostgreSQL + Flyway seed schema for Gautam University, health/readiness endpoints, Docker Compose (`energyiq`), initial automated tests, GitHub Actions CI foundation. | Clean local build/tests across all 3 layers; DB migration seeds canonical campus deterministically; cross-service health reports healthy & degraded states cleanly; contracts validate; CI workflow lint/validates; zero broken controls in UI shell. | **Planning complete / Pending implementation approval** |
| **2** | Interactive campus digital twin | Refined `DESIGN.md` component tokens, original Gautam University interactive SVG campus map, buildings/solar/BESS/EV/grid assets & feeders, asset inspection drawer, initial deterministic simulation model, responsive desktop/tablet/mobile layouts, WCAG 2.1 AA fundamentals. | Map-first twin renders campus topology crisply without external tile dependencies; all assets inspectable via pointer & keyboard; initial simulation invariants tested; Playwright checks pass. | Planned |
| **3** | Simulation & real-time streaming | Complete authoritative backend simulation loop, energy conservation & physical constraints, typed WebSocket publication, smooth frontend interpolation, simulation controls (pause/resume/reset/speed/scenarios), reconnect & stale-data recovery. | Determinism & conservation tests pass; live WS updates drive state-bound flow animations; disconnect/reconnect/stale/reduced-motion states verified. **Milestone: first compelling interactive public-demo candidate.** | Planned |
| **4** | Data engineering & AI forecasting | Public dataset evaluation (licensing/quality/availability), ingestion & normalization, feature engineering, demand & justified solar forecasting, anomaly detection, simple baselines, time-aware train/eval splits (zero leakage), `MAE`/`RMSE` reporting, ECharts forecast UI. | Documented dataset review; reproducible training/eval script; models compared honestly against naive/seasonal baselines; forecasts labeled `PREDICTED` with horizon metadata. | Planned |
| **5** | Optimization & MCP assistant | Constrained OR-Tools optimization (battery schedule, peak/cost reduction, solar utilization, flexible EV charging where appropriate), baseline-vs-optimized comparison, bounded MCP tools, untrusted-arg validation, grounded AI assistant (core works without paid LLM; evaluate Ollama/provider-independent adapter). | Zero constraint violations on optimized schedules; measurable baseline delta on identical inputs; MCP schema/auth/input tests pass; no silent state mutations. **Milestone: complete AI-powered energy decision demo.** | Planned |
| **6** | Security, reliability & observability | Security hardening, REST/WS validation, rate limiting where justified, error recovery, performance profiling, OpenTelemetry where measurably valuable, structured logging audit, regression & accessibility suites, independent engineering review. | Zero high/critical unresolved security findings; full regression & WCAG/Playwright suite passes with recorded evidence; degraded-mode recovery verified. | Planned |
| **7** | Deployment & portfolio release | Vercel & Railway deployment evaluation (actual cost/limits review before provisioning!), production config, HTTPS/WSS/CORS/private networking, CI/CD verification, architecture diagrams, case studies, demo scenarios, polished `README.md`. | Owner-approved deployment (zero unapproved billable resources); live demo verified; all published metrics trace to reproducible runs. **Milestone: recruiter-ready flagship release.** | Planned |

## Cross-Phase Guardrails

- **No dead UI controls**: Features belonging to future phases stay hidden in the UI until backed by
  working functionality.
- **No silent architecture creep**: Introducing Kafka, Redis, Kubernetes, vector DBs, AWS/Terraform,
  or paid external APIs requires documented need and explicit owner approval + ADR.
- **Owner gates**: Host-executed Docker operations run via owner terminal (or single approved
  command); cloud provisioning/deployments require explicit owner approval.
