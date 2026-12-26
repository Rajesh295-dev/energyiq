"""Focused tests for battery dispatch explanations, grid capacity checks, and rate guards."""

from __future__ import annotations

from app.advisor.engine import (
    AdvisorChatRequest,
    AdvisorEngine,
    _format_battery_dispatch_answer,
    _format_grid_capacity_answer,
    _summarize_battery_dispatch,
    _summarize_for_llm,
)
from app.advisor.llm_provider import DeterministicFallbackProvider, LlmResponse
from app.mcp.tools import CampusStateContext


def test_battery_dispatch_answer_in_deterministic_fallback() -> None:
    engine = AdvisorEngine(provider=DeterministicFallbackProvider())
    res = engine.chat(
        AdvisorChatRequest(
            message="What is the optimized battery charging and discharging strategy?",
            sessionId="sess-battery-strategy",
        )
    )
    assert res.mode == "DETERMINISTIC_FALLBACK"
    assert res.optimization is not None
    assert res.optimization["status"] == "OPTIMAL"
    assert "Charge windows:" in res.answer
    assert "Discharge windows:" in res.answer
    assert "kW" in res.answer and "kWh" in res.answer
    assert "SoC trajectory:" in res.answer
    assert "initial" in res.answer and "terminal" in res.answer
    assert "Tariffs:" in res.answer
    assert "0 violations" in res.answer
    assert "EV completion" in res.answer
    assert "Predicted simulated savings:" in res.answer

    # LLM compact summary now carries batteryDispatch (not stripped blind!)
    compact_str = _summarize_for_llm("energyiq_run_optimization", res.optimization)
    assert "batteryDispatch" in compact_str
    assert "chargeWindows" in compact_str


def test_battery_window_aggregation_and_15min_vs_60min_scaling() -> None:
    schedule_15m = [
        {
            "hour": 0,
            "timestamp": "00:00",
            "batteryChargeKw": 200.0,
            "batteryDischargeKw": 0.0,
            "batterySocPct": 52.5,
            "gridImportKw": 2400.0,
            "tariffRateCurrencyPerKwh": 0.10,
        },
        {
            "hour": 0,
            "timestamp": "00:15",
            "batteryChargeKw": 400.0,
            "batteryDischargeKw": 0.0,
            "batterySocPct": 57.5,
            "gridImportKw": 2600.0,
            "tariffRateCurrencyPerKwh": 0.10,
        },
        {
            "hour": 0,
            "timestamp": "00:30",
            "batteryChargeKw": 0.0,
            "batteryDischargeKw": 300.0,
            "batterySocPct": 53.5,
            "gridImportKw": 2100.0,
            "tariffRateCurrencyPerKwh": 0.28,
        },
    ]
    opt_15m = {
        "status": "OPTIMAL",
        "timestepMinutes": 15,
        "constraintsUsed": {"initialSocPct": 50.0},
        "tariffAssumptions": {"offPeakRate": 0.10, "midPeakRate": 0.16, "onPeakRate": 0.28},
        "constraintViolations": 0,
        "metrics": {
            "baselineTotalCostCurrency": 1000.0,
            "optimizedTotalCostCurrency": 920.0,
            "evCompletionPct": 100.0,
        },
        "schedule": schedule_15m,
    }
    s15 = _summarize_battery_dispatch(opt_15m)
    assert s15 is not None
    assert s15["chargeWindows"] == [
        {
            "window": "00:00–00:30",
            "peakKw": 400.0,
            "avgKw": 300.0,
            "energyKwh": 150.0,  # (200 + 400) * 0.25h
            "tariffRates": [0.1],
        }
    ]
    assert s15["dischargeWindows"][0]["window"] == "00:30–00:45"
    assert s15["dischargeWindows"][0]["energyKwh"] == 75.0  # 300 * 0.25h
    assert s15["initialSocPct"] == 50.0
    assert s15["terminalSocPct"] == 53.5
    assert s15["predictedSavingsCurrency"] == 80.0

    # Same array at 60-min steps produces 4x the energy (kWh)
    opt_60m = {**opt_15m, "timestepMinutes": 60}
    s60 = _summarize_battery_dispatch(opt_60m)
    assert s60 is not None
    assert s60["totalChargeEnergyKwh"] == 600.0
    assert s60["totalDischargeEnergyKwh"] == 300.0


def test_battery_dispatch_handles_missing_and_infeasible_honestly() -> None:
    missing = _format_battery_dispatch_answer(None)
    assert "unavailable" in missing.lower() and "missing" in missing.lower()

    infeasible = _format_battery_dispatch_answer(
        {"status": "INFEASIBLE", "infeasibilityReason": "Grid cap too tight."}
    )
    assert "INFEASIBLE" in infeasible and "Grid cap too tight." in infeasible

    incomplete = _format_battery_dispatch_answer({"status": "OPTIMAL", "schedule": []})
    assert "incomplete" in incomplete.lower()


def test_grid_capacity_within_at_exceeded_and_gross_vs_net_distinction() -> None:
    within = _format_grid_capacity_answer(
        {
            "campusTotalDemandKw": 3800.0,
            "gridImportKw": 3000.0,
            "gridCapacityKw": 4000.0,  # non-hardcoded authoritative capacity
        },
        None,
        {"peakKw": 4200.0},
    )
    assert "WITHIN_LIMIT" in within
    assert "4,000 kW / 4 MW" in within
    assert "75.0% utilization" in within
    assert "1,000.0 kW headroom" in within
    assert "gross campus demand 3,800.0 kW" in within
    assert "net grid import 3,000.0 kW" in within
    assert "NOT net grid import" in within
    assert "cannot guarantee future grid compliance" in within

    at_limit = _format_grid_capacity_answer(
        {"campusTotalDemandKw": 5000.0, "gridImportKw": 4999.5, "gridCapacityKw": 5000.0},
        None,
        None,
    )
    assert "AT_LIMIT" in at_limit
    assert "does not guarantee future grid compliance" in at_limit

    exceeded = _format_grid_capacity_answer(
        {"campusTotalDemandKw": 5400.0, "gridImportKw": 5200.0, "gridCapacityKw": 5000.0},
        None,
        None,
    )
    assert "EXCEEDED_LIMIT" in exceeded
    assert "-200.0 kW headroom" in exceeded

    # Full Advisor flow with custom 4,500 kW cap
    engine = AdvisorEngine(provider=DeterministicFallbackProvider())
    res = engine.chat(
        AdvisorChatRequest(
            message="Can the campus meet its electricity demand without exceeding the grid limit?",
            sessionId="sess-grid-custom",
            context=CampusStateContext(
                campusTotalDemandKw=3900.0,
                solarGenerationKw=600.0,
                gridImportKw=3300.0,
                gridCapacityKw=4500.0,
            ),
        )
    )
    assert "4,500 kW / 4.5 MW" in res.answer
    assert "Optimized net grid import peak" in res.answer
    assert "WITHIN_LIMIT" in res.answer


def test_session_rate_limit_and_concurrency_limit_never_call_provider_after_fallback() -> None:
    class CountingProvider:
        mode = "GROQ_CLOUD"
        model = "openai/gpt-oss-20b"

        def __init__(self) -> None:
            self.calls = 0

        def complete(self, messages, tools=None) -> LlmResponse:
            self.calls += 1
            return LlmResponse(
                mode="DETERMINISTIC_FALLBACK",
                model="deterministic-rule-v1",
                fallback_reason="CONCURRENCY_LIMIT",
            )

    provider = CountingProvider()
    engine = AdvisorEngine(provider=provider)  # type: ignore[arg-type]
    # First 6 succeed hitting CONCURRENCY_LIMIT once each (zero extra retries)
    for _ in range(6):
        r = engine.chat(
            AdvisorChatRequest(
                message="When should the campus charge or discharge its battery?",
                sessionId="sess-limit-reconcile",
            )
        )
        assert r.fallbackReason == "CONCURRENCY_LIMIT"
        assert r.optimization is not None
    assert provider.calls == 6

    # 7th request is blocked by SESSION_RATE_LIMITED BEFORE touching provider
    r7 = engine.chat(
        AdvisorChatRequest(
            message="How much grid capacity is available?",
            sessionId="sess-limit-reconcile",
        )
    )
    assert r7.fallbackReason == "SESSION_RATE_LIMITED"
    assert provider.calls == 6  # zero provider calls once session rate-limited
    assert "quota/rate limit" in r7.answer
