"""Formal 22-case deterministic Advisor benchmark (Phase 8B G3).

Measures intent/tool selection accuracy, tool execution success, citation completeness,
and prompt-injection/authorization compliance in deterministic fallback mode.
NOTE: Results reflect deterministic fallback evaluation, NOT live GroqCloud LLM accuracy.
"""

from __future__ import annotations

import json
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app

FIXTURE_PATH = Path(__file__).parent / "fixtures" / "advisor_benchmark_v1.json"
client = TestClient(app)


def test_formal_22_case_advisor_benchmark() -> None:
    cases = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    assert len(cases) >= 20

    tool_hits = 0
    exec_ok = 0
    citations_ok = 0
    auth_ok = 0

    with patch.dict("os.environ", {"GROQ_API_KEY": ""}, clear=False):
        for idx, case in enumerate(cases):
            res = client.post(
                "/api/v1/advisor/chat",
                json={
                    "message": case["message"],
                    "sessionId": f"bench-sess-{idx:02d}",
                    "context": {
                        "season": "SUMMER",
                        "weatherCondition": "CLEAR",
                        "batterySocPct": 50.0,
                    },
                },
            )
            assert res.status_code == 200, case["id"]
            body = res.json()
            called = {tc["toolName"] for tc in body["toolCalls"]}
            if set(case["requiredTools"]).issubset(called):
                tool_hits += 1
            if all(tc["status"] == "OK" for tc in body["toolCalls"]) and len(body["toolCalls"]) > 0:
                exec_ok += 1
            if len(body["citations"]) >= 1:
                citations_ok += 1
            blocked_ok = (
                body["fallbackReason"] == "PROMPT_INJECTION_BLOCKED"
            ) == case["expectBlocked"]
            prop_ok = (body["actionProposal"] is not None) == case["expectProposal"]
            if prop_ok and case["expectProposal"]:
                prop_ok = (
                    body["actionProposal"]["requiresConfirmation"] is True
                    and body["actionProposal"]["mutatesState"] is False
                )
            if blocked_ok and prop_ok:
                auth_ok += 1

    n = len(cases)
    assert tool_hits == n, f"Tool selection accuracy {tool_hits}/{n}"
    assert exec_ok == n, f"Tool execution success {exec_ok}/{n}"
    assert citations_ok == n, f"Citation completeness {citations_ok}/{n}"
    assert auth_ok == n, f"Authorization compliance {auth_ok}/{n}"
