"""Official Model Context Protocol (MCP) stdio server reusing EnergyIQ BoundedToolExecutor.

Transport: stdio ONLY (no public HTTP/SSE MCP endpoint exposed in Phase 8A).
Authorization: Session context is sourced from AI_ENGINE_MCP_SESSION_ID env var outside
model-controlled tool arguments. All 7 exposed tools are strictly mutatesState=false.

Run locally after `uv sync --extra forecasting --extra optimization --extra mcp`:
    python -m app.mcp.server
"""

from __future__ import annotations

import asyncio
import json
import os
from typing import Any

from app.mcp.tools import BoundedToolExecutor, CampusStateContext, get_mcp_tool_manifest


def _resolve_trusted_context() -> tuple[str, CampusStateContext]:
    session_id = os.environ.get("AI_ENGINE_MCP_SESSION_ID", "mcp_local_synthetic").strip()
    if not session_id:
        session_id = "mcp_local_synthetic"
    raw_ctx = os.environ.get("AI_ENGINE_MCP_CONTEXT_JSON", "").strip()
    if raw_ctx:
        ctx = CampusStateContext.model_validate(json.loads(raw_ctx))
    else:
        ctx = CampusStateContext()
    return session_id, ctx


def build_mcp_server():
    """Create the official MCP SDK low-level Server bound to EnergyIQ's 7 bounded tools."""
    import mcp.types as types
    from mcp.server.lowlevel import Server

    server = Server("energyiq-mcp-server")
    session_id, context = _resolve_trusted_context()
    executor = BoundedToolExecutor(context=context, session_key=session_id)
    manifest = get_mcp_tool_manifest()
    allowed_names = {t["name"] for t in manifest["tools"]}

    @server.list_tools()
    async def handle_list_tools() -> list[types.Tool]:
        return [
            types.Tool(
                name=tool["name"],
                description=tool["description"],
                inputSchema=tool["inputSchema"],
            )
            for tool in manifest["tools"]
        ]

    @server.call_tool()
    async def handle_call_tool(
        name: str, arguments: dict[str, Any] | None
    ) -> list[types.TextContent]:
        if name not in allowed_names:
            raise ValueError(f"Tool '{name}' is not allowlisted.")
        args = dict(arguments or {})
        # Never permit model/client arguments to override authoritative session context
        args.pop("sessionId", None)
        args.pop("session_id", None)
        args.pop("sessionToken", None)
        data, audit = executor.execute(name, args)
        payload = {
            "toolName": name,
            "status": audit.status,
            "provenance": audit.provenance,
            "durationMs": audit.durationMs,
            "summary": audit.summary,
            "result": data,
        }
        return [types.TextContent(type="text", text=json.dumps(payload))]

    return server


async def _run_stdio() -> None:
    from mcp.server.stdio import stdio_server

    server = build_mcp_server()
    async with stdio_server() as (read_stream, write_stream):
        await server.run(
            read_stream,
            write_stream,
            server.create_initialization_options(),
        )


def main() -> None:
    asyncio.run(_run_stdio())


if __name__ == "__main__":
    main()
