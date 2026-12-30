"""Authoritative comparative decision evaluation on Java-exported campus_year_v2 (SYS-05).

Generates `reports/decision_eval_v2.json` WITHOUT touching historical `decision_eval_v1.json`.
Evaluates Baseline, Deterministic Opt (Java profiles), ML Opt (phase4-v2.0.0 with 168h history),
and Perfect-Info Oracle under identical actuals, bounds, and `tariff-campus-java-v1`, plus a
sensitivity comparison under preserved historical `tariff-spec007-historical-v1`.
"""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from app.forecasting.service import get_intelligence_service
from app.forecasting.train_v2 import load_authoritative_v2_dataframe
from app.optimization.solver import (
    OptimizationRequest,
    OptimizationStep,
    solve_dispatch_optimization,
)
from app.physics.campus_physics import get_tariff_metadata, tou_tariff_rate

AI_ROOT = Path(__file__).resolve().parents[2]
REPORTS_DIR = AI_ROOT / "reports"


def _replay_on_actuals(
    schedule: list[OptimizationStep],
    actual_demand: list[float],
    actual_solar: list[float],
    dt_hours: float,
    season: str,
    tariff_profile_id: str,
    grid_cap_kw: float,
) -> dict[str, Any]:
    meta = get_tariff_metadata(tariff_profile_id)
    demand_rate = float(meta["modeledDemandChargeUsdPerKwDay"])
    energy_cost = 0.0
    peak_kw = 0.0
    grid_viol = 0
    for step, act_d, act_s in zip(schedule, actual_demand, actual_solar, strict=True):
        net = (
            act_d
            + step.evHubAKw
            + step.evHubBKw
            + step.batteryChargeKw
            - step.batteryDischargeKw
            - act_s
        )
        gi = max(0.0, net)
        if gi > grid_cap_kw + 0.1:
            grid_viol += 1
        rate = tou_tariff_rate(step.hour, season=season, profile_id=tariff_profile_id)
        energy_cost += gi * rate * dt_hours
        peak_kw = max(peak_kw, gi)
    demand_charge = peak_kw * demand_rate
    return {
        "realizedEnergyCostCurrency": round(energy_cost, 2),
        "realizedDemandChargeCurrency": round(demand_charge, 2),
        "realizedTotalCostCurrency": round(energy_cost + demand_charge, 2),
        "realizedPeakDemandKw": round(peak_kw, 2),
        "realizedGridViolations": grid_viol,
    }


def _baseline_schedule(
    actual_demand: list[float],
    actual_solar: list[float],
    hours: list[int],
    ev_a_target: float,
    ev_b_target: float,
    dt_hours: float,
) -> list[OptimizationStep]:
    import math

    raw_a = [
        0.28 + 0.52 * math.sin((math.pi * (h - 8.0)) / 9.5) if 8 <= h <= 17 else 0.06 for h in hours
    ]
    raw_b = [0.62 if (h >= 17 or h < 2) else (0.34 if 2 <= h < 6 else 0.14) for h in hours]
    sa = sum(w * dt_hours for w in raw_a) or 1.0
    sb = sum(w * dt_hours for w in raw_b) or 1.0
    steps: list[OptimizationStep] = []
    for i, h in enumerate(hours):
        ea = min(350.0, ev_a_target * raw_a[i] / sa)
        eb = min(220.0, ev_b_target * raw_b[i] / sb)
        gi = max(0.0, actual_demand[i] + ea + eb - actual_solar[i])
        go = max(0.0, actual_solar[i] - (actual_demand[i] + ea + eb))
        steps.append(
            OptimizationStep(
                hour=h,
                timestamp=f"{h:02d}:00",
                baseDemandKw=round(actual_demand[i], 2),
                solarKw=round(actual_solar[i], 2),
                evHubAKw=round(ea, 2),
                evHubBKw=round(eb, 2),
                batteryChargeKw=0.0,
                batteryDischargeKw=0.0,
                batterySocPct=50.0,
                gridImportKw=round(gi, 2),
                gridExportKw=round(go, 2),
                tariffRateCurrencyPerKwh=0.0,
            )
        )
    return steps


def _pick_day(test_df: pd.DataFrame, season: str, weather: str | None = None) -> int:
    sub = test_df[test_df["season"] == season]
    if weather:
        wsub = sub[sub["weather_condition"] == weather]
        if len(wsub) >= 96:
            sub = wsub
    for doy, grp in sub.groupby("day_of_year"):
        if len(grp) == 96:
            return int(doy)
    return int(test_df["day_of_year"].iloc[10])


def main() -> None:
    df, ds_manifest = load_authoritative_v2_dataframe()
    get_intelligence_service.cache_clear()
    svc = get_intelligence_service()
    if not svc.available:
        raise RuntimeError(f"phase4-v2.0.0 artifacts unavailable: {svc.load_error}")

    test_df = df[df["day_of_year"] >= 305].copy()
    fall_doy = _pick_day(test_df, "FALL", "CLEAR")
    fall_rain_doy = _pick_day(test_df, "FALL", "RAIN")
    win_clear_doy = _pick_day(test_df, "WINTER", "CLEAR")
    win_snow_doy = _pick_day(test_df, "WINTER", "SNOW")

    scenario_specs = [
        ("heldout_fall_clear", fall_doy, 1800.0, 1100.0, 5000.0),
        ("heldout_fall_rain", fall_rain_doy, 1800.0, 1100.0, 5000.0),
        ("heldout_winter_clear", win_clear_doy, 1800.0, 1100.0, 5000.0),
        ("heldout_winter_snow", win_snow_doy, 1800.0, 1100.0, 5000.0),
        ("heldout_high_ev", win_clear_doy, 3000.0, 2000.0, 5000.0),
        ("heldout_grid_stress", win_snow_doy, 1800.0, 1100.0, 4200.0),
    ]

    scenarios_out: list[dict[str, Any]] = []
    tariff_default = "tariff-campus-java-v1"
    tariff_hist = "tariff-spec007-historical-v1"

    for scen_id, doy, ev_a, ev_b, grid_cap in scenario_specs:
        day_rows = df[df["day_of_year"] == doy].sort_values("minute_of_day")
        hourly = day_rows[day_rows["minute_of_day"] % 60 == 0].copy()
        season = str(hourly["season"].mode().iloc[0])
        weather = str(hourly["weather_condition"].mode().iloc[0])
        start_ts = pd.Timestamp(hourly["timestamp"].iloc[0]).to_pydatetime().astimezone(UTC)
        # Non-EV actual base demand = total - ev (matches optimization formulation cleanly)
        act_d = (hourly["total_demand_kw"] - hourly["ev_demand_kw"]).to_numpy(dtype=float).tolist()
        act_s = hourly["solar_kw"].to_numpy(dtype=float).tolist()
        hours = (hourly["minute_of_day"] // 60).astype(int).tolist()

        # Strictly causal 168h demand history strictly BEFORE start of day doy
        hist_rows = df[df["day_of_year"] < doy].tail(672)
        causal_hist = hist_rows["total_demand_kw"].to_numpy(dtype=float).tolist()

        base_sched = _baseline_schedule(act_d, act_s, hours, ev_a, ev_b, 1.0)
        base_rep = _replay_on_actuals(
            base_sched, act_d, act_s, 1.0, season, tariff_default, grid_cap
        )

        det_res = solve_dispatch_optimization(
            OptimizationRequest(
                season=season,
                weatherCondition=weather,
                evHubATargetKwh=ev_a,
                evHubBTargetKwh=ev_b,
                gridCapacityKw=grid_cap,
                horizonHours=24,
                timestepMinutes=60,
                tariffProfileId=tariff_default,
                useMlForecast=False,
                startTimestamp=start_ts,
            )
        )
        det_rep = _replay_on_actuals(
            det_res.schedule, act_d, act_s, 1.0, season, tariff_default, grid_cap
        )

        ml_res = solve_dispatch_optimization(
            OptimizationRequest(
                season=season,
                weatherCondition=weather,
                evHubATargetKwh=ev_a,
                evHubBTargetKwh=ev_b,
                gridCapacityKw=grid_cap,
                horizonHours=24,
                timestepMinutes=60,
                tariffProfileId=tariff_default,
                useMlForecast=True,
                startTimestamp=start_ts,
                recentDemandKw=causal_hist,
            )
        )
        ml_rep = _replay_on_actuals(
            ml_res.schedule, act_d, act_s, 1.0, season, tariff_default, grid_cap
        )

        ora_res = solve_dispatch_optimization(
            OptimizationRequest(
                season=season,
                weatherCondition=weather,
                evHubATargetKwh=ev_a,
                evHubBTargetKwh=ev_b,
                gridCapacityKw=grid_cap,
                horizonHours=24,
                timestepMinutes=60,
                tariffProfileId=tariff_default,
                baseDemandKw=act_d,
                solarKw=act_s,
                startTimestamp=start_ts,
            )
        )
        ora_rep = _replay_on_actuals(
            ora_res.schedule, act_d, act_s, 1.0, season, tariff_default, grid_cap
        )

        # Sensitivity check under preserved historical spec-007 tariff on Oracle + Det
        det_hist_res = solve_dispatch_optimization(
            OptimizationRequest(
                season=season,
                weatherCondition=weather,
                evHubATargetKwh=ev_a,
                evHubBTargetKwh=ev_b,
                gridCapacityKw=grid_cap,
                horizonHours=24,
                timestepMinutes=60,
                tariffProfileId=tariff_hist,
                useMlForecast=False,
                startTimestamp=start_ts,
            )
        )
        det_hist_rep = _replay_on_actuals(
            det_hist_res.schedule, act_d, act_s, 1.0, season, tariff_hist, grid_cap
        )

        oracle_valid = (
            ora_res.status == "OPTIMAL"
            and ora_rep["realizedTotalCostCurrency"] <= det_rep["realizedTotalCostCurrency"] + 0.05
            and ora_rep["realizedTotalCostCurrency"] <= ml_rep["realizedTotalCostCurrency"] + 0.05
        )
        ml_mae = (
            float(
                np.mean(
                    np.abs(np.array([p.baseDemandKw for p in ml_res.schedule]) - np.array(act_d))
                )
            )
            if ml_res.schedule
            else None
        )
        det_mae = (
            float(
                np.mean(
                    np.abs(np.array([p.baseDemandKw for p in det_res.schedule]) - np.array(act_d))
                )
            )
            if det_res.schedule
            else None
        )

        scenarios_out.append(
            {
                "scenarioId": scen_id,
                "dayOfYear": doy,
                "dateUtc": start_ts.strftime("%Y-%m-%d"),
                "season": season,
                "weatherCondition": weather,
                "gridCapacityKw": grid_cap,
                "evHubATargetKwh": ev_a,
                "evHubBTargetKwh": ev_b,
                "tariffProfileId": tariff_default,
                "baselineRealized": base_rep,
                "deterministicOpt": {
                    "status": det_res.status,
                    "solveTimeMs": det_res.solveTimeMs,
                    "constraintViolations": det_res.constraintViolations,
                    "baseDemandMaeKw": round(det_mae, 2) if det_mae is not None else None,
                    **det_rep,
                },
                "mlForecastOpt": {
                    "status": ml_res.status,
                    "solveTimeMs": ml_res.solveTimeMs,
                    "constraintViolations": ml_res.constraintViolations,
                    "modelVersion": ml_res.forecastModelVersion,
                    "isColdStart": ml_res.isColdStart,
                    "baseDemandMaeKw": round(ml_mae, 2) if ml_mae is not None else None,
                    **ml_rep,
                },
                "perfectInfoOracle": {
                    "status": ora_res.status,
                    "solveTimeMs": ora_res.solveTimeMs,
                    "constraintViolations": ora_res.constraintViolations,
                    **ora_rep,
                },
                "historicalTariffSensitivity": {
                    "tariffProfileId": tariff_hist,
                    "deterministicOptStatus": det_hist_res.status,
                    **det_hist_rep,
                },
                "oracleLowerBoundValid": oracle_valid,
            }
        )

    # Rolling 6h x 15m (4 windows = 96 intervals, SoC carry-forward) on held-out Winter Clear day
    roll_rows = df[df["day_of_year"] == win_clear_doy].sort_values("minute_of_day")
    soc_pct = 50.0
    roll_energy = 0.0
    roll_peak = 0.0
    roll_planned_viol = 0
    roll_realized_viol = 0
    roll_windows: list[dict[str, Any]] = []
    roll_season = str(roll_rows["season"].mode().iloc[0])
    roll_weather = str(roll_rows["weather_condition"].mode().iloc[0])
    roll_start_utc = (
        pd.Timestamp(roll_rows["timestamp"].iloc[0]).to_pydatetime().astimezone(UTC).isoformat()
    )

    for w in range(4):
        w_df = roll_rows.iloc[w * 24 : (w + 1) * 24]
        w_start = pd.Timestamp(w_df["timestamp"].iloc[0]).to_pydatetime().astimezone(UTC)
        w_act_d = (w_df["total_demand_kw"] - w_df["ev_demand_kw"]).to_numpy(dtype=float).tolist()
        w_act_s = w_df["solar_kw"].to_numpy(dtype=float).tolist()
        w_hist = (
            df[df["timestamp"] < w_df["timestamp"].iloc[0]]
            .tail(672)["total_demand_kw"]
            .to_numpy(dtype=float)
            .tolist()
        )
        w_res = solve_dispatch_optimization(
            OptimizationRequest(
                season=roll_season,
                weatherCondition=roll_weather,
                initialSocPct=soc_pct,
                evHubATargetKwh=450.0,
                evHubBTargetKwh=275.0,
                gridCapacityKw=5000.0,
                horizonHours=6,
                timestepMinutes=15,
                tariffProfileId=tariff_default,
                useMlForecast=True,
                startTimestamp=w_start,
                recentDemandKw=w_hist,
            )
        )
        roll_planned_viol += w_res.constraintViolations
        w_rep = _replay_on_actuals(
            w_res.schedule, w_act_d, w_act_s, 0.25, roll_season, tariff_default, 5000.0
        )
        roll_energy += w_rep["realizedEnergyCostCurrency"]
        roll_peak = max(roll_peak, w_rep["realizedPeakDemandKw"])
        roll_realized_viol += w_rep["realizedGridViolations"]
        if w_res.schedule:
            soc_pct = max(10.0, min(95.0, w_res.schedule[-1].batterySocPct))
        roll_windows.append(
            {
                "windowIndex": w,
                "startUtc": w_start.isoformat(),
                "status": w_res.status,
                "plannedViolations": w_res.constraintViolations,
                "endSocPct": round(soc_pct, 2),
                **w_rep,
            }
        )

    demand_rate = float(get_tariff_metadata(tariff_default)["modeledDemandChargeUsdPerKwDay"])
    roll_demand_charge = round(roll_peak * demand_rate, 2)
    report = {
        "schemaVersion": "2.1.0",
        "generatedAt": datetime.now(UTC).isoformat(),
        "modelVersion": svc.manifest.get("modelVersion", "phase4-v2.0.0"),
        "datasetVersion": ds_manifest["datasetVersion"],
        "datasetSha256": ds_manifest["datasetSha256"],
        "provenance": "OPTIMIZED_RECOMMENDATION",
        "defaultTariffProfile": get_tariff_metadata(tariff_default),
        "historicalTariffProfile": get_tariff_metadata(tariff_hist),
        "scenarios": scenarios_out,
        "rolling6h15m": {
            "season": roll_season,
            "weatherCondition": roll_weather,
            "startUtc": roll_start_utc,
            "intervals": 96,
            "timestepMinutes": 15,
            "tariffProfileId": tariff_default,
            "realizedEnergyCostCurrency": round(roll_energy, 2),
            "realizedDemandChargeCurrency": roll_demand_charge,
            "totalRealizedCostCurrency": round(roll_energy + roll_demand_charge, 2),
            "peakDemandKw": round(roll_peak, 2),
            "plannedViolations": roll_planned_viol,
            "realizedGridViolations": roll_realized_viol,
            "windows": roll_windows,
        },
        "notes": [
            (
                "Generated against Java-exported campus_year_v2 (Flyway V1-V7) actuals; "
                "decision_eval_v1.json is preserved untouched."
            ),
            (
                "Energy costs and modeled peak demand charges ($0.40/kW-day) are separated; "
                "neither tariff is a verified utility rate card."
            ),
        ],
    }
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    out_path = REPORTS_DIR / "decision_eval_v2.json"
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(
        f"Wrote {out_path} ({len(scenarios_out)} scenarios, oracleValid="
        f"{sum(1 for s in scenarios_out if s['oracleLowerBoundValid'])}/{len(scenarios_out)}, "
        f"rollingCost=${report['rolling6h15m']['totalRealizedCostCurrency']:.2f})"
    )


if __name__ == "__main__":
    main()
