"""Active-contract & operational tests for EnergyIQ AI Engine."""

from __future__ import annotations

from pathlib import Path

import yaml
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

CONTRACT_PATH = Path(__file__).resolve().parents[3] / "contracts" / "openapi" / "ai-engine-v1.yaml"


def _load_required_fields(schema_name: str) -> set[str]:
    spec = yaml.safe_load(CONTRACT_PATH.read_text(encoding="utf-8"))
    return set(spec["components"]["schemas"][schema_name]["required"])


def test_health_live_matches_active_contract() -> None:
    response = client.get("/health/live", headers={"X-Correlation-Id": "test-corr-1234"})
    assert response.status_code == 200
    assert response.headers["X-Correlation-Id"] == "test-corr-1234"
    body = response.json()
    assert _load_required_fields("HealthResponse").issubset(body.keys())
    assert body["service"] == "ai-engine"
    assert body["status"] == "UP"


def test_health_ready_matches_active_contract() -> None:
    response = client.get("/health/ready")
    assert response.status_code == 200
    assert "X-Correlation-Id" in response.headers
    body = response.json()
    assert _load_required_fields("ReadinessResponse").issubset(body.keys())
    assert body["service"] == "ai-engine"
    assert body["status"] == "UP"
    assert body["unitSystem"] == "SI"
    assert body["provenanceDefault"] in ("SIMULATED", "PREDICTED")


def test_capabilities_declares_no_paid_llm_required() -> None:
    response = client.get("/api/v1/capabilities")
    assert response.status_code == 200
    body = response.json()
    assert _load_required_fields("CapabilitiesResponse").issubset(body.keys())
    assert body["requiresPaidLlm"] is False
    assert body["unitSystem"] == "SI"
    caps = {item["name"]: item for item in body["capabilities"]}
    assert caps["service_health"]["status"] == "ACTIVE"
    assert caps["demand_forecasting"]["status"] == "ACTIVE"
    assert caps["solar_forecasting"]["status"] == "ACTIVE"
    assert caps["anomaly_detection"]["status"] == "ACTIVE"
    assert caps["bounded_mcp_tools"]["status"] == "ACTIVE"


def test_invalid_correlation_id_is_replaced() -> None:
    response = client.get("/health/live", headers={"X-Correlation-Id": "bad id !"})
    assert response.status_code == 200
    assert response.headers["X-Correlation-Id"] != "bad id !"
    assert len(response.headers["X-Correlation-Id"]) >= 8


def test_metrics_endpoint_exposes_prometheus_format() -> None:
    # Drive at least one monitored route before scraping /metrics
    live_res = client.get("/health/live")
    assert live_res.status_code == 200

    res = client.get("/metrics")
    assert res.status_code == 200
    assert "text/plain" in res.headers["content-type"]
    body = res.text
    assert "energyiq_ai_ready 1.0" in body
    assert 'energyiq_ai_http_requests_total{method="GET",path="/health/live",status="200"}' in body
    assert "energyiq_ai_http_request_duration_seconds_bucket" in body
