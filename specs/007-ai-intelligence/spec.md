# EnergyIQ — Consolidated AI Intelligence Specification (Phases 4–5)

- **Feature ID**: `007-ai-intelligence`
- **Status**: Proposed Specification *(Planning Only — Awaiting Owner Approval)*
- **Baseline Checkpoint**: `01ecd95` (`main`, Observability & Monitor Consolidation accepted)
- **Constitution**: `.specify/memory/constitution.md` (`v2.0.1`)

---

## 1. Current Capability & Gap Assessment

### Reusable Baseline Capabilities
- **`services/ai-engine` (Python 3.12 + FastAPI)**: Production-hardened shell with `/health/live`, `/health/ready`, `/api/v1/capabilities`, `/metrics` (Prometheus), structured JSON logging, and `X-Correlation-Id` propagation. `pyproject.toml` already declares optional dependency groups: `forecasting` (`numpy`, `pandas`, `scikit-learn`), `optimization` (`ortools`), and `mcp` (`mcp`).
- **`services/core-api` (Java 21 + Spring Boot)**: Authoritative deterministic simulation (`CampusSimulationService`, `SeasonalProfileCalculator`, `SolarGeometryCalculator`, `EvSimulationEngine`), `AiEngineClient` with `DEGRADED` fallback, `14` campus assets (`8` buildings, `2` solar arrays totaling `1,200 kW`, `bess-central-01` `2.0 MWh / 500 kW` currently stationary at `50%` SoC, `2` EV hubs with `26` ports, `5,000 kW` grid import cap), `20` lighting zones, and PostgreSQL `V1`–`V5` schema.
- **`contracts/`**: `ai-engine-v1.yaml` (`1.0.0`) and reserved Phase 4–5 drafts `ai-forecast-optimize-v1.schema.json` and `mcp-tools-v1.schema.json`.
- **Security & Cloud**: Cloudflare Worker gateway (`worker.ts`) with RS256 Access JWT, rate limiting, `X-EnergyIQ-Origin-Auth`, and private Railway networking.

### Identified Gaps
1. **No reproducible time-series dataset** or chronological train/validation/test pipeline.
2. **No ML forecasting or anomaly detection** (`app/forecasting/` is empty); no baseline comparisons or offline metrics.
3. **No OR-Tools optimization** (`app/optimization/` is empty); `bess-central-01` remains stationary at `0.0 kW` dispatch and EV charging is unscheduled FIFO.
4. **No Agentic Advisor, bounded MCP tool registry, or LLM provider adapter** (`app/mcp/` is empty); no GroqCloud / Ollama / zero-LLM fallback integration.
5. **No `core-api` `/api/v1/ai/*` proxy endpoints** and no frontend forecast/optimization/advisor UI.

---

## 2. Applied Machine Learning (Phase 4)

### Capabilities
1. **Campus Demand Forecasting**: Predict campus electricity demand (`kW`) over `1h–48h` horizons (`15-min` or `60-min` steps) with `10th`/`90th` percentile uncertainty bands (`lowerKw`, `upperKw`).
2. **Solar PV Generation Forecasting**: Predict aggregate solar output (`kW`) over `1h–48h` horizons using solar elevation, azimuth, cloud cover/weather attenuation, and temperature derating.
3. **Energy Consumption Anomaly Detection**: Detect abnormal demand deviations (e.g., unexpected nighttime base-load spikes, HVAC/lighting faults, or meter drift) using residual scoring (`actual - predicted`) and unsupervised multivariate scoring (`IsolationForest`), returning severity, anomaly score, and human-readable attribution.

### Dataset Generation & Provenance Honesty
- **Deterministic Simulation Dataset Generator**: Generate a reproducible `365`-day (`15-min` resolution = `35,040` rows) synthetic campus dataset by invoking `core-api`'s deterministic physics (`SeasonalProfileCalculator`, `SolarGeometryCalculator`, `EvSimulationEngine`) with fixed random seed (`seed=42`), exported as versioned Parquet/CSV (`data/simulated/campus_year_v1.parquet`).
- **Provenance**: Every training/evaluation record and API response is explicitly tagged `SIMULATED` (inputs) or `PREDICTED` (forecasts). Optional `Open-Meteo` weather inputs remain tagged `EXTERNAL`. Never claim simulated data is physical meter telemetry.

### Chronological Separation, Leakage Prevention & Baselines
- **Strict Chronological Split**:
  - **Train**: Days `1–243` (~Months 1–8)
  - **Validation**: Days `244–304` (~Months 9–10)
  - **Test (Holdout)**: Days `305–365` (~Months 11–12)
  - **Zero random shuffling**; lag/rolling features (`lag_1h`, `lag_24h`, `rolling_mean_24h`) computed strictly causally (`t - k`) within each split.
- **Baselines**:
  - Demand: Seasonal-Naive (`t - 24h` / `t - 7d` same-hour persistence).
  - Solar: Clear-Sky / Persistence (`t - 24h` weighted by solar elevation).
  - Anomaly: Rolling `3σ` residual threshold.
- **Model Selection & Versioning**:
  - `HistGradientBoostingRegressor` (point + quantile `0.10`/`0.90` models) vs. `Ridge` (`scikit-learn >= 1.5`).
  - `IsolationForest` (`contamination=0.02`, `random_state=42`) for multivariate anomaly detection.
  - Serialized via `joblib` (`< 2 MB` total) with `models/manifest.json` recording `modelVersion`, `gitCommit`, `datasetSha256`, `trainWindow`, and test `MAE`/`RMSE`.

---

## 3. Intelligent Optimization (Phase 5A)

### Constrained Optimization Formulation (Google OR-Tools `GLOP` / `CBC`)
- **Horizon**: `24 hours` at `15-min` (`96` steps) or `60-min` (`24` steps), `Δt` in hours.
- **Decision Variables** (per step $t$):
  - Battery charge/discharge power: $P_{\text{chg}}(t), P_{\text{dis}}(t) \in [0, 500]\text{ kW}$, state of charge $SoC(t) \in [10\%, 95\%]$ of `2,000 kWh` (`200–1,900 kWh`), round-trip efficiency $\eta = 0.90$ ($\eta_c = \eta_d = \sqrt{0.90}$), ramp limit $\Delta P \le 250\text{ kW/step}$.
  - Flexible EV charging power: $P_{\text{ev}}(t) \in [0, P_{\text{ev,max}}(t)]$ meeting session energy targets before departure while respecting hub caps (`350 kW` Hub A, `220 kW` Hub B).
  - Grid import/export: $P_{\text{grid,in}}(t) \in [0, 5000]\text{ kW}$, $P_{\text{grid,out}}(t) \ge 0$, peak demand variable $P_{\text{peak}} \ge P_{\text{grid,in}}(t)$.
- **Explicit Tariff Assumptions (`SIMULATED` TOU Schedule)**:
  - Off-Peak (`00:00–07:00`, `22:00–24:00`): `\$0.10 / kWh`
  - Mid-Peak (`07:00–16:00`, `20:00–22:00`): `\$0.16 / kWh`
  - On-Peak (`16:00–20:00`): `\$0.28 / kWh`
  - Monthly Peak Demand Charge (prorated daily): `\$12.00 / kW-month` (`\$0.40 / kW-day`).
- **Objective**: Minimize total daily energy cost + demand charge + small battery cycling wear penalty (`\$0.005 / kWh` throughput), maximizing on-site solar self-consumption.
- **Constraints & Infeasibility Handling**:
  - Energy balance at every step $t$: $P_{\text{grid,in}}(t) - P_{\text{grid,out}}(t) + P_{\text{solar}}(t) + P_{\text{dis}}(t) - P_{\text{chg}}(t) = P_{\text{base}}(t) + P_{\text{ev}}(t)$.
  - `constraintViolations` reported explicitly (target `0`). If an input scenario is infeasible (e.g., EV energy target exceeds remaining window × hub capacity), return `status: INFEASIBLE` with exact binding-constraint diagnostics and fall back to the unoptimized baseline—never silently relax physical limits.

---

## 4. Agentic AI & Bounded MCP (Phase 5B)

- **Architecture**: Lightweight bounded tool-calling loop in `services/ai-engine/app/advisor/` (`max_iterations = 3`, `max_output_tokens = 700`), using compact **MCP-compatible tool schemas** (`services/ai-engine/app/mcp/`) validated against `contracts/schemas/mcp-tools-v1.schema.json`.
  - *Orchestration choice*: Start with a deterministic, typed Python state machine (`ToolRegistry` + `AdvisorEngine`) rather than heavy multi-agent frameworks; `langgraph` is optional only if multi-branch state persistence is later justified.
- **Bounded Tool Catalog**:
  1. `energyiq_get_campus_state` (read-only) — current demand, solar, grid, battery SoC, season/weather/time.
  2. `energyiq_get_demand_forecast` (read-only) — point + P10/P90 forecast & baseline MAE.
  3. `energyiq_get_solar_forecast` (read-only) — solar generation forecast & weather attenuation.
  4. `energyiq_detect_anomalies` (read-only) — active anomaly flags, severity, and residual attribution.
  5. `energyiq_get_ev_status` (read-only) — Hub A/B occupancy, queue depth, and charging power.
  6. `energyiq_run_optimization` (read-only) — OR-Tools baseline vs. optimized cost, peak, and BESS/EV schedule.
  7. `energyiq_propose_simulation_action` (`mutatesState: false`, `requiresConfirmation: true`) — validates and returns a structured action proposal (e.g. switch season/weather/time preset or apply lighting mode) that the frontend presents with an explicit **Approve & Apply** button calling `core-api` (`PUT /api/v1/simulation/campus`). **Zero autonomous state mutation.**
- **Grounding & Auditability**: Every advisor response includes `citations` (tool names + timestamps + provenance tags) and `toolCalls` audit metadata (`toolName`, `durationMs`, `status`).

---

## 5. LLM Provider Strategy

- **Default Deployed Provider**: **GroqCloud Free-Tier API** (OpenAI-compatible `/openai/v1/chat/completions`, backend-only `GROQ_API_KEY` in Railway/local `.env`, never exposed to browser or Cloudflare Worker).
  - **Eligible Models**: `openai/gpt-oss-20b` (default fast tool-calling), `openai/gpt-oss-120b` (complex reasoning), `qwen/qwen3.8-27b` (alternative).
  - **Free-Tier Quotas** (subject to Groq Console live limits): `~10–30 RPM`, `~100 RPD`, `~8,000 TPM`, `~200,000 TPD`.
  - **Quota-Preservation Design**: Compact tool schemas (`< 900` tokens total), summarized tool outputs (never raw 96-point arrays), `max_tokens <= 700`, `10s` HTTP timeout, per-session rate limit (`6` advisor turns/min), and **zero** automatic fallback to paid providers.
- **Local Development Provider**: **Ollama** (`LLM_PROVIDER=ollama`, `OLLAMA_BASE_URL=http://127.0.0.1:11434`) via the same `LlmProvider` interface.
- **Zero-LLM Graceful Degradation**: When `GROQ_API_KEY` is unset, `LLM_PROVIDER=none`, or Groq returns `429`/`5xx`/timeout, the Advisor executes the relevant deterministic forecast/optimization/status tools directly and returns a structured, grounded rule-based summary (`mode: DETERMINISTIC_FALLBACK`). Core forecasting and optimization remain **100% functional without any LLM**.

---

## 6. Frontend Integration (Existing Shell Preservation)

- **Preserve Primary Navigation**: Retain **Campus**, **Assets**, and **Monitor** (no new top-level tabs).
- **Forecasts & Optimization Views**:
  - **Campus Sidebar (`Battery` & `Live campus activity` cards)**: Show AI-predicted next-24h demand/solar overlay toggle (`PREDICTED` dashed line with P10–P90 band) and `OPTIMIZED_RECOMMENDATION` battery dispatch summary (`Cost Δ`, `Peak Δ`).
  - **Monitor → `Live Twin & EV` / Dedicated Sub-panel**: Add an **AI Forecast & Optimization** collapsible card (or Apache ECharts comparison chart) showing baseline vs. ML forecast (`MAE`/`RMSE`), anomaly alerts, and baseline vs. OR-Tools BESS/EV schedule (`0` constraint violations, solve time ms).
- **EnergyIQ Advisor Drawer**:
  - Compact floating/docked **Advisor** toggle button in the Campus/Monitor workspace opening a right-side slide-over drawer (`360–400px`) with quick-prompt chips (*"When will demand peak?"*, *"How can we cut peak cost?"*, *"Explain current anomalies"*), cited provenance badges, and explicit **Approve & Apply** confirmation cards for proposed simulation actions.

---

## 7. Security, Deployment & Resource Constraints

- **Browser → Cloudflare Worker → `core-api` → `ai-engine`**:
  - Browser never calls `ai-engine` or GroqCloud directly.
  - `core-api` exposes `/api/v1/ai/{forecast,anomalies,optimize,advisor/chat}` proxied via `AiEngineClient` with `X-Correlation-Id`, strict input validation, and `DEGRADED` handling.
- **Resource Budget (`services/ai-engine` on Railway Free/Hobby Tier)**:
  - `numpy` + `pandas` + `scikit-learn` + `ortools` + `httpx` fit within `< 350 MB` container RSS at runtime (`< 500 ms` cold model load via `joblib`).
  - Pre-trained `scikit-learn` artifacts (`< 2 MB`) committed or built reproducibly at image build time—no runtime training on Railway.
  - Zero billable cloud resources or paid LLM APIs provisioned without explicit owner approval.
