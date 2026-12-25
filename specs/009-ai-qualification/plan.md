# EnergyIQ — Phase 8B Implementation Plan (`009-ai-qualification`)

1. **G1 — Forecast-Driven & 6h Rolling 15-min Optimization (`services/ai-engine/app/optimization/solver.py`)**:
   - Add `timestepMinutes: Literal[15, 60] = 60`, `horizonHours: Literal[6, 24] = 24`, `inputSource: Literal["DETERMINISTIC_SEASONAL_PROFILE", "ML_FORECAST"]`, `forecastModelVersion`, `forecastIssuedAt`, and `forecastContext`.
   - When `useMlForecast=True` (or invoked from `energyiq_run_optimization`), call `IntelligenceService.forecast("DEMAND")` and `IntelligenceService.forecast("SOLAR")` with aligned `startTimestamp`, `timestepMinutes`, `horizonHours`, `season`, `weatherCondition`, and `outdoorTempC`.
   - Fall back cleanly to `DETERMINISTIC_SEASONAL_PROFILE` with explicit `fallbackReason` if ML artifacts are unavailable or forecast arrays are invalid.
2. **G2 — Reproducible Comparative Decision Harness (`services/ai-engine/app/evaluation/decision_eval.py`)**:
   - Evaluate all 6 scenarios across 4 strategies (Unoptimized Baseline, Deterministic-Profile Opt, ML Forecast-Driven Opt, Perfect-Information Oracle) on identical inputs and terminal SoC.
   - Persist machine-readable artifact `services/ai-engine/reports/decision_eval_v1.json`.
   - Enhance `apps/web/src/features/advisor/AdvisorCharts.tsx` (`OptimizationSummaryCard`) to display `inputSource` (`ML Forecast` vs `Deterministic Fallback`) and `forecastModelVersion` alongside simulated savings.
3. **G3 — Formal 22-Case Advisor Benchmark**:
   - `services/ai-engine/tests/fixtures/advisor_benchmark_v1.json` (22 cases).
   - `services/ai-engine/tests/test_advisor_benchmark.py` computing exact accuracy/citation/safety metrics and printing a structured JSON summary.
4. **G4 — Conservative Timeout Quota & Degraded-Mode Suite**:
   - Update `services/ai-engine/app/advisor/llm_provider.py` so `httpx.TimeoutException` retains the conservative token reservation (ambiguous server processing), while explicit `429` / `CONCURRENCY_LIMIT` refund cleanly.
   - Add `services/ai-engine/tests/test_degraded_modes.py` testing all 10 failure scenarios.
5. **G5 — Full Regression, Report & Docs**:
   - Run Python, Java, Frontend, Contract, Hygiene & Whitespace checks; write `docs/adr/0010-forecast-driven-optimization-qualification.md`, update `PROGRESS.md`, `journal.md`, `evidence-index.md`, `tasks.md`.
