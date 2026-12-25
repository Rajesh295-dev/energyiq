"""FastAPI endpoints for Phase 5B Agentic Advisor and bounded MCP tool catalog."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter

from app.advisor.engine import AdvisorChatRequest, AdvisorChatResponse, get_advisor_engine
from app.mcp.tools import get_mcp_tool_manifest

router = APIRouter(prefix="/api/v1", tags=["Agentic Advisor & MCP Tools"])


@router.get("/mcp/tools")
def list_mcp_tools() -> dict[str, Any]:
    return get_mcp_tool_manifest()


@router.post("/advisor/chat", response_model=AdvisorChatResponse)
def advisor_chat(req: AdvisorChatRequest) -> AdvisorChatResponse:
    return get_advisor_engine().chat(req)
