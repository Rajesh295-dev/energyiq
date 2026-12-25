# EnergyIQ — Implementation Plan (007-ai-intelligence)

## 1. End-to-End Architecture & Data Flow

```text
Browser (apps/web)
  │  HTTPS (same-origin /api/v1/ai/*)
  ▼
Cloudflare Worker (worker.ts: Access JWT + Rate Limit + Origin Auth)
  │  HTTPS + X-EnergyIQ-Origin-Auth
  ▼
services/core-api (Java 21: /api/v1/ai/* -> AiEngineClient)
  │  Private Network (HTTP/JSON + X-Correlation-Id)
  ▼
services/ai-engine (Python 3.12 + FastAPI)
  ├── /api/v1/forecast    (scikit-learn HistGradientBoosting + P10/P90)
  ├── /api/v1/anomalies   (Residual + IsolationForest)
  ├── /api/v1/optimize    (OR-Tools GLOP/CBC 24h BESS + EV + Grid)
  └── /api/v1/advisor     (Bounded MCP tools + GroqCloud / Ollama / Deterministic Fallback)
```

## 2. API & Tool Contract Proposals

### `core-api` Public Endpoints (`contracts/openapi/core-api-v1.yaml` `1.7.0`)
- `POST /api/v1/ai/forecast` — proxies demand & solar forecast for active session state (`PREDICTED`).
- `POST /api/v1/ai/anomalies` — evaluates current/recent demand residuals (`ANOMALY_RESPONSE`).
- `POST /api/v1/ai/optimize` — runs 24h OR-Tools BESS + EV schedule (`OPTIMIZED_RECOMMENDATION`).
- `POST /api/v1/ai/advisor/chat` — bounded advisor turn returning grounded answer, `citations[]`, `toolCalls[]`, `providerMode` (`GROQ` | `OLLAMA` | `DETERMINISTIC_FALLBACK`), and optional `pendingAction` (requires explicit UI confirmation).

### `ai-engine` Internal Endpoints (`contracts/openapi/ai-engine-v1.yaml` `1.1.0`)
- Same four `/api/v1/*` endpoints + `/api/v1/mcp/tools` (schema discovery), conforming to `contracts/schemas/ai-forecast-optimize-v1.schema.json` and `contracts/schemas/mcp-tools-v1.schema.json`.

## 3. Dataset & Model Evaluation Plan

1. Export deterministic 365-day (`15-min`, `35,040` rows) dataset from `core-api` simulation physics (`seed=42`, `SIMULATED` provenance).
2. Split chronologically (`1–243` train, `244–304` val, `305–365` test); compute causal lags only.
3. Evaluate `Ridge` vs. `HistGradientBoostingRegressor` against Seasonal-Naive (`t - 24h`) on holdout test set (`MAE`, `RMSE`, `P10/P90` coverage).
4. Evaluate `IsolationForest` + `3σ` residual detector on synthetic fault injections (off-hours HVAC spike, daytime solar drop) for Precision/Recall/F1.
5. Record all measured metrics in `docs/engineering/journal.md` and `docs/engineering/evidence-index.md`.

## 4. Estimated Effort & Risks

| Batch | Scope | Estimate |
|---|---|---|
| **4A** | Dataset generator, chronological splits, baselines, demand/solar forecasting + tests | `1.5–2 days` |
| **4B** | Anomaly detection, model manifest, `core-api` proxy + contract validation | `1 day` |
| **5A** | OR-Tools BESS + EV + peak/cost optimization + baseline comparison + tests | `1.5–2 days` |
| **5B** | Bounded MCP tools, GroqCloud/Ollama/Deterministic Advisor + tests | `1–1.5 days` |
| **5C** | Frontend forecast/optimization ECharts + Advisor drawer + Playwright QA | `1–1.5 days` |
| **Total** | **Phases 4–5 Complete** | **6–8 days** |

### Key Risks & Mitigations
- **GroqCloud Free-Tier Limits (`8k TPM`, `100 RPD`)**: Mitigated via compact tool schemas, summarized tool outputs, `max_iterations=3`, per-session rate limits, and automatic `DETERMINISTIC_FALLBACK`.
- **Railway Memory / Startup Overhead**: Mitigated by pre-training compact `< 2 MB` `joblib` artifacts offline, keeping `ai-engine` RSS `< 350 MB` with zero PyTorch/CUDA.
- **Simulation-Only Generalization**: Explicitly documented and tagged `SIMULATED` / `PREDICTED`—never represented as physical utility telemetry.
