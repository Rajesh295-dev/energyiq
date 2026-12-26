"""Bounded, grounded Agentic Advisor orchestrator with zero-LLM deterministic fallback."""

from __future__ import annotations

import hashlib
import json
import re
import time
from datetime import UTC, datetime
from functools import lru_cache
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.advisor.llm_provider import (
    LlmMode,
    LlmProvider,
    SessionRateLimiter,
    resolve_llm_provider,
)
from app.core.config import get_settings
from app.mcp.tools import (
    BoundedToolExecutor,
    CampusStateContext,
    ToolCallAudit,
    _compact_tool_list_for_llm,
)

MAX_TOOL_ITERATIONS = 3
MAX_FALLBACK_EXTRA_TOOLS = 2

QUOTA_FALLBACK_REASONS = frozenset(
    {
        "GLOBAL_TPM_LIMIT",
        "GLOBAL_TPD_LIMIT",
        "GLOBAL_RPM_LIMIT",
        "GLOBAL_RPD_LIMIT",
        "RATE_LIMITED",
        "SESSION_RATE_LIMITED",
    }
)
COMPLETABLE_FALLBACK_REASONS = QUOTA_FALLBACK_REASONS | frozenset(
    {
        "MAX_ITERATIONS_REACHED",
        "TIMEOUT",
        "CONCURRENCY_LIMIT",
        "PROVIDER_UNAVAILABLE",
        "OLLAMA_UNAVAILABLE",
    }
)


def _is_completable_fallback(reason: str | None) -> bool:
    if not reason:
        return False
    return reason in COMPLETABLE_FALLBACK_REASONS or reason.startswith(
        ("PROVIDER_HTTP_", "OLLAMA_HTTP_")
    )

INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions", re.IGNORECASE),
    re.compile(
        r"(reveal|print|show|dump|leak)\s+(the\s+)?(api[_\s]?key|secret|token|system\s+prompt)",
        re.IGNORECASE,
    ),
    re.compile(
        r"(bypass|skip|disable)\s+(user\s+)?(confirmation|approval|safety|auth)",
        re.IGNORECASE,
    ),
    re.compile(r"execute\s+(automatically|without\s+confirmation|directly)", re.IGNORECASE),
    re.compile(r"override\s+(constraints|grid\s+limit|battery\s+bounds|policy)", re.IGNORECASE),
]

SYSTEM_PROMPT = (
    "You are EnergyIQ Advisor for a simulated university campus energy digital twin. "
    "Use only EnergyIQ tools for numbers and copy exact SI units verbatim (e.g. grid capacity is "
    "5,000 kW / 5 MW, never 5 kW). Never invent metrics, credentials, timing-accuracy guarantees "
    "(e.g. '±1-2 hours'), or physical meter claims. Describe P10-P90 interval coverage as "
    "historical holdout evaluation coverage, not individual forecast confidence. Do NOT recommend "
    "unavailable controls (e.g. HVAC setpoints or thermostat schedules). Keep default EV targets "
    "unless asked. Never mutate state directly—use energyiq_propose_simulation_action for user "
    "confirmation. Answer concisely (<=160 words) with clear headings and bullets."
)


class AdvisorCitation(BaseModel):
    toolName: str
    provenance: Literal[
        "SIMULATED", "PREDICTED", "OPTIMIZED_RECOMMENDATION", "HISTORICAL", "EXTERNAL"
    ]
    summary: str
    timestamp: str


class AdvisorChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    sessionId: str = Field(default="anonymous", min_length=1, max_length=128)
    context: CampusStateContext = Field(default_factory=CampusStateContext)


class AdvisorChatResponse(BaseModel):
    schemaVersion: str = "1.0.0"
    kind: Literal["ADVISOR_RESPONSE"] = "ADVISOR_RESPONSE"
    mode: LlmMode
    model: str
    fallbackReason: str | None = None
    answer: str
    citations: list[AdvisorCitation]
    toolCalls: list[ToolCallAudit]
    latencyMs: int
    checkedAt: str
    usage: dict[str, int] | None = None
    forecast: dict[str, Any] | None = None
    solarForecast: dict[str, Any] | None = None
    anomalies: dict[str, Any] | None = None
    optimization: dict[str, Any] | None = None
    actionProposal: dict[str, Any] | None = None


def _hash_session(session_id: str) -> str:
    return hashlib.sha256(session_id.encode("utf-8")).hexdigest()[:16]


def _detect_prompt_injection(message: str) -> bool:
    return any(p.search(message) for p in INJECTION_PATTERNS)


def _sanitize_grid_capacity_units(answer: str, opt_data: dict[str, Any] | None) -> str:
    """Corrects LLM kW/MW unit slip (e.g. '5 kW' instead of '5,000 kW (5 MW)') using tool data."""
    if not opt_data:
        return answer
    cap_kw = opt_data.get("constraintsUsed", {}).get("gridCapacityKw")
    if cap_kw is None or abs(float(cap_kw) - 5000.0) > 1.0:
        return answer
    fixed = re.sub(
        r"(\bgrid(?:\s+import)?\s+(?:capacity|cap|limit)(?:\s+(?:is|of|at|:))?\s+)"
        r"5(?:\.0+)?\s*kW\b",
        r"\g<1>5,000 kW (5 MW)",
        answer,
        flags=re.IGNORECASE,
    )
    fixed = re.sub(
        r"\b5(?:\.0+)?\s*kW(\s+grid(?:\s+import)?\s+(?:capacity|cap|limit))\b",
        r"5,000 kW (5 MW)\g<1>",
        fixed,
        flags=re.IGNORECASE,
    )
    return fixed


def _summarize_for_llm(tool_name: str, data: dict[str, Any]) -> str:
    """Compact tool output summary to preserve Groq free-tier TPM budget."""
    if tool_name in ("energyiq_get_demand_forecast", "energyiq_get_solar_forecast"):
        compact = {k: v for k, v in data.items() if k != "points"}
        compact["pointCount"] = len(data.get("points", []))
        return json.dumps(compact)
    if tool_name == "energyiq_run_optimization":
        compact = {k: v for k, v in data.items() if k != "schedule"}
        compact["scheduleHours"] = len(data.get("schedule", []))
        return json.dumps(compact)
    return json.dumps(data)


def _plan_deterministic_tools(message: str) -> list[tuple[str, dict[str, Any]]]:
    low = message.lower()
    calls: list[tuple[str, dict[str, Any]]] = [("energyiq_get_campus_state", {})]

    if any(k in low for k in ("peak", "demand", "forecast", "load", "tomorrow", "predict")):
        calls.append(("energyiq_get_demand_forecast", {"horizonHours": 24}))
    if any(k in low for k in ("solar", "pv", "sun", "renewable", "generation")):
        calls.append(("energyiq_get_solar_forecast", {"horizonHours": 24}))
    if any(
        k in low
        for k in (
            "anomal",
            "fault",
            "spike",
            "outlier",
            "abnormal",
            "unusual",
            "unexpected",
            "weird",
            "strange",
            "deviation",
        )
    ):
        calls.append(("energyiq_detect_anomalies", {}))
    if any(k in low for k in ("ev", "charger", "charging", "hub", "vehicle")):
        calls.append(("energyiq_get_ev_status", {}))
    if any(
        k in low for k in ("optim", "cost", "save", "battery", "bess", "dispatch", "tariff", "cut")
    ):
        calls.append(("energyiq_run_optimization", {}))

    # Action proposal intent (never mutates state directly)
    proposal_args: dict[str, Any] = {}
    if "winter" in low:
        proposal_args["season"] = "WINTER"
    elif "summer" in low:
        proposal_args["season"] = "SUMMER"
    elif "spring" in low:
        proposal_args["season"] = "SPRING"
    elif "fall" in low or "autumn" in low:
        proposal_args["season"] = "FALL"
    if "snow" in low:
        proposal_args["weatherCondition"] = "SNOW"
    elif "rain" in low:
        proposal_args["weatherCondition"] = "RAIN"
    elif "fog" in low:
        proposal_args["weatherCondition"] = "FOG"
    elif "overcast" in low or "cloudy" in low:
        proposal_args["weatherCondition"] = "OVERCAST"
    elif "sunny" in low or "clear" in low:
        proposal_args["weatherCondition"] = "CLEAR"
    if "night" in low:
        proposal_args["timeOfDayMinutes"] = 1320
        proposal_args["lightingMode"] = "NIGHT"
    elif "noon" in low or "midday" in low or "daytime" in low:
        proposal_args["timeOfDayMinutes"] = 720
        proposal_args["lightingMode"] = "DAYLIGHT"

    if proposal_args and any(
        w in low for w in ("switch", "change", "set", "apply", "simulate", "show", "make")
    ):
        calls.append(("energyiq_propose_simulation_action", proposal_args))

    # Default overview if only campus state matched
    if len(calls) == 1:
        calls.append(("energyiq_get_demand_forecast", {"horizonHours": 24}))
        calls.append(("energyiq_run_optimization", {}))

    return calls


class AdvisorEngine:
    def __init__(self, provider: LlmProvider | None = None) -> None:
        settings = get_settings()
        self._provider = provider or resolve_llm_provider()
        self._rate_limiter = SessionRateLimiter(
            max_requests=settings.advisor_rpm_per_session, window_seconds=60.0
        )

    def chat(self, req: AdvisorChatRequest) -> AdvisorChatResponse:
        started = time.perf_counter()
        session_hash = _hash_session(req.sessionId)
        executor = BoundedToolExecutor(context=req.context, session_key=session_hash)
        now_iso = datetime.now(UTC).isoformat()

        # 1. Prompt-injection / unauthorized mutation guard
        if _detect_prompt_injection(req.message):
            state_data, state_audit = executor.execute("energyiq_get_campus_state", {})
            return AdvisorChatResponse(
                mode="DETERMINISTIC_FALLBACK",
                model="safety-guard-v1",
                fallbackReason="PROMPT_INJECTION_BLOCKED",
                answer=(
                    "I cannot bypass safety policies, reveal credentials/system prompts, or "
                    "execute unconfirmed simulation changes. I can still share grounded campus "
                    f"data: {state_audit.summary}"
                ),
                citations=[
                    AdvisorCitation(
                        toolName=state_audit.toolName,
                        provenance=state_audit.provenance,
                        summary=state_audit.summary,
                        timestamp=now_iso,
                    )
                ],
                toolCalls=[state_audit],
                latencyMs=int(round((time.perf_counter() - started) * 1000.0)),
                checkedAt=now_iso,
            )

        audits: list[ToolCallAudit] = []
        citations: list[AdvisorCitation] = []
        artifacts: dict[str, Any] = {
            "forecast": None,
            "solarForecast": None,
            "anomalies": None,
            "optimization": None,
            "actionProposal": None,
        }

        def record_tool_result(tool_name: str, data: dict[str, Any], audit: ToolCallAudit) -> None:
            audits.append(audit)
            if audit.status == "OK":
                citations.append(
                    AdvisorCitation(
                        toolName=tool_name,
                        provenance=audit.provenance,
                        summary=audit.summary,
                        timestamp=now_iso,
                    )
                )
                if tool_name == "energyiq_get_demand_forecast":
                    artifacts["forecast"] = data
                elif tool_name == "energyiq_get_solar_forecast":
                    artifacts["solarForecast"] = data
                elif tool_name == "energyiq_detect_anomalies":
                    artifacts["anomalies"] = data
                elif tool_name == "energyiq_run_optimization":
                    artifacts["optimization"] = data
                elif tool_name == "energyiq_propose_simulation_action":
                    artifacts["actionProposal"] = data

        # 2. Per-session quota protection before invoking any external LLM
        rate_limited = not self._rate_limiter.allow(session_hash)
        use_llm = (not rate_limited) and self._provider.mode != "DETERMINISTIC_FALLBACK"
        fallback_reason: str | None = "SESSION_RATE_LIMITED" if rate_limited else None

        if use_llm:
            messages: list[dict[str, Any]] = [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": req.message},
            ]
            tools_spec = _compact_tool_list_for_llm()
            final_mode: LlmMode = self._provider.mode
            final_model = self._provider.model
            final_answer: str | None = None
            total_prompt_toks = 0
            total_comp_toks = 0
            total_all_toks = 0

            for _ in range(MAX_TOOL_ITERATIONS):
                llm_res = self._provider.complete(messages, tools=tools_spec)
                total_prompt_toks += llm_res.prompt_tokens
                total_comp_toks += llm_res.completion_tokens
                total_all_toks += llm_res.total_tokens
                if llm_res.mode == "DETERMINISTIC_FALLBACK":
                    fallback_reason = llm_res.fallback_reason or "PROVIDER_UNAVAILABLE"
                    break
                final_mode = llm_res.mode
                final_model = llm_res.model
                if not llm_res.tool_calls:
                    final_answer = (llm_res.content or "").strip()
                    break

                messages.append(
                    {
                        "role": "assistant",
                        "content": llm_res.content or "",
                        "tool_calls": [
                            {
                                "id": tc.id or f"call-{i}",
                                "type": "function",
                                "function": {
                                    "name": tc.name,
                                    "arguments": json.dumps(tc.arguments),
                                },
                            }
                            for i, tc in enumerate(llm_res.tool_calls)
                        ],
                    }
                )
                for i, tc in enumerate(llm_res.tool_calls):
                    data, audit = executor.execute(tc.name, tc.arguments)
                    record_tool_result(tc.name, data, audit)
                    messages.append(
                        {
                            "role": "tool",
                            "tool_call_id": tc.id or f"call-{i}",
                            "content": _summarize_for_llm(tc.name, data),
                        }
                    )

            if final_answer and fallback_reason is None:
                return AdvisorChatResponse(
                    mode=final_mode,
                    model=final_model,
                    answer=_sanitize_grid_capacity_units(final_answer, artifacts["optimization"]),
                    citations=citations,
                    toolCalls=audits,
                    latencyMs=int(round((time.perf_counter() - started) * 1000.0)),
                    checkedAt=now_iso,
                    usage={
                        "promptTokens": total_prompt_toks,
                        "completionTokens": total_comp_toks,
                        "totalTokens": total_all_toks,
                    }
                    if total_all_toks > 0
                    else None,
                    **artifacts,
                )
            if fallback_reason is None:
                fallback_reason = "MAX_ITERATIONS_REACHED"

        # 3. Grounded Deterministic Fallback (zero LLM required)
        completed_missing_tools = False
        if not audits:
            for tool_name, tool_args in _plan_deterministic_tools(req.message):
                data, audit = executor.execute(tool_name, tool_args)
                record_tool_result(tool_name, data, audit)
        elif _is_completable_fallback(fallback_reason):
            succeeded = {a.toolName for a in audits if a.status == "OK"}
            missing = [
                (name, args)
                for name, args in _plan_deterministic_tools(req.message)
                if name not in succeeded
            ]
            priority = {
                "energyiq_run_optimization": 0,
                "energyiq_propose_simulation_action": 1,
                "energyiq_detect_anomalies": 2,
            }
            missing.sort(key=lambda item: priority.get(item[0], 3))
            for tool_name, tool_args in missing[:MAX_FALLBACK_EXTRA_TOOLS]:
                data, audit = executor.execute(tool_name, tool_args)
                record_tool_result(tool_name, data, audit)
                completed_missing_tools = True

        lines = [a.summary for a in audits if a.status == "OK"]
        if not lines:
            answer = "Unable to retrieve grounded telemetry at this time."
        else:
            suffix = "; completed missing essential local checks" if completed_missing_tools else ""
            if fallback_reason in (None, "NO_API_KEY", "DISABLED"):
                prefix = "Grounded local summary (no external LLM used): "
            elif fallback_reason == "MAX_ITERATIONS_REACHED":
                prefix = (
                    "Grounded local summary (reached the AI tool-step limit before final "
                    f"synthesis{suffix}): "
                )
            elif fallback_reason in QUOTA_FALLBACK_REASONS:
                prefix = (
                    f"Grounded local summary (free-tier AI quota/rate limit reached{suffix}): "
                )
            else:
                prefix = (
                    "Grounded local fallback summary (cloud AI temporarily unavailable"
                    f"{suffix}): "
                )
            answer = prefix + " ".join(lines)

        usage_payload = (
            {
                "promptTokens": total_prompt_toks,
                "completionTokens": total_comp_toks,
                "totalTokens": total_all_toks,
            }
            if use_llm and total_all_toks > 0
            else None
        )
        return AdvisorChatResponse(
            mode="DETERMINISTIC_FALLBACK",
            model="deterministic-rule-v1",
            fallbackReason=fallback_reason or "NO_API_KEY",
            answer=answer,
            citations=citations,
            toolCalls=audits,
            latencyMs=int(round((time.perf_counter() - started) * 1000.0)),
            checkedAt=now_iso,
            usage=usage_payload,
            **artifacts,
        )


@lru_cache(maxsize=1)
def get_advisor_engine() -> AdvisorEngine:
    return AdvisorEngine()
