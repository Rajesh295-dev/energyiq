"""Apples-to-apples realized comparative decision evaluation (Phase 8B G1).

Supplies strictly causal 168h demand history from the held-out test split (`seed=42`) to
the Phase 4 ML forecaster (zero future leakage), solves each strategy independently, and
replays ALL FOUR schedules against IDENTICAL held-out simulated actual demand & solar profiles:
  1. Unoptimized operational baseline (stationary battery + unshifted EV profile)
  2. Deterministic seasonal-profile optimization
  3. ML forecast-driven optimization (causal 168h history, zero leakage)
  4. Perfect-information (oracle) benchmark (offline lower bound)

Also verifies multi-window rolling 6h x 15m dispatch across 4 consecutive windows (24h total)
carrying terminal battery SoC forward from window w to window w+1.
"""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np

from app.forecasting.dataset import (
    generate_simulated_year_dataset,
    split_chronological,
)
from app.optimization.solver import (
    BESS_CAPACITY_KWH,
    OptimizationRequest,
    OptimizationStep,
    _unoptimized_ev_profiles,
    evaluate_schedule_cost_on_actuals,
    solve_dispatch_optimization,
)

DEFAULT_REPORT_PATH = Path(__file__).resolve().parents[2] / "reports" / "decision_eval_v1.json"


def _compute_baseline_realized(
    actual_demand: list[float],
    actual_solar: list[float],
    timestamps: list[datetime],
    dt_hours: float,
    ev_a_kwh: float,
    ev_b_kwh: float,
    init_soc_pct: float,
    grid_cap_kw: float,
) -> dict[str, Any]:
    ev_a, ev_b = _unoptimized_ev_profiles(ev_a_kwh, ev_b_kwh, timestamps, dt_hours)
    steps: list[OptimizationStep] = []
    grid_violations = 0
    for i, ts in enumerate(timestamps):
        rate = (
            0.28
            if 16 <= ts.hour <= 19
            else (0.16 if (7 <= ts.hour <= 15 or 20 <= ts.hour <= 21) else 0.10)
        )
        net = actual_demand[i] + ev_a[i] + ev_b[i] - actual_solar[i]
        gi = max(0.0, net)
        go = max(0.0, -net)
        if gi > grid_cap_kw + 0.1:
            grid_violations += 1
        steps.append(
            OptimizationStep(
                hour=ts.hour,
                timestamp=ts.strftime("%H:%M"),
                baseDemandKw=round(actual_demand[i], 2),
                solarKw=round(actual_solar[i], 2),
                evHubAKw=round(ev_a[i], 2),
                evHubBKw=round(ev_b[i], 2),
                batteryChargeKw=0.0,
                batteryDischargeKw=0.0,
                batterySocPct=round(init_soc_pct, 2),
                gridImportKw=round(gi, 2),
                gridExportKw=round(go, 2),
                tariffRateCurrencyPerKwh=rate,
            )
        )
    realized = evaluate_schedule_cost_on_actuals(steps, actual_demand, actual_solar, dt_hours)
    realized["realizedGridViolations"] = float(grid_violations)
    realized["evShortfallKwh"] = round(
        max(0.0, ev_a_kwh - sum(v * dt_hours for v in ev_a))
        + max(0.0, ev_b_kwh - sum(v * dt_hours for v in ev_b)),
        2,
    )
    realized["terminalSocPct"] = round(init_soc_pct, 2)
    return realized


def _realized_metrics(
    schedule: list[OptimizationStep],
    actual_demand: list[float],
    actual_solar: list[float],
    dt_hours: float,
    grid_cap_kw: float,
    ev_a_kwh: float,
    ev_b_kwh: float,
) -> dict[str, Any]:
    realized = evaluate_schedule_cost_on_actuals(schedule, actual_demand, actual_solar, dt_hours)
    grid_violations = 0
    for step, act_d, act_s in zip(schedule, actual_demand, actual_solar, strict=True):
        net = (
            act_d
            + step.evHubAKw
            + step.evHubBKw
            + step.batteryChargeKw
            - step.batteryDischargeKw
            - act_s
        )
        if max(0.0, net) > grid_cap_kw + 0.1:
            grid_violations += 1
    ev_a_del = sum(s.evHubAKw * dt_hours for s in schedule)
    ev_b_del = sum(s.evHubBKw * dt_hours for s in schedule)
    realized["realizedGridViolations"] = float(grid_violations)
    realized["evShortfallKwh"] = round(
        max(0.0, ev_a_kwh - ev_a_del) + max(0.0, ev_b_kwh - ev_b_del), 2
    )
    realized["terminalSocPct"] = schedule[-1].batterySocPct if schedule else 0.0
    return realized


def _parse_utc(ts_val: Any) -> datetime:
    if isinstance(ts_val, datetime):
        return ts_val.astimezone(UTC) if ts_val.tzinfo else ts_val.replace(tzinfo=UTC)
    dt = datetime.fromisoformat(str(ts_val).replace("Z", "+00:00"))
    return dt.astimezone(UTC) if dt.tzinfo else dt.replace(tzinfo=UTC)


def _eval_held_out_window(
    test_df: Any,
    origin_idx: int,
    label: str,
    ev_a_kwh: float,
    ev_b_kwh: float,
    grid_cap_kw: float,
    init_soc_pct: float = 50.0,
) -> dict[str, Any]:
    # 24h at 60-min resolution sampled cleanly from the 15-min held-out test split (stride=4)
    hist_indices = list(range(origin_idx - 672, origin_idx, 4))  # 168 hourly causal steps
    fut_indices = list(range(origin_idx, origin_idx + 96, 4))  # 24 hourly future actuals

    causal_history = [float(test_df.iloc[i]["demand_kw"]) for i in hist_indices]
    actual_demand = [float(test_df.iloc[i]["demand_kw"]) for i in fut_indices]
    actual_solar = [float(test_df.iloc[i]["solar_kw"]) for i in fut_indices]
    timestamps = [_parse_utc(test_df.iloc[i]["timestamp"]) for i in fut_indices]

    issue_row = test_df.iloc[origin_idx]
    season = str(issue_row["season"])
    weather = str(issue_row["weather_condition"])
    outdoor_temp_c = float(issue_row["outdoor_temp_c"])
    start_ts = timestamps[0]

    base_real = _compute_baseline_realized(
        actual_demand, actual_solar, timestamps, 1.0, ev_a_kwh, ev_b_kwh, init_soc_pct, grid_cap_kw
    )

    det_res = solve_dispatch_optimization(
        OptimizationRequest(
            season=season,  # type: ignore[arg-type]
            weatherCondition=weather,  # type: ignore[arg-type]
            initialSocPct=init_soc_pct,
            evHubATargetKwh=ev_a_kwh,
            evHubBTargetKwh=ev_b_kwh,
            gridCapacityKw=grid_cap_kw,
            horizonHours=24,
            timestepMinutes=60,
            useMlForecast=False,
            startTimestamp=start_ts,
        )
    )
    ml_res = solve_dispatch_optimization(
        OptimizationRequest(
            season=season,  # type: ignore[arg-type]
            weatherCondition=weather,  # type: ignore[arg-type]
            initialSocPct=init_soc_pct,
            evHubATargetKwh=ev_a_kwh,
            evHubBTargetKwh=ev_b_kwh,
            gridCapacityKw=grid_cap_kw,
            horizonHours=24,
            timestepMinutes=60,
            useMlForecast=True,
            startTimestamp=start_ts,
            outdoorTempC=outdoor_temp_c,
            recentDemandKw=causal_history,
        )
    )
    oracle_res = solve_dispatch_optimization(
        OptimizationRequest(
            season=season,  # type: ignore[arg-type]
            weatherCondition=weather,  # type: ignore[arg-type]
            initialSocPct=init_soc_pct,
            evHubATargetKwh=ev_a_kwh,
            evHubBTargetKwh=ev_b_kwh,
            gridCapacityKw=grid_cap_kw,
            horizonHours=24,
            timestepMinutes=60,
            startTimestamp=start_ts,
            baseDemandKw=actual_demand,
            solarKw=actual_solar,
        )
    )

    det_real = _realized_metrics(
        det_res.schedule, actual_demand, actual_solar, 1.0, grid_cap_kw, ev_a_kwh, ev_b_kwh
    )
    ml_real = _realized_metrics(
        ml_res.schedule, actual_demand, actual_solar, 1.0, grid_cap_kw, ev_a_kwh, ev_b_kwh
    )
    oracle_real = _realized_metrics(
        oracle_res.schedule, actual_demand, actual_solar, 1.0, grid_cap_kw, ev_a_kwh, ev_b_kwh
    )

    ml_pred_demand = [s.baseDemandKw for s in ml_res.schedule]
    ml_pred_solar = [s.solarKw for s in ml_res.schedule]
    det_pred_demand = [s.baseDemandKw for s in det_res.schedule]
    det_pred_solar = [s.solarKw for s in det_res.schedule]

    demand_mae_ml = float(np.mean(np.abs(np.array(ml_pred_demand) - np.array(actual_demand))))
    solar_mae_ml = float(np.mean(np.abs(np.array(ml_pred_solar) - np.array(actual_solar))))
    demand_mae_det = float(np.mean(np.abs(np.array(det_pred_demand) - np.array(actual_demand))))
    solar_mae_det = float(np.mean(np.abs(np.array(det_pred_solar) - np.array(actual_solar))))

    # Verify mathematical oracle lower-bound property
    oracle_cost = oracle_real["realizedTotalCostCurrency"]
    lb_valid = (
        (
            oracle_cost <= det_real["realizedTotalCostCurrency"] + 0.05
            and oracle_cost <= ml_real["realizedTotalCostCurrency"] + 0.05
            and oracle_cost <= base_real["realizedTotalCostCurrency"] + 0.05
        )
        if oracle_res.status == "OPTIMAL"
        and det_res.status == "OPTIMAL"
        and ml_res.status == "OPTIMAL"
        else None
    )

    return {
        "scenarioId": label,
        "issuedAtUtc": start_ts.isoformat(),
        "season": season,
        "weatherCondition": weather,
        "evHubATargetKwh": ev_a_kwh,
        "evHubBTargetKwh": ev_b_kwh,
        "gridCapacityKw": grid_cap_kw,
        "causalHistorySteps": len(causal_history),
        "isColdStart": ml_res.isColdStart,
        "oracleLowerBoundValid": lb_valid,
        "forecastError": {
            "mlDemandMaeKw": round(demand_mae_ml, 2),
            "mlSolarMaeKw": round(solar_mae_ml, 2),
            "detDemandMaeKw": round(demand_mae_det, 2),
            "detSolarMaeKw": round(solar_mae_det, 2),
        },
        "baselineRealized": base_real,
        "deterministicOpt": {
            "plannedStatus": det_res.status,
            "plannedViolations": det_res.constraintViolations,
            "plannedCostUsd": det_res.metrics.get("optimizedTotalCostCurrency"),
            "solveTimeMs": det_res.solveTimeMs,
            **det_real,
        },
        "mlForecastOpt": {
            "plannedStatus": ml_res.status,
            "inputSource": ml_res.inputSource,
            "forecastModelVersion": ml_res.forecastModelVersion,
            "plannedViolations": ml_res.constraintViolations,
            "plannedCostUsd": ml_res.metrics.get("optimizedTotalCostCurrency"),
            "solveTimeMs": ml_res.solveTimeMs,
            **ml_real,
        },
        "perfectInfoOracle": {
            "plannedStatus": oracle_res.status,
            "plannedViolations": oracle_res.constraintViolations,
            "solveTimeMs": oracle_res.solveTimeMs,
            **oracle_real,
        },
    }


def _eval_rolling_6h_15m(test_df: Any, start_idx: int) -> dict[str, Any]:
    """Run 4 consecutive rolling 6h x 15m dispatch windows (24h total) carrying SoC forward."""
    soc_pct = 50.0
    windows: list[dict[str, Any]] = []
    total_realized_cost = 0.0
    total_planned_viol = 0
    total_realized_viol = 0

    for w in range(4):
        idx = start_idx + w * 24
        causal_15m = [float(test_df.iloc[i]["demand_kw"]) for i in range(idx - 672, idx)]
        actual_d = [float(test_df.iloc[i]["demand_kw"]) for i in range(idx, idx + 24)]
        actual_s = [float(test_df.iloc[i]["solar_kw"]) for i in range(idx, idx + 24)]
        row = test_df.iloc[idx]
        ts0 = _parse_utc(row["timestamp"])
        res = solve_dispatch_optimization(
            OptimizationRequest(
                season=str(row["season"]),  # type: ignore[arg-type]
                weatherCondition=str(row["weather_condition"]),  # type: ignore[arg-type]
                initialSocPct=soc_pct,
                evHubATargetKwh=450.0,
                evHubBTargetKwh=275.0,
                gridCapacityKw=5000.0,
                horizonHours=6,
                timestepMinutes=15,
                useMlForecast=True,
                startTimestamp=ts0,
                outdoorTempC=float(row["outdoor_temp_c"]),
                recentDemandKw=causal_15m,
            )
        )
        real = _realized_metrics(res.schedule, actual_d, actual_s, 0.25, 5000.0, 450.0, 275.0)
        next_soc = real["terminalSocPct"]
        windows.append(
            {
                "windowIndex": w,
                "startUtc": ts0.isoformat(),
                "inputSource": res.inputSource,
                "isColdStart": res.isColdStart,
                "initialSocPct": round(soc_pct, 2),
                "terminalSocPct": round(next_soc, 2),
                "plannedStatus": res.status,
                "plannedViolations": res.constraintViolations,
                "realizedGridViolations": int(real["realizedGridViolations"]),
                "realizedCostUsd": real["realizedTotalCostCurrency"],
                "solveTimeMs": res.solveTimeMs,
            }
        )
        total_realized_cost += real["realizedTotalCostCurrency"]
        total_planned_viol += res.constraintViolations
        total_realized_viol += int(real["realizedGridViolations"])
        soc_pct = max(10.0, min(95.0, next_soc))

    return {
        "windowCount": 4,
        "totalIntervals": 96,
        "timestepMinutes": 15,
        "totalRealizedCostUsd": round(total_realized_cost, 2),
        "totalPlannedViolations": total_planned_viol,
        "totalRealizedGridViolations": total_realized_viol,
        "bessCapacityKwh": BESS_CAPACITY_KWH,
        "windows": windows,
    }


def run_decision_evaluation(output_path: Path = DEFAULT_REPORT_PATH) -> dict[str, Any]:
    df = generate_simulated_year_dataset(seed=42)
    _, _, test_df = split_chronological(df)
    test_df = test_df.reset_index(drop=True)

    # Select 4 distinct held-out daily origins (Fall/Winter holdout slice) after 7d warmup
    def _pick_origin(target_weather: str, target_season: str, fallback: int) -> int:
        for o in range(672, len(test_df) - 96, 96):
            r = test_df.iloc[o]
            if str(r["season"]) == target_season and str(r["weather_condition"]) == target_weather:
                return o
        for o in range(672, len(test_df) - 96, 96):
            if str(test_df.iloc[o]["weather_condition"]) == target_weather:
                return o
        return fallback

    o_fall_clear = _pick_origin("CLEAR", "FALL", 672)
    o_winter_clear = _pick_origin("CLEAR", "WINTER", 672 + 96 * 20)
    o_winter_snow = _pick_origin("SNOW", "WINTER", 672 + 96 * 30)
    o_rain = _pick_origin("RAIN", "FALL", 672 + 96 * 10)

    specs = [
        ("heldout_fall_clear", o_fall_clear, 1800.0, 1100.0, 5000.0),
        ("heldout_rain", o_rain, 1800.0, 1100.0, 5000.0),
        ("heldout_winter_clear", o_winter_clear, 1800.0, 1100.0, 5000.0),
        ("heldout_winter_snow", o_winter_snow, 1800.0, 1100.0, 5000.0),
        ("heldout_high_ev", o_winter_clear, 3000.0, 2000.0, 5000.0),
        ("heldout_grid_stress", o_winter_snow, 1800.0, 1100.0, 3900.0),
    ]

    scenarios = [
        _eval_held_out_window(test_df, idx, label, eva, evb, gcap)
        for label, idx, eva, evb, gcap in specs
    ]
    rolling = _eval_rolling_6h_15m(test_df, o_winter_clear)

    report = {
        "schemaVersion": "2.0.0",
        "generatedAt": datetime.now(UTC).isoformat(),
        "provenance": "SIMULATED_HELDOUT_REPLAY",
        "methodology": (
            "All four strategies run independently using only information available at issuance "
            "time t_0 (ML uses strictly causal 168h demand history; Det uses seasonal/weather "
            "profile; Oracle sees actual held-out demand/solar). All schedules are replayed "
            "against identical held-out actual profiles with identical initial SoC (50%), "
            "terminal SoC >= 50%, TOU tariffs, and EV targets. Note: holdout split covers "
            "late Fall & Winter (Days 305-365); Summer/Spring held-out replay is unavailable "
            "without altering the chronological split."
        ),
        "scenarios": scenarios,
        "rolling6h15m": rolling,
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    rep = run_decision_evaluation()
    for r in rep["scenarios"]:
        b = r["baselineRealized"]["realizedTotalCostCurrency"]
        d = r["deterministicOpt"]["realizedTotalCostCurrency"]
        m = r["mlForecastOpt"]["realizedTotalCostCurrency"]
        o = r["perfectInfoOracle"]["realizedTotalCostCurrency"]
        dm = r["forecastError"]["mlDemandMaeKw"]
        dd = r["forecastError"]["detDemandMaeKw"]
        print(
            f"{r['scenarioId']:22s} ({r['season']:6s} {r['weatherCondition']:13s}) | "
            f"base=${b:8.2f} det=${d:8.2f} ml=${m:8.2f} oracle=${o:8.2f} | "
            f"MAE(ml/det)={dm:5.1f}/{dd:5.1f} | LB={r['oracleLowerBoundValid']}"
        )
    rr = rep["rolling6h15m"]
    print(
        f"ROLLING_6Hx4 (96x15m): totalRealized=${rr['totalRealizedCostUsd']:.2f} "
        f"plannedViol={rr['totalPlannedViolations']} "
        f"realizedGridViol={rr['totalRealizedGridViolations']}"
    )
