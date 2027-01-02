"""Configurable, verified provider pricing and model metadata registry.

Pricing entries distinguish *estimated equivalent paid cost* from actual billed expense.
EnergyIQ runs GroqCloud on the Free Tier by default (actual billed cost = $0.00);
equivalent paid cost calculates what the observed token volume would cost under
published paid inference rates.

Verified official pricing sources (last verified: 2027-01-02):
- GroqCloud `openai/gpt-oss-20b`:
  https://console.groq.com/docs/models
  https://groq.com/pricing
  Input: $0.17 / 1M tokens | Cached Input: $0.09 / 1M tokens | Output: $0.36 / 1M tokens
"""

from __future__ import annotations

import json
import logging
import os
from dataclasses import dataclass

logger = logging.getLogger("energyiq.ai.pricing")

DEFAULT_PRICING_VERIFIED_DATE = "2027-01-02"


@dataclass(frozen=True)
class ModelPricingEntry:
    provider: str
    model: str
    display_name: str
    developer: str
    input_per_1m_usd: float | None = None
    cached_input_per_1m_usd: float | None = None
    output_per_1m_usd: float | None = None
    verified_date: str | None = None
    source_url: str | None = None


@dataclass(frozen=True)
class EquivalentCostBreakdown:
    uncached_input_usd: float
    cached_input_usd: float
    output_usd: float
    total_usd: float
    verified_date: str


_DEFAULT_REGISTRY: dict[tuple[str, str], ModelPricingEntry] = {
    ("groq", "openai/gpt-oss-20b"): ModelPricingEntry(
        provider="groq",
        model="openai/gpt-oss-20b",
        display_name="GPT-OSS-20B",
        developer="OpenAI",
        input_per_1m_usd=0.17,
        cached_input_per_1m_usd=0.09,
        output_per_1m_usd=0.36,
        verified_date=DEFAULT_PRICING_VERIFIED_DATE,
        source_url="https://console.groq.com/docs/models",
    ),
    ("groq", "openai/gpt-oss-safeguard-20b"): ModelPricingEntry(
        provider="groq",
        model="openai/gpt-oss-safeguard-20b",
        display_name="GPT-OSS-Safeguard-20B",
        developer="OpenAI",
        input_per_1m_usd=0.17,
        cached_input_per_1m_usd=0.09,
        output_per_1m_usd=0.36,
        verified_date=DEFAULT_PRICING_VERIFIED_DATE,
        source_url="https://console.groq.com/docs/models",
    ),
    ("ollama", "llama3.2:3b"): ModelPricingEntry(
        provider="ollama",
        model="llama3.2:3b",
        display_name="Llama 3.2 3B",
        developer="Meta",
    ),
    ("deterministic", "deterministic-rule-v1"): ModelPricingEntry(
        provider="deterministic",
        model="deterministic-rule-v1",
        display_name="Deterministic Rules v1",
        developer="EnergyIQ",
    ),
    ("deterministic", "safety-guard-v1"): ModelPricingEntry(
        provider="deterministic",
        model="safety-guard-v1",
        display_name="Safety Guard v1",
        developer="EnergyIQ",
    ),
}


def _load_registry() -> dict[tuple[str, str], ModelPricingEntry]:
    registry = dict(_DEFAULT_REGISTRY)
    raw = os.environ.get("AI_ENGINE_MODEL_PRICING_JSON", "").strip()
    if not raw:
        return registry
    try:
        parsed = json.loads(raw)
        if not isinstance(parsed, list):
            logger.warning("AI_ENGINE_MODEL_PRICING_JSON must be a JSON array; ignoring override.")
            return registry
        for item in parsed:
            if not isinstance(item, dict):
                continue
            provider = str(item.get("provider", "")).strip().lower()
            model = str(item.get("model", "")).strip()
            if not provider or not model:
                continue
            registry[(provider, model)] = ModelPricingEntry(
                provider=provider,
                model=model,
                display_name=str(item.get("displayName") or model),
                developer=str(item.get("developer") or "Unknown"),
                input_per_1m_usd=(
                    float(item["inputPer1mUsd"])
                    if item.get("inputPer1mUsd") is not None
                    else None
                ),
                cached_input_per_1m_usd=(
                    float(item["cachedInputPer1mUsd"])
                    if item.get("cachedInputPer1mUsd") is not None
                    else None
                ),
                output_per_1m_usd=(
                    float(item["outputPer1mUsd"])
                    if item.get("outputPer1mUsd") is not None
                    else None
                ),
                verified_date=(
                    str(item["verifiedDate"]) if item.get("verifiedDate") else None
                ),
                source_url=str(item["sourceUrl"]) if item.get("sourceUrl") else None,
            )
    except Exception as exc:
        logger.warning(
            "Invalid AI_ENGINE_MODEL_PRICING_JSON type=%s; using built-in registry.",
            type(exc).__name__,
        )
    return registry


def get_model_metadata(provider: str, model: str) -> ModelPricingEntry:
    prov = (provider or "deterministic").strip().lower()
    mod = (model or "deterministic-rule-v1").strip()
    registry = _load_registry()
    if (prov, mod) in registry:
        return registry[(prov, mod)]
    # Derive clean fallback metadata without hardcoding unknown pricing
    if "/" in mod:
        dev_raw, name_raw = mod.split("/", 1)
        developer = dev_raw.capitalize()
        display = name_raw.upper() if len(name_raw) <= 24 else name_raw
    else:
        developer = "Local" if prov == "ollama" else "Unknown"
        display = mod
    return ModelPricingEntry(
        provider=prov,
        model=mod,
        display_name=display,
        developer=developer,
    )


def provider_display_name(provider: str) -> str:
    val = (provider or "").strip().lower()
    if val == "groq":
        return "Groq"
    if val == "ollama":
        return "Ollama"
    return "Deterministic"


def calculate_equivalent_cost(
    *,
    provider: str,
    model: str,
    prompt_tokens: int,
    completion_tokens: int,
    cached_tokens: int = 0,
) -> EquivalentCostBreakdown | None:
    """Compute estimated equivalent paid API cost from provider-reported token counts.

    Returns None when verified pricing is unavailable for the provider/model pair.
    `cached_tokens` is treated as a subset of `prompt_tokens` (OpenAI/Groq semantics).
    """
    entry = get_model_metadata(provider, model)
    if entry.input_per_1m_usd is None or entry.output_per_1m_usd is None:
        return None
    p_toks = max(0, int(prompt_tokens))
    c_toks = max(0, int(completion_tokens))
    cached = max(0, min(p_toks, int(cached_tokens)))
    uncached = p_toks - cached
    cached_rate = (
        entry.cached_input_per_1m_usd
        if entry.cached_input_per_1m_usd is not None
        else entry.input_per_1m_usd
    )
    uncached_usd = (uncached * entry.input_per_1m_usd) / 1_000_000.0
    cached_usd = (cached * cached_rate) / 1_000_000.0
    output_usd = (c_toks * entry.output_per_1m_usd) / 1_000_000.0
    return EquivalentCostBreakdown(
        uncached_input_usd=uncached_usd,
        cached_input_usd=cached_usd,
        output_usd=output_usd,
        total_usd=uncached_usd + cached_usd + output_usd,
        verified_date=entry.verified_date or "unverified",
    )
