"""FastAPI entrypoint for EnergyIQ AI Engine (Phase 1 Foundation)."""

from __future__ import annotations

import json
import logging
import os
import re
import sys
import time
import uuid
from datetime import UTC, datetime

# Prevent OpenMP thread-barrier thrashing on small single-row HistGradientBoosting predictions.
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.api.advisor import router as advisor_router
from app.api.health import router as health_router
from app.api.intelligence import router as intelligence_router
from app.core.config import get_settings
from app.core.metrics import (
    AI_HTTP_DURATION,
    AI_HTTP_ERRORS,
    AI_HTTP_REQUESTS,
    record_operation,
    refresh_provider_config_gauges,
    refresh_runtime_info,
    render_prometheus_payload,
)

CORRELATION_ID_PATTERN = re.compile(r"^[A-Za-z0-9._-]{8,64}$")
CORRELATION_HEADER = "X-Correlation-Id"


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "timestamp": datetime.now(UTC).isoformat(),
            "level": record.levelname,
            "service": "ai-engine",
            "logger": record.name,
            "message": record.getMessage(),
        }
        correlation_id = getattr(record, "correlation_id", None)
        if correlation_id:
            payload["correlationId"] = correlation_id
        return json.dumps(payload)


def configure_logging(level: str) -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level)


class CorrelationIdMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        incoming = request.headers.get(CORRELATION_HEADER, "")
        correlation_id = incoming if CORRELATION_ID_PATTERN.match(incoming) else uuid.uuid4().hex
        request.state.correlation_id = correlation_id
        started = time.perf_counter()
        response = await call_next(request)
        elapsed_s = max(0.0, time.perf_counter() - started)
        elapsed_ms = int(elapsed_s * 1000)
        response.headers[CORRELATION_HEADER] = correlation_id

        route = request.scope.get("route")
        route_path = getattr(route, "path", None) or "unmatched"
        if route_path != "/metrics":
            AI_HTTP_REQUESTS.labels(
                method=request.method,
                path=route_path,
                status=str(response.status_code),
            ).inc()
            AI_HTTP_DURATION.labels(method=request.method, path=route_path).observe(elapsed_s)
            if response.status_code >= 500:
                AI_HTTP_ERRORS.labels(method=request.method, path=route_path).inc()

        logging.getLogger("energyiq.ai.http").info(
            "%s %s status=%s durationMs=%s",
            request.method,
            request.url.path,
            response.status_code,
            elapsed_ms,
            extra={"correlation_id": correlation_id},
        )
        return response


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level)

    app = FastAPI(
        title="EnergyIQ AI Engine API (Internal)",
        version=settings.version,
        description=(
            "Internal analytics service for EnergyIQ. Called exclusively by core-api "
            "over private networking. Provides ML forecasting, anomaly detection, "
            "OR-Tools optimization, and bounded Advisor tool execution; stdio MCP is local-only."
        ),
        docs_url="/docs" if settings.env == "local" else None,
        redoc_url=None,
    )
    app.add_middleware(CorrelationIdMiddleware)
    app.include_router(health_router)
    app.include_router(intelligence_router)
    app.include_router(advisor_router)

    def _sync_runtime_metrics() -> None:
        refresh_provider_config_gauges(settings.llm_provider)
        cfg_model = (
            settings.groq_model
            if settings.llm_provider == "groq"
            else settings.ollama_model
            if settings.llm_provider == "ollama"
            else "deterministic-rule-v1"
        )
        inf_mode = (
            "Streaming"
            if settings.llm_provider == "groq" and settings.advisor_streaming_enabled
            else "Non-streaming"
            if settings.llm_provider in ("groq", "ollama")
            else "Deterministic"
        )
        refresh_runtime_info(
            configured_provider=settings.llm_provider,
            configured_model=cfg_model,
            inference_mode=inf_mode,
            billing_tier=settings.billing_tier,
        )

    _sync_runtime_metrics()

    # Preload trusted ML artifacts at startup so the first user request avoids cold load latency.
    try:
        from app.forecasting.service import get_intelligence_service

        get_intelligence_service()
    except Exception:
        logging.getLogger("energyiq.ai.startup").warning(
            "Startup ML artifact preload skipped; will initialize lazily on demand."
        )

    @app.get("/metrics", include_in_schema=False)
    def prometheus_metrics() -> Response:
        _sync_runtime_metrics()
        payload, media_type = render_prometheus_payload()
        return Response(content=payload, media_type=media_type)

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(request: Request, exc: RequestValidationError):
        correlation_id = getattr(request.state, "correlation_id", uuid.uuid4().hex)
        if request.url.path.startswith("/api/v1/advisor/"):
            record_operation("advisor", "error", 0.0)
        field_errors = [
            {"field": ".".join(str(p) for p in err.get("loc", [])), "issue": err.get("msg", "")}
            for err in exc.errors()
        ]
        return JSONResponse(
            status_code=400,
            content={
                "code": "VALIDATION_ERROR",
                "message": "Invalid request parameters.",
                "timestamp": datetime.now(UTC).isoformat(),
                "correlationId": correlation_id,
                "fieldErrors": field_errors,
            },
            headers={CORRELATION_HEADER: correlation_id},
        )

    @app.exception_handler(Exception)
    async def generic_error_handler(request: Request, exc: Exception):
        correlation_id = getattr(request.state, "correlation_id", uuid.uuid4().hex)
        logging.getLogger("energyiq.ai.error").error(
            "Unhandled exception type=%s",
            type(exc).__name__,
            extra={"correlation_id": correlation_id},
        )
        return JSONResponse(
            status_code=500,
            content={
                "code": "INTERNAL_ERROR",
                "message": "An unexpected internal error occurred.",
                "timestamp": datetime.now(UTC).isoformat(),
                "correlationId": correlation_id,
                "fieldErrors": [],
            },
            headers={CORRELATION_HEADER: correlation_id},
        )

    return app


app = create_app()
