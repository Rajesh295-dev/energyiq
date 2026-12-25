"""Phase 5A Google OR-Tools MILP optimization and infeasibility tests."""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

CONTRACT_PATH = (
    Path(__file__).resolve().parents[3] / "contracts" / "openapi" / "ai-engine-v1.yaml"
)


def _load_required_fields(schema_name: str) -> set[str]:
    spec = yaml.safe_load(CONTRACT_PATH.read_text(encoding="utf-8"))
    return set(spec["components"]["schemas"][schema_name]["required"])


@pytest.mark.parametrize(
    ("season", "weather"),
    [
        ("SUMMER", "CLEAR"),
        ("WINTER", "SNOW"),
        ("SPRING", "RAIN"),
        ("FALL", "CLEAR"),
    ],
)
def test_optimization_beats_baseline_with_zero_constraint_violations(
    season: str, weather: str
) -> None:
    res = client.post(
        "/api/v1/optimize",
        json={
            "season": season,
            "weatherCondition": weather,
            "initialSocPct": 50.0,
            "evHubATargetKwh": 1800.0,
            "evHubBTargetKwh": 1100.0,
            "gridCapacityKw": 5000.0,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert _load_required_fields("OptimizationResponse").issubset(body.keys())
    assert body["provenance"] == "OPTIMIZED_RECOMMENDATION"
    assert body["unitSystem"] == "SI"
    assert body["status"] == "OPTIMAL"
    assert body["constraintViolations"] == 0
    assert len(body["schedule"]) == 24

    metrics = body["metrics"]
    assert metrics["costDeltaCurrency"] < 0.0
    assert metrics["peakDemandDeltaKw"] <= 0.0
    assert metrics["evCompletionPct"] == 100.0
    assert metrics["solarUtilizationPct"] >= metrics["baselineSolarUtilizationPct"] - 0.01

    total_ev_a = sum(step["evHubAKw"] for step in body["schedule"])
    total_ev_b = sum(step["evHubBKw"] for step in body["schedule"])
    assert abs(total_ev_a - 1800.0) < 0.5
    assert abs(total_ev_b - 1100.0) < 0.5

    for step in body["schedule"]:
        # No simultaneous charge & discharge
        assert not (step["batteryChargeKw"] > 0.01 and step["batteryDischargeKw"] > 0.01)
        assert 10.0 <= step["batterySocPct"] <= 95.0
        assert 0.0 <= step["gridImportKw"] <= 5000.0


def test_infeasible_ev_target_is_explicitly_reported() -> None:
    res = client.post(
        "/api/v1/optimize",
        json={
            "season": "SPRING",
            "weatherCondition": "CLEAR",
            "initialSocPct": 50.0,
            "evHubATargetKwh": 8000.0,
            "evHubBTargetKwh": 1100.0,
            "gridCapacityKw": 5000.0,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "INFEASIBLE"
    assert body["constraintViolations"] == 0
    assert body["schedule"] == []
    assert "exceeds" in body["infeasibilityReason"]
