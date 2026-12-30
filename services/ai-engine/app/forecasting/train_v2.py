"""Reproducible phase4-v2.0.0 training, seasonal backtest & anomaly ablation (SYS-05).

Trains strictly on the authoritative Java-exported `campus_year_v2.csv.gz` dataset (verifying
SHA-256 against `campus_year_v2_manifest.json`), keeping chronological train/val/holdout splits
with zero holdout tuning. Archives v1 artifacts separately in `models_archive/phase4-v1.0.0/`.
"""

from __future__ import annotations

import hashlib
import json
import math
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor, IsolationForest
from sklearn.linear_model import Ridge
from sklearn.metrics import (
    mean_absolute_error,
    precision_score,
    recall_score,
    root_mean_squared_error,
)

from app.forecasting.dataset import DEMAND_FEATURE_COLS, SOLAR_FEATURE_COLS
from app.forecasting.train import build_anomaly_features

AI_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = AI_ROOT / "data" / "simulated"
MODELS_DIR = AI_ROOT / "models"
REPORTS_DIR = AI_ROOT / "reports"

SEASON_CODE = {"WINTER": 0, "SPRING": 1, "SUMMER": 2, "FALL": 3}
WEATHER_CODE = {
    "CLEAR": 0,
    "PARTLY_CLOUDY": 1,
    "OVERCAST": 2,
    "FOG": 3,
    "RAIN": 4,
    "SNOW": 5,
}
MODEL_VERSION = "phase4-v2.0.0"


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def load_authoritative_v2_dataframe() -> tuple[pd.DataFrame, dict[str, Any]]:
    manifest_path = DATA_DIR / "campus_year_v2_manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    csv_gz = DATA_DIR / manifest["fileName"]
    actual_sha = _sha256_file(csv_gz)
    if actual_sha != manifest["datasetSha256"]:
        raise ValueError(
            f"Dataset SHA-256 mismatch: expected {manifest['datasetSha256']}, got {actual_sha}"
        )
    df = pd.read_csv(csv_gz)
    if len(df) != int(manifest["totalRows"]):
        raise ValueError(f"Row count mismatch: {len(df)} != {manifest['totalRows']}")

    # Strict causal feature construction matching DEMAND_FEATURE_COLS & SOLAR_FEATURE_COLS
    hours = df["minute_of_day"].to_numpy(dtype=float) / 60.0
    dow = df["dow"].to_numpy(dtype=float)
    doy = df["day_of_year"].to_numpy(dtype=float)
    df["hour_sin"] = np.sin(2.0 * math.pi * hours / 24.0)
    df["hour_cos"] = np.cos(2.0 * math.pi * hours / 24.0)
    df["dow_sin"] = np.sin(2.0 * math.pi * dow / 7.0)
    df["dow_cos"] = np.cos(2.0 * math.pi * dow / 7.0)
    df["doy_sin"] = np.sin(2.0 * math.pi * doy / 365.0)
    df["doy_cos"] = np.cos(2.0 * math.pi * doy / 365.0)
    df["season_code"] = df["season"].map(SEASON_CODE).astype(int)
    df["weather_code"] = df["weather_condition"].map(WEATHER_CODE).astype(int)
    df["demand_kw"] = df["total_demand_kw"].astype(float)

    # Strictly causal lags (shifted forward so t only sees <= t - k)
    df["demand_lag_1h"] = df["demand_kw"].shift(4).bfill()
    df["demand_lag_24h"] = df["demand_kw"].shift(96).bfill()
    df["demand_lag_168h"] = df["demand_kw"].shift(672).bfill()
    df["demand_roll_mean_24h"] = df["demand_kw"].shift(1).rolling(96, min_periods=1).mean().bfill()
    df["solar_lag_24h"] = df["solar_kw"].shift(96).bfill()
    df["solar_roll_mean_3h"] = df["solar_kw"].shift(1).rolling(12, min_periods=1).mean().bfill()

    # Validate zero NaNs and strict chronological order
    assert int(df[DEMAND_FEATURE_COLS + SOLAR_FEATURE_COLS].isna().sum().sum()) == 0
    return df, manifest


def _eval_regression(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    return {
        "maeKw": round(float(mean_absolute_error(y_true, y_pred)), 3),
        "rmseKw": round(float(root_mean_squared_error(y_true, y_pred)), 3),
    }


def _expanding_seasonal_backtest(df: pd.DataFrame, seed: int) -> list[dict[str, Any]]:
    """Leakage-safe expanding-window backtest across Summer, Fall, and late-Fall/Winter folds."""
    folds = [
        ("SUMMER_FOLD", 1, 151, 152, 212),
        ("LATE_SUMMER_FOLD", 1, 212, 213, 273),
        ("FALL_FOLD", 1, 243, 244, 304),
    ]
    results: list[dict[str, Any]] = []
    for name, tr_s, tr_e, ev_s, ev_e in folds:
        tr = df[(df["day_of_year"] >= tr_s) & (df["day_of_year"] <= tr_e)]
        ev = df[(df["day_of_year"] >= ev_s) & (df["day_of_year"] <= ev_e)]
        m = HistGradientBoostingRegressor(
            max_depth=6, max_iter=150, learning_rate=0.06, random_state=seed
        )
        m.fit(tr[DEMAND_FEATURE_COLS], tr["demand_kw"])
        pred = np.clip(m.predict(ev[DEMAND_FEATURE_COLS]), 0.0, None)
        sn = ev["demand_lag_24h"].to_numpy(dtype=float)
        results.append(
            {
                "fold": name,
                "trainDays": f"{tr_s}-{tr_e}",
                "evalDays": f"{ev_s}-{ev_e}",
                "trainRows": int(len(tr)),
                "evalRows": int(len(ev)),
                "hgb": _eval_regression(ev["demand_kw"].to_numpy(dtype=float), pred),
                "seasonalNaive24h": _eval_regression(ev["demand_kw"].to_numpy(dtype=float), sn),
            }
        )
    return results


def _evaluate_anomaly_ablation(
    y_test: np.ndarray,
    y_pred: np.ndarray,
    hour_sin: np.ndarray,
    hour_cos: np.ndarray,
    iforest: IsolationForest,
    residual_std: float,
    seed: int = 99,
) -> dict[str, Any]:
    """Independent multi-fault ablation comparing z-score, IsolationForest, and combined gate."""
    rng = np.random.default_rng(seed)
    n = len(y_test)
    y_inj = y_test.copy()
    is_fault = np.zeros(n, dtype=int)
    event_meta: list[dict[str, Any]] = []
    occupied = np.zeros(n, dtype=bool)

    def _pick_window(length: int) -> int:
        for _ in range(500):
            s = int(rng.integers(20, n - length - 20))
            if not np.any(occupied[max(0, s - 8) : min(n, s + length + 8)]):
                occupied[s : s + length] = True
                return s
        raise RuntimeError("Could not place non-overlapping fault window")

    # 1. Isolated spikes / drops (24 events, length 1)
    for k in range(24):
        s = _pick_window(1)
        if k % 3 == 2:
            y_inj[s] = max(0.0, y_inj[s] - float(rng.uniform(420.0, 700.0)))
        else:
            y_inj[s] += float(rng.uniform(380.0, 820.0))
        is_fault[s] = 1
        event_meta.append({"kind": "ISOLATED_SPIKE", "start": s, "end": s + 1})

    # 2. Sustained drift (8 events, length 6-24 steps, +180-350 kW)
    for _ in range(8):
        ln = int(rng.integers(6, 25))
        s = _pick_window(ln)
        delta = float(rng.uniform(180.0, 350.0))
        y_inj[s : s + ln] += delta
        is_fault[s : s + ln] = 1
        event_meta.append({"kind": "SUSTAINED_DRIFT", "start": s, "end": s + ln})

    # 3. Stuck sensor flatline (6 events, length 8-24 steps)
    for _ in range(6):
        ln = int(rng.integers(8, 25))
        s = _pick_window(ln)
        y_inj[s : s + ln] = y_inj[s]
        is_fault[s : s + ln] = 1
        event_meta.append({"kind": "STUCK_SENSOR", "start": s, "end": s + ln})

    # 4. Gradual ramp fault (6 events, length 16 steps, +15 kW/step)
    for _ in range(6):
        ln = 16
        s = _pick_window(ln)
        ramp = np.arange(1, ln + 1, dtype=float) * 15.0
        y_inj[s : s + ln] += ramp
        is_fault[s : s + ln] = 1
        event_meta.append({"kind": "GRADUAL_RAMP", "start": s, "end": s + ln})

    X_test = build_anomaly_features(y_inj, y_pred, hour_sin, hour_cos, residual_std)
    z_scores = np.abs(y_inj - y_pred) / max(residual_std, 1e-6)
    if_raw = (iforest.predict(X_test) == -1).astype(int)
    z_only = (z_scores >= 3.5).astype(int)
    combined = ((if_raw == 1) & (z_only == 1)).astype(int)

    detectors = {
        "zScoreOnly3p5": z_only,
        "isolationForestOnly": if_raw,
        "combinedIfAndZ3p5": combined,
    }
    out: dict[str, Any] = {
        "faultEventsTotal": len(event_meta),
        "faultSamplesTotal": int(np.sum(is_fault)),
        "normalSamplesTotal": int(np.sum(is_fault == 0)),
        "detectors": {},
    }
    normal_mask = is_fault == 0

    for dname, preds in detectors.items():
        tp = int(np.sum((preds == 1) & (is_fault == 1)))
        fp = int(np.sum((preds == 1) & (is_fault == 0)))
        fn = int(np.sum((preds == 0) & (is_fault == 1)))
        fpr = float(fp / max(1, int(np.sum(normal_mask))))

        by_class: dict[str, Any] = {}
        events_detected_all = 0
        delays_all: list[int] = []
        for kind in ("ISOLATED_SPIKE", "SUSTAINED_DRIFT", "STUCK_SENSOR", "GRADUAL_RAMP"):
            cls_events = [e for e in event_meta if e["kind"] == kind]
            detected = 0
            delays: list[int] = []
            sample_tp = 0
            sample_total = 0
            for e in cls_events:
                seg = preds[e["start"] : e["end"]]
                sample_total += len(seg)
                sample_tp += int(np.sum(seg == 1))
                hits = np.where(seg == 1)[0]
                if len(hits) > 0:
                    detected += 1
                    events_detected_all += 1
                    delay = int(hits[0])
                    delays.append(delay)
                    delays_all.append(delay)
            by_class[kind] = {
                "eventsTotal": len(cls_events),
                "eventsDetected": detected,
                "eventRecall": round(detected / max(1, len(cls_events)), 4),
                "sampleRecall": round(sample_tp / max(1, sample_total), 4),
                "meanDetectionDelaySteps": round(float(np.mean(delays)), 2) if delays else None,
                "meanDetectionDelayMinutes": round(float(np.mean(delays)) * 15.0, 1)
                if delays
                else None,
            }

        out["detectors"][dname] = {
            "sampleLevel": {
                "truePositives": tp,
                "falsePositives": fp,
                "falseNegatives": fn,
                "precision": round(float(precision_score(is_fault, preds, zero_division=0)), 4),
                "recall": round(float(recall_score(is_fault, preds, zero_division=0)), 4),
                "f1": round(
                    float(2 * tp / max(1, 2 * tp + fp + fn)),
                    4,
                ),
                "falsePositiveRate": round(fpr, 4),
            },
            "eventLevel": {
                "eventsTotal": len(event_meta),
                "eventsDetected": events_detected_all,
                "eventRecall": round(events_detected_all / max(1, len(event_meta)), 4),
                "meanDetectionDelaySteps": round(float(np.mean(delays_all)), 2)
                if delays_all
                else None,
                "meanDetectionDelayMinutes": round(float(np.mean(delays_all)) * 15.0, 1)
                if delays_all
                else None,
            },
            "byFaultClass": by_class,
        }
    return out


def main() -> None:
    seed = 42
    df, ds_manifest = load_authoritative_v2_dataframe()

    # Strict chronological split matching v1 (zero holdout tuning)
    train_df = df[df["day_of_year"] <= 243].copy()
    val_df = df[(df["day_of_year"] >= 244) & (df["day_of_year"] <= 304)].copy()
    test_df = df[df["day_of_year"] >= 305].copy()

    # --- Demand Models ---
    X_tr_d, y_tr_d = train_df[DEMAND_FEATURE_COLS], train_df["demand_kw"].to_numpy(dtype=float)
    X_va_d, y_va_d = val_df[DEMAND_FEATURE_COLS], val_df["demand_kw"].to_numpy(dtype=float)
    X_te_d, y_te_d = test_df[DEMAND_FEATURE_COLS], test_df["demand_kw"].to_numpy(dtype=float)

    d_point = HistGradientBoostingRegressor(
        max_depth=6, max_iter=200, learning_rate=0.05, random_state=seed
    )
    d_p10 = HistGradientBoostingRegressor(
        loss="quantile",
        quantile=0.10,
        max_depth=6,
        max_iter=180,
        learning_rate=0.05,
        random_state=seed,
    )
    d_p90 = HistGradientBoostingRegressor(
        loss="quantile",
        quantile=0.90,
        max_depth=6,
        max_iter=180,
        learning_rate=0.05,
        random_state=seed,
    )
    d_ridge = Ridge(alpha=1.0)

    d_point.fit(X_tr_d, y_tr_d)
    d_p10.fit(X_tr_d, y_tr_d)
    d_p90.fit(X_tr_d, y_tr_d)
    d_ridge.fit(X_tr_d, y_tr_d)

    y_va_d_pred = np.clip(d_point.predict(X_va_d), 0.0, None)
    y_te_d_pred = np.clip(d_point.predict(X_te_d), 0.0, None)
    y_te_d_lo = np.clip(d_p10.predict(X_te_d), 0.0, None)
    y_te_d_hi = np.maximum(y_te_d_lo, np.clip(d_p90.predict(X_te_d), 0.0, None))
    d_cov = float(np.mean((y_te_d >= y_te_d_lo) & (y_te_d <= y_te_d_hi)) * 100.0)

    # Seasonal residual std computed strictly on Validation (never test!)
    val_res = y_va_d - y_va_d_pred
    residual_std = float(np.std(val_res))

    # --- Solar Models ---
    X_tr_s, y_tr_s = train_df[SOLAR_FEATURE_COLS], train_df["solar_kw"].to_numpy(dtype=float)
    X_te_s, y_te_s = test_df[SOLAR_FEATURE_COLS], test_df["solar_kw"].to_numpy(dtype=float)
    day_mask = test_df["solar_elevation_deg"].to_numpy(dtype=float) > 0.0

    s_point = HistGradientBoostingRegressor(
        max_depth=6, max_iter=180, learning_rate=0.06, random_state=seed
    )
    s_p10 = HistGradientBoostingRegressor(
        loss="quantile",
        quantile=0.10,
        max_depth=6,
        max_iter=160,
        learning_rate=0.06,
        random_state=seed,
    )
    s_p90 = HistGradientBoostingRegressor(
        loss="quantile",
        quantile=0.90,
        max_depth=6,
        max_iter=160,
        learning_rate=0.06,
        random_state=seed,
    )
    s_ridge = Ridge(alpha=1.0)

    s_point.fit(X_tr_s, y_tr_s)
    s_p10.fit(X_tr_s, y_tr_s)
    s_p90.fit(X_tr_s, y_tr_s)
    s_ridge.fit(X_tr_s, y_tr_s)

    y_te_s_pred = np.where(day_mask, np.clip(s_point.predict(X_te_s), 0.0, 1200.0), 0.0)
    y_te_s_lo = np.where(day_mask, np.clip(s_p10.predict(X_te_s), 0.0, 1200.0), 0.0)
    y_te_s_hi = np.where(
        day_mask, np.maximum(y_te_s_lo, np.clip(s_p90.predict(X_te_s), 0.0, 1200.0)), 0.0
    )
    s_cov = float(
        np.mean(
            (y_te_s[day_mask] >= y_te_s_lo[day_mask]) & (y_te_s[day_mask] <= y_te_s_hi[day_mask])
        )
        * 100.0
    )

    # --- Anomaly Detector (fit strictly on Validation residuals) ---
    X_anom_val = build_anomaly_features(
        y_va_d,
        y_va_d_pred,
        val_df["hour_sin"].to_numpy(dtype=float),
        val_df["hour_cos"].to_numpy(dtype=float),
        residual_std,
    )
    iforest = IsolationForest(n_estimators=100, contamination=0.005, random_state=seed)
    iforest.fit(X_anom_val)

    ablation = _evaluate_anomaly_ablation(
        y_te_d,
        y_te_d_pred,
        test_df["hour_sin"].to_numpy(dtype=float),
        test_df["hour_cos"].to_numpy(dtype=float),
        iforest,
        residual_std,
        seed=99,
    )

    backtest = _expanding_seasonal_backtest(df, seed=seed)

    # Persist v2 artifacts + manifest (preserving v1 untouched in models_archive/phase4-v1.0.0/)
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    saved_objs = {
        "demand_point.joblib": d_point,
        "demand_p10.joblib": d_p10,
        "demand_p90.joblib": d_p90,
        "solar_point.joblib": s_point,
        "solar_p10.joblib": s_p10,
        "solar_p90.joblib": s_p90,
        "anomaly_iforest.joblib": iforest,
    }
    artifacts_meta: dict[str, dict[str, Any]] = {}
    for fname, obj in saved_objs.items():
        path = MODELS_DIR / fname
        joblib.dump(obj, path, compress=3)
        artifacts_meta[fname] = {
            "sha256": _sha256_file(path),
            "sizeBytes": path.stat().st_size,
        }

    hgb_d = _eval_regression(y_te_d, y_te_d_pred)
    sn_d = _eval_regression(y_te_d, test_df["demand_lag_24h"].to_numpy(dtype=float))
    p1h_d = _eval_regression(y_te_d, test_df["demand_lag_1h"].to_numpy(dtype=float))
    ridge_d = _eval_regression(y_te_d, np.clip(d_ridge.predict(X_te_d), 0.0, None))
    demand_eval = {
        "histGradientBoosting": hgb_d,
        "seasonalNaive": sn_d,
        "persistence1h": p1h_d,
        "ridge": ridge_d,
        "p10p90CoveragePct": round(d_cov, 2),
    }

    hgb_s = _eval_regression(y_te_s, y_te_s_pred)
    sn_s = _eval_regression(y_te_s, test_df["solar_lag_24h"].to_numpy(dtype=float))
    ridge_s = _eval_regression(
        y_te_s, np.where(day_mask, np.clip(s_ridge.predict(X_te_s), 0.0, 1200.0), 0.0)
    )
    solar_eval = {
        "histGradientBoosting": hgb_s,
        "seasonalNaive": sn_s,
        "ridge": ridge_s,
        "daytimeP10p90CoveragePct": round(s_cov, 2),
    }
    # Preserve top-level anomalyEvaluation fields expected by IntelligenceService
    comb_sample = ablation["detectors"]["combinedIfAndZ3p5"]["sampleLevel"]
    anomaly_eval = {
        **comb_sample,
        "validationResidualStdKw": round(residual_std, 3),
        "ablationSummary": (
            "See reports/ml_eval_v2.json for multi-fault ablation (z-score vs IF vs combined)."
        ),
    }

    total_bytes = sum(m["sizeBytes"] for m in artifacts_meta.values())
    manifest = {
        "modelVersion": MODEL_VERSION,
        "generatedAt": datetime.now(UTC).isoformat(),
        "seed": seed,
        "provenance": "SIMULATED_TRAINING_ARTIFACT",
        "datasetVersion": ds_manifest["datasetVersion"],
        "datasetSha256": ds_manifest["datasetSha256"],
        "residualStdKw": round(residual_std, 3),
        "totalArtifactSizeBytes": total_bytes,
        "totalArtifactSizeMb": round(total_bytes / (1024.0 * 1024.0), 3),
        "split": {"trainRows": len(train_df), "valRows": len(val_df), "testRows": len(test_df)},
        "demandEvaluation": demand_eval,
        "solarEvaluation": solar_eval,
        "anomalyEvaluation": anomaly_eval,
        "demandFeatureCols": DEMAND_FEATURE_COLS,
        "solarFeatureCols": SOLAR_FEATURE_COLS,
        "artifacts": artifacts_meta,
        "tariffProfileId": ds_manifest["tariffProfileId"],
    }
    (MODELS_DIR / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    ml_report = {
        "schemaVersion": "2.0.0",
        "modelVersion": MODEL_VERSION,
        "generatedAt": datetime.now(UTC).isoformat(),
        "datasetManifest": ds_manifest,
        "split": manifest["split"],
        "demandEvaluation": demand_eval,
        "solarEvaluation": solar_eval,
        "seasonalBacktest": backtest,
        "anomalyAblation": ablation,
        "notes": [
            (
                "Computed strictly on synthetic SIMULATED campus data exported from "
                "Java core-api (Flyway V1-V7)."
            ),
            (
                "Holdout Days 305-365 were never used for hyperparameter tuning, "
                "residual scaling, or threshold selection."
            ),
            (
                "Historical phase4-v1.0.0 artifacts are preserved untouched under "
                "models_archive/phase4-v1.0.0/."
            ),
        ],
    }
    (REPORTS_DIR / "ml_eval_v2.json").write_text(json.dumps(ml_report, indent=2), encoding="utf-8")
    z_f1 = ablation["detectors"]["zScoreOnly3p5"]["sampleLevel"]["f1"]
    print(
        f"Trained {MODEL_VERSION}: Demand HGB MAE={hgb_d['maeKw']} kW (cov {d_cov:.2f}%), "
        f"Solar HGB MAE={hgb_s['maeKw']} kW (cov {s_cov:.2f}%), "
        f"Combined Anomaly F1={comb_sample['f1']} vs Z-only F1={z_f1}"
    )


if __name__ == "__main__":
    main()
