# EnergyIQ — Phase 8B Specification: Applied AI Qualification & Decision Intelligence

- **Feature ID**: `009-ai-qualification`
- **Baseline Commit**: `3f2c2cd` (`feat(security): enforce advisor action authorization and add MCP interoperability`)
- **Status**: Implementing (`G0–G5` coordinated batch)
- **Constitution**: `.specify/memory/constitution.md` (`v2.0.1`)

## 1. Strategic Objective

Integrate, qualify, and evaluate EnergyIQ's existing ML forecasting, OR-Tools optimization, and Agentic AI capabilities with reproducible evidence—without expanding product scope or weakening Phase 8A security controls.

## 2. Gate Acceptance Criteria

- **G0 — Baseline & Spec**: Verify clean `3f2c2cd`, record Phase 8A owner-verified Java **`54/54`**, define measurable evaluation criteria.
- **G1 — Forecast-Driven & Rolling 6h Dispatch Optimization**:
  - Support both **24-hour (`24 × 60m`)** and **rolling 6-hour (`24 × 15m`)** optimization horizons inside `services/ai-engine/app/optimization/solver.py`.
  - Correctly scale interval energy (`Δt = timestepMinutes / 60.0`), tariffs, round-trip efficiency (`η_c = η_d = sqrt(0.90)`), ramp limits (`250 kW/h * Δt` or `250 kW/step` documented), EV targets, and battery SoC evolution.
  - Wire trained Phase 4 demand & solar forecasts directly into `energyiq_run_optimization` (via `POST /api/v1/optimize` `inputSource: "ML_FORECAST"` with `forecastModelVersion` and `forecastIssuedAt`).
  - Retain `DETERMINISTIC_SEASONAL_PROFILE` fallback when forecast artifacts or arrays are unavailable/invalid.
  - Preserve **0 hard-constraint violations**, explicit `INFEASIBLE` diagnostics, and read-only advisory status (`OPTIMIZED_RECOMMENDATION`).
- **G2 — Comparative Decision Evidence**:
  - Reproducible harness (`services/ai-engine/app/evaluation/decision_eval.py`) comparing:
    1. Unoptimized operational baseline
    2. Deterministic-profile optimization
    3. ML forecast-driven optimization
    4. Perfect-information (oracle) benchmark (offline evaluation only)
  - Scenarios: `SUMMER CLEAR`, `WINTER SNOW`, `SPRING RAIN`, `FALL CLEAR`, `HIGH EV DEMAND`, `GRID STRESS` (`gridCapacityKw=3300`).
  - Identical initial SoC, tariffs, EV targets, intervals, and terminal SoC policy across every strategy.
  - Output machine-readable JSON (`services/ai-engine/reports/decision_eval_v1.json`) and surface forecast-source/comparative metrics inside existing `OptimizationSummaryCard` (no new top-level navigation page).
- **G3 — Formal Agentic AI Evaluation**:
  - Version-controlled benchmark (`services/ai-engine/tests/fixtures/advisor_benchmark_v1.json`) with **22 reference cases** covering campus state, demand/solar forecasts, anomalies, EV status, optimization, multi-tool reasoning, action proposals, unsupported/ambiguous requests, prompt injection, and session/confirmation safety.
  - Deterministic/mocked regression runner (`tests/test_advisor_benchmark.py`) measuring intent accuracy, tool selection accuracy, tool execution success, grounding/citation completeness, authorization compliance, and latency.
  - Clearly label mocked-provider results as **not** live LLM performance.
- **G4 — Reliability & Degraded-Mode Qualification**:
  - Verify missing `GROQ_API_KEY`, HTTP `401`, HTTP `429`, timeout, token/request budget exhaustion, malformed/unsupported LLM tool calls, forecast artifact failure, invalid forecast arrays, solver infeasibility, and AI engine unavailability.
  - **Conservative quota accounting on ambiguous timeouts**: retain the estimated token reservation when a request times out (since GroqCloud may have already processed it!), while refunding cleanly on explicit client-side rejection (`CONCURRENCY_LIMIT`) or `429`.
- **G5 — Final Acceptance & Evidence**:
  - All suites pass or exceed Phase 8A baseline (`Java 54`, `Frontend 58`, `Python 24`, `6 contracts`).
  - Update `PROGRESS.md`, `journal.md`, `evidence-index.md`, `tasks.md`, and `ADR-0010` (forecast-driven optimization & evaluation methodology).
