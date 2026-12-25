"""Independent official MCP SDK client interoperability test (stdio transport).

Executes real MCP initialize -> list_tools -> call_tool handshake when `mcp` extra is installed.
In offline environments without the `mcp` extra, skips explicitly with an actionable message
so offline test runs never falsely claim live wire-protocol verification.
"""

from __future__ import annotations

import asyncio
import importlib.util
import json
import sys
from pathlib import Path

import pytest

HAS_MCP = importlib.util.find_spec("mcp") is not None


@pytest.mark.skipif(
    not HAS_MCP,
    reason="Official `mcp` SDK extra not installed in offline sandbox; run `uv sync --extra mcp`.",
)
def test_mcp_stdio_handshake_list_and_invoke_all_tools() -> None:
    from mcp import ClientSession, StdioServerParameters
    from mcp.client.stdio import stdio_client

    ai_engine_root = Path(__file__).resolve().parents[1]

    async def run_client() -> None:
        params = StdioServerParameters(
            command=sys.executable,
            args=["-m", "app.mcp.server"],
            cwd=str(ai_engine_root),
            env={"AI_ENGINE_MCP_SESSION_ID": "mcp_interop_test_01"},
        )
        async with stdio_client(params) as (read, write):
            async with ClientSession(read, write) as session:
                init = await session.initialize()
                assert init.serverInfo.name == "energyiq-mcp-server"

                tools_resp = await session.list_tools()
                names = {t.name for t in tools_resp.tools}
                expected = {
                    "energyiq_get_campus_state",
                    "energyiq_get_demand_forecast",
                    "energyiq_get_solar_forecast",
                    "energyiq_detect_anomalies",
                    "energyiq_get_ev_status",
                    "energyiq_run_optimization",
                    "energyiq_propose_simulation_action",
                }
                assert names == expected

                for tool_name, args in [
                    ("energyiq_get_campus_state", {}),
                    ("energyiq_get_demand_forecast", {"horizonHours": 24}),
                    ("energyiq_get_solar_forecast", {"horizonHours": 24}),
                    ("energyiq_detect_anomalies", {}),
                    ("energyiq_get_ev_status", {}),
                    ("energyiq_run_optimization", {}),
                    ("energyiq_propose_simulation_action", {"season": "WINTER"}),
                ]:
                    res = await session.call_tool(tool_name, args)
                    assert not res.isError
                    payload = json.loads(res.content[0].text)
                    assert payload["toolName"] == tool_name
                    assert payload["status"] == "OK"

                # Invalid tool rejected
                bad = await session.call_tool("energyiq_exec_shell", {})
                assert bad.isError

    asyncio.run(run_client())
