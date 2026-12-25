# EnergyIQ — Dependency-Ordered Implementation Tasks (007-ai-intelligence)

> **Status**: Planned Only — Do NOT start until owner approves Phase 4–5 kickoff.

## Phase 4A — Contracts, Dataset & Forecasting
- [x] `T401` Update `contracts/openapi/ai-engine-v1.yaml` (`1.1.0`), `core-api-v1.yaml` (`1.7.0`), and `ai-forecast-optimize-v1.schema.json`.
- [x] `T402` Enable `forecasting` optional dependencies in `services/ai-engine` (`uv sync --extra forecasting`).
- [x] `T403` Build deterministic 365-day (`15-min`) simulation dataset generator (`seed=42`, `SIMULATED`) and chronological split utility (`Train`/`Val`/`Test`).
- [x] `T404` Implement persistence/seasonal-naive baselines + `HistGradientBoostingRegressor` (point + P10/P90) for demand & solar forecasting (`MAE`/`RMSE` evaluation).
- [x] `T405` Persist versioned `joblib` artifacts + `models/manifest.json` and expose `POST /api/v1/forecast` with `pytest` coverage.

## Phase 4B — Anomaly Detection & Core API Proxy
- [x] `T406` Implement residual + `IsolationForest` anomaly detector, synthetic-fault evaluation suite, and `POST /api/v1/anomalies`.
- [x] `T407` Add `core-api` `/api/v1/ai/forecast` and `/api/v1/ai/anomalies` endpoints via `AiEngineClient` with `X-Correlation-Id` and `DEGRADED` fallback.

## Phase 5A — Constrained Optimization (OR-Tools)
- [x] `T501` Enable `optimization` (`ortools`) in `services/ai-engine` (`uv sync --extra optimization`).
- [x] `T502` Implement 24h OR-Tools solver (`bess-central-01` SoC/power/efficiency/ramp limits, EV Hub A/B flexible charging, `5,000 kW` grid cap, TOU tariff).
- [x] `T503` Implement unoptimized baseline comparison (`costDeltaCurrency`, `peakDemandDeltaKw`, `solarUtilizationPct`, `constraintViolations=0`, `solveTimeMs`) + infeasibility handling.
- [x] `T504` Expose `POST /api/v1/optimize` in `ai-engine` and `core-api` with physics/bounds regression tests.

## Phase 5B — Bounded MCP & Provider-Independent Advisor
- [x] `T505` Enable `mcp` in `services/ai-engine`; implement 6 read-only tools + 1 confirmation-gated action proposal tool (`contracts/schemas/mcp-tools-v1.schema.json`).
- [x] `T506` Implement `LlmProvider` interface with **GroqCloud** free-tier adapter (`GROQ_API_KEY` backend-only, compact schemas, `429`/timeout guard), **Ollama** local adapter, and **Deterministic Fallback**.
- [x] `T507` Implement bounded Advisor loop (`max_iterations=3`, `citations[]`, `toolCalls[]`) + `POST /api/v1/ai/advisor/chat` in `ai-engine` and `core-api`.

## Phase 5C — Frontend Integration, Acceptance & Docs
- [x] `T508` Add forecast (`PREDICTED` + P10/P90 band) & optimization (`OPTIMIZED_RECOMMENDATION` BESS/EV schedule) ECharts/UI overlays in `Campus` & `Monitor`.
- [x] `T509` Add collapsible **EnergyIQ Advisor** drawer with quick prompts, provenance badges, and explicit **Approve & Apply** confirmation for proposed actions.
- [x] `T510` Run full regression, contract, Playwright visual/a11y, and degraded-mode (no-LLM / AI-down) acceptance; update `docs/engineering/journal.md` and `evidence-index.md`.
