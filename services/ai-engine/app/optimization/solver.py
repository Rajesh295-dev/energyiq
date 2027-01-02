"""Google OR-Tools MILP optimizer for 24h (60m) and rolling 6h (15m) campus dispatch."""

from __future__ import annotations

import math
import time
from datetime import UTC, datetime, timedelta
from typing import Literal

from ortools.linear_solver import pywraplp
from pydantic import BaseModel, Field

from app.core.metrics import record_optimization_outcome
from app.physics.campus_physics import get_deterministic_profile, get_tariff_metadata
from app.physics.campus_physics import tou_tariff_rate as _contract_tou_tariff_rate

SeasonType = Literal["SPRING", "SUMMER", "FALL", "WINTER"]
WeatherType = Literal["CLEAR", "PARTLY_CLOUDY", "OVERCAST", "FOG", "RAIN", "SNOW"]
InputSourceType = Literal["DETERMINISTIC_SEASONAL_PROFILE", "ML_FORECAST", "CUSTOM_ARRAY"]
TariffProfileType = Literal["tariff-campus-java-v1", "tariff-spec007-historical-v1"]

BESS_CAPACITY_KWH = 2000.0
BESS_MAX_POWER_KW = 500.0
BESS_MIN_SOC_PCT = 10.0
BESS_MAX_SOC_PCT = 95.0
BESS_RAMP_KW_PER_HOUR = 250.0
BESS_ROUND_TRIP_EFF = 0.90
BESS_ETA = math.sqrt(BESS_ROUND_TRIP_EFF)
EV_HUB_A_MAX_KW = 350.0
EV_HUB_B_MAX_KW = 220.0
PEAK_DEMAND_RATE_PER_KW_DAY = 0.40
BESS_WEAR_COST_PER_KWH = 0.005

SEASON_REP_DOY = {"SPRING": 110, "SUMMER": 172, "FALL": 266, "WINTER": 355}


def tou_tariff_rate(
    hour: int,
    season: SeasonType = "SPRING",
    tariff_profile_id: TariffProfileType = "tariff-campus-java-v1",
) -> float:
    return _contract_tou_tariff_rate(hour, season=season, profile_id=tariff_profile_id)


class OptimizationRequest(BaseModel):
    season: SeasonType
    weatherCondition: WeatherType
    initialSocPct: float = Field(ge=10.0, le=95.0, default=50.0)
    evHubATargetKwh: float = Field(ge=0.0, le=10000.0, default=1800.0)
    evHubBTargetKwh: float = Field(ge=0.0, le=10000.0, default=1100.0)
    gridCapacityKw: float = Field(ge=500.0, le=20000.0, default=5000.0)
    horizonHours: Literal[6, 24] = 24
    timestepMinutes: Literal[15, 60] = 60
    tariffProfileId: TariffProfileType = "tariff-campus-java-v1"
    useMlForecast: bool = False
    startTimestamp: datetime | None = None
    outdoorTempC: float | None = None
    recentDemandKw: list[float] = Field(default_factory=list, max_length=672)
    baseDemandKw: list[float] | None = Field(default=None, min_length=6, max_length=96)
    solarKw: list[float] | None = Field(default=None, min_length=6, max_length=96)


class OptimizationStep(BaseModel):
    hour: int
    timestamp: str
    baseDemandKw: float
    solarKw: float
    evHubAKw: float
    evHubBKw: float
    batteryChargeKw: float
    batteryDischargeKw: float
    batterySocPct: float
    gridImportKw: float
    gridExportKw: float
    tariffRateCurrencyPerKwh: float


class OptimizationResponse(BaseModel):
    schemaVersion: str = "1.0.0"
    provenance: Literal["OPTIMIZED_RECOMMENDATION"] = "OPTIMIZED_RECOMMENDATION"
    unitSystem: Literal["SI"] = "SI"
    kind: Literal["OPTIMIZATION_RESPONSE"] = "OPTIMIZATION_RESPONSE"
    status: Literal["OPTIMAL", "FEASIBLE", "INFEASIBLE"]
    solver: str = "OR-Tools CBC_MIXED_INTEGER_PROGRAMMING"
    solveTimeMs: int
    constraintViolations: int
    horizonHours: int = 24
    timestepMinutes: int = 60
    inputSource: InputSourceType = "DETERMINISTIC_SEASONAL_PROFILE"
    forecastModelVersion: str | None = None
    forecastIssuedAt: str | None = None
    isColdStart: bool = False
    fallbackReason: str | None = None
    infeasibilityReason: str | None = None
    tariffAssumptions: dict[str, object]
    metrics: dict[str, float]
    schedule: list[OptimizationStep]


def _build_deterministic_inputs(
    season: SeasonType,
    weather: WeatherType,
    horizon_hours: int,
    timestep_minutes: int,
    start_ts: datetime | None = None,
) -> tuple[list[float], list[float], list[datetime]]:
    """Loads authoritative Java-exported 96-step profiles (no duplicated building math)."""
    doy_base = SEASON_REP_DOY[season]
    n_steps = horizon_hours * (60 // timestep_minutes)
    t0 = (
        start_ts.astimezone(UTC)
        if start_ts and start_ts.tzinfo
        else (
            start_ts.replace(tzinfo=UTC)
            if start_ts
            else datetime(2026, 1, 1, 0, 0, tzinfo=UTC) + timedelta(days=doy_base - 1)
        )
    )
    timestamps = [t0 + timedelta(minutes=s * timestep_minutes) for s in range(n_steps)]
    base_demand, solar = get_deterministic_profile(
        season=season,
        weather=weather,
        horizon_hours=horizon_hours,
        timestep_minutes=timestep_minutes,
        start_hour=t0.hour,
    )
    return base_demand, solar, timestamps


def _resolve_ml_forecasts(
    req: OptimizationRequest, n_steps: int
) -> tuple[list[float], list[float], list[datetime], str, str] | None:
    """Call Phase 4 IntelligenceService for aligned demand & solar predictions."""
    from app.forecasting.service import ForecastRequest, get_intelligence_service

    svc = get_intelligence_service()
    if not svc.available:
        return None
    doy_base = SEASON_REP_DOY[req.season]
    start_ts = (
        req.startTimestamp.astimezone(UTC)
        if req.startTimestamp and req.startTimestamp.tzinfo
        else (
            req.startTimestamp.replace(tzinfo=UTC)
            if req.startTimestamp
            else datetime(2026, 1, 1, 0, 0, tzinfo=UTC) + timedelta(days=doy_base - 1)
        )
    )
    demand_res = svc.forecast(
        ForecastRequest(
            target="DEMAND",
            horizonHours=req.horizonHours,
            timestepMinutes=req.timestepMinutes,
            season=req.season,
            weatherCondition=req.weatherCondition,
            startTimestamp=start_ts,
            outdoorTempC=req.outdoorTempC,
            recentDemandKw=req.recentDemandKw,
        )
    )
    solar_res = svc.forecast(
        ForecastRequest(
            target="SOLAR",
            horizonHours=req.horizonHours,
            timestepMinutes=req.timestepMinutes,
            season=req.season,
            weatherCondition=req.weatherCondition,
            startTimestamp=start_ts,
            outdoorTempC=req.outdoorTempC,
            recentDemandKw=req.recentDemandKw,
        )
    )
    if len(demand_res.points) != n_steps or len(solar_res.points) != n_steps:
        return None
    base_d = [max(0.0, float(p.valueKw)) for p in demand_res.points]
    sol = [max(0.0, float(p.valueKw)) for p in solar_res.points]
    if any(not math.isfinite(v) for v in base_d + sol):
        return None
    timestamps = [start_ts + timedelta(minutes=s * req.timestepMinutes) for s in range(n_steps)]
    return base_d, sol, timestamps, demand_res.modelVersion, demand_res.generatedAt


def _unoptimized_ev_profiles(
    target_a_kwh: float,
    target_b_kwh: float,
    timestamps: list[datetime],
    dt_hours: float,
) -> tuple[list[float], list[float]]:
    raw_a = [
        0.28 + 0.52 * math.sin((math.pi * (ts.hour - 8.0)) / 9.5) if 8 <= ts.hour <= 17 else 0.06
        for ts in timestamps
    ]
    raw_b = [
        0.62 if (ts.hour >= 17 or ts.hour < 2) else (0.34 if 2 <= ts.hour < 6 else 0.14)
        for ts in timestamps
    ]
    sum_a = sum(w * dt_hours for w in raw_a) or 1.0
    sum_b = sum(w * dt_hours for w in raw_b) or 1.0
    ev_a = [round(min(EV_HUB_A_MAX_KW, target_a_kwh * w / sum_a), 2) for w in raw_a]
    ev_b = [round(min(EV_HUB_B_MAX_KW, target_b_kwh * w / sum_b), 2) for w in raw_b]
    return ev_a, ev_b


def evaluate_schedule_cost_on_actuals(
    schedule: list[OptimizationStep],
    actual_demand_kw: list[float],
    actual_solar_kw: list[float],
    dt_hours: float,
) -> dict[str, float]:
    """Replay a planned dispatch schedule against realized actual demand/solar (offline eval)."""
    energy_cost = 0.0
    peak_kw = 0.0
    solar_used = 0.0
    total_solar = sum(s * dt_hours for s in actual_solar_kw)
    for step, act_d, act_s in zip(schedule, actual_demand_kw, actual_solar_kw, strict=True):
        net = (
            act_d
            + step.evHubAKw
            + step.evHubBKw
            + step.batteryChargeKw
            - step.batteryDischargeKw
            - act_s
        )
        gi = max(0.0, net)
        go = max(0.0, -net)
        energy_cost += gi * step.tariffRateCurrencyPerKwh * dt_hours
        peak_kw = max(peak_kw, gi)
        solar_used += max(0.0, (act_s - go) * dt_hours)
    return {
        "realizedTotalCostCurrency": round(energy_cost + peak_kw * PEAK_DEMAND_RATE_PER_KW_DAY, 2),
        "realizedPeakDemandKw": round(peak_kw, 2),
        "realizedSolarUtilizationPct": round(
            (solar_used / total_solar * 100.0) if total_solar > 0.0 else 100.0, 2
        ),
    }


def solve_dispatch_optimization(req: OptimizationRequest) -> OptimizationResponse:
    started = time.perf_counter()
    dt_hours = req.timestepMinutes / 60.0
    n_steps = req.horizonHours * (60 // req.timestepMinutes)
    tariff_meta = get_tariff_metadata(req.tariffProfileId)
    demand_rate = float(tariff_meta["modeledDemandChargeUsdPerKwDay"])
    peak_hours = tariff_meta["onPeakHours"]
    tariff_info = {
        **tariff_meta,
        "offPeakRate": tariff_meta["offPeakUsdPerKwh"],
        "midPeakRate": tariff_meta["midPeakUsdPerKwh"],
        "onPeakRate": tariff_meta["onPeakUsdPerKwh"],
        "onPeakHours": f"{min(peak_hours):02d}:00-{max(peak_hours):02d}:59",
        "peakDemandChargePerKwDay": demand_rate,
        "currency": "USD",
        "provenance": "SIMULATED",
    }

    input_source: InputSourceType = "DETERMINISTIC_SEASONAL_PROFILE"
    forecast_model_version: str | None = None
    forecast_issued_at: str | None = None
    is_cold_start = False
    fallback_reason: str | None = None

    if req.baseDemandKw is not None and req.solarKw is not None:
        if len(req.baseDemandKw) != n_steps or len(req.solarKw) != n_steps:
            return _infeasible_response(
                started,
                tariff_info,
                req.horizonHours,
                req.timestepMinutes,
                "CUSTOM_ARRAY",
                f"Custom forecast arrays must have exactly {n_steps} elements "
                f"for {req.horizonHours}h at {req.timestepMinutes}m.",
            )
        if any(not math.isfinite(v) or v < 0.0 for v in req.baseDemandKw + req.solarKw):
            return _infeasible_response(
                started,
                tariff_info,
                req.horizonHours,
                req.timestepMinutes,
                "CUSTOM_ARRAY",
                "Custom forecast arrays contain negative or non-finite values.",
            )
        base_demand = list(req.baseDemandKw)
        solar = list(req.solarKw)
        _, _, timestamps = _build_deterministic_inputs(
            req.season,
            req.weatherCondition,
            req.horizonHours,
            req.timestepMinutes,
            req.startTimestamp,
        )
        input_source = "CUSTOM_ARRAY"
    elif req.useMlForecast:
        ml = _resolve_ml_forecasts(req, n_steps)
        if ml is not None:
            base_demand, solar, timestamps, forecast_model_version, forecast_issued_at = ml
            input_source = "ML_FORECAST"
            is_cold_start = len(req.recentDemandKw) < (24 * (60 // req.timestepMinutes))
        else:
            base_demand, solar, timestamps = _build_deterministic_inputs(
                req.season,
                req.weatherCondition,
                req.horizonHours,
                req.timestepMinutes,
                req.startTimestamp,
            )
            input_source = "DETERMINISTIC_SEASONAL_PROFILE"
            fallback_reason = "ML_FORECAST_UNAVAILABLE"
    else:
        base_demand, solar, timestamps = _build_deterministic_inputs(
            req.season,
            req.weatherCondition,
            req.horizonHours,
            req.timestepMinutes,
            req.startTimestamp,
        )

    hub_a_allowed = [(7 <= ts.hour <= 21) if req.horizonHours == 24 else True for ts in timestamps]
    max_hub_a_kwh = sum(EV_HUB_A_MAX_KW * dt_hours for ok in hub_a_allowed if ok)
    max_hub_b_kwh = n_steps * EV_HUB_B_MAX_KW * dt_hours
    if req.evHubATargetKwh > max_hub_a_kwh + 1e-6:
        return _infeasible_response(
            started,
            tariff_info,
            req.horizonHours,
            req.timestepMinutes,
            input_source,
            f"EV Hub A target ({req.evHubATargetKwh:.1f} kWh) exceeds window capacity "
            f"({max_hub_a_kwh:.1f} kWh at {EV_HUB_A_MAX_KW:.0f} kW).",
        )
    if req.evHubBTargetKwh > max_hub_b_kwh + 1e-6:
        return _infeasible_response(
            started,
            tariff_info,
            req.horizonHours,
            req.timestepMinutes,
            input_source,
            f"EV Hub B target ({req.evHubBTargetKwh:.1f} kWh) exceeds window capacity "
            f"({max_hub_b_kwh:.1f} kWh at {EV_HUB_B_MAX_KW:.0f} kW).",
        )

    solver = pywraplp.Solver.CreateSolver("CBC")
    if solver is None:
        return _infeasible_response(
            started,
            tariff_info,
            req.horizonHours,
            req.timestepMinutes,
            input_source,
            "OR-Tools CBC solver unavailable.",
        )
    solver.SetTimeLimit(4000)

    min_soc_kwh = BESS_CAPACITY_KWH * (BESS_MIN_SOC_PCT / 100.0)
    max_soc_kwh = BESS_CAPACITY_KWH * (BESS_MAX_SOC_PCT / 100.0)
    init_soc_kwh = BESS_CAPACITY_KWH * (req.initialSocPct / 100.0)
    ramp_limit_kw = (
        BESS_RAMP_KW_PER_HOUR * dt_hours if req.timestepMinutes == 60 else BESS_RAMP_KW_PER_HOUR
    )

    p_chg = [solver.NumVar(0.0, BESS_MAX_POWER_KW, f"p_chg_{t}") for t in range(n_steps)]
    p_dis = [solver.NumVar(0.0, BESS_MAX_POWER_KW, f"p_dis_{t}") for t in range(n_steps)]
    is_chg = [solver.BoolVar(f"is_chg_{t}") for t in range(n_steps)]
    soc = [solver.NumVar(min_soc_kwh, max_soc_kwh, f"soc_{t}") for t in range(n_steps)]

    ev_a = [
        solver.NumVar(0.0, EV_HUB_A_MAX_KW if hub_a_allowed[t] else 0.0, f"ev_a_{t}")
        for t in range(n_steps)
    ]
    ev_b = [solver.NumVar(0.0, EV_HUB_B_MAX_KW, f"ev_b_{t}") for t in range(n_steps)]

    grid_in = [solver.NumVar(0.0, req.gridCapacityKw, f"grid_in_{t}") for t in range(n_steps)]
    grid_out = [solver.NumVar(0.0, 5000.0, f"grid_out_{t}") for t in range(n_steps)]
    peak_grid = solver.NumVar(0.0, req.gridCapacityKw, "peak_grid")

    for t in range(n_steps):
        solver.Add(p_chg[t] <= BESS_MAX_POWER_KW * is_chg[t])
        solver.Add(p_dis[t] <= BESS_MAX_POWER_KW * (1 - is_chg[t]))

        prev_soc = init_soc_kwh if t == 0 else soc[t - 1]
        solver.Add(
            soc[t]
            == prev_soc + BESS_ETA * p_chg[t] * dt_hours - (1.0 / BESS_ETA) * p_dis[t] * dt_hours
        )

        if t > 0:
            net_t = p_chg[t] - p_dis[t]
            net_prev = p_chg[t - 1] - p_dis[t - 1]
            solver.Add(net_t - net_prev <= ramp_limit_kw)
            solver.Add(net_prev - net_t <= ramp_limit_kw)

        solver.Add(
            grid_in[t] - grid_out[t] + solar[t] + p_dis[t] - p_chg[t]
            == base_demand[t] + ev_a[t] + ev_b[t]
        )
        solver.Add(peak_grid >= grid_in[t])

    # Terminal SoC >= initial SoC (prevents free end-of-horizon battery depletion)
    solver.Add(soc[n_steps - 1] >= init_soc_kwh)
    solver.Add(sum(ev_a[t] * dt_hours for t in range(n_steps)) == req.evHubATargetKwh)
    solver.Add(sum(ev_b[t] * dt_hours for t in range(n_steps)) == req.evHubBTargetKwh)

    obj = solver.Objective()
    for t in range(n_steps):
        rate = tou_tariff_rate(timestamps[t].hour, req.season, req.tariffProfileId)
        obj.SetCoefficient(grid_in[t], rate * dt_hours)
        obj.SetCoefficient(grid_out[t], -0.02 * dt_hours)
        obj.SetCoefficient(p_chg[t], BESS_WEAR_COST_PER_KWH * dt_hours)
        obj.SetCoefficient(p_dis[t], BESS_WEAR_COST_PER_KWH * dt_hours)
    obj.SetCoefficient(peak_grid, demand_rate)
    obj.SetMinimization()

    status_code = solver.Solve()
    solve_ms = int(round((time.perf_counter() - started) * 1000.0))

    if status_code not in (pywraplp.Solver.OPTIMAL, pywraplp.Solver.FEASIBLE):
        return _infeasible_response(
            started,
            tariff_info,
            req.horizonHours,
            req.timestepMinutes,
            input_source,
            "Campus demand + EV targets cannot be met within grid capacity and battery bounds.",
        )

    schedule: list[OptimizationStep] = []
    violations = 0
    opt_energy_cost = 0.0
    opt_import_kwh = 0.0
    opt_peak = 0.0
    opt_solar_used = 0.0
    total_solar = sum(s * dt_hours for s in solar)

    for t in range(n_steps):
        pc = max(0.0, p_chg[t].solution_value())
        pd = max(0.0, p_dis[t].solution_value())
        ea = max(0.0, ev_a[t].solution_value())
        eb = max(0.0, ev_b[t].solution_value())
        gi = max(0.0, grid_in[t].solution_value())
        go = max(0.0, grid_out[t].solution_value())
        soc_pct = (soc[t].solution_value() / BESS_CAPACITY_KWH) * 100.0

        if pc > 1e-3 and pd > 1e-3:
            violations += 1
        if soc_pct < BESS_MIN_SOC_PCT - 0.05 or soc_pct > BESS_MAX_SOC_PCT + 0.05:
            violations += 1
        if gi > req.gridCapacityKw + 0.1:
            violations += 1
        bal = abs((gi - go + solar[t] + pd - pc) - (base_demand[t] + ea + eb))
        if bal > 0.1:
            violations += 1

        ts = timestamps[t]
        rate = tou_tariff_rate(ts.hour, req.season, req.tariffProfileId)
        opt_energy_cost += gi * rate * dt_hours
        opt_import_kwh += gi * dt_hours
        opt_peak = max(opt_peak, gi)
        opt_solar_used += max(0.0, (solar[t] - go) * dt_hours)

        schedule.append(
            OptimizationStep(
                hour=ts.hour,
                timestamp=ts.strftime("%H:%M"),
                baseDemandKw=round(base_demand[t], 2),
                solarKw=round(solar[t], 2),
                evHubAKw=round(ea, 2),
                evHubBKw=round(eb, 2),
                batteryChargeKw=round(pc, 2),
                batteryDischargeKw=round(pd, 2),
                batterySocPct=round(soc_pct, 2),
                gridImportKw=round(gi, 2),
                gridExportKw=round(go, 2),
                tariffRateCurrencyPerKwh=rate,
            )
        )

    opt_demand_charge = opt_peak * demand_rate
    opt_total_cost = opt_energy_cost + opt_demand_charge
    base_ev_a, base_ev_b = _unoptimized_ev_profiles(
        req.evHubATargetKwh, req.evHubBTargetKwh, timestamps, dt_hours
    )
    base_energy_cost = 0.0
    base_import_kwh = 0.0
    base_peak = 0.0
    base_solar_used = 0.0
    for t in range(n_steps):
        net = (base_demand[t] + base_ev_a[t] + base_ev_b[t]) - solar[t]
        gi = max(0.0, net)
        go = max(0.0, -net)
        base_energy_cost += (
            gi * tou_tariff_rate(timestamps[t].hour, req.season, req.tariffProfileId) * dt_hours
        )
        base_import_kwh += gi * dt_hours
        base_peak = max(base_peak, gi)
        base_solar_used += max(0.0, (solar[t] - go) * dt_hours)
    base_demand_charge = base_peak * demand_rate
    base_total_cost = base_energy_cost + base_demand_charge

    solar_util_pct = (opt_solar_used / total_solar * 100.0) if total_solar > 0.0 else 100.0
    base_solar_util_pct = (base_solar_used / total_solar * 100.0) if total_solar > 0.0 else 100.0
    base_ev_shortfall = max(0.0, req.evHubATargetKwh - sum(v * dt_hours for v in base_ev_a)) + max(
        0.0, req.evHubBTargetKwh - sum(v * dt_hours for v in base_ev_b)
    )
    baseline_comparable = 1.0 if base_ev_shortfall <= 1.0 else 0.0

    status_label: Literal["OPTIMAL", "FEASIBLE"] = (
        "OPTIMAL" if status_code == pywraplp.Solver.OPTIMAL else "FEASIBLE"
    )
    record_optimization_outcome(
        status=status_label,
        duration_s=max(0.0, time.perf_counter() - started),
        constraint_violations=violations,
        baseline_comparable=(baseline_comparable == 1.0),
        cost_savings_currency=base_total_cost - opt_total_cost,
        energy_savings_kwh=base_import_kwh - opt_import_kwh,
        peak_reduction_kw=base_peak - opt_peak,
    )
    return OptimizationResponse(
        status=status_label,
        solveTimeMs=solve_ms,
        constraintViolations=violations,
        horizonHours=req.horizonHours,
        timestepMinutes=req.timestepMinutes,
        inputSource=input_source,
        forecastModelVersion=forecast_model_version,
        forecastIssuedAt=forecast_issued_at,
        isColdStart=is_cold_start,
        fallbackReason=fallback_reason,
        tariffAssumptions=tariff_info,
        metrics={
            "baselineTotalCostCurrency": round(base_total_cost, 2),
            "baselineEnergyCostCurrency": round(base_energy_cost, 2),
            "baselineDemandChargeCurrency": round(base_demand_charge, 2),
            "optimizedTotalCostCurrency": round(opt_total_cost, 2),
            "optimizedEnergyCostCurrency": round(opt_energy_cost, 2),
            "optimizedDemandChargeCurrency": round(opt_demand_charge, 2),
            "costDeltaCurrency": round(opt_total_cost - base_total_cost, 2),
            "baselinePeakDemandKw": round(base_peak, 2),
            "optimizedPeakDemandKw": round(opt_peak, 2),
            "peakDemandDeltaKw": round(opt_peak - base_peak, 2),
            "solarUtilizationPct": round(solar_util_pct, 2),
            "baselineSolarUtilizationPct": round(base_solar_util_pct, 2),
            "evCompletionPct": 100.0,
            "baselineComparable": baseline_comparable,
            "baselineEvShortfallKwh": round(base_ev_shortfall, 2),
        },
        schedule=schedule,
    )


def _infeasible_response(
    started: float,
    tariff_info: dict[str, object],
    horizon_hours: int,
    timestep_minutes: int,
    input_source: InputSourceType,
    reason: str,
) -> OptimizationResponse:
    elapsed_s = max(0.0, time.perf_counter() - started)
    record_optimization_outcome(
        status="INFEASIBLE",
        duration_s=elapsed_s,
        constraint_violations=0,
        baseline_comparable=False,
    )
    return OptimizationResponse(
        status="INFEASIBLE",
        solveTimeMs=int(round(elapsed_s * 1000.0)),
        constraintViolations=0,
        horizonHours=horizon_hours,
        timestepMinutes=timestep_minutes,
        inputSource=input_source,
        infeasibilityReason=reason,
        tariffAssumptions=tariff_info,
        metrics={},
        schedule=[],
    )
