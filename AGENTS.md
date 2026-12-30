# AGENTS.md — EnergyIQ

Canonical cross-agent engineering guidance for coding agents operating in this repository.

## Project Context

**EnergyIQ** is an AI-powered energy digital twin for real-time energy simulation, demand
forecasting, and intelligent resource optimization. It is a **recruiter-ready flagship portfolio
project** (not a commercial/enterprise-scale production platform) targeting an estimated **7–12 day**
implementation window demonstrating senior full-stack engineering, real-time distributed systems,
applied ML, intelligent optimization, and modern AI-assisted development.

## Current Phase & Scope

- **Authorized phase**: Phases 0–8C and the *Inside EnergyIQ* (`/engineering`) case study are
  implemented in the repository (working tree on `6ed00a3`). Active controlled work covers Batch 1
  (repository integrity), Batch 2 (backend security/reliability hardening), and Batch 3 architectural
  design (physics unification, forecast clock semantics, and ML evaluation plan—no simulation
  behavior change until owner approval).
- Do NOT introduce unapproved dependencies, paid cloud infrastructure, destructive Git operations,
  or live cloud modifications without explicit owner approval.

## Source-of-Truth Hierarchy

1. `.specify/memory/constitution.md` — Supreme engineering constitution (**v2.0.1**).
2. `DESIGN.md` — Preliminary visual design direction (refined with component specs in Phase 2).
3. `docs/adr/` *(Phase 1+)* — Architectural Decision Records for significant technical choices.
4. `specs/` *(Phase 1+)* — Consolidated phase specifications, plans, checklists, and tasks.
5. `contracts/` *(Phase 1+)* — Versioned OpenAPI, WebSocket, AI/optimizer, and MCP schemas.

Surface conflicts with `.specify/memory/constitution.md` instead of silently overriding it.

## Non-Negotiable Engineering Rules

- **Lightweight SDD** (Principle I): `Specify → Clarify → Plan → Tasks → Implement → Validate →
  Owner Review → Git Checkpoint`. Consolidate related work into phase deliverables; avoid separate
  specs for minor features and avoid unnecessary approval gates on routine low-risk tasks.
- **Modular Monorepo & Contract-First** (Principle II): Define versioned OpenAPI, WebSocket,
  AI/optimizer, and bounded MCP JSON schemas before cross-service implementation.
- **Deterministic Simulation & Data Honesty** (Principle III): Reproducible runs, explicit units,
  energy conservation and storage/power/ramp bounds. Always distinguish simulated, historical,
  predicted, externally sourced, and optimized-recommendation data. Never claim simulated output
  is live physical telemetry.
- **Measurable Applied AI & Optimization** (Principle IV): Train/eval separation, simple
  baselines, transparent objectives/constraints, constraint-violation counts, solve time, graceful
  degradation when AI services are unavailable, provider-independent optional LLM integration (no
  paid LLM API required for core functionality), and zero fabricated metrics.
- **Security, Accessibility & Testing** (Principle V): Input validation, HTTPS/WSS, restricted
  CORS/WS origins, private networking for PostgreSQL/internal AI services, zero committed secrets,
  health checks, timeouts, rate limiting, structured logs without sensitive data, dependency/security
  scanning, WCAG 2.1 AA fundamentals + `prefers-reduced-motion`, automated regression tests, and
  Playwright visual/browser validation. Never fabricate test results.
- **Simplicity, Portability & Cost** (Principle VI): Avoid Kubernetes, unnecessary microservices,
  and distributed message brokers. Standard Docker, portable PostgreSQL/Flyway, env-based config.
  Prioritize free-tier hosting and minimize recurring infrastructure costs. Develop and validate
  locally before deployment, avoid idle continuous simulation compute, and evaluate actual hosting
  costs during Phase 7 (do not assume Railway or other providers are free). No billable resources
  may be provisioned without explicit owner approval.
- **Original Visual Craft** (Principle VII): Follow `DESIGN.md`; **Hallmark is excluded** (do not
  install Hallmark or search for replacement design-agent skills). Reference
  `https://rides.jurajmajerik.com/map` conceptually only—never copy branding, code, or design.
  Map-first twin, simulation-state-driven animations only, zero generic AI SaaS dashboard tropes.

## Approved Stack & Target Deployment

- **Frontend (Vercel)**: React, TypeScript, Vite, Node.js 24 LTS, `npm` + lockfile, Tailwind CSS
  (or equivalent), Apache ECharts, SVG/Canvas/map rendering as warranted, TanStack Query where
  beneficial, Playwright.
- **Backend (Railway)**: Java 21 LTS (Temurin), Spring Boot, Maven Wrapper (`./mvnw`), Spring Data
  JPA, PostgreSQL, Flyway, REST, WebSocket, Spring Boot Actuator, OpenAPI.
- **Applied AI & Optimization (Railway)**: Python 3.12, FastAPI, `uv`, NumPy & pandas where
  required, scikit-learn, Google OR-Tools, baseline evaluation, bounded MCP integration,
  provider-independent optional LLM.
- **Database (Railway; local Docker Compose)**: PostgreSQL.
- **CI/CD & Platform**: GitHub Actions, Docker & Docker Compose, OpenTelemetry where beneficial,
  structured logging, automated testing, dependency/security scanning.
- **Deferred (not mandatory)**: AWS and Terraform. Do not re-introduce them as mandatory gates.

## Development Roadmap (Consolidated Phases)

- **Phase 0**: Governance and readiness *(complete)*
- **Phase 1**: System architecture and foundation *(accepted; PostgreSQL 16 + CI `50988006272`)*
- **Phase 2**: Frontend and 3D digital twin *(implemented & locally accepted; `V3`–`V5`)*
- **Phase 3**: EV simulation and real-time streaming *(implemented & locally accepted; `26` ports)*
- **Phase 4**: Applied AI and forecasting *(implemented; synthetic `phase4-v1.0.0`)*
- **Phase 5**: Optimization, Advisor & stdio MCP *(implemented; `mcp==1.30.0` local stdio only)*
- **Phase 6**: Security, reliability & observability *(implemented; `V6`, `X-Session-Token`, Grafana/Loki overlay)*
- **Phase 7**: Cloud qualification & *Inside EnergyIQ* case study *(local Gate A verified; live staging QA & Batch 3 pending)*

## Verified Local Environment Notes (2026-12-22)

Distinguishes **owner-verified** results (regular Mac terminal outside sandbox) from checks
independently verified **inside Antigravity**:

- **Spec Kit**: `specify` `1.5.1` (`/Users/rajeshgautam/.local/bin/specify`) with `agy`
  integration ONLY (`.specify/` + `.agents/skills/speckit-*`). Verified inside Antigravity (`PASS`).
  Do not initialize additional agent integrations.
- **Java 21**: Temurin `21.0.13.1` LTS (`javac` `21.0.13.1`) at
  `/Library/Java/JavaVirtualMachines/temurin-21.jdk/Contents/Home`. Verified `PASS` in both owner
  terminal and Antigravity sandbox. `/usr/bin/java` and `/usr/libexec/java_home -V` fail without
  `JAVA_HOME`. OpenJDK `17` and `27` also exist via Homebrew—always pin `JAVA_HOME` explicitly.
  Neither `mvn` nor `gradle` is installed; commit `./mvnw` when scaffolding the backend.
- **Python**: `uv` `0.14.0` + Python `3.12.16` (`/Users/rajeshgautam/.local/bin/python3.12`).
  Verified `PASS` in both owner terminal and Antigravity sandbox. Default `python3` is `3.14.6`
  and bare `pip` resolves to Python `3.9`—do NOT use them for application dependencies.
- **Node.js & npm (`PASS` — project-isolated runtime)**: Official standalone Node.js `v24.22.3`
  (`darwin arm64`) + `npm` `11.19.1` (`npx` `11.19.1`) installed at
  `.tools/node-v24.22.3-darwin-arm64` (`199 MB`, SHA-256 verified by owner, git-ignored via
  `.tools/`), linked by relative symlink `.tools/node -> node-v24.22.3-darwin-arm64`.
  - **Project-local selection (no `DYLD_LIBRARY_PATH`, no global shell edits)**: prepend
    `PATH="$PWD/.tools/node/bin:$PATH"` per command/session (from repo root).
  - **Reinstall procedure (if ever needed)**: download
    `node-v24.22.3-darwin-arm64.tar.xz` + `SHASUMS256.txt` from
    `https://nodejs.org/dist/v24.22.3/`, verify via `shasum -a 256 -c`, extract into `.tools/`,
    symlink `.tools/node`, and delete only the archive/checksum files.
  - Verified `PASS` in **both** owner terminal and Antigravity sandbox (executable resolution,
    `node -v`, `npm -v`, `npx -v`, `child_process` subprocesses, and disposable `precheck`/`check`/
    `postcheck` npm lifecycle scripts with `DYLD_LIBRARY_PATH` unset).
  - Do NOT use Homebrew `node@24` (still affected by `libsimdjson` mismatch), do NOT modify
    Homebrew, symlinks outside `.tools/`, Node `26`, or AgentFlow dependencies.
- **Docker (`PASS` owner / accepted host-executed model)**: Docker Engine `29.9.3` and Docker
  Compose `v5.7.0` verified `PASS` by owner (`docker ps` succeeded).
  - **Operating model (owner-accepted)**: **Host-executed Docker**. Direct sandbox Docker access
    is not required and remains restricted (`/var/run/docker.sock` and `~/.docker/` stay blocked;
    do NOT weaken sandbox). Agents author/validate Dockerfiles, Compose files, SQL, and non-Docker
    checks; container lifecycle commands run in the owner's regular Mac terminal (or via a single
    explicitly approved command when needed).
  - **Existing workload protection**: `open-webui` (`ghcr.io/open-webui/open-webui:main`, host port
    `3000` → container `8080`, healthy) and all unrelated workloads/volumes/networks/images MUST
    be preserved untouched.
  - Use a separate EnergyIQ Docker Compose project (`energyiq`), verify port availability before
    binding, and prefer localhost-only (`127.0.0.1`) bindings. Proposed local ports (pending
    availability & Phase 1 review): React/Vite `5173`, Spring Boot `8081`, FastAPI `8000`,
    PostgreSQL `5432` (only if host access is required).
- **Disk headroom (`WARNING`)**: Owner reported `44 GiB` available (`90%` utilization) before
  `.tools/` (`199 MB`). Keep images slim/multi-stage and avoid unnecessary caches; do not clean up
  existing unrelated files/images without approval.
- **PostgreSQL**: No local `psql`/`pg_isready`; use PostgreSQL via Docker Compose locally.
- **Excluded / Deferred / Not Installed**: Do NOT install Hallmark, Terraform, AWS CLI, or OpenTofu.
- **GitHub CLI**: `gh` installed; `~/.config/gh/config.yml` inaccessible in sandbox (`UNVERIFIED`).
- **Git**: `2.50.1` (`main` branch, remote `origin` set; check `git log`/`git status` before edits). Verified `PASS`.

## Spec Kit Workflow Commands

- `/speckit-constitution`, `/speckit-specify`, `/speckit-clarify`, `/speckit-plan`,
  `/speckit-tasks`, `/speckit-analyze`, `/speckit-checklist`, `/speckit-implement`,
  `/speckit-converge`

## Approval Boundaries

Proceed autonomously on routine, low-risk tasks within an approved phase. STOP and obtain
explicit owner approval before:

1. Destructive operations (data/branch deletion, history rewrite, dropping non-scratch state).
2. Accessing sensitive credentials or personal data.
3. Installing unapproved external/global dependencies or tools.
4. Provisioning billable infrastructure, connecting billing accounts, or external deployments.
5. Significant architectural changes (deviations from constitution v2.0.1 or approved stack).
6. Weakening sandbox restrictions, security controls, or CI gates.

## Synchronization Rule

Keep `.specify/memory/constitution.md`, `AGENTS.md`, `GEMINI.md`, and `DESIGN.md` consistent
whenever governance, stack, deployment targets, or verified environment facts change.

## Engineering Journal & Evidence Maintenance

Maintain `docs/engineering/journal.md` and `docs/engineering/evidence-index.md` as lightweight,
evidence-linked engineering records supporting the future *Inside EnergyIQ* case study:

- **When to update**: Update both files within the same implementation batch for meaningful
  engineering milestones, architectural decisions, failure investigations, and performance or ML/AI
  evaluations. Where applicable, capture: Problem, Investigation, Decision, Trade-offs,
  Implementation, Validation, Supporting evidence, Remaining limitations, and Lessons learned. Do not
  record trivial edits, routine commands, or redundant ADR/spec copies.
- **Evidence & honesty**: Link claims to actual commits, files, ADRs, specs, and observed test or
  benchmark outputs (including hardware, environment, workload, and versions). Clearly distinguish
  directly verified results, simulated campus data, and unverified/planned items. Never invent
  dates, metrics, or motivations.
- **ML & Agentic AI batches**: Record dataset provenance, model selection, baselines, evaluation
  methodology, experiment results, limitations, and safety boundaries.
- **Hygiene**: Never commit secrets, credentials, private account data, or sensitive deployment
  config. Keep *Inside EnergyIQ* metrics strictly derived from verified repository evidence snapshots.
