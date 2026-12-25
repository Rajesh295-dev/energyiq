# ADR-0010: Forecast-Driven Optimization, Rolling 6h Dispatch & Evaluation Methodology

- **Status**: Accepted (`2026-12-25`, Phase 8B on baseline `3f2c2cd`)
- **Related**: `ADR-0001`, `ADR-0009`, `specs/009-ai-qualification/`

## Context

In Phase 5A, `solve_dispatch_optimization` ran a 24-hour (`60m`) OR-Tools CBC MILP over independent deterministic seasonal profiles (`DETERMINISTIC_SEASONAL_PROFILE`), leaving a gap between Phase 4 ML forecasts and optimization. Additionally, timeout failures in `GroqCloudProvider` refunded estimated token reservations even though upstream processing may have occurred.

## Decision

1. **Forecast-Driven & Rolling 6h 15-min Optimization (`app/optimization/solver.py`)**:
   - Extend `OptimizationRequest` with `horizonHours` (`6 | 24`), `timestepMinutes` (`15 | 60`), `useMlForecast`, `startTimestamp`, and `outdoorTempC`.
   - Scale energy (`dt_hours`), tariffs, round-trip efficiency, EV energy targets, and ramp constraints accurately for `15m` intervals.
   - Surface `inputSource` (`ML_FORECAST`, `DETERMINISTIC_SEASONAL_PROFILE`, `CUSTOM_ARRAY`), `forecastModelVersion`, `forecastIssuedAt`, and `fallbackReason` explicitly on `OptimizationResponse`.
   - `energyiq_run_optimization` prefers aligned ML forecasts (`useMlForecast=True`) and falls back transparently to `DETERMINISTIC_SEASONAL_PROFILE` when artifacts are unavailable or invalid.
2. **Reproducible 4-Strategy × 6-Scenario Realized Replay Evaluation (`app/evaluation/decision_eval.py`, `schemaVersion=2.0.0`)**:
   - Feed strictly causal 168h demand history from the chronological held-out test split (`Days 305–365`, late Fall & Winter) to `IntelligenceService.forecast(...)` (zero future leakage, `max_length=672` on `recentDemandKw`, explicit `isColdStart` flag when `< 24h` history).
   - Solve each strategy independently and replay **all four** schedules against **identical** held-out actual demand & solar profiles with identical initial SoC (`50%`), terminal SoC (`>= 50%`), TOU tariffs, and EV targets.
   - Verify mathematical oracle lower bound (`oracle_cost <= det/ml/baseline + $0.05` — **`6/6 True`**) and verify **4 consecutive rolling `6h × 15m` windows (`96` intervals)** carrying terminal SoC forward (`0` planned & `0` realized grid violations).
   - Save machine-readable evidence in `services/ai-engine/reports/decision_eval_v1.json`.
3. **Conservative Quota Accounting on Ambiguous Timeouts (`app/advisor/llm_provider.py`)**:
   - Retain the estimated token reservation on `httpx.TimeoutException` (since GroqCloud may have processed the call), while refunding cleanly on explicit `429` or local `CONCURRENCY_LIMIT`.

## Consequences

- Closes the Phase 4→5 forecast-to-optimizer integration gap while preserving zero hard-constraint violations, advisory-only provenance (`OPTIMIZED_RECOMMENDATION`), and deterministic fallback.
- Provides a repeatable 22-case Advisor benchmark (`tests/test_advisor_benchmark.py`) and 10-scenario degraded-mode verification without paid APIs or extra infrastructure.
