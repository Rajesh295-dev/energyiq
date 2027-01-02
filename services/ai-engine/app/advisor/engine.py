"""Bounded, grounded Agentic Advisor orchestrator with zero-LLM deterministic fallback."""

from __future__ import annotations

import hashlib
import json
import re
import threading
import time
from collections.abc import Iterator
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
from app.core.metrics import (
    record_advisor_query,
    record_fallback,
    record_operation,
    record_recommendation,
    track_active_operation,
)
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

# Defense-in-depth fast-reject screening only (NOT the primary security boundary).
# Primary enforcement comes from allowlisted `mutatesState=false` tool schemas,
# backend-only credential isolation, session token verification, and Core API's
# single-use Flyway V6 proposal confirmation gate requiring explicit human approval.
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
    "5,000 kW / 5 MW, never 5 kW). Never invent battery schedules, SoC values, credentials, "
    "timing-accuracy guarantees (e.g. '±1-2 hours'), or physical meter claims. For battery "
    "dispatch questions, use batteryDispatch windows, power (kW), energy (kWh), initial/terminal "
    "SoC, tariffs, constraints, savings, and EV completion. For grid capacity questions, report "
    "gross demand separately from net grid import, configured capacity, utilization %, headroom, "
    "and status—never treat gross demand forecast as net grid import or guarantee future grid "
    "compliance from a snapshot or point forecast. Describe P10-P90 interval coverage as "
    "historical holdout evaluation coverage, not individual forecast confidence. Do NOT recommend "
    "unavailable controls (e.g. HVAC setpoints or thermostat schedules). Keep default EV targets "
    "unless asked. Never mutate state directly—use energyiq_propose_simulation_action for user "
    "confirmation. Answer concisely (<=180 words) with clear headings and bullets."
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
    ttftMs: int | None = None
    inferenceMode: Literal["streaming", "non_streaming", "deterministic"] | None = None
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


def _is_battery_dispatch_intent(message: str) -> bool:
    low = message.lower()
    has_battery = any(k in low for k in ("battery", "bess", "soc", "state of charge"))
    has_dispatch = any(
        k in low for k in ("charg", "discharg", "dispatch", "strategy", "when", "cost", "schedul")
    )
    return has_battery and has_dispatch


def _is_grid_capacity_intent(message: str) -> bool:
    low = message.lower()
    has_grid = any(k in low for k in ("grid", "capacity", "headroom", "5 mw", "5,000 kw"))
    has_check = any(
        k in low
        for k in ("exceed", "limit", "available", "risk", "meet", "headroom", "utiliz", "capacity")
    )
    return has_grid and has_check


def _step_end_label(timestamp: str, timestep_minutes: int) -> str:
    m = re.match(r"^(\d{2}):(\d{2})$", timestamp.strip())
    if not m:
        return timestamp
    total = (int(m.group(1)) * 60 + int(m.group(2)) + timestep_minutes) % 1440
    return f"{total // 60:02d}:{total % 60:02d}"


def _aggregate_dispatch_windows(
    schedule: list[dict[str, Any]],
    field: str,
    timestep_minutes: int,
) -> list[dict[str, Any]]:
    dt_hours = timestep_minutes / 60.0
    windows: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    for idx, step in enumerate(schedule):
        power_kw = float(step.get(field, 0.0) or 0.0)
        if power_kw > 0.1:
            ts = str(step.get("timestamp", f"{int(step.get('hour', idx)):02d}:00"))
            end_ts = _step_end_label(ts, timestep_minutes)
            tariff = float(step.get("tariffRateCurrencyPerKwh", 0.0) or 0.0)
            if current is None:
                current = {
                    "start": ts,
                    "end": end_ts,
                    "steps": 1,
                    "peakKw": power_kw,
                    "energyKwh": power_kw * dt_hours,
                    "tariffs": {tariff},
                }
            else:
                current["end"] = end_ts
                current["steps"] += 1
                current["peakKw"] = max(current["peakKw"], power_kw)
                current["energyKwh"] += power_kw * dt_hours
                current["tariffs"].add(tariff)
        elif current is not None:
            windows.append(current)
            current = None
    if current is not None:
        windows.append(current)

    formatted: list[dict[str, Any]] = []
    for w in windows:
        dur_h = w["steps"] * dt_hours
        formatted.append(
            {
                "window": f"{w['start']}–{w['end']}",
                "peakKw": round(w["peakKw"], 1),
                "avgKw": round(w["energyKwh"] / dur_h, 1) if dur_h > 0 else 0.0,
                "energyKwh": round(w["energyKwh"], 1),
                "tariffRates": sorted(round(t, 2) for t in w["tariffs"]),
            }
        )
    return formatted


def _summarize_battery_dispatch(opt_data: dict[str, Any] | None) -> dict[str, Any] | None:
    if not opt_data:
        return None
    status = opt_data.get("status", "UNKNOWN")
    if status == "INFEASIBLE":
        return {
            "status": "INFEASIBLE",
            "reason": opt_data.get("infeasibilityReason") or "Constraints infeasible.",
        }
    schedule = opt_data.get("schedule") or []
    if not schedule:
        return {"status": "INCOMPLETE", "reason": "No battery dispatch schedule returned."}

    timestep_minutes = int(opt_data.get("timestepMinutes") or 60)
    dt_hours = timestep_minutes / 60.0
    charge_windows = _aggregate_dispatch_windows(schedule, "batteryChargeKw", timestep_minutes)
    discharge_windows = _aggregate_dispatch_windows(
        schedule, "batteryDischargeKw", timestep_minutes
    )
    soc_vals = [float(s.get("batterySocPct", 0.0) or 0.0) for s in schedule]
    init_soc = float(
        opt_data.get("constraintsUsed", {}).get("initialSocPct", soc_vals[0])
    )
    term_soc = soc_vals[-1]
    total_charge_kwh = sum(
        float(s.get("batteryChargeKw", 0.0) or 0.0) * dt_hours for s in schedule
    )
    total_discharge_kwh = sum(
        float(s.get("batteryDischargeKw", 0.0) or 0.0) * dt_hours for s in schedule
    )
    metrics = opt_data.get("metrics") or {}
    base_cost = float(metrics.get("baselineTotalCostCurrency", 0.0) or 0.0)
    opt_cost = float(metrics.get("optimizedTotalCostCurrency", 0.0) or 0.0)
    return {
        "status": status,
        "timestepMinutes": timestep_minutes,
        "chargeWindows": charge_windows,
        "dischargeWindows": discharge_windows,
        "totalChargeEnergyKwh": round(total_charge_kwh, 1),
        "totalDischargeEnergyKwh": round(total_discharge_kwh, 1),
        "initialSocPct": round(init_soc, 1),
        "minSocPct": round(min(soc_vals), 1),
        "maxSocPct": round(max(soc_vals), 1),
        "terminalSocPct": round(term_soc, 1),
        "tariffAssumptions": opt_data.get("tariffAssumptions") or {},
        "constraintViolations": int(opt_data.get("constraintViolations", 0)),
        "predictedSavingsCurrency": round(base_cost - opt_cost, 2),
        "evCompletionPct": round(float(metrics.get("evCompletionPct", 0.0) or 0.0), 1),
    }


def _format_battery_dispatch_answer(opt_data: dict[str, Any] | None) -> str:
    summary = _summarize_battery_dispatch(opt_data)
    if summary is None:
        return (
            "Battery dispatch strategy is unavailable because optimization results are missing."
        )
    if summary["status"] == "INFEASIBLE":
        return f"Battery dispatch could not be computed (INFEASIBLE): {summary['reason']}"
    if summary["status"] == "INCOMPLETE":
        return f"Battery dispatch is incomplete: {summary['reason']}"

    def fmt_wins(wins: list[dict[str, Any]]) -> str:
        if not wins:
            return "none"
        parts = []
        for w in wins:
            rates = "/".join(f"${r:.2f}" for r in w["tariffRates"])
            parts.append(
                f"{w['window']} (peak {w['peakKw']:.1f} kW, avg {w['avgKw']:.1f} kW, "
                f"{w['energyKwh']:.1f} kWh at {rates}/kWh)"
            )
        return "; ".join(parts)

    t = summary["tariffAssumptions"]
    tariff_line = (
        f"off-peak ${t.get('offPeakRate', 0):.2f} / mid-peak ${t.get('midPeakRate', 0):.2f} / "
        f"on-peak ${t.get('onPeakRate', 0):.2f}/kWh ({t.get('onPeakHours', '16:00-19:59')}, "
        f"SIMULATED)"
        if t
        else "unspecified"
    )
    saved = summary["predictedSavingsCurrency"]
    savings_txt = (
        f"Saved ${saved:.2f}" if saved >= 0 else f"+${abs(saved):.2f} higher"
    )
    return (
        f"Battery dispatch ({summary['status']}, {summary['timestepMinutes']}-min steps, "
        f"OPTIMIZED_RECOMMENDATION): "
        f"Charge windows: {fmt_wins(summary['chargeWindows'])} "
        f"(total {summary['totalChargeEnergyKwh']:.1f} kWh). "
        f"Discharge windows: {fmt_wins(summary['dischargeWindows'])} "
        f"(total {summary['totalDischargeEnergyKwh']:.1f} kWh). "
        f"SoC trajectory: {summary['initialSocPct']:.1f}% initial -> "
        f"range {summary['minSocPct']:.1f}%–{summary['maxSocPct']:.1f}% -> "
        f"{summary['terminalSocPct']:.1f}% terminal. "
        f"Tariffs: {tariff_line}. "
        f"Constraints: {summary['constraintViolations']} violations, "
        f"EV completion {summary['evCompletionPct']:.1f}%. "
        f"Predicted simulated savings: {savings_txt}."
    )


def _format_grid_capacity_answer(
    state_data: dict[str, Any] | None,
    opt_data: dict[str, Any] | None,
    demand_forecast: dict[str, Any] | None,
) -> str:
    if not state_data:
        return "Grid capacity assessment is unavailable because campus state is missing."
    cap_kw = float(
        state_data.get("gridCapacityKw")
        or (opt_data or {}).get("constraintsUsed", {}).get("gridCapacityKw")
        or 5000.0
    )
    gross_kw = float(state_data.get("campusTotalDemandKw", 0.0) or 0.0)
    net_import_kw = float(state_data.get("gridImportKw", 0.0) or 0.0)
    headroom_kw = cap_kw - net_import_kw
    util_pct = (net_import_kw / cap_kw) * 100.0 if cap_kw > 0 else 0.0
    if net_import_kw > cap_kw + 1.0:
        status = "EXCEEDED_LIMIT"
    elif abs(headroom_kw) <= 1.0:
        status = "AT_LIMIT"
    else:
        status = "WITHIN_LIMIT"

    parts = [
        f"Current grid assessment ({status}, instantaneous SIMULATED snapshot): "
        f"gross campus demand {gross_kw:,.1f} kW, net grid import {net_import_kw:,.1f} kW, "
        f"configured capacity {cap_kw:,.0f} kW / {cap_kw / 1000.0:g} MW "
        f"({util_pct:.1f}% utilization, {headroom_kw:,.1f} kW headroom)."
    ]
    if opt_data and opt_data.get("status") != "INFEASIBLE" and (opt_data.get("schedule") or []):
        opt_peak_import = max(
            float(s.get("gridImportKw", 0.0) or 0.0) for s in opt_data["schedule"]
        )
        opt_util = (opt_peak_import / cap_kw) * 100.0 if cap_kw > 0 else 0.0
        opt_headroom = cap_kw - opt_peak_import
        opt_status = (
            "EXCEEDED_LIMIT"
            if opt_peak_import > cap_kw + 1.0
            else "AT_LIMIT"
            if abs(opt_headroom) <= 1.0
            else "WITHIN_LIMIT"
        )
        parts.append(
            f"Optimized net grid import peak (OPTIMIZED_RECOMMENDATION): "
            f"{opt_peak_import:,.1f} kW ({opt_util:.1f}% of {cap_kw:,.0f} kW, "
            f"{opt_headroom:,.1f} kW headroom, {opt_status}, "
            f"{int(opt_data.get('constraintViolations', 0))} violations)."
        )
    elif demand_forecast:
        peak_gross = float(demand_forecast.get("peakKw", 0.0) or 0.0)
        parts.append(
            f"Predicted gross demand peak (PREDICTED, NOT net grid import): "
            f"{peak_gross:,.1f} kW; solar PV and battery dispatch alter net grid import, "
            "so a gross point forecast alone cannot guarantee future grid compliance."
        )
    else:
        parts.append(
            "Instantaneous compliance reflects the current snapshot only and does not "
            "guarantee future grid compliance."
        )
    return " ".join(parts)


def _summarize_for_llm(tool_name: str, data: dict[str, Any]) -> str:
    """Compact tool output summary to preserve Groq free-tier TPM budget."""
    if tool_name in ("energyiq_get_demand_forecast", "energyiq_get_solar_forecast"):
        compact = {k: v for k, v in data.items() if k != "points"}
        compact["pointCount"] = len(data.get("points", []))
        return json.dumps(compact)
    if tool_name == "energyiq_run_optimization":
        compact = {k: v for k, v in data.items() if k != "schedule"}
        compact["scheduleSteps"] = len(data.get("schedule", []))
        compact["batteryDispatch"] = _summarize_battery_dispatch(data)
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
        k in low
        for k in (
            "optim",
            "cost",
            "save",
            "battery",
            "bess",
            "dispatch",
            "tariff",
            "cut",
            "grid capacity",
            "grid limit",
            "headroom",
            "5 mw",
            "5,000 kw",
        )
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
        with track_active_operation("advisor"):
            return self._chat_impl(req)

    def _chat_impl(self, req: AdvisorChatRequest) -> AdvisorChatResponse:
        started = time.perf_counter()
        session_hash = _hash_session(req.sessionId)
        executor = BoundedToolExecutor(context=req.context, session_key=session_hash)
        now_iso = datetime.now(UTC).isoformat()

        # 1. Prompt-injection / unauthorized mutation guard
        if _detect_prompt_injection(req.message):
            state_data, state_audit = executor.execute("energyiq_get_campus_state", {})
            elapsed_s = max(0.0, time.perf_counter() - started)
            record_fallback("PROMPT_INJECTION_BLOCKED")
            record_advisor_query("DETERMINISTIC_FALLBACK", "blocked")
            record_operation("advisor", "fallback", elapsed_s)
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
                latencyMs=int(round(elapsed_s * 1000.0)),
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

        state_data: dict[str, Any] | None = None

        def record_tool_result(tool_name: str, data: dict[str, Any], audit: ToolCallAudit) -> None:
            nonlocal state_data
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
                if tool_name == "energyiq_get_campus_state":
                    state_data = data
                elif tool_name == "energyiq_get_demand_forecast":
                    artifacts["forecast"] = data
                elif tool_name == "energyiq_get_solar_forecast":
                    artifacts["solarForecast"] = data
                elif tool_name == "energyiq_detect_anomalies":
                    artifacts["anomalies"] = data
                elif tool_name == "energyiq_run_optimization":
                    artifacts["optimization"] = data
                elif tool_name == "energyiq_propose_simulation_action":
                    artifacts["actionProposal"] = data
                    record_recommendation("action_proposal")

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
                elapsed_s = max(0.0, time.perf_counter() - started)
                record_advisor_query(final_mode, "completed")
                record_operation("advisor", "success", elapsed_s)
                return AdvisorChatResponse(
                    mode=final_mode,
                    model=final_model,
                    answer=_sanitize_grid_capacity_units(final_answer, artifacts["optimization"]),
                    citations=citations,
                    toolCalls=audits,
                    latencyMs=int(round(elapsed_s * 1000.0)),
                    checkedAt=now_iso,
                    inferenceMode="non_streaming",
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
            if _is_battery_dispatch_intent(req.message):
                answer = prefix + _format_battery_dispatch_answer(artifacts["optimization"])
            elif _is_grid_capacity_intent(req.message):
                answer = prefix + _format_grid_capacity_answer(
                    state_data, artifacts["optimization"], artifacts["forecast"]
                )
            else:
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
        eff_reason = fallback_reason or "NO_API_KEY"
        elapsed_s = max(0.0, time.perf_counter() - started)
        record_fallback(eff_reason)
        record_advisor_query("DETERMINISTIC_FALLBACK", "completed")
        op_status = "timeout" if eff_reason == "TIMEOUT" else "fallback"
        record_operation("advisor", op_status, elapsed_s)
        return AdvisorChatResponse(
            mode="DETERMINISTIC_FALLBACK",
            model="deterministic-rule-v1",
            fallbackReason=eff_reason,
            answer=answer,
            citations=citations,
            toolCalls=audits,
            latencyMs=int(round(elapsed_s * 1000.0)),
            checkedAt=now_iso,
            inferenceMode="deterministic",
            usage=usage_payload,
            **artifacts,
        )

    def chat_stream(
        self,
        req: AdvisorChatRequest,
        cancel_event: threading.Event | None = None,
    ) -> Iterator[dict[str, Any]]:
        """Yield progressive SSE-friendly dicts (`meta`, `tool`, `token`, `done`) for Advisor."""
        with track_active_operation("advisor"):
            yield from self._chat_stream_impl(req, cancel_event)

    def _chat_stream_impl(
        self,
        req: AdvisorChatRequest,
        cancel_event: threading.Event | None = None,
    ) -> Iterator[dict[str, Any]]:
        settings = get_settings()
        stream_fn = getattr(self._provider, "complete_stream", None)
        can_stream = (
            settings.advisor_streaming_enabled
            and self._provider.mode != "DETERMINISTIC_FALLBACK"
            and callable(stream_fn)
        )
        if not can_stream:
            resp = self._chat_impl(req)
            if resp.answer:
                yield {"event": "token", "data": {"text": resp.answer}}
            yield {"event": "done", "data": resp.model_dump()}
            return

        started = time.perf_counter()
        session_hash = _hash_session(req.sessionId)
        executor = BoundedToolExecutor(context=req.context, session_key=session_hash)
        now_iso = datetime.now(UTC).isoformat()

        if _detect_prompt_injection(req.message):
            state_data, state_audit = executor.execute("energyiq_get_campus_state", {})
            elapsed_s = max(0.0, time.perf_counter() - started)
            record_fallback("PROMPT_INJECTION_BLOCKED")
            record_advisor_query("DETERMINISTIC_FALLBACK", "blocked")
            record_operation("advisor", "fallback", elapsed_s)
            resp = AdvisorChatResponse(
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
                latencyMs=int(round(elapsed_s * 1000.0)),
                checkedAt=now_iso,
                inferenceMode="deterministic",
            )
            yield {"event": "token", "data": {"text": resp.answer}}
            yield {"event": "done", "data": resp.model_dump()}
            return

        audits: list[ToolCallAudit] = []
        citations: list[AdvisorCitation] = []
        artifacts: dict[str, Any] = {
            "forecast": None,
            "solarForecast": None,
            "anomalies": None,
            "optimization": None,
            "actionProposal": None,
        }
        state_data: dict[str, Any] | None = None

        def record_tool_result(tool_name: str, data: dict[str, Any], audit: ToolCallAudit) -> None:
            nonlocal state_data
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
                if tool_name == "energyiq_get_campus_state":
                    state_data = data
                elif tool_name == "energyiq_get_demand_forecast":
                    artifacts["forecast"] = data
                elif tool_name == "energyiq_get_solar_forecast":
                    artifacts["solarForecast"] = data
                elif tool_name == "energyiq_detect_anomalies":
                    artifacts["anomalies"] = data
                elif tool_name == "energyiq_run_optimization":
                    artifacts["optimization"] = data
                elif tool_name == "energyiq_propose_simulation_action":
                    artifacts["actionProposal"] = data
                    record_recommendation("action_proposal")

        rate_limited = not self._rate_limiter.allow(session_hash)
        fallback_reason: str | None = "SESSION_RATE_LIMITED" if rate_limited else None
        total_prompt_toks = 0
        total_comp_toks = 0
        total_all_toks = 0
        total_cached_toks = 0
        ttft_ms: int | None = None
        final_mode: LlmMode = self._provider.mode
        final_model = self._provider.model
        final_answer: str | None = None
        emitted_any_token = False

        yield {
            "event": "meta",
            "data": {
                "mode": self._provider.mode,
                "model": self._provider.model,
                "inferenceMode": "streaming",
            },
        }

        if not rate_limited:
            messages: list[dict[str, Any]] = [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": req.message},
            ]
            tools_spec = _compact_tool_list_for_llm()

            for _ in range(MAX_TOOL_ITERATIONS):
                if cancel_event is not None and cancel_event.is_set():
                    fallback_reason = "CANCELLED"
                    break
                llm_res = None
                for evt in stream_fn(messages, tools=tools_spec, cancel_event=cancel_event):
                    if evt.kind == "token":
                        emitted_any_token = True
                        yield {"event": "token", "data": {"text": evt.text}}
                    elif evt.kind == "done":
                        llm_res = evt.response
                if llm_res is None:
                    fallback_reason = "PROVIDER_UNAVAILABLE"
                    break
                total_prompt_toks += llm_res.prompt_tokens
                total_comp_toks += llm_res.completion_tokens
                total_all_toks += llm_res.total_tokens
                total_cached_toks += llm_res.cached_tokens
                if ttft_ms is None and llm_res.ttft_ms is not None:
                    ttft_ms = llm_res.ttft_ms
                if llm_res.fallback_reason == "CANCELLED":
                    fallback_reason = "CANCELLED"
                    break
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
                    yield {
                        "event": "tool",
                        "data": {"toolName": tc.name, "status": audit.status},
                    }
                    messages.append(
                        {
                            "role": "tool",
                            "tool_call_id": tc.id or f"call-{i}",
                            "content": _summarize_for_llm(tc.name, data),
                        }
                    )

            if fallback_reason == "CANCELLED":
                elapsed_s = max(0.0, time.perf_counter() - started)
                record_advisor_query("DETERMINISTIC_FALLBACK", "error")
                record_operation("advisor", "timeout", elapsed_s)
                return

            if final_answer and fallback_reason is None:
                elapsed_s = max(0.0, time.perf_counter() - started)
                record_advisor_query(final_mode, "completed")
                record_operation("advisor", "success", elapsed_s)
                usage_obj = (
                    {
                        "promptTokens": total_prompt_toks,
                        "completionTokens": total_comp_toks,
                        "totalTokens": total_all_toks,
                        "cachedTokens": total_cached_toks,
                    }
                    if total_all_toks > 0
                    else None
                )
                sanitized = _sanitize_grid_capacity_units(
                    final_answer, artifacts["optimization"]
                )
                resp = AdvisorChatResponse(
                    mode=final_mode,
                    model=final_model,
                    answer=sanitized,
                    citations=citations,
                    toolCalls=audits,
                    latencyMs=int(round(elapsed_s * 1000.0)),
                    checkedAt=now_iso,
                    ttftMs=ttft_ms,
                    inferenceMode="streaming",
                    usage=usage_obj,
                    **artifacts,
                )
                if not emitted_any_token:
                    yield {"event": "token", "data": {"text": sanitized}}
                yield {"event": "done", "data": resp.model_dump()}
                return
            if fallback_reason is None:
                fallback_reason = "MAX_ITERATIONS_REACHED"

        # Grounded deterministic fallback when streaming provider cannot complete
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
            if _is_battery_dispatch_intent(req.message):
                answer = prefix + _format_battery_dispatch_answer(artifacts["optimization"])
            elif _is_grid_capacity_intent(req.message):
                answer = prefix + _format_grid_capacity_answer(
                    state_data, artifacts["optimization"], artifacts["forecast"]
                )
            else:
                answer = prefix + " ".join(lines)

        eff_reason = fallback_reason or "NO_API_KEY"
        elapsed_s = max(0.0, time.perf_counter() - started)
        record_fallback(eff_reason)
        record_advisor_query("DETERMINISTIC_FALLBACK", "completed")
        op_status = "timeout" if eff_reason == "TIMEOUT" else "fallback"
        record_operation("advisor", op_status, elapsed_s)
        usage_payload = (
            {
                "promptTokens": total_prompt_toks,
                "completionTokens": total_comp_toks,
                "totalTokens": total_all_toks,
                "cachedTokens": total_cached_toks,
            }
            if total_all_toks > 0
            else None
        )
        resp = AdvisorChatResponse(
            mode="DETERMINISTIC_FALLBACK",
            model="deterministic-rule-v1",
            fallbackReason=eff_reason,
            answer=answer,
            citations=citations,
            toolCalls=audits,
            latencyMs=int(round(elapsed_s * 1000.0)),
            checkedAt=now_iso,
            ttftMs=ttft_ms,
            inferenceMode="deterministic",
            usage=usage_payload,
            **artifacts,
        )
        if not emitted_any_token:
            yield {"event": "token", "data": {"text": answer}}
        yield {"event": "done", "data": resp.model_dump()}


@lru_cache(maxsize=1)
def get_advisor_engine() -> AdvisorEngine:
    return AdvisorEngine()
