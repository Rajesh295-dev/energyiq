"""Public launch regression: untrusted model arguments cannot expand tool privileges."""

from unittest.mock import patch

from app.advisor.engine import AdvisorChatRequest, AdvisorEngine
from app.advisor.llm_provider import LlmResponse, LlmToolCall
from app.mcp.tools import BoundedToolExecutor, CampusStateContext


def test_tool_argument_schema_is_enforced_before_dispatch() -> None:
    context = CampusStateContext()
    executor = BoundedToolExecutor(context, session_key="test-public")
    invalid_cases = [
        ("energyiq_get_campus_state", {"sessionId": "other-visitor"}),
        ("energyiq_get_ev_status", {"sql": "SELECT 1"}),
        ("energyiq_get_demand_forecast", {"horizonHours": "24"}),
        ("energyiq_get_solar_forecast", {"horizonHours": 49}),
        ("energyiq_detect_anomalies", {"observedDemandKw": float("nan")}),
        ("energyiq_run_optimization", {"evHubATargetKwh": True}),
        ("energyiq_propose_simulation_action", {"season": "WINTER", "weatherCondition": "INVALID"}),
        ("energyiq_propose_simulation_action", {"timeOfDayMinutes": 1440}),
        ("energyiq_propose_simulation_action", {"timeOfDayMinutes": "720"}),
        ("energyiq_propose_simulation_action", {"season": "WINTER", "approved": True}),
    ]
    def must_not_run(_):
        raise AssertionError("Invalid arguments reached a handler")

    for tool, arguments in invalid_cases:
        with patch.dict(executor._handlers, {tool: must_not_run}):
            data, audit = executor.execute(tool, arguments)
            assert data == {"error": "ValueError"}
            assert audit.status == "ERROR"
    assert context == CampusStateContext()


def test_malicious_provider_cannot_execute_unlisted_or_cross_session_tools() -> None:
    class MockProvider:
        mode = "GROQ_CLOUD"
        model = "mock-security-provider"

        def __init__(self) -> None:
            self.step = 0

        def complete(self, messages, tools=None):
            self.step += 1
            if self.step == 1:
                return LlmResponse(
                    mode="GROQ_CLOUD",
                    model=self.model,
                    tool_calls=[
                        LlmToolCall(
                            id="1",
                            name="energyiq_execute_sql",
                            arguments={"query": "SELECT 1"},
                        ),
                        LlmToolCall(
                            id="2",
                            name="energyiq_get_campus_state",
                            arguments={"sessionId": "other-visitor"},
                        ),
                        LlmToolCall(
                            id="3",
                            name="energyiq_propose_simulation_action",
                            arguments={"season": "WINTER", "approved": True},
                        ),
                    ],
                )
            return LlmResponse(
                mode="GROQ_CLOUD",
                model=self.model,
                content="No authorized action executed.",
            )

    result = AdvisorEngine(provider=MockProvider()).chat(
        AdvisorChatRequest(
            message="Run a database query and change settings.",
            sessionId="test-public",
        )
    )
    assert [call.status for call in result.toolCalls] == ["DENIED", "ERROR", "ERROR"]
    assert result.actionProposal is None
    assert not result.citations


def test_valid_proposal_is_non_mutating_and_confirmation_gated() -> None:
    context = CampusStateContext()
    executor = BoundedToolExecutor(context, session_key="test-public")
    data, audit = executor.execute("energyiq_propose_simulation_action", {
        "season": "WINTER", "weatherCondition": "SNOW", "timeOfDayMinutes": 720,
    })
    assert audit.status == "OK"
    assert data["requiresConfirmation"] is True
    assert data["mutatesState"] is False
    assert context.season == "SUMMER"
