# EnergyIQ — Phase 8B Tasks (`009-ai-qualification`)

- [x] `T901` Verify baseline `3f2c2cd`, record owner Phase 8A Java `54/54` result, and create `specs/009-ai-qualification/`.
- [x] `T902` Extend OR-Tools solver for `15m` rolling 6h (`24` intervals) + `60m` 24h horizons, `ML_FORECAST` integration, provenance metadata, and `DETERMINISTIC_SEASONAL_PROFILE` fallback.
- [x] `T903` Wire `energyiq_run_optimization` in `app/mcp/tools.py` to prefer aligned ML forecasts and report `inputSource`, `forecastModelVersion`, and `forecastIssuedAt`.
- [x] `T904` Build reproducible 4-strategy × 6-scenario evaluation harness (`app/evaluation/decision_eval.py`) and save `reports/decision_eval_v1.json`.
- [x] `T905` Surface `inputSource` & forecast provenance inside existing `OptimizationSummaryCard` in `AdvisorCharts.tsx`.
- [x] `T906` Create 22-case version-controlled benchmark (`tests/fixtures/advisor_benchmark_v1.json`) and runner (`tests/test_advisor_benchmark.py`).
- [x] `T907` Update `GroqCloudProvider` for conservative timeout quota retention and add 10-scenario degraded-mode suite (`tests/test_degraded_modes.py`).
- [x] `T908` Run full Python (`29/29`), Java (`53/54` sandbox, prior host `54/54`), frontend (`58/58`, build `1.19s`), contract (`6/6`), secret-hygiene, and whitespace suites.
- [x] `T909` Write `ADR-0010` and update `PROGRESS.md`, `journal.md`, and `evidence-index.md`.
