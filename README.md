# EnergyIQ

**An intelligent energy digital twin for real-time simulation, predictive analytics, and resource optimization.**

EnergyIQ brings distributed energy systems to life through an interactive digital twin, combining physics-informed simulation, real-time data streaming, machine learning, mathematical optimization, and agentic AI to support informed energy management decisions.

## Overview

Modern energy systems consist of interconnected assets—including buildings, solar installations, battery storage, electric vehicle charging stations, and utility grids. Understanding how these assets interact under changing operating conditions requires more than static reports and traditional monitoring dashboards.

EnergyIQ is designed to provide a unified, interactive environment for observing, simulating, forecasting, and optimizing energy systems.

The platform uses **Gautam University**, a fictional university campus, as a representative microgrid environment where energy demand, renewable generation, storage capacity, weather conditions, and electricity pricing interact dynamically.

Its objective is to help users understand not only what is happening within an energy system, but also what may happen next and which operational decisions could improve its performance.

## The Problem

Energy management involves several interconnected challenges:

- Electricity demand fluctuates with occupancy, weather, and operational schedules.
- Renewable energy generation is variable and difficult to predict.
- Battery storage must balance capacity, charging constraints, and electricity costs.
- Electric vehicle charging introduces additional and potentially unpredictable demand.
- Peak electricity consumption can significantly increase operating costs.
- Traditional dashboards often describe current conditions without explaining future outcomes or evaluating alternative decisions.

EnergyIQ addresses these challenges through an integrated simulation and decision-support platform.

## Core Capabilities

### Interactive Energy Digital Twin

A map-first visualization of Gautam University's energy infrastructure, designed to make complex energy relationships understandable through an interactive spatial experience.

- Building-level energy consumption.
- Solar energy generation.
- Battery energy storage and state of charge.
- Electric vehicle charging infrastructure.
- Utility grid connections.
- Animated, directional energy flows.
- Individual asset inspection and operational metrics.

### Real-Time Energy Simulation

A deterministic simulation engine designed to model the behavior of interconnected energy assets under varying operating conditions.

- Physically consistent energy balance.
- Time-dependent electricity demand.
- Weather-dependent solar generation.
- Battery charging and discharging constraints.
- Grid electricity import and export.
- Electricity tariffs and operating cost estimation.
- Reproducible simulation scenarios.
- Simulation playback and speed controls.

Real-time state updates are delivered through WebSockets, with frontend interpolation providing smooth visual transitions between authoritative backend snapshots.

### Predictive Analytics and Machine Learning

A dedicated machine learning service designed to anticipate energy demand and identify unusual operating patterns.

- Short-term electricity demand forecasting.
- Solar generation forecasting.
- Energy consumption anomaly detection.
- Historical data analysis.
- Baseline model comparisons.
- Time-aware model evaluation.
- Forecast visualization and performance metrics.

Model performance is evaluated using reproducible experiments and appropriate metrics rather than relying solely on AI-generated predictions.

### Intelligent Energy Optimization

A constrained optimization engine designed to evaluate alternative energy management strategies.

- Battery charging and discharging schedules.
- Peak electricity demand reduction.
- Electricity cost optimization.
- Renewable energy utilization.
- Flexible EV charging strategies.
- Baseline-versus-optimized scenario comparisons.

Optimization results are evaluated against physical constraints and measurable operational outcomes.

### Agentic AI and Decision Support

A bounded AI assistant designed to translate complex energy data into understandable, actionable insights.

- Explain current campus energy conditions.
- Retrieve simulation results and forecasts.
- Identify and explain abnormal consumption patterns.
- Compare alternative operating scenarios.
- Request optimization analysis.
- Explain recommendations, assumptions, and trade-offs.

Model Context Protocol (MCP) provides structured access to application capabilities, enabling grounded AI interactions while preserving deterministic business logic and application security.

Core simulation, forecasting, and optimization capabilities are designed to operate independently of paid LLM services.

## Representative Use Cases

| Scenario | Objective |
|---|---|
| Peak demand management | Identify periods of high electricity demand and evaluate reduction strategies. |
| Renewable energy utilization | Understand how solar generation offsets campus electricity consumption. |
| Battery scheduling | Determine when stored energy should be charged or discharged. |
| Heatwave simulation | Evaluate the impact of increased cooling demand on campus infrastructure. |
| EV charging management | Analyze the impact of simultaneous vehicle charging on grid demand. |
| Electricity cost optimization | Compare operating strategies under variable electricity tariffs. |
| Anomaly detection | Identify unusual energy consumption patterns requiring investigation. |
| Scenario comparison | Measure differences between baseline and optimized operating conditions. |

## System Architecture

EnergyIQ follows a modular architecture that separates interactive visualization, authoritative simulation, data persistence, machine learning, and intelligent decision support.

```mermaid
flowchart TD
    U[User] --> FE[React Interactive Digital Twin]
    FE <-->|REST API / WebSocket| BE[Spring Boot Application]
    BE --> SIM[Deterministic Simulation Engine]
    BE --> SC[Scenario Management]
    BE --> DB[(PostgreSQL)]
    BE <-->|Service API| AI[Python FastAPI Service]
    AI --> ML[Forecasting and Anomaly Detection]
    AI --> OPT[Constrained Optimization]
    DATA[Historical and External Data] --> AI
    AI --> MCP[Bounded MCP Tools]
    MCP <--> LLM[AI Decision Support]
    SIM --> BE
    SC --> SIM
```

The simulation engine remains the authoritative source of campus state. Machine learning and optimization workloads operate outside the real-time simulation loop to preserve responsiveness and predictable system behavior.

AI-generated recommendations do not directly control physical infrastructure or bypass application-level constraints.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Visualization | Apache ECharts, interactive map rendering |
| Backend | Java 21, Spring Boot |
| Real-Time Communication | WebSocket, REST |
| Database | PostgreSQL |
| Persistence | Spring Data JPA, Flyway |
| Machine Learning | Python, scikit-learn, NumPy, pandas |
| AI Service | FastAPI |
| Optimization | Google OR-Tools |
| Agentic AI | Model Context Protocol (`mcp==1.30.0`, local stdio server; excluded from HTTP runtime container), provider-independent LLM adapter (GroqCloud optional, deterministic fallback) |
| API Documentation | OpenAPI |
| Testing | JUnit, pytest, Playwright |
| Containerization | Docker, Docker Compose |
| CI/CD | GitHub Actions |
| Observability | Spring Boot Actuator, structured logging, OpenTelemetry |
| Target Deployment | Vercel, Railway |

## Engineering Principles

### Deterministic Simulation

Simulation results should be reproducible under equivalent initial conditions, inputs, and random seeds. Energy conservation and physical operating constraints are treated as fundamental domain requirements.

### Data Transparency

EnergyIQ explicitly distinguishes between simulated values, historical measurements, predicted values, external observations, and optimized recommendations.

### Separation of Concerns

Real-time simulation, machine learning, optimization, visualization, and AI orchestration maintain clear responsibility boundaries.

### Measurable AI

Forecasting models and optimization strategies are evaluated against meaningful baselines using reproducible metrics and documented assumptions.

### Secure AI Integration

AI interactions are bounded by structured tools, validated inputs, explicit authorization, and application-level constraints.

### Reliability and Accessibility

The platform prioritizes automated testing, predictable failure handling, responsive interfaces, accessible visualization, and observable system behavior.

### Cloud Portability

Standard containers, PostgreSQL, documented service contracts, and environment-based configuration minimize infrastructure coupling and support future deployment flexibility.

## Data and Model Strategy

EnergyIQ is designed to combine synthetic simulation scenarios with relevant public energy and weather datasets.

Candidate data sources include:

- Building Data Genome Project 2.
- U.S. Department of Energy building energy load profiles.
- U.S. Energy Information Administration electricity datasets.
- Open-Meteo weather data.
- Public electricity tariff information.

Datasets will be evaluated for licensing, relevance, completeness, and suitability before integration.

Forecasting experiments will use time-aware evaluation to prevent temporal data leakage, with model performance compared against appropriate statistical baselines.

## Deployment Architecture

The planned deployment architecture separates the frontend, application backend, machine learning service, and database while preserving a consistent local development environment.

| Component | Target Environment |
|---|---|
| Interactive frontend & API gateway | Cloudflare Workers (`apps/web/worker.ts` + static assets, Cloudflare Access JWT) *(initial plan evaluated Vercel)* |
| Spring Boot application | Railway (private origin behind `X-EnergyIQ-Origin-Auth`) |
| Python AI service | Railway (private networking only) |
| PostgreSQL | Railway (single-owner Flyway migrations `V1`–`V7`) |
| Local development | Docker Compose (`energyiq` stack + optional observability overlay) |
| Continuous integration | GitHub Actions (`ci.yml`) |

```mermaid
flowchart LR
    USER[Browser] --> EDGE[Cloudflare Worker Gateway]
    EDGE <-->|HTTPS + Origin Auth| API[Spring Boot Core API]
    subgraph Railway
        API <--> PY[Python AI Engine]
        API <--> PG[(PostgreSQL)]
    end
```

## Development Methodology

EnergyIQ follows Specification-Driven Development using GitHub Spec Kit.

The development process emphasizes clearly defined requirements, architecture decisions, incremental implementation, automated validation, and maintainable documentation.

```text
Specification
    ↓
Architecture and Planning
    ↓
Implementation
    ↓
Automated Validation
    ↓
Engineering Review
    ↓
Versioned Release
```

This approach supports controlled AI-assisted development while maintaining engineering accountability and traceability between requirements, implementation, and test evidence.

## Development Roadmap

| Phase | Milestone | Status |
|---|---|---|
| 0 | Engineering governance and development foundation | Complete |
| 1 | System architecture and application foundation | Accepted (local PG 16 & hosted CI `50988006272`) |
| 2 | Interactive 3D campus digital twin & seasonal weather sync | Implemented & locally accepted (`V3`–`V5`, 14 assets, 20 zones) |
| 3 | EV fleet simulation, 1 Hz WebSocket streaming & Meshopt GLBs | Implemented & locally accepted (`26` ports, `724` draw calls) |
| 4 | Data engineering, ML forecasting & anomaly detection | Implemented & re-qualified (`SIMULATED`, authoritative `phase4-v2.0.0`; archived `v1.0.0`) |
| 5 | OR-Tools optimization, bounded Advisor & stdio MCP | Implemented & locally accepted (`mcp==1.30.0` local stdio only) |
| 6 | Security, reliability & observability hardening | Implemented (`V6`/`V7` proposals & durable controls, `X-Session-Token`, Grafana/Loki overlay) |
| 7 | Cloud qualification & *Inside EnergyIQ* case study | Local Gate A + `SYS-01..10` qualified locally; host `61/61` Java, PG16 `V7` IT & live staging QA pending |

## Engineering Inspiration

EnergyIQ draws conceptual inspiration from interactive simulation systems such as [Rides](https://rides.jurajmajerik.com/map), particularly the architectural separation between authoritative simulation state and smooth client-side visualization.

EnergyIQ is an independent project with its own domain model, architecture, campus design, implementation, and visual identity.

## Project Scope

EnergyIQ is an educational energy simulation and decision-support platform.

Gautam University is fictional. Simulated campus conditions do not represent the actual operations of an existing institution.

The platform is not intended to operate physical energy infrastructure, replace certified energy management systems, or provide safety-critical operational control.

## Project Status

EnergyIQ is implemented across the full monorepo (`apps/web`, `services/core-api`, `services/ai-engine`, `contracts/`, `observability/`, and `/engineering` *Inside EnergyIQ* case study). **All campus telemetry, ML datasets, and tariffs are `SIMULATED` reference data** for fictional Gautam University—not physical utility telemetry or live actuator control.

Key verified local baselines (see [`docs/engineering/evidence-index.md`](docs/engineering/evidence-index.md) and [`docs/engineering/journal.md`](docs/engineering/journal.md) for exact logs and dates):

- **Foundation & Twin**: PostgreSQL `16.16` (`V1`–`V7`, durable control state with `control_revision`), `14` campus assets, `20` lighting zones, `26` EV charging ports, `15` Meshopt GLB models (`724` draw calls, `57–61 fps` on Apple M4 Pro), and `CampusFallback2D` when WebGL is disabled.
- **Applied AI & Optimization**: Authoritative Java-exported `campus_year_v2` dataset (`35,040` rows, `0.0 kW` drift) & minimal `campus-physics-v1.json` contract, `phase4-v2.0.0` (`HistGradientBoosting` + 4-fault anomaly ablation; historical `phase4-v1.0.0` archived untouched), OR-Tools CBC MILP (`tariff-campus-java-v1` default, `24h×60m` & `6h×15m`, `0` hard-constraint violations), bounded 7-tool Advisor (`GroqCloud` optional + deterministic fallback), and local-only stdio MCP server (`mcp==1.30.0`, intentionally omitted from the HTTP runtime Docker image).
- **Security & Observability**: Cloudflare Worker gateway (`apps/web/worker.ts`) with Access JWT verification + fail-closed `OriginAuthFilter`, server-issued `X-Session-Token` + first-frame WS `AUTH`, Flyway `V6`/`V7` single-transaction human-approved proposals & durable controls, `scripts/check_secrets.py` (incl. Groq `gsk_`), and optional local-only Prometheus/Grafana/Loki observability overlay.
- **Known Limitations Pending Owner Verification**: Full host Java Maven `61/61` & PostgreSQL 16 `V7` `PostgresMigrationIT` execution, live staging runtime acceptance behind Cloudflare Access, in-memory visitor session tokens (reset on restart while `V7` control state persists), synthetic-only ML/tariffs, and `5` live UI screenshot captures for *Inside EnergyIQ*.

---

**EnergyIQ — Making complex energy systems observable, predictable, and optimizable.**
