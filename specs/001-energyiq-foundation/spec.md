# Feature Specification: EnergyIQ Phase 1 — Architecture & Runnable Foundation

**Feature Branch**: `001-energyiq-foundation`

**Created**: 2026-12-22

**Status**: Draft — Pending Owner Approval

**Input**: Consolidated Phase 1 brief for **EnergyIQ — Gautam University Energy Digital Twin** (Phase 1 establishes the canonical product foundation, modular application structure, persistent campus seed catalog, shared interface contracts, health/readiness diagnostics, automated checks, and local development workflow — without prematurely implementing Phases 2–7 features).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Explore the Canonical Campus Model & Provenance (Priority: P1)

A facilities planner or technical reviewer opens EnergyIQ and views the foundational catalog of
the fictional **Gautam University** campus—its buildings, solar arrays, battery storage, EV
charging hubs, utility grid connection, electrical feeders, and starter scenarios—with every item
explicitly labeled as simulated reference data so there is zero ambiguity that the campus is
fictional and simulated.

**Why this priority**: The campus domain model, physical units, and truthful provenance form the
backbone for every subsequent phase (digital twin map, simulation engine, forecasting,
optimization, and assistant).

**Independent Test**: Load the seeded campus catalog through the application interface or query
endpoint and confirm all expected asset categories, distribution connections, physical ratings with
explicit units, starter scenarios, and `SIMULATED` provenance labels are returned consistently and
identically across fresh database initializations.

**Acceptance Scenarios**:

1. **Given** a freshly initialized EnergyIQ system with seeded reference data, **When** a user or
   reviewer views the campus overview, **Then** the application identifies the campus as
   **Gautam University (Fictional — Simulated Data)** and lists all seeded assets grouped by type
   (academic, residence, library, research, administrative, solar, battery storage, EV charging, and
   utility grid connection) along with explicit physical units and electrical feeder links.
2. **Given** a user requests details for a specific seeded asset by identifier, **When** the asset
   exists, **Then** its rated capacity/limits, operating bounds, connected assets, and provenance
   label are returned accurately; **When** the identifier does not exist, **Then** a clear
   structured not-found error is returned without leaking internal stack traces.
3. **Given** a user opens the application landing view in Phase 1, **When** scanning visible
   controls, **Then** every displayed control performs an implemented action (such as refreshing
   status or inspecting asset/scenario metadata), and unbuilt controls for future phases (live
   playback, forecasting, optimization, assistant) are hidden.

---

### User Story 2 - Observe System Health & Graceful Degradation (Priority: P1)

A developer, operator, or reviewer inspects the live health and readiness status of EnergyIQ's
application shell, core backend service, persistent data store, and downstream analytics service—
and sees truthful status feedback including degraded mode when the optional analytics service is
temporarily unavailable.

**Why this priority**: Multi-service resilience and honest operational status are foundational
before adding real-time streaming, ML inference, or optimization calls.

**Independent Test**: Start the full stack and confirm all components report healthy; then stop
only the downstream analytics service and confirm the core platform stays responsive, continues
serving campus catalog reads, and reports the analytics service as unavailable/degraded rather than
crashing or hanging indefinitely.

**Acceptance Scenarios**:

1. **Given** all core components are running and reachable, **When** a user opens the system status
   view or checks readiness, **Then** the application displays healthy status, service roles,
   response latency, and check timestamp—marking all data as operational status without confusing
   it with live physical grid telemetry.
2. **Given** the downstream analytics service is stopped or exceeds its timeout threshold, **When**
   a user requests system readiness or campus catalog data, **Then** campus catalog reads continue
   to succeed, and overall system status clearly indicates degraded analytics connectivity within
   the configured timeout window with a clear retryable message.
3. **Given** the core backend is unreachable from the browser, **When** a user loads the landing or
   status view, **Then** the interface transitions cleanly from loading state to an accessible
   error state with an explicit retry action instead of showing stale values as healthy.

---

### User Story 3 - Start Locally & Validate Quality Deterministically (Priority: P2)

A solo developer or recruiter reviewer follows a single documented workflow to start the isolated
local stack (without disrupting unrelated host workloads or ports), initialize the schema from
scratch, run automated checks across every layer, and rely on continuous integration to catch
regressions on every change.

**Why this priority**: Reproducible local startup and automated verification protect delivery speed
and quality across Phases 2–7.

**Independent Test**: Run the documented local check commands and CI validation jobs on a clean
checkout and confirm deterministic initialization, passing baseline checks, clean configuration
error messages when required settings are missing, and zero port conflicts with reserved host
services.

**Acceptance Scenarios**:

1. **Given** a developer copies the example environment template and runs the documented local
   startup workflow, **When** services initialize, **Then** the persistent store migrates and seeds
   cleanly once, re-running startup is idempotent (no duplicate assets), and all services bind only
   to localhost on non-conflicting ports (preserving host port `3000`).
2. **Given** a developer or automated pipeline runs the foundation verification suite, **When** unit,
   schema, contract, lint, type, and browser smoke checks execute, **Then** every check produces a
   clear pass/fail exit code without requiring paid external services or cloud accounts.
3. **Given** a required configuration value is missing or malformed at startup, **When** a service
   boots, **Then** it fails fast with an explicit, secret-free diagnostic message.

---

### User Story 4 - Develop Against Shared Versioned Contracts (Priority: P2)

Engineers building subsequent phases (digital twin UI, real-time simulation streaming, forecasting,
optimization, and assistant tools) work against a single committed set of versioned interface
contracts covering current foundation endpoints and reserved shapes for future phases.

**Why this priority**: Contract-first boundaries prevent cross-language drift before implementation
accelerates in Phases 2–5.

**Independent Test**: Validate every committed interface specification with automated schema/syntax
validation tools and verify the running services match the declared foundation contract payloads
and error formats.

**Acceptance Scenarios**:

1. **Given** a contributor inspects the repository contracts directory, **When** reviewing
   interface definitions, **Then** versioned schemas exist for public core APIs, internal analytics
   service APIs, future real-time streaming snapshots, future forecasting/optimization payloads, and
   future bounded assistant tool definitions—with explicit units and provenance fields defined.
2. **Given** a contract change introduces invalid schema syntax or omits required metadata, **When**
   automated checks run, **Then** validation fails and blocks integration before runtime code drifts.

---

### Edge Cases

- **Empty or unmigrated database**: Service readiness MUST report unhealthy/not-ready (never silently
  serve empty data as a successful campus state).
- **Repeated startup / migration re-run**: Seed data MUST be idempotent—restarting services MUST
  NOT duplicate buildings, assets, feeders, or scenarios.
- **Invalid or malformed identifiers / query parameters**: Reject with standardized structured
  validation error (`400`/`404`) and correlation identifier—no raw stack traces or internal paths.
- **Analytics service unreachable, returning malformed payload, or hanging**: Core platform MUST
  time out cleanly, return a degraded status marker, and keep campus catalog endpoints healthy.
- **Port conflict on developer machine (including occupied port `3000`)**: Local workflow MUST
  avoid host port `3000`, bind local services to loopback addresses only, and provide a documented
  pre-flight port check.
- **Missing or invalid CORS origin**: Disallowed cross-origin requests MUST be rejected rather than
  falling back to wildcard access with credentials.
- **Reduced motion enabled**: Status/loading indicators and transitions in the foundation shell
  MUST honor `prefers-reduced-motion: reduce`.
- **No external network / no paid LLM API keys**: Full Phase 1 functionality, tests, and local
  startup MUST work without outbound cloud API calls or paid keys.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST define and seed a canonical fictional **Gautam University** campus
  containing at least one asset in every core category: academic buildings, student residences,
  university library, research facilities, administrative buildings, solar PV arrays, battery
  energy storage (BESS), EV charging stations, and a utility grid interconnection.
- **FR-002**: System MUST model directed electrical distribution links connecting the utility grid,
  generation, storage, EV charging, and building assets into a single connected microgrid graph
  with explicit capacity limits and units.
- **FR-003**: System MUST provide explicit physical units and operating bounds on every seeded
  energy asset (e.g., rated peak load `kW`, solar peak capacity `kW`, battery capacity `kWh`,
  max charge/discharge power `kW`, SoC min/max `%`, round-trip efficiency, EV charger count and
  max power `kW`, grid import/export capacity `kW`).
- **FR-004**: System MUST seed starter scenario definitions representing canonical operating
  profiles (at minimum: Normal Weekday, Weekend Operation, Summer Heatwave, High EV Demand,
  Reduced Solar, Peak Pricing, and Optimized Battery target definition) with deterministic seeds
  and explicit duration/timestep defaults—clearly labeled as simulation definitions, not live runs.
- **FR-005**: System MUST expose read-only catalog endpoints to retrieve campus metadata, list and
  filter energy assets by category, inspect individual asset details with connected links, and list
  seeded scenarios.
- **FR-006**: Every campus, asset, link, and scenario payload MUST include an explicit provenance
  classification (`SIMULATED` for fictional campus baseline definitions) and a schema/contract
  version identifier.
- **FR-007**: System MUST expose liveness and readiness diagnostics for both core backend and
  analytics service, plus an aggregated system-status endpoint showing dependency states (database
  and analytics service), check timestamp, and latency, degrading gracefully when the analytics
  service is unavailable or times out.
- **FR-008**: System MUST propagate and return a correlation identifier on every request across
  browser-to-backend and backend-to-analytics calls and emit structured, secret-free diagnostic
  logs containing that identifier.
- **FR-009**: System MUST return a consistent structured error payload (`code`, `message`,
  `timestamp`, `correlationId`, optional field errors) for client and server errors without
  exposing stack traces or secrets.
- **FR-010**: System MUST provide a clean, responsive, accessible landing shell that displays
  Gautam University's identity and `SIMULATED` provenance banner, live service readiness/degraded
  status, and read-only campus asset/scenario catalog summaries—with loading, empty, error,
  and degraded states implemented, and zero unimplemented future-phase controls visible.
- **FR-011**: System MUST commit single-source-of-truth, versioned interface contracts covering
  Phase 1 foundation REST APIs (public core API and internal analytics API) plus reserved v1 draft
  schemas for Phase 3 real-time WebSocket snapshots, Phase 4–5 forecast/optimization payloads, and
  Phase 5 bounded MCP tools—each enforcing explicit units and provenance fields.
- **FR-012**: Database schema creation and reference seeding MUST execute automatically and
  idempotently through versioned migrations, preventing duplicate rows on repeat startup.
- **FR-013**: Repository MUST include an isolated local multi-service orchestration definition
  plus a safe environment variable template containing zero real secrets, binding local services to
  loopback addresses and avoiding occupied host ports.
- **FR-014**: Repository MUST include an automated continuous integration workflow validating
  contracts, web lint/typecheck/unit/build, core backend compile/tests, analytics service
  lint/tests, database migration integration check, basic security/dependency hygiene, and
  container build verification (without deploying or pushing images).

### Non-Functional Requirements

- **NFR-001 (Data Honesty)**: Every user-facing view and payload MUST explicitly denote Gautam
  University as fictional and baseline records as `SIMULATED`; no wording may imply real-world
  utility or sensor telemetry.
- **NFR-002 (Security by Design)**: Validate all inputs; enforce explicit configurable CORS origins
  (no credentialed wildcards); commit zero credentials or secrets; restrict exposed diagnostic
  metadata to safe health/info summaries; keep internal analytics service non-public by default in
  deployment configuration; run non-root container users.
- **NFR-003 (Accessibility)**: Landing shell MUST meet WCAG 2.1 AA fundamentals: semantic landmarks,
  keyboard-navigable controls, visible focus indicators, readable contrast, non-color-only status
  encoding (text + icon/shape), and `prefers-reduced-motion` compliance.
- **NFR-004 (Portability & Cost)**: All services run locally without paid cloud resources, paid
  LLM keys, or provider-specific SDK lock-in. Container images MUST use slim, multi-stage builds
  respecting limited local disk headroom (`44 GiB` available reported in Phase 0).
- **NFR-005 (Reliability & Timeouts)**: Outbound core-to-analytics health/status checks MUST enforce
  bounded connect/read timeouts (default ≤ 2 s) so a stalled downstream service cannot block core
  requests.
- **NFR-006 (Maintainability)**: Clear modular separation between web UI, authoritative core
  backend, and analytics service; typed interfaces end-to-end; automated checks reproducible from
  documented commands.

### Architecture Constraints

- Respect `.specify/memory/constitution.md` (`v2.0.1`), `AGENTS.md`, `GEMINI.md`, and `DESIGN.md`.
- Core backend is the sole owner of the persistent database schema, migrations, and domain state;
  analytics service does NOT connect directly to the database.
- Do NOT introduce Kubernetes, Kafka/brokers, Redis, vector databases, AWS, Terraform, Hallmark,
  or paid external APIs.
- Use project-local Node.js `v24.22.3` (`.tools/node/bin`), Java 21 LTS (Temurin), Python 3.12
  (`uv`), and host-executed Docker (`energyiq` Compose project, `open-webui:3000` untouched).

### Phase 1 Deliverables

1. Canonical documentation: `docs/PRODUCT.md`, `docs/ROADMAP.md`, `docs/PROJECT.md`,
   `docs/PROGRESS.md`, and initial ADRs (`docs/adr/0001`–`0003`).
2. Spec Kit artifacts under `specs/001-energyiq-foundation/` (`spec.md`, `checklists/`, `plan.md`,
   `research.md`, `data-model.md`, `contracts/README.md`, `quickstart.md`, `tasks.md`).
3. Root single-source-of-truth versioned contracts under `contracts/`.
4. Modular monorepo scaffolding (`apps/web/`, `services/core-api/`, `services/ai-engine/`).
5. Versioned PostgreSQL migrations + idempotent Gautam University seed data.
6. Local Docker Compose stack (`docker-compose.yml`, slim Dockerfiles, `.env.example`).
7. Responsive, accessible Phase 1 foundation UI shell with live status and campus catalog.
8. Automated test suites (unit, slice/contract, migration integration, frontend smoke) and
   `.github/workflows/ci.yml`.

### Key Entities

- **Campus**: Represents the fictional site (`Gautam University`), timezone, location label
  (clearly marked fictional), currency/tariff unit metadata, and provenance classification.
- **EnergyAsset**: Represents a physical-model element belonging to a campus—buildings (academic,
  residence, library, research, administrative), solar arrays, battery storage systems, EV charging
  stations, and utility grid interconnection—with category, schematic coordinates (reserved for
  Phase 2 twin layout), rated capacities, physical bounds, explicit SI units, and provenance tag.
- **DistributionLink**: Directed electrical feeder edge connecting source and target assets with
  rated transfer capacity (`kW`), line loss factor, and voltage/tier label.
- **ScenarioDefinition**: Reusable simulation configuration specifying scenario key, name,
  description, deterministic seed, timestep duration (minutes), horizon (hours), key multipliers
  (load, solar, EV, tariff), and whether battery optimization is enabled.
- **ServiceHealthSnapshot**: Transient (non-persisted) operational status record capturing service
  name, status (`UP`, `DEGRADED`, `DOWN`), latency (`ms`), checked timestamp, and safe detail note.
- **SimulationRun / AssetSnapshot *(reserved schema/contract boundary — Phases 2–3)***: Defined
  in reserved contracts only during Phase 1; tables implemented when simulation loop lands unless
  noted in `data-model.md` as reserved migration scope.

### Out of Scope (Explicitly Deferred to Phases 2–7)

- Interactive SVG campus map rendering, zoom/pan, animated power flows, and asset inspector drawer
  (Phase 2).
- Deterministic simulation tick engine, physical power-balance execution loop, play/pause/step/
  speed controls, WebSocket streaming, snapshot interpolation, and historical playback (Phase 3).
- Public dataset ingestion, ML forecasting models, anomaly detection, and baseline evaluation
  pipelines (Phase 4).
- OR-Tools optimization execution, baseline-vs-optimized schedules, MCP server tool runtime, and
  grounded LLM/Ollama assistant UI (Phase 5).
- Full rate-limiting tuning, load profiling, OpenTelemetry collector stack, and formal security/
  accessibility audit (Phase 6).
- Vercel/Railway live deployments, billing evaluation, public URL, and portfolio case studies
  (Phase 7).
- User authentication/accounts, multi-tenancy, real utility/SCADA connectors, or hardware control.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A clean initialization seeds **1** fictional campus (`Gautam University`), **>= 12**
  distinct energy assets spanning all **9** required categories (academic, residence, library,
  research, administrative, solar PV, BESS, EV charging, utility grid), **>= 11** connected feeder
  links forming a single reachable graph, and **7** starter scenario definitions—with **0**
  duplicate rows after repeated restarts.
- **SC-002**: **100%** of campus, asset, link, and scenario records exposed through APIs and UI
  carry an explicit provenance tag (`SIMULATED`) and explicit SI units where numerical ratings apply.
- **SC-003**: When the analytics service is stopped or unreachable, system readiness responds within
  **3 seconds** (timeout bounded) reporting `DEGRADED` status while **100%** of campus catalog read
  requests continue returning successful responses.
- **SC-004**: **100%** of committed interface contract files pass automated schema/syntax
  validation, and automated verification confirms live Phase 1 API responses conform to the
  declared contract definitions.
- **SC-005**: A reviewer sees zero broken, inert, or misleading controls on the landing view, and
  automated accessibility/contrast checks report **0** critical landmark, label, or focus issues
  across desktop and mobile viewports (including `prefers-reduced-motion`).
- **SC-006**: All automated foundation checks (contracts, web lint/typecheck/unit/build, core
  backend compile/tests, analytics lint/tests, and clean schema migration validation) complete with
  **0** failing checks and **0** paid external service dependencies.
- **SC-007**: Local multi-service startup runs in an isolated project namespace using loopback-only
  port bindings with **0** modifications or conflicts affecting host port `3000` (`open-webui`).

## Assumptions

- **No separate original prompt collection**: Because no prior EnergyIQ prompt files exist in the
  repository or session context, the `2026-12-22` owner brief is the canonical consolidated baseline;
  any future prompt deltas will be reconciled cleanly.
- **Single fictional campus**: Phase 1 models one fictional campus (`Gautam University`); multi-campus
  support is unnecessary overhead for a flagship portfolio project.
- **No authentication in Phase 1**: The application is a public read-only digital twin showcase
  (no PII, no real equipment control); mutating/assistant action safeguards arrive with Phases 3/5.
- **In-sandbox vs. host-executed database testing**: Because Docker daemon access stays restricted
  inside Antigravity's sandbox, Phase 1 provides both fast non-Docker slice/unit tests (runnable
  inside sandbox) and PostgreSQL/Flyway integration tests (runnable via owner terminal and GitHub
  Actions CI service containers).
- **Starter schematic coordinates**: Seeded assets store normalized 2D layout hints (`x`, `y` on a
  `0–1000` virtual campus grid) to prepare Phase 2's interactive SVG map without hardcoding real
  geographic GPS coordinates that might falsely imply a real university location.
