"""Phase 8B G1 + G4: Rolling 6h 15m optimization, ML_FORECAST integration, and degraded modes."""

from __future__ import annotations

from unittest.mock import patch

import httpx

from app.advisor.llm_provider import GlobalQuotaBudget, GroqCloudProvider
from app.optimization.solver import OptimizationRequest, solve_dispatch_optimization


def test_rolling_6h_15min_and_ml_forecast_optimization() -> None:
    res_6h = solve_dispatch_optimization(
        OptimizationRequest(
            season="SUMMER",
            weatherCondition="CLEAR",
            initialSocPct=50.0,
            evHubATargetKwh=450.0,
            evHubBTargetKwh=250.0,
            gridCapacityKw=5000.0,
            horizonHours=6,
            timestepMinutes=15,
            useMlForecast=True,
        )
    )
    assert res_6h.status == "OPTIMAL"
    assert res_6h.constraintViolations == 0
    assert res_6h.horizonHours == 6
    assert res_6h.timestepMinutes == 15
    assert len(res_6h.schedule) == 24
    assert res_6h.inputSource == "ML_FORECAST"
    assert res_6h.forecastModelVersion is not None
    assert res_6h.forecastIssuedAt is not None


def test_ml_forecast_unavailable_falls_back_to_deterministic_profile() -> None:
    with patch("app.forecasting.service.get_intelligence_service") as mock_svc:
        mock_svc.return_value.available = False
        res = solve_dispatch_optimization(
            OptimizationRequest(
                season="WINTER",
                weatherCondition="SNOW",
                initialSocPct=50.0,
                useMlForecast=True,
            )
        )
    assert res.status == "OPTIMAL"
    assert res.inputSource == "DETERMINISTIC_SEASONAL_PROFILE"
    assert res.fallbackReason == "ML_FORECAST_UNAVAILABLE"


def test_invalid_custom_forecast_arrays_return_infeasible() -> None:
    res = solve_dispatch_optimization(
        OptimizationRequest(
            season="SPRING",
            weatherCondition="CLEAR",
            baseDemandKw=[100.0] * 10,
            solarKw=[0.0] * 10,
        )
    )
    assert res.status == "INFEASIBLE"
    assert "24 elements" in (res.infeasibilityReason or "")


def test_groq_timeout_retains_conservative_quota_while_429_refunds() -> None:
    budget = GlobalQuotaBudget(max_rpm=10, max_rpd=100, max_tpm=7200, max_tpd=190000)
    provider = GroqCloudProvider(quota_budget=budget)

    with (
        patch.dict("os.environ", {"GROQ_API_KEY": "gsk_test_only"}),
        patch("httpx.Client.post", side_effect=httpx.ReadTimeout("timeout")),
    ):
        r_timeout = provider.complete([{"role": "user", "content": "hi"}])
    assert r_timeout.mode == "DETERMINISTIC_FALLBACK"
    assert r_timeout.fallback_reason == "TIMEOUT"
    # Conservative retention: ambiguous timeout keeps tokens reserved
    assert budget.used_tpm() > 0

    used_after_timeout = budget.used_tpm()
    with (
        patch.dict("os.environ", {"GROQ_API_KEY": "gsk_test_only"}),
        patch("httpx.Client.post", return_value=httpx.Response(429, json={"error": "rate"})),
    ):
        r_429 = provider.complete([{"role": "user", "content": "hi"}])
    assert r_429.fallback_reason == "RATE_LIMITED"
    # Explicit 429 refunds its own reservation
    assert budget.used_tpm() == used_after_timeout

    with (
        patch.dict("os.environ", {"GROQ_API_KEY": "gsk_test_only"}),
        patch("httpx.Client.post", return_value=httpx.Response(401, json={"error": "auth"})),
    ):
        r_401 = provider.complete([{"role": "user", "content": "hi"}])
    assert r_401.fallback_reason == "PROVIDER_HTTP_401"


def test_realized_decision_eval_report_satisfies_oracle_lower_bound() -> None:
    import json
    from pathlib import Path

    report_path = Path(__file__).resolve().parents[1] / "reports" / "decision_eval_v1.json"
    rep = json.loads(report_path.read_text(encoding="utf-8"))
    assert rep["schemaVersion"] == "2.0.0"
    assert len(rep["scenarios"]) == 6
    for sc in rep["scenarios"]:
        assert sc["oracleLowerBoundValid"] is True, sc["scenarioId"]
        assert sc["isColdStart"] is False, sc["scenarioId"]
        assert sc["causalHistorySteps"] == 168
    rr = rep["rolling6h15m"]
    assert rr["windowCount"] == 4
    assert rr["totalIntervals"] == 96
    assert rr["totalPlannedViolations"] == 0
    assert rr["totalRealizedGridViolations"] == 0


def test_max_iterations_exhaustion_reports_max_iterations_not_no_api_key() -> None:
    from app.advisor.engine import AdvisorChatRequest, AdvisorEngine
    from app.advisor.llm_provider import LlmResponse, LlmToolCall

    class LoopingProvider:
        mode = "GROQ_CLOUD"
        model = "openai/gpt-oss-20b"

        def complete(self, messages, tools=None) -> LlmResponse:
            return LlmResponse(
                mode="GROQ_CLOUD",
                model=self.model,
                tool_calls=[
                    LlmToolCall(id="loop", name="energyiq_get_campus_state", arguments={})
                ],
                prompt_tokens=100,
                completion_tokens=20,
                total_tokens=120,
            )

    engine = AdvisorEngine(provider=LoopingProvider())  # type: ignore[arg-type]
    res = engine.chat(AdvisorChatRequest(message="Compare solar and demand", sessionId="sess-loop"))
    assert res.mode == "DETERMINISTIC_FALLBACK"
    assert res.fallbackReason == "MAX_ITERATIONS_REACHED"
    assert res.fallbackReason != "NO_API_KEY"
    assert res.usage == {"promptTokens": 300, "completionTokens": 60, "totalTokens": 360}


def test_max_iterations_completes_missing_optimizer_without_duplicating_tools() -> None:
    from app.advisor.engine import AdvisorChatRequest, AdvisorEngine
    from app.advisor.llm_provider import LlmResponse, LlmToolCall

    class PartialOptimizationProvider:
        mode = "GROQ_CLOUD"
        model = "openai/gpt-oss-20b"

        def __init__(self) -> None:
            self.calls = 0
            self._sequence = [
                ("call-1", "energyiq_get_campus_state", {}),
                ("call-2", "energyiq_get_demand_forecast", {"horizonHours": 24}),
                ("call-3", "energyiq_get_ev_status", {}),
            ]

        def complete(self, messages, tools=None) -> LlmResponse:
            tc_id, name, args = self._sequence[self.calls]
            self.calls += 1
            return LlmResponse(
                mode="GROQ_CLOUD",
                model=self.model,
                tool_calls=[LlmToolCall(id=tc_id, name=name, arguments=args)],
                prompt_tokens=150,
                completion_tokens=25,
                total_tokens=175,
            )

    provider = PartialOptimizationProvider()
    engine = AdvisorEngine(provider=provider)  # type: ignore[arg-type]
    res = engine.chat(
        AdvisorChatRequest(
            message=(
                "How can we reduce electricity costs without compromising EV charging requirements?"
            ),
            sessionId="sess-opt-max-iter",
        )
    )

    assert provider.calls == 3
    assert res.mode == "DETERMINISTIC_FALLBACK"
    assert res.fallbackReason == "MAX_ITERATIONS_REACHED"
    assert res.usage == {"promptTokens": 450, "completionTokens": 75, "totalTokens": 525}

    tool_names = [t.toolName for t in res.toolCalls]
    assert tool_names.count("energyiq_get_campus_state") == 1
    assert tool_names.count("energyiq_get_demand_forecast") == 1
    assert tool_names.count("energyiq_get_ev_status") == 1
    assert tool_names.count("energyiq_run_optimization") == 1

    assert res.optimization is not None
    assert res.optimization["status"] == "OPTIMAL"
    assert res.optimization["metrics"]["evCompletionPct"] == 100.0
    assert res.optimization["constraintsUsed"]["gridCapacityKw"] == 5000.0
    assert "tool-step limit" in res.answer
    assert "cloud AI temporarily unavailable" not in res.answer
    assert "EV 100%" in res.answer
    assert "5,000 kW / 5 MW" in res.answer
    assert any(c.toolName == "energyiq_run_optimization" for c in res.citations)
    assert any(c.toolName == "energyiq_get_ev_status" for c in res.citations)


def test_cpu_admission_guard_returns_429_when_saturated() -> None:
    from fastapi.testclient import TestClient

    from app.core.admission import CpuAdmissionGuard
    from app.main import app

    saturated = CpuAdmissionGuard(max_concurrent=1)
    with saturated.acquire(), patch(
        "app.api.intelligence.get_cpu_admission_guard", return_value=saturated
    ):
        client = TestClient(app)
        resp = client.post(
            "/api/v1/optimize",
            json={"season": "SUMMER", "weatherCondition": "CLEAR"},
        )
    assert resp.status_code == 429
    assert resp.headers.get("Retry-After") == "2"
    assert resp.json()["code"] == "AI_ENGINE_BUSY"
