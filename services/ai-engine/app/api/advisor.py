"""FastAPI endpoints for Phase 5B Agentic Advisor (JSON + SSE streaming) and bounded MCP tools."""

from __future__ import annotations

import asyncio
import json
import threading
from collections.abc import AsyncIterator
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse

from app.advisor.engine import AdvisorChatRequest, AdvisorChatResponse, get_advisor_engine
from app.mcp.tools import get_mcp_tool_manifest

router = APIRouter(prefix="/api/v1", tags=["Agentic Advisor & MCP Tools"])


def _format_sse(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data, separators=(',', ':'))}\n\n"


@router.get("/mcp/tools")
def list_mcp_tools() -> dict[str, Any]:
    return get_mcp_tool_manifest()


@router.post("/advisor/chat", response_model=AdvisorChatResponse)
def advisor_chat(req: AdvisorChatRequest) -> AdvisorChatResponse:
    return get_advisor_engine().chat(req)


@router.post("/advisor/chat/stream")
async def advisor_chat_stream(req: AdvisorChatRequest, request: Request) -> StreamingResponse:
    cancel_event = threading.Event()
    loop = asyncio.get_running_loop()
    queue: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue()

    def _produce() -> None:
        try:
            for item in get_advisor_engine().chat_stream(req, cancel_event=cancel_event):
                if cancel_event.is_set():
                    break
                loop.call_soon_threadsafe(queue.put_nowait, item)
        except Exception:
            loop.call_soon_threadsafe(
                queue.put_nowait,
                {
                    "event": "error",
                    "data": {"code": "STREAM_ERROR", "message": "Advisor stream interrupted."},
                },
            )
        finally:
            loop.call_soon_threadsafe(queue.put_nowait, None)

    producer = threading.Thread(target=_produce, daemon=True, name="advisor-sse-producer")
    producer.start()

    async def _event_generator() -> AsyncIterator[str]:
        try:
            while True:
                if await request.is_disconnected():
                    cancel_event.set()
                    break
                try:
                    item = await asyncio.wait_for(queue.get(), timeout=0.5)
                except TimeoutError:
                    continue
                if item is None:
                    break
                yield _format_sse(str(item["event"]), dict(item["data"]))
        except asyncio.CancelledError:
            cancel_event.set()
            raise
        finally:
            cancel_event.set()

    return StreamingResponse(
        _event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
