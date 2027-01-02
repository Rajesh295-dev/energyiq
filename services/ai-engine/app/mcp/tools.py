"""Bounded MCP-compatible tool catalog and executor (contracts/schemas/mcp-tools-v1.schema.json)."""

from __future__ import annotations

import math
import time
from collections.abc import Callable
from datetime import UTC, date, datetime
from typing import Any, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, Field

from app.forecasting.service import (
    AnomalyObservation,
    AnomalyRequest,
    ForecastRequest,
    get_intelligence_service,
)
from app.optimization.solver import OptimizationRequest, solve_dispatch_optimization

VALID_SEASONS = {"SPRING", "SUMMER", "FALL", "WINTER"}
VALID_WEATHERS = {"CLEAR", "PARTLY_CLOUDY", "OVERCAST", "FOG", "RAIN", "SNOW"}
VALID_LIGHTING = {"AUTO", "DAYLIGHT", "NIGHT"}

SeasonType = Literal["SPRING", "SUMMER", "FALL", "WINTER"]
WeatherType = Literal["CLEAR", "PARTLY_CLOUDY", "OVERCAST", "FOG", "RAIN", "SNOW"]


class ToolCallAudit(BaseModel):
    toolName: str
    durationMs: float
    status: Literal["OK", "ERROR", "DENIED"]
    provenance: Literal[
        "SIMULATED", "PREDICTED", "OPTIMIZED_RECOMMENDATION", "HISTORICAL", "EXTERNAL"
    ]
    summary: str


class ActionProposal(BaseModel):
    proposalId: str
    actionType: Literal["UPDATE_SIMULATION"] = "UPDATE_SIMULATION"
    requiresConfirmation: Literal[True] = True
    mutatesState: Literal[False] = False
    summary: str
    payload: dict[str, Any]
    provenance: Literal["OPTIMIZED_RECOMMENDATION"] = "OPTIMIZED_RECOMMENDATION"


class CampusStateContext(BaseModel):
    season: SeasonType = "SUMMER"
    weatherCondition: WeatherType = "CLEAR"
    timeOfDayMinutes: int = Field(default=720, ge=0, le=1439)
    campusTotalDemandKw: float = Field(default=2450.0, ge=0.0, le=20000.0)
    solarGenerationKw: float = Field(default=820.0, ge=0.0, le=10000.0)
    batterySocPct: float = Field(default=50.0, ge=0.0, le=100.0)
    gridImportKw: float = Field(default=1630.0, ge=0.0, le=20000.0)
    gridCapacityKw: float = Field(default=5000.0, ge=500.0, le=20000.0)
    outdoorTempC: float = Field(default=26.0, ge=-40.0, le=60.0)
    evHubAActiveKw: float = Field(default=180.0, ge=0.0, le=1000.0)
    evHubBActiveKw: float = Field(default=95.0, ge=0.0, le=1000.0)
    evHubAOccupancyPct: float = Field(default=58.0, ge=0.0, le=100.0)
    evHubBOccupancyPct: float = Field(default=44.0, ge=0.0, le=100.0)
    simulationMode: Literal["LIVE", "EXPLORE"] = "LIVE"
    simulatedLocalDate: str | None = None
    timezone: str = "America/New_York"
    recentDemandKw: list[float] = Field(default_factory=list, max_length=672)
    recentDemandTimestamps: list[str] = Field(default_factory=list, max_length=672)
    historyTimestepMinutes: int = Field(default=60, ge=15, le=60)
    historyInvalidatedReason: str | None = None


def _resolve_simulated_start_ts(
    ctx: CampusStateContext, minute_zero: bool = True
) -> tuple[datetime, str]:
    """Resolves explicit simulated local date/time/tz (never wall-clock date when supplied)."""
    try:
        tz = ZoneInfo(ctx.timezone)
        tz_label = ctx.timezone
    except (ZoneInfoNotFoundError, KeyError, ValueError):
        tz = UTC
        tz_label = "UTC"
    if ctx.simulatedLocalDate:
        try:
            sim_date = date.fromisoformat(ctx.simulatedLocalDate)
        except ValueError:
            sim_date = datetime.now(tz).date()
    else:
        sim_date = datetime.now(tz).date()
    hh = ctx.timeOfDayMinutes // 60
    mm = 0 if minute_zero else (ctx.timeOfDayMinutes % 60)
    return datetime(sim_date.year, sim_date.month, sim_date.day, hh, mm, tzinfo=tz), tz_label


def get_mcp_tool_manifest() -> dict[str, Any]:
    """Returns bounded tool catalog conforming to contracts/schemas/mcp-tools-v1.schema.json."""
    return {
        "schemaVersion": "1.0.0",
        "provenanceDefault": "SIMULATED",
        "unitSystem": "SI",
        "tools": [
            {
                "name": "energyiq_get_campus_state",
                "description": (
                    "Read the visitor session's current simulated campus demand, solar, "
                    "battery SoC, grid import, weather, and season."
                ),
                "mutatesState": False,
                "requiresConfirmation": False,
                "inputSchema": {
                    "type": "object",
                    "additionalProperties": False,
                    "properties": {},
                    "required": [],
                },
            },
            {
                "name": "energyiq_get_demand_forecast",
                "description": (
                    "Run Phase 4 demand forecasting (1-48h) returning point predictions, "
                    "P10-P90 uncertainty, and baseline MAE."
                ),
                "mutatesState": False,
                "requiresConfirmation": False,
                "inputSchema": {
                    "type": "object",
                    "additionalProperties": False,
                    "properties": {
                        "horizonHours": {"type": "integer", "minimum": 1, "maximum": 48},
                    },
                    "required": [],
                },
            },
            {
                "name": "energyiq_get_solar_forecast",
                "description": (
                    "Run Phase 4 solar PV forecasting (1-48h) with weather attenuation "
                    "and P10-P90 bounds."
                ),
                "mutatesState": False,
                "requiresConfirmation": False,
                "inputSchema": {
                    "type": "object",
                    "additionalProperties": False,
                    "properties": {
                        "horizonHours": {"type": "integer", "minimum": 1, "maximum": 48},
                    },
                    "required": [],
                },
            },
            {
                "name": "energyiq_detect_anomalies",
                "description": (
                    "Evaluate the current session demand observation against the "
                    "IsolationForest residual anomaly detector."
                ),
                "mutatesState": False,
                "requiresConfirmation": False,
                "inputSchema": {
                    "type": "object",
                    "additionalProperties": False,
                    "properties": {
                        "observedDemandKw": {"type": "number", "minimum": 0, "maximum": 20000},
                    },
                    "required": [],
                },
            },
            {
                "name": "energyiq_get_ev_status",
                "description": (
                    "Read current EV Hub A and Hub B active power, utilization percentages, "
                    "and configured power limits."
                ),
                "mutatesState": False,
                "requiresConfirmation": False,
                "inputSchema": {
                    "type": "object",
                    "additionalProperties": False,
                    "properties": {},
                    "required": [],
                },
            },
            {
                "name": "energyiq_run_optimization",
                "description": (
                    "Run OR-Tools 24h MILP optimization comparing optimized dispatch against "
                    "baseline cost, peak, and solar utilization."
                ),
                "mutatesState": False,
                "requiresConfirmation": False,
                "inputSchema": {
                    "type": "object",
                    "additionalProperties": False,
                    "properties": {
                        "evHubATargetKwh": {"type": "number", "minimum": 0, "maximum": 10000},
                        "evHubBTargetKwh": {"type": "number", "minimum": 0, "maximum": 10000},
                    },
                    "required": [],
                },
            },
            {
                "name": "energyiq_propose_simulation_action",
                "description": (
                    "Validate and return a confirmation-gated simulation action proposal. "
                    "Never mutates simulation state directly."
                ),
                "mutatesState": False,
                "requiresConfirmation": True,
                "inputSchema": {
                    "type": "object",
                    "additionalProperties": False,
                    "properties": {
                        "season": {"type": "string", "enum": sorted(VALID_SEASONS)},
                        "weatherCondition": {"type": "string", "enum": sorted(VALID_WEATHERS)},
                        "timeOfDayMinutes": {"type": "integer", "minimum": 0, "maximum": 1439},
                        "lightingMode": {"type": "string", "enum": sorted(VALID_LIGHTING)},
                    },
                    "required": [],
                },
            },
        ],
    }


def _compact_tool_list_for_llm() -> list[dict[str, Any]]:
    """OpenAI/Groq-compatible compact tool specs (< 850 tokens total)."""
    manifest = get_mcp_tool_manifest()
    return [
        {
            "type": "function",
            "function": {
                "name": tool["name"],
                "description": tool["description"],
                "parameters": tool["inputSchema"],
            },
        }
        for tool in manifest["tools"]
    ]


def _validate_tool_arguments(schema: dict[str, Any], args: Any) -> None:
    """Enforce the catalog's flat, closed input schemas before dispatch.

    Only JSON strings, finite numbers and integers are accepted as declared.
    Do not coerce strings or booleans into numbers or silently ignore extra
    fields supplied by an untrusted model.
    """
    if not isinstance(args, dict):
        raise ValueError("Tool arguments must be a JSON object.")
    properties = schema["properties"]
    if set(args) - set(properties) or set(schema["required"]) - set(args):
        raise ValueError("Unexpected or missing tool arguments.")
    for key, value in args.items():
        rule = properties[key]
        field_type = rule["type"]
        if field_type == "string":
            if not isinstance(value, str) or ("enum" in rule and value not in rule["enum"]):
                raise ValueError("Invalid tool argument.")
        elif field_type in ("integer", "number"):
            if type(value) not in (int, float):
                raise ValueError("Invalid numeric tool argument.")
            if isinstance(value, float) and not math.isfinite(value):
                raise ValueError("Non-finite tool argument.")
            if field_type == "integer" and isinstance(value, float) and not value.is_integer():
                raise ValueError("Non-integer tool argument.")
            if value < rule["minimum"] or value > rule["maximum"]:
                raise ValueError("Tool argument out of range.")
        else:
            raise ValueError("Unsupported tool schema type.")


class BoundedToolExecutor:
    """Executes strictly allowlisted, non-mutating EnergyIQ tools scoped to one session."""

    def __init__(self, context: CampusStateContext, session_key: str) -> None:
        self.context = context
        self.session_key = session_key
        self._schemas = {
            tool["name"]: tool["inputSchema"]
            for tool in get_mcp_tool_manifest()["tools"]
        }
        self._handlers: dict[str, Callable[[dict[str, Any]], tuple[dict[str, Any], str, str]]] = {
            "energyiq_get_campus_state": self._get_campus_state,
            "energyiq_get_demand_forecast": self._get_demand_forecast,
            "energyiq_get_solar_forecast": self._get_solar_forecast,
            "energyiq_detect_anomalies": self._detect_anomalies,
            "energyiq_get_ev_status": self._get_ev_status,
            "energyiq_run_optimization": self._run_optimization,
            "energyiq_propose_simulation_action": self._propose_action,
        }

    def execute(
        self, tool_name: str, raw_args: dict[str, Any] | None = None
    ) -> tuple[dict[str, Any], ToolCallAudit]:
        started = time.perf_counter()
        args = {} if raw_args is None else raw_args
        handler = self._handlers.get(tool_name)
        if handler is None:
            audit = ToolCallAudit(
                toolName=tool_name,
                durationMs=round((time.perf_counter() - started) * 1000.0, 2),
                status="DENIED",
                provenance="SIMULATED",
                summary=f"Rejected unknown or unauthorized tool '{tool_name}'.",
            )
            return {"error": "TOOL_NOT_ALLOWED"}, audit

        try:
            _validate_tool_arguments(self._schemas[tool_name], args)
            data, provenance, summary = handler(args)
            audit = ToolCallAudit(
                toolName=tool_name,
                durationMs=round((time.perf_counter() - started) * 1000.0, 2),
                status="OK",
                provenance=provenance,  # type: ignore[arg-type]
                summary=summary,
            )
            return data, audit
        except Exception as exc:
            audit = ToolCallAudit(
                toolName=tool_name,
                durationMs=round((time.perf_counter() - started) * 1000.0, 2),
                status="ERROR",
                provenance="SIMULATED",
                summary=f"Tool failed: {type(exc).__name__}",
            )
            return {"error": type(exc).__name__}, audit

    def _get_campus_state(self, _args: dict[str, Any]) -> tuple[dict[str, Any], str, str]:
        c = self.context
        hh = c.timeOfDayMinutes // 60
        mm = c.timeOfDayMinutes % 60
        cap_kw = float(c.gridCapacityKw)
        headroom_kw = cap_kw - c.gridImportKw
        util_pct = (c.gridImportKw / cap_kw) * 100.0 if cap_kw > 0 else 0.0
        if c.gridImportKw > cap_kw + 1.0:
            grid_status = "EXCEEDED_LIMIT"
        elif abs(headroom_kw) <= 1.0:
            grid_status = "AT_LIMIT"
        else:
            grid_status = "WITHIN_LIMIT"
        data = {
            "provenance": "SIMULATED",
            "season": c.season,
            "weatherCondition": c.weatherCondition,
            "clockTime": f"{hh:02d}:{mm:02d}",
            "campusTotalDemandKw": round(c.campusTotalDemandKw, 2),
            "solarGenerationKw": round(c.solarGenerationKw, 2),
            "batterySocPct": round(c.batterySocPct, 1),
            "gridImportKw": round(c.gridImportKw, 2),
            "gridCapacityKw": round(cap_kw, 2),
            "gridUtilizationPct": round(util_pct, 1),
            "gridHeadroomKw": round(headroom_kw, 2),
            "gridStatus": grid_status,
            "outdoorTempC": round(c.outdoorTempC, 1),
            "simulationMode": c.simulationMode,
        }
        summary = (
            f"{c.season} {c.weatherCondition} at {hh:02d}:{mm:02d}: "
            f"demand {c.campusTotalDemandKw:.1f} kW, solar {c.solarGenerationKw:.1f} kW, "
            f"battery SoC {c.batterySocPct:.1f}%, net grid import {c.gridImportKw:.1f} kW "
            f"({util_pct:.1f}% of {cap_kw:,.0f} kW / {cap_kw / 1000.0:g} MW, "
            f"headroom {headroom_kw:,.1f} kW, {grid_status})."
        )
        return data, "SIMULATED", summary

    def _get_demand_forecast(self, args: dict[str, Any]) -> tuple[dict[str, Any], str, str]:
        horizon = int(args.get("horizonHours", 24))
        horizon = max(1, min(48, horizon))
        svc = get_intelligence_service()
        start_ts, tz_label = _resolve_simulated_start_ts(self.context, minute_zero=True)
        # Prefer bounded causal demand history; flag cold start transparently when < 24h.
        causal_history = [v for v in self.context.recentDemandKw if v >= 0.0]
        is_cold_start = len(causal_history) < 24
        cold_reason = (
            self.context.historyInvalidatedReason or "INSUFFICIENT_CAUSAL_HISTORY"
            if is_cold_start
            else None
        )
        req_history = causal_history if causal_history else [self.context.campusTotalDemandKw]
        req = ForecastRequest(
            target="DEMAND",
            horizonHours=horizon,
            timestepMinutes=60,
            season=self.context.season,
            weatherCondition=self.context.weatherCondition,
            startTimestamp=start_ts,
            outdoorTempC=self.context.outdoorTempC,
            recentDemandKw=req_history,
        )
        res = svc.forecast(req)
        peak_pt = max(res.points, key=lambda p: p.valueKw)
        min_pt = min(res.points, key=lambda p: p.valueKw)
        data = {
            "provenance": "PREDICTED",
            "modelVersion": res.modelVersion,
            "horizonHours": res.horizonHours,
            "peakKw": peak_pt.valueKw,
            "peakAt": peak_pt.timestamp,
            "minKw": min_pt.valueKw,
            "simulatedLocalTime": start_ts.isoformat(),
            "timezone": tz_label,
            "isColdStart": is_cold_start,
            "coldStartReason": cold_reason,
            "causalHistoryCount": len(causal_history),
            "metrics": res.metrics,
            "intervalCoverageNote": (
                "Historical holdout P10-P90 coverage; not guaranteed for individual future points."
            ),
            "points": [p.model_dump() for p in res.points],
        }
        cs_note = " (cold-start estimate: <24h causal history)" if is_cold_start else ""
        summary = (
            f"Demand peaks at {peak_pt.valueKw:.1f} kW "
            f"({peak_pt.timestamp[11:16]} simulated {tz_label}) "
            f"over next {horizon}h{cs_note} (model MAE {res.metrics.get('maeKw', 0):.1f} kW vs "
            f"baseline {res.metrics.get('baselineMaeKw', 0):.1f} kW)."
        )
        return data, "PREDICTED", summary

    def _get_solar_forecast(self, args: dict[str, Any]) -> tuple[dict[str, Any], str, str]:
        horizon = int(args.get("horizonHours", 24))
        horizon = max(1, min(48, horizon))
        svc = get_intelligence_service()
        start_ts, tz_label = _resolve_simulated_start_ts(self.context, minute_zero=True)
        req = ForecastRequest(
            target="SOLAR",
            horizonHours=horizon,
            timestepMinutes=60,
            season=self.context.season,
            weatherCondition=self.context.weatherCondition,
            startTimestamp=start_ts,
            outdoorTempC=self.context.outdoorTempC,
        )
        res = svc.forecast(req)
        peak_pt = max(res.points, key=lambda p: p.valueKw)
        total_kwh = round(sum(p.valueKw for p in res.points), 1)
        data = {
            "provenance": "PREDICTED",
            "modelVersion": res.modelVersion,
            "horizonHours": res.horizonHours,
            "peakKw": peak_pt.valueKw,
            "peakAt": peak_pt.timestamp,
            "totalEnergyKwh": total_kwh,
            "simulatedLocalTime": start_ts.isoformat(),
            "timezone": tz_label,
            "isColdStart": False,
            "metrics": res.metrics,
            "intervalCoverageNote": (
                "Historical holdout daytime P10-P90 coverage; not guaranteed per point."
            ),
            "points": [p.model_dump() for p in res.points],
        }
        summary = (
            f"Solar PV peaks at {peak_pt.valueKw:.1f} kW "
            f"({total_kwh:.1f} kWh total over {horizon}h simulated {tz_label}; "
            f"weather={self.context.weatherCondition})."
        )
        return data, "PREDICTED", summary

    def _detect_anomalies(self, args: dict[str, Any]) -> tuple[dict[str, Any], str, str]:
        observed_kw = float(args.get("observedDemandKw", self.context.campusTotalDemandKw))
        observed_kw = max(0.0, min(20000.0, observed_kw))
        svc = get_intelligence_service()
        now = datetime.now(UTC).replace(
            hour=self.context.timeOfDayMinutes // 60,
            minute=self.context.timeOfDayMinutes % 60,
            second=0,
            microsecond=0,
        )
        res = svc.detect_anomalies(
            AnomalyRequest(
                observations=[
                    AnomalyObservation(
                        timestamp=now,
                        observedDemandKw=observed_kw,
                        season=self.context.season,
                        weatherCondition=self.context.weatherCondition,
                        outdoorTempC=self.context.outdoorTempC,
                        lag1hDemandKw=self.context.campusTotalDemandKw,
                        lag24hDemandKw=self.context.campusTotalDemandKw,
                    )
                ]
            )
        )
        finding = res.findings[0]
        data = {
            "provenance": "PREDICTED",
            "modelVersion": res.modelVersion,
            "anomalyCount": res.anomalyCount,
            "findings": [f.model_dump() for f in res.findings],
        }
        summary = (
            f"Anomaly check ({observed_kw:.1f} kW vs expected {finding.expectedDemandKw:.1f} kW): "
            f"severity={finding.severity}, residual={finding.residualKw:+.1f} kW."
        )
        return data, "PREDICTED", summary

    def _get_ev_status(self, _args: dict[str, Any]) -> tuple[dict[str, Any], str, str]:
        c = self.context
        data = {
            "provenance": "SIMULATED",
            "hubA": {
                "activeKw": round(c.evHubAActiveKw, 1),
                "maxKw": 350.0,
                "occupancyPct": round(c.evHubAOccupancyPct, 1),
            },
            "hubB": {
                "activeKw": round(c.evHubBActiveKw, 1),
                "maxKw": 220.0,
                "occupancyPct": round(c.evHubBOccupancyPct, 1),
            },
            "totalEvKw": round(c.evHubAActiveKw + c.evHubBActiveKw, 1),
        }
        summary = (
            f"EV Hub A at {c.evHubAActiveKw:.1f}/350 kW ({c.evHubAOccupancyPct:.0f}% occupancy); "
            f"Hub B at {c.evHubBActiveKw:.1f}/220 kW ({c.evHubBOccupancyPct:.0f}% occupancy)."
        )
        return data, "SIMULATED", summary

    def _run_optimization(self, args: dict[str, Any]) -> tuple[dict[str, Any], str, str]:
        ev_a = float(args.get("evHubATargetKwh", 1800.0))
        ev_b = float(args.get("evHubBTargetKwh", 1100.0))
        ev_a = max(0.0, min(10000.0, ev_a))
        ev_b = max(0.0, min(10000.0, ev_b))
        soc = max(10.0, min(95.0, self.context.batterySocPct))
        grid_cap_kw = float(self.context.gridCapacityKw)
        start_ts = datetime.now(UTC).replace(
            hour=self.context.timeOfDayMinutes // 60,
            minute=0,
            second=0,
            microsecond=0,
        )
        from app.core.admission import get_cpu_admission_guard

        with get_cpu_admission_guard().acquire():
            res = solve_dispatch_optimization(
                OptimizationRequest(
                    season=self.context.season,
                    weatherCondition=self.context.weatherCondition,
                    initialSocPct=soc,
                    evHubATargetKwh=ev_a,
                    evHubBTargetKwh=ev_b,
                    gridCapacityKw=grid_cap_kw,
                    useMlForecast=True,
                    startTimestamp=start_ts,
                    outdoorTempC=self.context.outdoorTempC,
                )
            )
        data = res.model_dump()
        data["constraintsUsed"] = {
            "evHubATargetKwh": ev_a,
            "evHubBTargetKwh": ev_b,
            "initialSocPct": soc,
            "gridCapacityKw": grid_cap_kw,
            "gridCapacityMw": round(grid_cap_kw / 1000.0, 3),
        }
        if res.status == "INFEASIBLE":
            summary = f"Optimization infeasible: {res.infeasibilityReason}"
        else:
            m = res.metrics
            t = res.tariffAssumptions
            summary = (
                f"OR-Tools {res.status} in {res.solveTimeMs} ms "
                f"({res.constraintViolations} violations, grid cap "
                f"{grid_cap_kw:,.0f} kW / {grid_cap_kw / 1000.0:g} MW, "
                f"EV {m['evCompletionPct']:.0f}%, tariffs "
                f"${t['offPeakRate']:.2f}/${t['midPeakRate']:.2f}/${t['onPeakRate']:.2f}/kWh): "
                f"cost ${m['baselineTotalCostCurrency']:.2f} -> "
                f"${m['optimizedTotalCostCurrency']:.2f} "
                f"(${m['costDeltaCurrency']:.2f}), peak {m['baselinePeakDemandKw']:.1f} -> "
                f"{m['optimizedPeakDemandKw']:.1f} kW ({m['peakDemandDeltaKw']:.1f} kW)."
            )
        return data, "OPTIMIZED_RECOMMENDATION", summary

    def _propose_action(self, args: dict[str, Any]) -> tuple[dict[str, Any], str, str]:
        allowed_keys = {"season", "weatherCondition", "timeOfDayMinutes", "lightingMode"}
        unknown_keys = set(args.keys()) - allowed_keys
        if unknown_keys:
            raise ValueError(f"Unsupported action fields rejected: {sorted(unknown_keys)}")
        payload: dict[str, Any] = {}
        desc_parts: list[str] = []
        if "season" in args and str(args["season"]).upper() in VALID_SEASONS:
            payload["season"] = str(args["season"]).upper()
            desc_parts.append(f"season={payload['season']}")
        if "weatherCondition" in args and str(args["weatherCondition"]).upper() in VALID_WEATHERS:
            payload["weatherCondition"] = str(args["weatherCondition"]).upper()
            desc_parts.append(f"weather={payload['weatherCondition']}")
        if "timeOfDayMinutes" in args:
            mins = max(0, min(1439, int(args["timeOfDayMinutes"])))
            payload["timeOfDayMinutes"] = mins
            desc_parts.append(f"time={mins // 60:02d}:{mins % 60:02d}")
        if "lightingMode" in args and str(args["lightingMode"]).upper() in VALID_LIGHTING:
            payload["lightingMode"] = str(args["lightingMode"]).upper()
            desc_parts.append(f"lighting={payload['lightingMode']}")

        if not payload:
            raise ValueError("No valid simulation action fields supplied.")

        proposal = ActionProposal(
            proposalId=f"prop-{int(time.time() * 1000)}",
            summary=(
                "Proposed campus scenario update ("
                + ", ".join(desc_parts)
                + "). Requires owner confirmation."
            ),
            payload=payload,
        )
        return proposal.model_dump(), "OPTIMIZED_RECOMMENDATION", proposal.summary
