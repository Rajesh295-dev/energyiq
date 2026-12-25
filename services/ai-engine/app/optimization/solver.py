"""Google OR-Tools MILP optimizer for 24h campus BESS, EV Hub A/B, and grid dispatch."""

from __future__ import annotations

import math
import time
from typing import Literal

from ortools.linear_solver import pywraplp
from pydantic import BaseModel, Field

from app.forecasting.dataset import (
    BUILDING_NON_LIGHTING_RATED_KW,
    SEASON_PARAMS,
    SOLAR_RATED_KW,
    WEATHER_SOLAR_ATTENUATION,
    WEATHER_TEMP_OFFSET,
    _building_shape,
    compute_solar_elevation_deg,
)

SeasonType = Literal["SPRING", "SUMMER", "FALL", "WINTER"]
WeatherType = Literal["CLEAR", "PARTLY_CLOUDY", "OVERCAST", "FOG", "RAIN", "SNOW"]

BESS_CAPACITY_KWH = 2000.0
BESS_MAX_POWER_KW = 500.0
BESS_MIN_SOC_PCT = 10.0
BESS_MAX_SOC_PCT = 95.0
BESS_RAMP_KW = 250.0
BESS_ROUND_TRIP_EFF = 0.90
BESS_ETA = math.sqrt(BESS_ROUND_TRIP_EFF)
EV_HUB_A_MAX_KW = 350.0
EV_HUB_B_MAX_KW = 220.0
PEAK_DEMAND_RATE_PER_KW_DAY = 0.40
BESS_WEAR_COST_PER_KWH = 0.005

SEASON_REP_DOY = {"SPRING": 105, "SUMMER": 196, "FALL": 288, "WINTER": 15}


def tou_tariff_rate(hour: int) -> float:
    if 16 <= hour <= 19:
        return 0.28
    if (7 <= hour <= 15) or (20 <= hour <= 21):
        return 0.16
    return 0.10


class OptimizationRequest(BaseModel):
    season: SeasonType
    weatherCondition: WeatherType
    initialSocPct: float = Field(ge=10.0, le=95.0, default=50.0)
    evHubATargetKwh: float = Field(ge=0.0, le=10000.0, default=1800.0)
    evHubBTargetKwh: float = Field(ge=0.0, le=10000.0, default=1100.0)
    gridCapacityKw: float = Field(ge=500.0, le=20000.0, default=5000.0)
    baseDemandKw: list[float] | None = Field(default=None, min_length=24, max_length=24)
    solarKw: list[float] | None = Field(default=None, min_length=24, max_length=24)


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
    infeasibilityReason: str | None = None
    tariffAssumptions: dict[str, object]
    metrics: dict[str, float]
    schedule: list[OptimizationStep]


def _build_deterministic_24h_inputs(
    season: SeasonType, weather: WeatherType
) -> tuple[list[float], list[float]]:
    doy = SEASON_REP_DOY[season]
    sp = SEASON_PARAMS[season]
    atten = WEATHER_SOLAR_ATTENUATION[weather]
    base_demand: list[float] = []
    solar: list[float] = []

    for h in range(24):
        mins = h * 60
        elev = compute_solar_elevation_deg(doy, mins)
        temp_wave = 0.5 - 0.5 * math.cos((2.0 * math.pi * (h - 5.0)) / 24.0)
        temp_c = (
            sp["temp_low"]
            + (sp["temp_high"] - sp["temp_low"]) * temp_wave
            + WEATHER_TEMP_OFFSET[weather]
        )
        delta_c = abs(temp_c - 19.5)
        hvac_factor = max(0.75, min(1.55, sp["base_hvac"] * (0.84 + delta_c * 0.013)))

        non_light = 0.0
        for bld_id, rated_kw, is_res in BUILDING_NON_LIGHTING_RATED_KW:
            shape = _building_shape(bld_id, float(h))
            occ_mult = (0.94 + 0.06 * sp["occ"]) if is_res else (0.45 + 0.55 * sp["occ"])
            ratio = max(0.10, min(1.0, 0.62 * shape * occ_mult + 0.38 * (hvac_factor / 1.55)))
            non_light += rated_kw * ratio

        is_day_lit = elev > 6.0
        interior_light = 185.0 if is_day_lit else 245.0
        exterior_light = (
            (0.0 if weather in ("CLEAR", "PARTLY_CLOUDY") else 52.0) if is_day_lit else 110.0
        )
        base_demand.append(round(non_light + interior_light + exterior_light, 2))

        if elev > 0.0:
            sin_elev = math.sin(math.radians(min(90.0, elev)))
            temp_derate = max(0.86, min(1.06, 1.0 - (temp_c - 25.0) * 0.0035))
            eff_factor = max(0.0, min(1.0, sin_elev * atten * temp_derate * 0.92))
            s_kw = max(0.0, SOLAR_RATED_KW * eff_factor)
            solar.append(round(s_kw, 2))
        else:
            solar.append(0.0)

    return base_demand, solar


def _unoptimized_ev_profiles(
    target_a_kwh: float, target_b_kwh: float
) -> tuple[list[float], list[float]]:
    raw_a = [
        0.28 + 0.52 * math.sin((math.pi * (h - 8.0)) / 9.5) if 8 <= h <= 17 else 0.06
        for h in range(24)
    ]
    raw_b = [0.62 if (h >= 17 or h < 2) else (0.34 if 2 <= h < 6 else 0.14) for h in range(24)]
    sum_a = sum(raw_a) or 1.0
    sum_b = sum(raw_b) or 1.0
    ev_a = [round(min(EV_HUB_A_MAX_KW, target_a_kwh * w / sum_a), 2) for w in raw_a]
    ev_b = [round(min(EV_HUB_B_MAX_KW, target_b_kwh * w / sum_b), 2) for w in raw_b]
    return ev_a, ev_b


def solve_dispatch_optimization(req: OptimizationRequest) -> OptimizationResponse:
    started = time.perf_counter()
    tariff_info = {
        "offPeakRate": 0.10,
        "midPeakRate": 0.16,
        "onPeakRate": 0.28,
        "onPeakHours": "16:00-19:59",
        "peakDemandChargePerKwDay": PEAK_DEMAND_RATE_PER_KW_DAY,
        "currency": "USD",
        "provenance": "SIMULATED",
    }

    if req.baseDemandKw is not None and req.solarKw is not None:
        base_demand = list(req.baseDemandKw)
        solar = list(req.solarKw)
    else:
        base_demand, solar = _build_deterministic_24h_inputs(req.season, req.weatherCondition)

    # Check obvious EV hub capacity feasibility before MILP
    hub_a_hours = list(range(7, 22))  # 15 hours (07:00..21:00)
    max_hub_a_kwh = len(hub_a_hours) * EV_HUB_A_MAX_KW
    max_hub_b_kwh = 24 * EV_HUB_B_MAX_KW
    if req.evHubATargetKwh > max_hub_a_kwh + 1e-6:
        return _infeasible_response(
            started,
            tariff_info,
            f"EV Hub A target ({req.evHubATargetKwh:.1f} kWh) exceeds daytime window capacity "
            f"({max_hub_a_kwh:.1f} kWh across {len(hub_a_hours)}h at {EV_HUB_A_MAX_KW:.0f} kW).",
        )
    if req.evHubBTargetKwh > max_hub_b_kwh + 1e-6:
        return _infeasible_response(
            started,
            tariff_info,
            f"EV Hub B target ({req.evHubBTargetKwh:.1f} kWh) exceeds 24h capacity "
            f"({max_hub_b_kwh:.1f} kWh at {EV_HUB_B_MAX_KW:.0f} kW).",
        )

    solver = pywraplp.Solver.CreateSolver("CBC")
    if solver is None:
        return _infeasible_response(started, tariff_info, "OR-Tools CBC solver unavailable.")

    min_soc_kwh = BESS_CAPACITY_KWH * (BESS_MIN_SOC_PCT / 100.0)
    max_soc_kwh = BESS_CAPACITY_KWH * (BESS_MAX_SOC_PCT / 100.0)
    init_soc_kwh = BESS_CAPACITY_KWH * (req.initialSocPct / 100.0)

    p_chg = [solver.NumVar(0.0, BESS_MAX_POWER_KW, f"p_chg_{t}") for t in range(24)]
    p_dis = [solver.NumVar(0.0, BESS_MAX_POWER_KW, f"p_dis_{t}") for t in range(24)]
    is_chg = [solver.BoolVar(f"is_chg_{t}") for t in range(24)]
    soc = [solver.NumVar(min_soc_kwh, max_soc_kwh, f"soc_{t}") for t in range(24)]

    ev_a = [
        solver.NumVar(0.0, EV_HUB_A_MAX_KW if t in hub_a_hours else 0.0, f"ev_a_{t}")
        for t in range(24)
    ]
    ev_b = [solver.NumVar(0.0, EV_HUB_B_MAX_KW, f"ev_b_{t}") for t in range(24)]

    grid_in = [solver.NumVar(0.0, req.gridCapacityKw, f"grid_in_{t}") for t in range(24)]
    grid_out = [solver.NumVar(0.0, 5000.0, f"grid_out_{t}") for t in range(24)]
    peak_grid = solver.NumVar(0.0, req.gridCapacityKw, "peak_grid")

    for t in range(24):
        # Prevent simultaneous charging and discharging
        solver.Add(p_chg[t] <= BESS_MAX_POWER_KW * is_chg[t])
        solver.Add(p_dis[t] <= BESS_MAX_POWER_KW * (1 - is_chg[t]))

        # Battery SoC evolution
        prev_soc = init_soc_kwh if t == 0 else soc[t - 1]
        solver.Add(soc[t] == prev_soc + BESS_ETA * p_chg[t] - (1.0 / BESS_ETA) * p_dis[t])

        # Ramp constraint
        if t > 0:
            net_t = p_chg[t] - p_dis[t]
            net_prev = p_chg[t - 1] - p_dis[t - 1]
            solver.Add(net_t - net_prev <= BESS_RAMP_KW)
            solver.Add(net_prev - net_t <= BESS_RAMP_KW)

        # Energy conservation
        solver.Add(
            grid_in[t] - grid_out[t] + solar[t] + p_dis[t] - p_chg[t]
            == base_demand[t] + ev_a[t] + ev_b[t]
        )
        solver.Add(peak_grid >= grid_in[t])

    # Terminal SoC >= initial SoC (prevent free end-of-day depletion)
    solver.Add(soc[23] >= init_soc_kwh)

    # Exact EV energy completion
    solver.Add(sum(ev_a) == req.evHubATargetKwh)
    solver.Add(sum(ev_b) == req.evHubBTargetKwh)

    # Objective: TOU energy cost + peak demand charge + battery wear - small solar export credit
    obj = solver.Objective()
    for t in range(24):
        rate = tou_tariff_rate(t)
        obj.SetCoefficient(grid_in[t], rate)
        obj.SetCoefficient(grid_out[t], -0.02)
        obj.SetCoefficient(p_chg[t], BESS_WEAR_COST_PER_KWH)
        obj.SetCoefficient(p_dis[t], BESS_WEAR_COST_PER_KWH)
    obj.SetCoefficient(peak_grid, PEAK_DEMAND_RATE_PER_KW_DAY)
    obj.SetMinimization()

    status_code = solver.Solve()
    solve_ms = int(round((time.perf_counter() - started) * 1000.0))

    if status_code not in (pywraplp.Solver.OPTIMAL, pywraplp.Solver.FEASIBLE):
        return _infeasible_response(
            started,
            tariff_info,
            "Campus demand + EV targets cannot be met within grid capacity and battery bounds.",
        )

    # Extract schedule & independently verify 0 hard-constraint violations
    schedule: list[OptimizationStep] = []
    violations = 0
    opt_energy_cost = 0.0
    opt_peak = 0.0
    opt_solar_used = 0.0
    total_solar = sum(solar)

    for t in range(24):
        pc = max(0.0, p_chg[t].solution_value())
        pd = max(0.0, p_dis[t].solution_value())
        ea = max(0.0, ev_a[t].solution_value())
        eb = max(0.0, ev_b[t].solution_value())
        gi = max(0.0, grid_in[t].solution_value())
        go = max(0.0, grid_out[t].solution_value())
        sc = soc[t].solution_value()
        soc_pct = (sc / BESS_CAPACITY_KWH) * 100.0

        # Verify hard constraints independently
        if pc > 1e-3 and pd > 1e-3:
            violations += 1
        if soc_pct < BESS_MIN_SOC_PCT - 0.05 or soc_pct > BESS_MAX_SOC_PCT + 0.05:
            violations += 1
        if gi > req.gridCapacityKw + 0.1:
            violations += 1
        bal = abs((gi - go + solar[t] + pd - pc) - (base_demand[t] + ea + eb))
        if bal > 0.1:
            violations += 1

        rate = tou_tariff_rate(t)
        opt_energy_cost += gi * rate
        opt_peak = max(opt_peak, gi)
        opt_solar_used += max(0.0, solar[t] - go)

        schedule.append(
            OptimizationStep(
                hour=t,
                timestamp=f"{t:02d}:00",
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

    opt_total_cost = opt_energy_cost + opt_peak * PEAK_DEMAND_RATE_PER_KW_DAY

    # Identical-input unoptimized baseline (stationary battery + unshifted EV profile)
    base_ev_a, base_ev_b = _unoptimized_ev_profiles(req.evHubATargetKwh, req.evHubBTargetKwh)
    base_energy_cost = 0.0
    base_peak = 0.0
    base_solar_used = 0.0
    for t in range(24):
        net = (base_demand[t] + base_ev_a[t] + base_ev_b[t]) - solar[t]
        gi = max(0.0, net)
        go = max(0.0, -net)
        base_energy_cost += gi * tou_tariff_rate(t)
        base_peak = max(base_peak, gi)
        base_solar_used += max(0.0, solar[t] - go)
    base_total_cost = base_energy_cost + base_peak * PEAK_DEMAND_RATE_PER_KW_DAY

    solar_util_pct = (opt_solar_used / total_solar * 100.0) if total_solar > 0.0 else 100.0
    base_solar_util_pct = (base_solar_used / total_solar * 100.0) if total_solar > 0.0 else 100.0
    base_ev_shortfall = max(
        0.0, req.evHubATargetKwh - sum(base_ev_a)
    ) + max(0.0, req.evHubBTargetKwh - sum(base_ev_b))
    baseline_comparable = 1.0 if base_ev_shortfall <= 1.0 else 0.0

    return OptimizationResponse(
        status="OPTIMAL" if status_code == pywraplp.Solver.OPTIMAL else "FEASIBLE",
        solveTimeMs=solve_ms,
        constraintViolations=violations,
        tariffAssumptions=tariff_info,
        metrics={
            "baselineTotalCostCurrency": round(base_total_cost, 2),
            "optimizedTotalCostCurrency": round(opt_total_cost, 2),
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
    started: float, tariff_info: dict[str, object], reason: str
) -> OptimizationResponse:
    return OptimizationResponse(
        status="INFEASIBLE",
        solveTimeMs=int(round((time.perf_counter() - started) * 1000.0)),
        constraintViolations=0,
        infeasibilityReason=reason,
        tariffAssumptions=tariff_info,
        metrics={},
        schedule=[],
    )
