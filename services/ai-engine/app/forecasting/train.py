"""Reproducible Phase 4A/4B training, baseline comparison, and evaluation pipeline.

Usage:
  uv run python -m app.forecasting.train
"""

from __future__ import annotations

import hashlib
import json
import time
from dataclasses import asdict
from datetime import UTC, datetime
from pathlib import Path

import joblib
import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor, IsolationForest
from sklearn.linear_model import Ridge
from sklearn.metrics import (
    f1_score,
    mean_absolute_error,
    precision_score,
    recall_score,
    root_mean_squared_error,
)
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from app.forecasting.dataset import (
    DEMAND_FEATURE_COLS,
    SOLAR_FEATURE_COLS,
    generate_simulated_year_dataset,
    split_chronological,
    validate_dataset_quality,
)

MODEL_VERSION = "phase4-v1.0.0"
DEFAULT_MODELS_DIR = Path(__file__).resolve().parents[2] / "models"


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _eval_regression(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    return {
        "maeKw": round(float(mean_absolute_error(y_true, y_pred)), 3),
        "rmseKw": round(float(root_mean_squared_error(y_true, y_pred)), 3),
    }


def build_anomaly_features(
    observed_kw: np.ndarray,
    expected_kw: np.ndarray,
    hour_sin: np.ndarray,
    hour_cos: np.ndarray,
    residual_std: float,
) -> np.ndarray:
    residual = observed_kw - expected_kw
    abs_residual = np.abs(residual)
    zscore = residual / max(1.0, residual_std)
    return np.column_stack([residual, abs_residual, zscore, expected_kw, hour_sin, hour_cos])


def train_and_evaluate(models_dir: Path = DEFAULT_MODELS_DIR, seed: int = 42) -> dict[str, object]:
    started = time.perf_counter()
    models_dir.mkdir(parents=True, exist_ok=True)

    df = generate_simulated_year_dataset(seed=seed, days=365)
    quality = validate_dataset_quality(df, seed=seed)
    assert quality.chronological_order_valid, "Chronological split invariant failed"
    assert quality.max_energy_balance_drift_kw <= 1e-4, "Energy balance drift exceeded tolerance"
    assert quality.negative_solar_count == 0, "Negative solar values found"
    assert quality.nighttime_solar_nonzero_count == 0, "Non-zero nighttime solar found"
    assert quality.nan_feature_count == 0, "NaN features found"

    train_df, val_df, test_df = split_chronological(df)

    # --- 1. Demand Forecasting (Baselines vs. HistGradientBoosting + P10/P90) ---
    X_tr_d = train_df[DEMAND_FEATURE_COLS].to_numpy(dtype=float)
    y_tr_d = train_df["demand_kw"].to_numpy(dtype=float)
    X_va_d = val_df[DEMAND_FEATURE_COLS].to_numpy(dtype=float)
    y_va_d = val_df["demand_kw"].to_numpy(dtype=float)
    X_te_d = test_df[DEMAND_FEATURE_COLS].to_numpy(dtype=float)
    y_te_d = test_df["demand_kw"].to_numpy(dtype=float)

    demand_seasonal_naive = _eval_regression(
        y_te_d, test_df["demand_lag_24h"].to_numpy(dtype=float)
    )
    demand_persistence = _eval_regression(y_te_d, test_df["demand_lag_1h"].to_numpy(dtype=float))

    demand_ridge = make_pipeline(StandardScaler(), Ridge(alpha=1.0))
    demand_ridge.fit(X_tr_d, y_tr_d)
    demand_ridge_metrics = _eval_regression(y_te_d, np.maximum(0.0, demand_ridge.predict(X_te_d)))

    demand_point = HistGradientBoostingRegressor(
        loss="squared_error",
        max_iter=120,
        max_depth=6,
        learning_rate=0.07,
        min_samples_leaf=24,
        l2_regularization=1.0,
        random_state=seed,
    )
    demand_point.fit(X_tr_d, y_tr_d)
    y_te_d_pred = np.maximum(0.0, demand_point.predict(X_te_d))
    demand_hgbr_metrics = _eval_regression(y_te_d, y_te_d_pred)

    demand_p10 = HistGradientBoostingRegressor(
        loss="quantile",
        quantile=0.10,
        max_iter=100,
        max_depth=5,
        learning_rate=0.07,
        min_samples_leaf=24,
        random_state=seed,
    )
    demand_p90 = HistGradientBoostingRegressor(
        loss="quantile",
        quantile=0.90,
        max_iter=100,
        max_depth=5,
        learning_rate=0.07,
        min_samples_leaf=24,
        random_state=seed,
    )
    demand_p10.fit(X_tr_d, y_tr_d)
    demand_p90.fit(X_tr_d, y_tr_d)
    d_low = np.maximum(0.0, demand_p10.predict(X_te_d))
    d_high = np.maximum(d_low, demand_p90.predict(X_te_d))
    demand_coverage_pct = round(float(np.mean((y_te_d >= d_low) & (y_te_d <= d_high)) * 100.0), 2)

    # --- 2. Solar Forecasting (Baselines vs. HistGradientBoosting + P10/P90, night clamp) ---
    X_tr_s = train_df[SOLAR_FEATURE_COLS].to_numpy(dtype=float)
    y_tr_s = train_df["solar_kw"].to_numpy(dtype=float)
    X_te_s = test_df[SOLAR_FEATURE_COLS].to_numpy(dtype=float)
    y_te_s = test_df["solar_kw"].to_numpy(dtype=float)
    te_elev = test_df["solar_elevation_deg"].to_numpy(dtype=float)

    solar_seasonal_naive = _eval_regression(y_te_s, test_df["solar_lag_24h"].to_numpy(dtype=float))
    solar_ridge = make_pipeline(StandardScaler(), Ridge(alpha=1.0))
    solar_ridge.fit(X_tr_s, y_tr_s)
    solar_ridge_pred = np.where(te_elev > 0.0, np.maximum(0.0, solar_ridge.predict(X_te_s)), 0.0)
    solar_ridge_metrics = _eval_regression(y_te_s, solar_ridge_pred)

    solar_point = HistGradientBoostingRegressor(
        loss="squared_error",
        max_iter=120,
        max_depth=6,
        learning_rate=0.07,
        min_samples_leaf=24,
        l2_regularization=1.0,
        random_state=seed,
    )
    solar_point.fit(X_tr_s, y_tr_s)
    y_te_s_pred = np.where(te_elev > 0.0, np.maximum(0.0, solar_point.predict(X_te_s)), 0.0)
    solar_hgbr_metrics = _eval_regression(y_te_s, y_te_s_pred)

    solar_p10 = HistGradientBoostingRegressor(
        loss="quantile",
        quantile=0.10,
        max_iter=100,
        max_depth=5,
        learning_rate=0.07,
        min_samples_leaf=24,
        random_state=seed,
    )
    solar_p90 = HistGradientBoostingRegressor(
        loss="quantile",
        quantile=0.90,
        max_iter=100,
        max_depth=5,
        learning_rate=0.07,
        min_samples_leaf=24,
        random_state=seed,
    )
    solar_p10.fit(X_tr_s, y_tr_s)
    solar_p90.fit(X_tr_s, y_tr_s)
    s_low = np.where(te_elev > 0.0, np.maximum(0.0, solar_p10.predict(X_te_s)), 0.0)
    s_high = np.where(te_elev > 0.0, np.maximum(s_low, solar_p90.predict(X_te_s)), 0.0)
    day_mask = te_elev > 0.0
    solar_day_coverage_pct = round(
        float(
            np.mean((y_te_s[day_mask] >= s_low[day_mask]) & (y_te_s[day_mask] <= s_high[day_mask]))
            * 100.0
        ),
        2,
    )

    # --- 3. Residual-Based Anomaly Detection (Val residuals -> synthetic fault test) ---
    val_expected_d = np.maximum(0.0, demand_point.predict(X_va_d))
    val_residuals = y_va_d - val_expected_d
    residual_std = max(1.0, float(np.std(val_residuals)))

    X_anom_val = build_anomaly_features(
        y_va_d,
        val_expected_d,
        val_df["hour_sin"].to_numpy(dtype=float),
        val_df["hour_cos"].to_numpy(dtype=float),
        residual_std,
    )
    iforest = IsolationForest(
        n_estimators=100,
        contamination=0.005,
        random_state=seed,
    )
    iforest.fit(X_anom_val)

    # Independent synthetic fault injection on Holdout Test (different seed 99)
    fault_rng = np.random.default_rng(99)
    y_test_anom = y_te_d.copy()
    is_fault = np.zeros(len(test_df), dtype=int)
    # Inject 60 isolated synthetic faults (nighttime HVAC spike, daytime surge, sensor drop)
    fault_indices = fault_rng.choice(np.arange(10, len(test_df) - 10), size=60, replace=False)
    for idx in fault_indices:
        kind = idx % 3
        if kind == 0:
            y_test_anom[idx] += float(fault_rng.uniform(450.0, 820.0))
        elif kind == 1:
            y_test_anom[idx] += float(fault_rng.uniform(380.0, 650.0))
        else:
            y_test_anom[idx] = max(0.0, y_test_anom[idx] - float(fault_rng.uniform(420.0, 700.0)))
        is_fault[idx] = 1

    X_anom_test = build_anomaly_features(
        y_test_anom,
        y_te_d_pred,
        test_df["hour_sin"].to_numpy(dtype=float),
        test_df["hour_cos"].to_numpy(dtype=float),
        residual_std,
    )
    raw_preds = iforest.predict(X_anom_test)
    # Combine IsolationForest outlier (-1) with physical residual guard (|z| >= 3.5)
    z_test = np.abs(y_test_anom - y_te_d_pred) / residual_std
    pred_fault = ((raw_preds == -1) & (z_test >= 3.5)).astype(int)

    tp = int(np.sum((pred_fault == 1) & (is_fault == 1)))
    fp = int(np.sum((pred_fault == 1) & (is_fault == 0)))
    fn = int(np.sum((pred_fault == 0) & (is_fault == 1)))
    anom_metrics = {
        "truePositives": tp,
        "falsePositives": fp,
        "falseNegatives": fn,
        "precision": round(float(precision_score(is_fault, pred_fault, zero_division=0)), 4),
        "recall": round(float(recall_score(is_fault, pred_fault, zero_division=0)), 4),
        "f1": round(float(f1_score(is_fault, pred_fault, zero_division=0)), 4),
    }

    # --- 4. Save compressed trusted artifacts & manifest ---
    artifacts = {
        "demand_point": demand_point,
        "demand_p10": demand_p10,
        "demand_p90": demand_p90,
        "solar_point": solar_point,
        "solar_p10": solar_p10,
        "solar_p90": solar_p90,
        "anomaly_iforest": iforest,
    }
    artifact_meta: dict[str, dict[str, object]] = {}
    total_bytes = 0
    for name, model_obj in artifacts.items():
        fname = f"{name}.joblib"
        fpath = models_dir / fname
        joblib.dump(model_obj, fpath, compress=3)
        size_b = fpath.stat().st_size
        total_bytes += size_b
        artifact_meta[fname] = {
            "sha256": _sha256_file(fpath),
            "sizeBytes": size_b,
        }

    train_duration_ms = round((time.perf_counter() - started) * 1000.0, 1)
    manifest = {
        "modelVersion": MODEL_VERSION,
        "generatedAt": datetime.now(UTC).isoformat(),
        "provenance": "SIMULATED_TRAINING_ARTIFACT",
        "seed": seed,
        "datasetQuality": asdict(quality),
        "residualStdKw": round(residual_std, 3),
        "totalArtifactSizeBytes": total_bytes,
        "totalArtifactSizeMb": round(total_bytes / (1024.0 * 1024.0), 3),
        "trainDurationMs": train_duration_ms,
        "demandEvaluation": {
            "seasonalNaive": demand_seasonal_naive,
            "persistence1h": demand_persistence,
            "ridge": demand_ridge_metrics,
            "histGradientBoosting": demand_hgbr_metrics,
            "p10p90CoveragePct": demand_coverage_pct,
        },
        "solarEvaluation": {
            "seasonalNaive": solar_seasonal_naive,
            "ridge": solar_ridge_metrics,
            "histGradientBoosting": solar_hgbr_metrics,
            "daytimeP10p90CoveragePct": solar_day_coverage_pct,
        },
        "anomalyEvaluation": anom_metrics,
        "artifacts": artifact_meta,
    }
    (models_dir / "manifest.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )
    return manifest


if __name__ == "__main__":
    result = train_and_evaluate()
    print(json.dumps(result, indent=2))
