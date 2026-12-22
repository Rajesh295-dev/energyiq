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
| Agentic AI | Model Context Protocol, provider-independent LLM integration |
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
| Interactive frontend | Vercel |
| Spring Boot application | Railway |
| Python AI service | Railway |
| PostgreSQL | Railway |
| Local development | Docker Compose |
| Continuous integration | GitHub Actions |

```mermaid
flowchart LR
    USER[Browser] --> WEB[Vercel Frontend]
    WEB <-->|HTTPS / WSS| API[Spring Boot Backend]
    subgraph Railway
        API <--> PY[Python AI Service]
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
| 1 | System architecture and application foundation | Local runtime accepted *(hosted CI pending)* |
| 2 | Interactive campus digital twin | Planned |
| 3 | Energy simulation and real-time streaming | Planned |
| 4 | Data engineering and predictive analytics | Planned |
| 5 | Energy optimization and agentic AI | Planned |
| 6 | Security, reliability, and observability | Planned |
| 7 | Cloud deployment and public demonstration | Planned |

## Engineering Inspiration

EnergyIQ draws conceptual inspiration from interactive simulation systems such as [Rides](https://rides.jurajmajerik.com/map), particularly the architectural separation between authoritative simulation state and smooth client-side visualization.

EnergyIQ is an independent project with its own domain model, architecture, campus design, implementation, and visual identity.

## Project Scope

EnergyIQ is an educational energy simulation and decision-support platform.

Gautam University is fictional. Simulated campus conditions do not represent the actual operations of an existing institution.

The platform is not intended to operate physical energy infrastructure, replace certified energy management systems, or provide safety-critical operational control.

## Project Status

EnergyIQ is under active development. **Phase 0** (governance and environment) and **Phase 1 local runtime acceptance** (modular monorepo, contracts, PostgreSQL 16 + Flyway seed schema, core API, FastAPI AI service shell, accessible catalog UI, and isolated Docker Compose stack) are complete.

Verified Phase 1 foundation evidence (`2026-12-22`):

- **Database & tests**: PostgreSQL `16.16` (Flyway schema v`2`), `1` fictional campus (`Gautam University`), `13` assets across `9` categories, `13` feeder links, and `7` starter scenarios; `9/9` unit/slice tests (Surefire), `1/1` PostgreSQL integration test (`PostgresMigrationIT`), `4/4` AI service tests (`pytest`), and `3/3` frontend tests (`vitest`) passed.
- **Contracts & resilience**: `10/10` active Phase 1 OpenAPI responses validated live before and after `core-api` restart; degraded-mode status returned in `1026.7 ms` (under `3000 ms` limit) with all `13` assets remaining available while `ai-engine` was stopped, followed by clean recovery.
- **Security & hygiene**: `npm audit --audit-level=high` (`0` vulnerabilities) and `pip-audit` (`0` vulnerabilities) passed locally. Hosted GitHub Actions CI and Maven `osv-scanner` execution remain pending push.

Future simulation, forecasting, optimization, MCP, 3D campus rendering, and deployment capabilities are documented as planned architecture and will be reported with measured evidence as each phase is implemented.

---

**EnergyIQ — Making complex energy systems observable, predictable, and optimizable.**
