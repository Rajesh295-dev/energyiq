"""Phase 4A/4B dataset, forecasting, anomaly detection, and trusted-artifact tests."""

from __future__ import annotations

import json
from pathlib import Path

import yaml
from fastapi.testclient import TestClient

from app.forecasting.dataset import generate_simulated_year_dataset, validate_dataset_quality
from app.forecasting.service import IntelligenceService
from app.main import app

client = TestClient(app)

CONTRACT_PATH = Path(__file__).resolve().parents[3] / "contracts" / "openapi" / "ai-engine-v1.yaml"


def _load_required_fields(schema_name: str) -> set[str]:
    spec = yaml.safe_load(CONTRACT_PATH.read_text(encoding="utf-8"))
    return set(spec["components"]["schemas"][schema_name]["required"])


def test_simulated_year_dataset_satisfies_physics_and_chronology() -> None:
    df = generate_simulated_year_dataset(seed=42, days=365)
    report = validate_dataset_quality(df, seed=42)
    assert report.total_rows == 35_040
    assert report.train_rows == 23_328
    assert report.val_rows == 5_856
    assert report.test_rows == 5_856
    assert report.max_energy_balance_drift_kw == 0.0
    assert report.negative_solar_count == 0
    assert report.nighttime_solar_nonzero_count == 0
    assert report.nan_feature_count == 0
    assert report.chronological_order_valid is True


def test_demand_and_solar_forecasts_match_contract_and_physical_bounds() -> None:
    # Demand forecast
    d_res = client.post(
        "/api/v1/forecast",
        json={
            "target": "DEMAND",
            "horizonHours": 24,
            "timestepMinutes": 60,
            "season": "WINTER",
            "weatherCondition": "CLEAR",
            "startTimestamp": "2026-12-25T00:00:00Z",
            "recentDemandKw": [2100.0, 2150.0, 2200.0, 2250.0],
        },
    )
    assert d_res.status_code == 200
    d_body = d_res.json()
    assert _load_required_fields("ForecastResponse").issubset(d_body.keys())
    assert d_body["provenance"] == "PREDICTED"
    assert d_body["unitSystem"] == "SI"
    assert len(d_body["points"]) == 24
    for pt in d_body["points"]:
        assert 0.0 <= pt["lowerKw"] <= pt["valueKw"] <= pt["upperKw"]

    # Solar forecast (24h starting midnight: nighttime points must be exactly 0.0)
    s_res = client.post(
        "/api/v1/forecast",
        json={
            "target": "SOLAR",
            "horizonHours": 24,
            "timestepMinutes": 60,
            "season": "SUMMER",
            "weatherCondition": "CLEAR",
            "startTimestamp": "2026-06-21T00:00:00Z",
        },
    )
    assert s_res.status_code == 200
    s_body = s_res.json()
    assert _load_required_fields("ForecastResponse").issubset(s_body.keys())
    assert len(s_body["points"]) == 24
    assert all(pt["valueKw"] >= 0.0 and pt["lowerKw"] >= 0.0 for pt in s_body["points"])
    # Midnight solar time at 40N must be 0.0 kW
    assert s_body["points"][0]["valueKw"] == 0.0
    assert any(pt["valueKw"] > 100.0 for pt in s_body["points"])


def test_anomaly_detection_flags_synthetic_spike_and_clears_normal_baseline() -> None:
    # First obtain expected demand at 07:00 UTC (02:00 EST) in Winter
    f_res = client.post(
        "/api/v1/forecast",
        json={
            "target": "DEMAND",
            "horizonHours": 1,
            "timestepMinutes": 60,
            "season": "WINTER",
            "weatherCondition": "CLEAR",
            "startTimestamp": "2026-12-25T07:00:00Z",
            "recentDemandKw": [1950.0, 1950.0, 1950.0, 1950.0],
        },
    )
    expected_kw = f_res.json()["points"][0]["valueKw"]

    a_res = client.post(
        "/api/v1/anomalies",
        json={
            "observations": [
                {
                    "timestamp": "2026-12-25T07:00:00Z",
                    "observedDemandKw": expected_kw,
                    "season": "WINTER",
                    "weatherCondition": "CLEAR",
                    "outdoorTempC": 0.0,
                    "lag1hDemandKw": 1950.0,
                    "lag24hDemandKw": 1950.0,
                },
                {
                    "timestamp": "2026-12-25T07:00:00Z",
                    "observedDemandKw": expected_kw + 750.0,
                    "season": "WINTER",
                    "weatherCondition": "CLEAR",
                    "outdoorTempC": 0.0,
                    "lag1hDemandKw": 1950.0,
                    "lag24hDemandKw": 1950.0,
                },
            ]
        },
    )
    assert a_res.status_code == 200
    body = a_res.json()
    assert _load_required_fields("AnomalyResponse").issubset(body.keys())
    assert body["anomalyCount"] == 1
    assert body["findings"][0]["isAnomaly"] is False
    assert body["findings"][0]["severity"] == "NORMAL"
    assert body["findings"][1]["isAnomaly"] is True
    assert body["findings"][1]["severity"] in ("MEDIUM", "HIGH")


def test_rejects_untrusted_or_tampered_artifacts(tmp_path: Path) -> None:
    (tmp_path / "manifest.json").write_text(
        json.dumps({"artifacts": {"demand_point.joblib": {"sha256": "deadbeef"}}}),
        encoding="utf-8",
    )
    (tmp_path / "demand_point.joblib").write_bytes(b"tampered")
    svc = IntelligenceService(models_dir=tmp_path)
    assert svc.available is False
    assert svc.load_error is not None
