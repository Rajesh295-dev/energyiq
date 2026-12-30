# ADR-0010: Forecast-Driven Optimization, Rolling 6h Dispatch & Evaluation Methodology

- **Status**: Accepted (`2026-12-25`, Phase 8B on baseline `3f2c2cd`; amended `2026-12-26` with Hybrid physics, `tariff-campus-java-v1`, `phase4-v2.0.0`, and multi-fault ablation)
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

4. **Hybrid Authoritative Campus Physics, Tariff Profile & v2 Qualification (`2026-12-26`)**:
   - **Authoritative physics**: Java/PostgreSQL (`V1–V7`) is the single authoritative behavioral reference. `AuthoritativePhysicsExporterTest` (`-Denergyiq.export.v2=true`) exports `contracts/data/campus-physics-parity-v1.json` (`>= 100` golden cases), `contracts/data/campus-deterministic-profiles-v1.json` (96-step non-EV base demand & solar PV per compatible `(season, weather)`), and `services/ai-engine/data/simulated/campus_year_v2.csv.gz` (`35,040` rows, `1,232,152` B, SHA-256 `7293ca994a35203929f8ae75b9f8d738f83649c11cef4846687f9680a8627ad4`, `0.0 kW` max drift). Minimal `contracts/data/campus-physics-v1.json` supplies online scalars while keeping Python stateless with zero DB credentials.
   - **Tariff decision**: `tariff-campus-java-v1` (`\$0.09/\$0.15/\$0.26` × seasonal factor, peak `14:00–19:59`, modeled `\$0.40/kW-day` demand charge) is the default simulated campus profile (`isVerifiedUtilityTariff=false`). Historical `tariff-spec007-historical-v1` is preserved separately for archived `v1` reproducibility; energy costs and modeled demand charges are reported separately.
   - **Simulation clock & causal history**: `app/mcp/tools.py` and `app/forecasting/service.py` resolve explicit `simulatedLocalDate` + `ZoneInfo` (DST-aware, never substituting host wall-clock date). `CampusSimulationService` keeps a bounded `168h` causal demand ring buffer invalidated on incompatible scenario/weather/sync/fixture/`|Δtime|>60` jumps, surfacing explicit cold-start badges in the Advisor UI.
   - **Model retraining & honest ablation**: Archived `phase4-v1.0.0` (`models_archive/phase4-v1.0.0/`) and `decision_eval_v1.json` remain untouched. `phase4-v2.0.0` (`reports/ml_eval_v2.json`, `reports/decision_eval_v2.json`) yields demand HGB MAE `66.555 kW` (`72.76%` P10–P90 cov) and solar HGB MAE `2.644 kW` (`82.61%` daytime cov). Under authoritative Java physics, **Deterministic Opt (`5–28 ms`) beat ML-forecast Opt (`547–755 ms`) in `5/6` scenarios** (24h autoregressive ML demand MAE `352–452 kW` vs. `31–116 kW` for Java profiles). Across `44` multi-fault events (`326` fault samples / `5,530` normal), **`|z| >= 3.5` (`F1=0.5742`, `34.4 min` delay) outperformed `IsolationForest` (`F1=0.5031`, `47.9 min`)**, while the combined gate delivered highest precision (`0.8483`) and fewest false positives (`22`).

## Consequences

- Closes the Phase 4→5 forecast-to-optimizer integration gap and eliminates Java/Python campus-physics drift while preserving zero hard-constraint violations, advisory-only provenance (`OPTIMIZED_RECOMMENDATION`), and deterministic fallback.
- Provides repeatable 22-case Advisor benchmarks (`tests/test_advisor_benchmark.py`), cross-language parity tests (`CampusPhysicsParityTest.java` + `test_campus_physics_parity.py`), and honest evidence where simpler deterministic/statistical baselines outperform ML.
