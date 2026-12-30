"""Tests for explicit simulation-clock, DST offset, and causal history cold-start flags."""

from __future__ import annotations

from app.mcp.tools import BoundedToolExecutor, CampusStateContext


def test_demand_forecast_preserves_simulated_date_timezone_and_flags_cold_start() -> None:
    ctx_winter = CampusStateContext(
        season="WINTER",
        weatherCondition="CLEAR",
        timeOfDayMinutes=840,
        simulatedLocalDate="2026-12-25",
        timezone="America/New_York",
        recentDemandKw=[2400.0, 2450.0],
        historyInvalidatedReason="SCENARIO_CHANGED",
    )
    ex = BoundedToolExecutor(ctx_winter, "sys04_test_win")
    data, audit = ex.execute("energyiq_get_demand_forecast", {"horizonHours": 6})
    assert audit.status == "OK"
    assert data["simulatedLocalTime"] == "2026-12-25T14:00:00-05:00"
    assert data["timezone"] == "America/New_York"
    assert data["isColdStart"] is True
    assert data["coldStartReason"] == "SCENARIO_CHANGED"
    assert data["causalHistoryCount"] == 2
    assert data["points"][0]["timestamp"].startswith("2026-12-25T14:00:00-05:00")
    assert "UTC" not in audit.summary

    # Summer DST date uses -04:00 offset and clears cold-start with >= 24h causal history
    ctx_summer = CampusStateContext(
        season="SUMMER",
        weatherCondition="CLEAR",
        timeOfDayMinutes=600,
        simulatedLocalDate="2026-07-15",
        timezone="America/New_York",
        recentDemandKw=[2300.0 + i * 10.0 for i in range(30)],
    )
    ex_s = BoundedToolExecutor(ctx_summer, "sys04_test_sum")
    data_s, audit_s = ex_s.execute("energyiq_get_demand_forecast", {"horizonHours": 6})
    assert audit_s.status == "OK"
    assert data_s["simulatedLocalTime"] == "2026-07-15T10:00:00-04:00"
    assert data_s["isColdStart"] is False
    assert data_s["coldStartReason"] is None
    assert data_s["causalHistoryCount"] == 30
