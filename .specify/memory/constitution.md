# EnergyIQ Constitution

## Project Objective & Scope

EnergyIQ is an AI-powered energy digital twin for real-time energy simulation, demand forecasting,
and intelligent resource optimization. It is scoped as a **recruiter-ready flagship portfolio
project**—not a fully commercial or enterprise-scale production platform—targeted for an estimated
7-12 day implementation window demonstrating:

1. Senior-level full-stack engineering
2. Real-time distributed systems
3. Applied machine learning and intelligent optimization
4. Modern AI-assisted software development

Priorities are engineering credibility, an original and memorable visual experience, functional
end-to-end integration, measurable AI capabilities, maintainable architecture, security and
reliability, cost-effective deployment, and efficient delivery. Unnecessary architectural
complexity, infrastructure overhead, and prolonged governance cycles MUST be avoided.

## Core Principles

### I. Lightweight Spec-Driven Development

Development MUST follow lightweight Spec-Driven Development using GitHub Spec Kit (`1.5.1`) and
the Antigravity (`agy`) integration:

`Specify -> Clarify -> Plan -> Tasks -> Implement -> Validate -> Owner Review -> Git Checkpoint`

Related work MUST be consolidated into cohesive phase deliverables rather than creating a separate
spec for every minor feature. Specs MUST stay concise, outcome-focused, and proportional to the
7-12 day window. Routine, low-risk implementation tasks within an approved phase MUST NOT be
blocked by unnecessary approval gates.

*Rationale*: Consolidated, lightweight specs reduce rework and AI overhead while keeping design,
contracts, and validation aligned.

### II. Modular Monorepo & Contract-First Boundaries

EnergyIQ MUST be organized as a single modular monorepo with clean service boundaries. Before
cross-service or frontend-backend implementation begins, interfaces MUST be committed as versioned
contracts:

- REST APIs via OpenAPI specifications.
- Real-time WebSocket messages via versioned typed event envelopes carrying simulation timestamp,
  run/seed metadata, and explicit data provenance tags.
- Forecasting, anomaly detection, and optimization payloads via shared schemas.
- Bounded MCP tool inputs, outputs, and error shapes via strict JSON schemas.

Breaking contract changes MUST increment the contract version and update producer and consumer
tests in the same change set. Internal services MUST communicate through declared interfaces, not
shared mutable state or undocumented database shortcuts.

*Rationale*: Contract-first boundaries keep React/TypeScript, Java 21/Spring Boot, Python/FastAPI,
and MCP integration decoupled and maintainable.

### III. Deterministic, Physically Consistent Simulation & Data Honesty (NON-NEGOTIABLE)

Energy simulation runs MUST be deterministic where appropriate and reproducible: identical
scenario definitions, configuration parameters, initial state, and random seed MUST yield
identical state trajectories and aggregate metrics. Simulation logic MUST enforce physically
consistent calculations with explicit units, conversion rules, transparent assumptions, and
energy conservation validation at every timestep (including non-negative loads/generation,
storage state-of-charge bounds, round-trip efficiency, power limits, and ramp constraints).

All UI views, API payloads, WebSocket frames, exports, and MCP tool responses MUST clearly
distinguish:

- Simulated data
- Historical data
- Predicted data
- Externally sourced data
- Optimized recommendations

Simulated or synthetic values MUST NEVER be represented as live physical utility or sensor
telemetry.

*Rationale*: Technical credibility in an energy digital twin depends on mathematical integrity,
reproducibility, and truthful provenance.

### IV. Measurable Applied AI & Optimization

Applied AI and optimization components MUST prioritize rigor and transparency:

- Reproducible model training and evaluation with strict separation of training and evaluation data.
- Comparison of forecasting models against simple, reproducible baselines (e.g., persistence or
  seasonal naive) using logged quantitative accuracy metrics.
- Transparent optimization objectives, constraints, baseline-versus-optimized comparisons,
  constraint-violation counts (target zero), and solve-time reporting.
- Bounded MCP integration for read/analyze/simulate workflows grounded in actual system state.
- Provider-independent LLM integration where practical; core application functionality MUST NOT
  require paid LLM API access.
- Graceful degradation when AI, forecasting, optimization, or external LLM services are
  unavailable.

Performance claims and portfolio highlights MUST trace directly to recorded, reproducible runs.
Fabricated, cherry-picked, or unmeasured AI claims are prohibited.

*Rationale*: Empirical baselines, physical constraints, and honest degradation distinguish applied
AI engineering from fragile demo wrappers.

### V. Security, Accessibility & Testing by Design

Correctness, security, and accessibility MUST be built into every milestone and never traded away
to accelerate delivery:

- **Security**: Validate all external inputs; enforce HTTPS/WSS in deployed environments;
  restrict CORS and WebSocket origins explicitly; keep PostgreSQL and internal AI services on
  private networking without unnecessary public exposure; manage secrets exclusively via secure
  environment configuration (zero committed secrets); expose health checks, resource limits,
  timeouts, and rate limiting on public endpoints; emit structured logs without sensitive data;
  run dependency and security scanning in CI.
- **Accessibility**: Target WCAG 2.1 AA fundamentals—semantic structure, keyboard operability,
  visible focus states, sufficient contrast, non-color-only state encoding, and
  `prefers-reduced-motion` support.
- **Testing**: Maintain automated regression tests covering simulation invariants, determinism,
  contract compatibility, AI/optimizer baselines, Flyway migrations, API/WebSocket behavior,
  and Playwright browser/visual regression tests (including loading, empty, error, stale-data,
  disconnected WebSocket, and reduced-motion states). Test results MUST NEVER be fabricated.

*Rationale*: Reliable, secure, and inclusive engineering validates senior-level craft.

### VI. Pragmatic Simplicity, Portability & Cost Discipline

Favor the simplest architecture that credibly delivers EnergyIQ's goals (YAGNI). Do NOT introduce
Kubernetes, unnecessary microservices, distributed message brokers, or complex infrastructure
unless a documented requirement and accepted ADR justify the cost and complexity.

Maintain cloud portability through standard Docker containers, provider-independent contracts,
standard PostgreSQL, environment-based configuration, portable Flyway migrations, minimal
provider-specific application code, and documented deployment procedures. Prioritize free-tier
hosting and minimize recurring infrastructure costs. Develop and validate the application locally
before deployment. Evaluate actual hosting costs during Phase 7 (do not assume Railway or other
hosting services will necessarily be free). Design simulation workloads to avoid unnecessary
continuous compute when no users are active. No billable resources may be provisioned without
explicit owner approval.

*Rationale*: Lean, portable architecture maximizes reliability, velocity, and cost efficiency.

### VII. Original, Simulation-Driven Visual Craft

The frontend MUST establish an original, engineering-oriented visual identity tailored to energy
monitoring and optimization—avoiding generic AI-generated SaaS dashboard aesthetics (excessive
rounded cards, unnecessary gradients, decorative badges, excessive glassmorphism, random
animations, artificial metrics, misleading real-time indicators, or non-functional elements).

- Maintain root-level `DESIGN.md` as the authoritative visual design reference (preliminary in
  Phase 0; detailed component specs refined in Phase 2).
- **Hallmark is intentionally excluded.** Do NOT install Hallmark, search for replacement
  design-agent skills, or introduce additional AI design dependencies.
- Use `https://rides.jurajmajerik.com/map` strictly as conceptual inspiration for interactive,
  engineering-driven visualization—MUST NOT reproduce its branding, source code, or visual design.
- Prioritize a map-first interactive digital twin with strong hierarchy, restrained meaningful
  color, high information density without clutter, and responsive desktop/tablet/mobile layouts.
- Drive animations strictly from actual simulation state; never invent independent movement or
  operational values.
- Validate visual quality through Playwright browser tests, visual regression screenshots,
  responsive layout inspection, and accessibility validation.

*Rationale*: Disciplined, domain-authentic visualization and direct automated visual checks produce
a memorable flagship product without extra AI-tool bloat.

## Technology Stack & Platform Standards

Implementation milestones MUST use the following approved stack unless amended via ADR and
constitution update. Visualization and query libraries SHOULD be adopted based on actual product
requirements rather than unnecessary framework sprawl.

| Layer / Concern | Approved Technology | Mandatory Standard / Note |
|---|---|---|
| Frontend | React + TypeScript + Vite | Node.js 24 LTS + `npm` with committed `package-lock.json`; Tailwind CSS or equivalent maintainable styling; Apache ECharts for analytical charts; appropriate SVG/Canvas/map rendering for the digital twin; TanStack Query where beneficial; Playwright for browser and visual regression testing. |
| Backend | Java 21 LTS + Spring Boot | Temurin 21 (`JAVA_HOME` pinned explicitly); Maven Wrapper (`./mvnw`); Spring Data JPA; PostgreSQL; Flyway migrations; REST APIs; WebSocket real-time transport; Spring Boot Actuator; OpenAPI documentation. |
| Applied AI & Optimization | Python 3.12 + FastAPI | `uv` for environment/dependency management (do not use system Python 3.14 or Python 3.9 `pip`); NumPy & pandas where required; scikit-learn for forecasting/anomaly detection; Google OR-Tools for optimization; reproducible baseline evaluation; MCP integration; provider-independent optional LLM integration. |
| Infrastructure & Quality | Docker + Compose, GitHub Actions | OpenTelemetry where beneficial; structured application logging (no sensitive data); automated testing; dependency and security scanning; environment-based configuration; reproducible builds. |

## Deployment Architecture & Cost Governance

The approved target deployment architecture for the initial release is:

| Component | Target Platform |
|---|---|
| React frontend | Vercel |
| Spring Boot backend | Railway |
| Python FastAPI service | Railway |
| PostgreSQL database | Railway |
| Local development | Docker Compose |
| CI/CD | GitHub Actions |

**Deferred (not mandatory for initial release)**: AWS and Terraform are explicitly deferred. No
governance rule requires AWS CLI, Terraform, or OpenTofu for initial delivery or CI.

Mandatory deployment security and cost controls:

- Enforce HTTPS and secure WebSocket (`wss://`) endpoints.
- Configure restricted CORS and WebSocket origin validation.
- Keep PostgreSQL and internal AI services on private networking; do not publicly expose internal
  services unnecessarily.
- Manage secrets securely via platform environment variables (zero committed secrets).
- Configure application health checks, resource limits, timeouts, and rate limiting on public
  endpoints.
- Emit structured logs free of credentials, tokens, or sensitive payloads.
- Prioritize free-tier hosting and minimize recurring infrastructure costs. Develop and validate
  the application locally before deployment. Evaluate actual hosting costs during Phase 7; do not
  assume Railway or other hosting services will necessarily be free.
- Design simulation workloads to avoid unnecessary continuous compute when no users are active, and
  do not provision billable resources without explicit owner approval.
- For local Docker Compose development, use an isolated EnergyIQ project, preserve existing host
  containers/volumes/networks/images, verify port availability before binding, and prefer
  localhost-only bindings for services that do not require external access.

## Development Roadmap & Workflow

Subsequent development is organized into consolidated phases delivering meaningful, demonstrable
progress without creating separate specs for minor features:

| Phase | Scope |
|---|---|
| **Phase 0 — Governance and readiness** | Constitution, agent instructions, preliminary `DESIGN.md`, `README.md`, `.gitignore`, and environment checks. |
| **Phase 1 — System architecture and foundation** | Product specification, architecture, ADRs, monorepo structure, service contracts, database design, and development scaffolding. |
| **Phase 2 — Frontend and digital twin** | Application shell, design system refinement, interactive campus visualization, energy assets, and responsive interfaces. |
| **Phase 3 — Simulation and real-time streaming** | Deterministic energy simulation, scenario controls, WebSocket communication, persistence, and historical playback. |
| **Phase 4 — Applied AI and forecasting** | Data pipelines, demand forecasting, anomaly detection, baseline evaluation, and analytical visualization. |
| **Phase 5 — Optimization and AI integration** | Energy optimization (OR-Tools), baseline comparisons, recommendations, MCP tools, and grounded provider-independent AI explanations. |
| **Phase 6 — Engineering reliability** | Security hardening, regression testing, accessibility, performance, observability, and integration validation. |
| **Phase 7 — Deployment and portfolio presentation** | Vercel/Railway deployment, GitHub Actions release checks, public demonstration, architecture docs, measured results, and GitHub presentation. |

Significant architectural decisions MUST be recorded as concise ADRs under `docs/adr/`.

Every validation report MUST cite exact commands run, observed results/exit codes, measured
metrics, and any unverified, blocked, or deferred items.

**Approval boundaries**: Routine, low-risk tasks inside an approved phase proceed without extra
gates. Explicit owner approval IS required before:

1. Destructive operations (data/branch deletion, history rewrite, dropping non-scratch state).
2. Accessing sensitive credentials or personal data.
3. Installing external/global dependencies or tools not already approved.
4. Provisioning billable infrastructure, connecting billing accounts, or executing external
   deployments.
5. Significant architectural changes (deviations from this constitution or approved stack).
6. Weakening sandbox restrictions, security controls, or CI gates.

## Governance

- **Supremacy**: This constitution supersedes informal habits, ad-hoc prompts, and generated
  scaffolding defaults. Conflicts between specs, plans, tasks, ADRs, or guidance files and this
  constitution MUST be surfaced and resolved rather than silently overridden.
- **Agent Guidance Synchronization**: `AGENTS.md` (cross-agent guide) and `GEMINI.md`
  (Antigravity/Gemini runtime guide) MUST remain synchronized with this constitution whenever
  principles, approved stack, deployment targets, or verified environment facts change.
- **Complexity Justification**: Deviations from approved stack or simplicity rules MUST be
  justified in the plan's Complexity Tracking table or an accepted ADR documenting simpler
  rejected alternatives.
- **Amendment Procedure**: Amendments require: (1) rationale and change summary, (2) semantic
  version bump classification, (3) owner approval, (4) synchronization across `AGENTS.md`,
  `GEMINI.md`, and affected specs/plans, and (5) updating `Last Amended` (`YYYY-MM-DD`). Any
  temporary Sync Impact Report HTML comments generated during amendment MUST be removed before
  committing.
- **Versioning Policy**: Semantic versioning (`MAJOR.MINOR.PATCH`):
  - **MAJOR**: Backward-incompatible removal or redefinition of core principles, mandatory tools,
    or deployment/governance mandates.
  - **MINOR**: Addition of a new principle/section or materially expanded mandatory guidance.
  - **PATCH**: Non-semantic clarifications, wording improvements, environment notes, or typo fixes.
- **Compliance Review**: Check constitution alignment during `/speckit-plan`, at each phase
  validation/owner review checkpoint, and before Phase 7 public presentation.

**Version**: 2.0.1 | **Ratified**: 2026-12-21 | **Last Amended**: 2026-12-21
