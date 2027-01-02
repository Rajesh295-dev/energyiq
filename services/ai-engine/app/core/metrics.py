"""Bounded low-cardinality Prometheus instrumentation for EnergyIQ AI Engine."""

from __future__ import annotations

import os
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from prometheus_client import CONTENT_TYPE_LATEST, Counter, Gauge, Histogram, generate_latest

from app.core.pricing import (
    calculate_equivalent_cost,
    get_model_metadata,
    provider_display_name,
)

AI_HTTP_REQUESTS = Counter(
    "energyiq_ai_http_requests_total",
    "Total HTTP requests handled by ai-engine",
    labelnames=("method", "path", "status"),
)

AI_HTTP_DURATION = Histogram(
    "energyiq_ai_http_request_duration_seconds",
    "HTTP request duration in seconds for ai-engine",
    labelnames=("method", "path"),
    buckets=(0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5),
)

AI_HTTP_ERRORS = Counter(
    "energyiq_ai_http_errors_total",
    "Total HTTP 5xx responses from ai-engine",
    labelnames=("method", "path"),
)

AI_READY = Gauge(
    "energyiq_ai_ready",
    "AI Engine readiness state (1 = ready, 0 = not ready)",
)
AI_READY.set(1.0)

# --- Operational & LLMOps metrics (strictly low-cardinality, zero PII/prompts/responses) ---

AI_OPERATIONS_TOTAL = Counter(
    "energyiq_ai_operations_total",
    "Total logical AI operations executed by ai-engine",
    labelnames=("operation", "status"),
)

AI_OPERATION_DURATION = Histogram(
    "energyiq_ai_operation_duration_seconds",
    "Execution latency in seconds per AI operation",
    labelnames=("operation",),
    buckets=(
        0.005,
        0.01,
        0.025,
        0.05,
        0.1,
        0.25,
        0.5,
        0.75,
        1.0,
        1.5,
        2.0,
        3.0,
        4.0,
        5.0,
        6.0,
        7.5,
        10.0,
        15.0,
    ),
)

AI_ACTIVE_REQUESTS = Gauge(
    "energyiq_ai_active_requests",
    "Currently in-flight AI operations by operation type",
    labelnames=("operation",),
)

AI_LLM_CALLS_TOTAL = Counter(
    "energyiq_ai_llm_calls_total",
    "Total upstream or fallback LLM completion attempts",
    labelnames=("provider", "model", "outcome"),
)

AI_LLM_CALL_DURATION = Histogram(
    "energyiq_ai_llm_call_duration_seconds",
    "Duration in seconds of LLM completion calls (streaming or non-streaming)",
    labelnames=("provider", "model"),
    buckets=(0.05, 0.1, 0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 4.0, 5.0, 7.5, 10.0, 15.0, 30.0),
)

AI_LLM_FALLBACKS_TOTAL = Counter(
    "energyiq_ai_llm_fallbacks_total",
    "Total fallbacks to deterministic rule-based responses by bounded reason",
    labelnames=("reason",),
)

AI_LLM_TOKENS_TOTAL = Counter(
    "energyiq_ai_llm_tokens_total",
    "Total provider-reported LLM tokens consumed (never estimated)",
    labelnames=("provider", "model", "type"),
)

AI_LLM_TOKENS_PER_REQUEST = Histogram(
    "energyiq_ai_llm_tokens_per_request",
    "Distribution of provider-reported total tokens per LLM completion call",
    labelnames=("provider", "model"),
    buckets=(50, 100, 250, 500, 750, 1000, 1500, 2000, 4000),
)

AI_ADVISOR_QUERIES_TOTAL = Counter(
    "energyiq_ai_advisor_queries_total",
    "Total Advisor chat queries grouped by response mode and outcome",
    labelnames=("mode", "outcome"),
)

AI_RECOMMENDATIONS_TOTAL = Counter(
    "energyiq_ai_recommendations_total",
    "Total structured AI/optimization recommendations generated",
    labelnames=("type",),
)

AI_OPT_SAVINGS_CURRENCY_TOTAL = Counter(
    "energyiq_ai_optimization_estimated_savings_currency_total",
    "Cumulative estimated simulated cost savings (USD) across comparable solves",
)

AI_OPT_LAST_SAVINGS_CURRENCY = Gauge(
    "energyiq_ai_optimization_last_savings_currency",
    "Latest comparable solve estimated simulated cost delta (baseline minus optimized, USD)",
)

AI_OPT_ENERGY_SAVINGS_KWH_TOTAL = Counter(
    "energyiq_ai_optimization_estimated_energy_savings_kwh_total",
    "Cumulative estimated simulated grid import energy savings (kWh) across comparable solves",
)

AI_OPT_LAST_ENERGY_SAVINGS_KWH = Gauge(
    "energyiq_ai_optimization_last_energy_savings_kwh",
    "Latest comparable solve estimated simulated grid import reduction (kWh)",
)

AI_OPT_LAST_PEAK_REDUCTION_KW = Gauge(
    "energyiq_ai_optimization_last_peak_reduction_kw",
    "Latest comparable solve peak grid import reduction (baseline minus optimized, kW)",
)

AI_OPT_CONSTRAINTS_VIOLATED_TOTAL = Counter(
    "energyiq_ai_optimization_constraints_violated_total",
    "Total optimization constraint violations observed across solves",
)

AI_MODELS_AVAILABLE = Gauge(
    "energyiq_ai_models_available",
    "ML forecasting and anomaly model artifact availability (1 = loaded, 0 = unavailable)",
)

AI_MODELS_ARTIFACT_BYTES = Gauge(
    "energyiq_ai_models_artifact_bytes",
    "Total on-disk size in bytes of loaded ML model artifacts",
)

AI_PROVIDER_CONFIGURED = Gauge(
    "energyiq_ai_provider_configured",
    "LLM provider configuration readiness (1 = key/config present, NOT live connectivity)",
    labelnames=("provider",),
)

AI_PROVIDER_LAST_CALL_SUCCESS = Gauge(
    "energyiq_ai_provider_last_call_success",
    "Outcome of most recent real upstream LLM call (1 = succeeded, 0 = failed/timed out/429)",
    labelnames=("provider",),
)

AI_LLM_EQUIVALENT_COST_USD_TOTAL = Counter(
    "energyiq_ai_llm_equivalent_cost_usd_total",
    "Estimated equivalent paid API cost in USD (NOT actual billed expense; Free Tier = $0 billed)",
    labelnames=("provider", "model", "token_type"),
)

AI_LLM_TTFT_SECONDS = Histogram(
    "energyiq_ai_llm_ttft_seconds",
    "Time to first visible content token in seconds for streaming LLM calls only",
    labelnames=("provider", "model"),
    buckets=(0.05, 0.1, 0.15, 0.25, 0.4, 0.6, 0.8, 1.0, 1.5, 2.0, 3.0, 5.0, 7.5, 10.0),
)

AI_LLM_STREAM_ERRORS_TOTAL = Counter(
    "energyiq_ai_llm_stream_errors_total",
    "Total streaming LLM errors, timeouts, and cancellations",
    labelnames=("provider", "reason"),
)

AI_LLM_STREAM_CANCELLATIONS_TOTAL = Counter(
    "energyiq_ai_llm_stream_cancellations_total",
    "Total client-initiated streaming cancellations",
    labelnames=("provider",),
)

AI_RUNTIME_INFO = Gauge(
    "energyiq_ai_runtime_info",
    "Configured AI Engine model/provider runtime metadata (always 1 for active configuration)",
    labelnames=(
        "provider",
        "model",
        "model_display_name",
        "model_developer",
        "inference_mode",
        "billing_tier",
        "pricing_verified_date",
    ),
)

AI_LAST_INFERENCE_INFO = Gauge(
    "energyiq_ai_last_inference_info",
    "Metadata for the most recently succeeded AI LLM inference (distinct from configured model)",
    labelnames=(
        "provider",
        "model",
        "model_display_name",
        "model_developer",
        "inference_mode",
    ),
)

AI_LAST_SUCCESS_TIMESTAMP_SECONDS = Gauge(
    "energyiq_ai_last_success_timestamp_seconds",
    "Unix timestamp (seconds) of the most recent successful AI operation",
)

_STATE_LOCK = threading.Lock()
_ACTIVE_RUNTIME_LABELS: tuple[str, ...] | None = None
_ACTIVE_LAST_INFERENCE_LABELS: tuple[str, ...] | None = None

_KNOWN_OPERATIONS = frozenset(
    {"advisor", "forecast_demand", "forecast_solar", "anomalies", "optimize"}
)
_KNOWN_PROVIDERS = frozenset({"groq", "ollama", "deterministic"})
_KNOWN_FALLBACK_REASONS = frozenset(
    {
        "NO_API_KEY",
        "DISABLED",
        "RATE_LIMITED",
        "GLOBAL_RPM_LIMIT",
        "GLOBAL_RPD_LIMIT",
        "GLOBAL_TPM_LIMIT",
        "GLOBAL_TPD_LIMIT",
        "SESSION_RATE_LIMITED",
        "TIMEOUT",
        "CONCURRENCY_LIMIT",
        "MAX_ITERATIONS_REACHED",
        "PROMPT_INJECTION_BLOCKED",
        "PROVIDER_UNAVAILABLE",
        "OLLAMA_UNAVAILABLE",
    }
)
_KNOWN_MODELS = frozenset(
    {
        "openai/gpt-oss-20b",
        "llama3.2:3b",
        "deterministic-rule-v1",
        "safety-guard-v1",
    }
)

for _op in _KNOWN_OPERATIONS:
    AI_ACTIVE_REQUESTS.labels(operation=_op).set(0.0)


def normalize_provider(provider: str | None) -> str:
    val = (provider or "").strip().lower()
    if val in _KNOWN_PROVIDERS:
        return val
    return "deterministic"


def normalize_model(model: str | None) -> str:
    val = (model or "").strip()
    if val in _KNOWN_MODELS:
        return val
    # Allow explicit configured model identifiers only if short and clean
    if val and len(val) <= 48 and all(c.isalnum() or c in "-_.:/" for c in val):
        return val
    return "other"


def normalize_fallback_reason(reason: str | None) -> str:
    val = (reason or "").strip().upper()
    if val in _KNOWN_FALLBACK_REASONS:
        return val
    if val.startswith("GLOBAL_") and val.endswith("_LIMIT"):
        return "QUOTA_LIMIT"
    if val.startswith(("PROVIDER_HTTP_", "OLLAMA_HTTP_")):
        return "PROVIDER_HTTP_ERROR"
    return "OTHER"


@contextmanager
def track_active_operation(operation: str) -> Iterator[None]:
    """Increment/decrement in-flight gauge for an AI operation."""
    op = operation if operation in _KNOWN_OPERATIONS else "other"
    gauge = AI_ACTIVE_REQUESTS.labels(operation=op)
    gauge.inc()
    try:
        yield
    finally:
        gauge.dec()


def record_operation(operation: str, status: str, duration_s: float) -> None:
    op = operation if operation in _KNOWN_OPERATIONS else "other"
    st = status if status in {"success", "fallback", "error", "timeout", "busy"} else "error"
    AI_OPERATIONS_TOTAL.labels(operation=op, status=st).inc()
    if st in {"success", "fallback"}:
        AI_LAST_SUCCESS_TIMESTAMP_SECONDS.set(time.time())
    if duration_s >= 0.0:
        AI_OPERATION_DURATION.labels(operation=op).observe(duration_s)


def record_llm_call(
    *,
    provider: str,
    model: str,
    outcome: str,
    duration_s: float,
    prompt_tokens: int = 0,
    completion_tokens: int = 0,
    total_tokens: int = 0,
    cached_tokens: int = 0,
    ttft_s: float | None = None,
    streaming: bool = False,
) -> None:
    prov = normalize_provider(provider)
    mod = normalize_model(model)
    out = (
        outcome
        if outcome in {"success", "fallback", "rate_limited", "timeout", "error", "cancelled"}
        else "error"
    )
    AI_LLM_CALLS_TOTAL.labels(provider=prov, model=mod, outcome=out).inc()
    if prov in {"groq", "ollama"} and out in {"success", "error", "timeout", "rate_limited"}:
        AI_PROVIDER_LAST_CALL_SUCCESS.labels(provider=prov).set(1.0 if out == "success" else 0.0)
    if out == "success":
        set_last_inference_info(
            provider=prov,
            model=mod,
            inference_mode="Streaming" if streaming else "Non-streaming",
        )
        AI_LAST_SUCCESS_TIMESTAMP_SECONDS.set(time.time())
    if duration_s >= 0.0:
        AI_LLM_CALL_DURATION.labels(provider=prov, model=mod).observe(duration_s)
    if streaming and ttft_s is not None and ttft_s >= 0.0:
        AI_LLM_TTFT_SECONDS.labels(provider=prov, model=mod).observe(ttft_s)
    if prompt_tokens > 0:
        AI_LLM_TOKENS_TOTAL.labels(provider=prov, model=mod, type="input").inc(prompt_tokens)
    if completion_tokens > 0:
        AI_LLM_TOKENS_TOTAL.labels(provider=prov, model=mod, type="output").inc(completion_tokens)
    if cached_tokens > 0:
        AI_LLM_TOKENS_TOTAL.labels(provider=prov, model=mod, type="cached").inc(cached_tokens)
    eff_total = total_tokens if total_tokens > 0 else (prompt_tokens + completion_tokens)
    if eff_total > 0:
        AI_LLM_TOKENS_PER_REQUEST.labels(provider=prov, model=mod).observe(eff_total)
    if prompt_tokens > 0 or completion_tokens > 0:
        cost = calculate_equivalent_cost(
            provider=prov,
            model=mod,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            cached_tokens=cached_tokens,
        )
        if cost is not None:
            if cost.uncached_input_usd > 0.0:
                AI_LLM_EQUIVALENT_COST_USD_TOTAL.labels(
                    provider=prov, model=mod, token_type="input"
                ).inc(cost.uncached_input_usd)
            if cost.cached_input_usd > 0.0:
                AI_LLM_EQUIVALENT_COST_USD_TOTAL.labels(
                    provider=prov, model=mod, token_type="cached_input"
                ).inc(cost.cached_input_usd)
            if cost.output_usd > 0.0:
                AI_LLM_EQUIVALENT_COST_USD_TOTAL.labels(
                    provider=prov, model=mod, token_type="output"
                ).inc(cost.output_usd)


def record_stream_error(provider: str, reason: str) -> None:
    prov = normalize_provider(provider)
    r = reason if reason in {"error", "timeout", "cancelled"} else "error"
    AI_LLM_STREAM_ERRORS_TOTAL.labels(provider=prov, reason=r).inc()
    if r == "cancelled":
        AI_LLM_STREAM_CANCELLATIONS_TOTAL.labels(provider=prov).inc()


def set_last_inference_info(*, provider: str, model: str, inference_mode: str) -> None:
    global _ACTIVE_LAST_INFERENCE_LABELS
    meta = get_model_metadata(provider, model)
    labels = (
        provider_display_name(provider),
        normalize_model(model),
        meta.display_name,
        meta.developer,
        inference_mode,
    )
    with _STATE_LOCK:
        if _ACTIVE_LAST_INFERENCE_LABELS == labels:
            return
        if _ACTIVE_LAST_INFERENCE_LABELS is not None:
            try:
                AI_LAST_INFERENCE_INFO.remove(*_ACTIVE_LAST_INFERENCE_LABELS)
            except KeyError:
                pass
        AI_LAST_INFERENCE_INFO.labels(*labels).set(1.0)
        _ACTIVE_LAST_INFERENCE_LABELS = labels


def refresh_runtime_info(
    *,
    configured_provider: str,
    configured_model: str,
    inference_mode: str,
    billing_tier: str,
) -> None:
    global _ACTIVE_RUNTIME_LABELS
    prov_key = normalize_provider(configured_provider)
    meta = get_model_metadata(prov_key, configured_model)
    tier_label = (
        "Free Tier"
        if billing_tier == "free_tier"
        else "Paid Tier"
        if billing_tier == "paid_tier"
        else "Local"
    )
    labels = (
        provider_display_name(prov_key),
        normalize_model(configured_model),
        meta.display_name,
        meta.developer,
        inference_mode,
        tier_label,
        meta.verified_date or "unverified",
    )
    with _STATE_LOCK:
        if _ACTIVE_RUNTIME_LABELS == labels:
            return
        if _ACTIVE_RUNTIME_LABELS is not None:
            try:
                AI_RUNTIME_INFO.remove(*_ACTIVE_RUNTIME_LABELS)
            except KeyError:
                pass
        AI_RUNTIME_INFO.labels(*labels).set(1.0)
        _ACTIVE_RUNTIME_LABELS = labels
    # Pre-initialize zero-valued cost & TTFT series for the active priced/streaming model
    # so Prometheus increase()/rate() captures the very first request without losing its delta.
    if (
        prov_key in {"groq", "ollama"}
        and meta.input_per_1m_usd is not None
        and meta.output_per_1m_usd is not None
    ):
        for token_type in ("input", "cached_input", "output"):
            AI_LLM_EQUIVALENT_COST_USD_TOTAL.labels(
                provider=prov_key, model=normalize_model(configured_model), token_type=token_type
            )
    if prov_key in {"groq", "ollama"} and inference_mode == "Streaming":
        AI_LLM_TTFT_SECONDS.labels(provider=prov_key, model=normalize_model(configured_model))


def record_fallback(reason: str | None) -> None:
    AI_LLM_FALLBACKS_TOTAL.labels(reason=normalize_fallback_reason(reason)).inc()


def record_advisor_query(mode: str, outcome: str) -> None:
    m = mode if mode in {"GROQ_CLOUD", "OLLAMA_LOCAL", "DETERMINISTIC_FALLBACK"} else "OTHER"
    o = outcome if outcome in {"completed", "blocked", "error"} else "error"
    AI_ADVISOR_QUERIES_TOTAL.labels(mode=m, outcome=o).inc()


def record_recommendation(rec_type: str) -> None:
    rt = rec_type if rec_type in {"optimization_schedule", "action_proposal"} else "other"
    AI_RECOMMENDATIONS_TOTAL.labels(type=rt).inc()


def record_optimization_outcome(
    *,
    status: str,
    duration_s: float,
    constraint_violations: int,
    baseline_comparable: bool,
    cost_savings_currency: float | None = None,
    energy_savings_kwh: float | None = None,
    peak_reduction_kw: float | None = None,
) -> None:
    op_status = "success" if status in {"OPTIMAL", "FEASIBLE"} else "error"
    record_operation("optimize", op_status, duration_s)
    if constraint_violations > 0:
        AI_OPT_CONSTRAINTS_VIOLATED_TOTAL.inc(constraint_violations)
    if op_status == "success":
        record_recommendation("optimization_schedule")
    if op_status == "success" and baseline_comparable:
        if cost_savings_currency is not None:
            AI_OPT_LAST_SAVINGS_CURRENCY.set(round(cost_savings_currency, 2))
            if cost_savings_currency > 0.0:
                AI_OPT_SAVINGS_CURRENCY_TOTAL.inc(cost_savings_currency)
        if energy_savings_kwh is not None:
            AI_OPT_LAST_ENERGY_SAVINGS_KWH.set(round(energy_savings_kwh, 2))
            if energy_savings_kwh > 0.0:
                AI_OPT_ENERGY_SAVINGS_KWH_TOTAL.inc(energy_savings_kwh)
        if peak_reduction_kw is not None:
            AI_OPT_LAST_PEAK_REDUCTION_KW.set(round(peak_reduction_kw, 2))


def update_model_metrics(available: bool, models_dir: Path | None = None) -> None:
    AI_MODELS_AVAILABLE.set(1.0 if available else 0.0)
    if not available or models_dir is None or not models_dir.exists():
        AI_MODELS_ARTIFACT_BYTES.set(0.0)
        return
    total_bytes = 0
    for artifact in models_dir.glob("*.joblib"):
        try:
            total_bytes += artifact.stat().st_size
        except OSError:
            continue
    AI_MODELS_ARTIFACT_BYTES.set(float(total_bytes))


def refresh_provider_config_gauges(selected_provider: str | None = None) -> None:
    has_groq_key = len(os.environ.get("GROQ_API_KEY", "").strip()) > 0
    AI_PROVIDER_CONFIGURED.labels(provider="groq").set(1.0 if has_groq_key else 0.0)
    AI_PROVIDER_CONFIGURED.labels(provider="ollama").set(
        1.0 if (selected_provider or "").strip().lower() == "ollama" else 0.0
    )
    AI_PROVIDER_CONFIGURED.labels(provider="deterministic").set(1.0)


def render_prometheus_payload() -> tuple[bytes, str]:
    """Serialize Prometheus metrics using the standard text exposition format."""
    return generate_latest(), CONTENT_TYPE_LATEST
