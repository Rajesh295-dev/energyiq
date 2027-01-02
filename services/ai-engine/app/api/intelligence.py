"""FastAPI endpoints for Phase 4B forecasting and anomaly detection."""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from app.core.admission import CpuAdmissionError, get_cpu_admission_guard
from app.core.metrics import record_operation, track_active_operation
from app.forecasting.service import (
    AnomalyRequest,
    AnomalyResponse,
    ForecastRequest,
    ForecastResponse,
    get_intelligence_service,
)
from app.optimization.solver import (
    OptimizationRequest,
    OptimizationResponse,
    solve_dispatch_optimization,
)

router = APIRouter(prefix="/api/v1", tags=["Forecasting, Anomalies & Optimization"])


def _busy_response(request: Request, message: str) -> JSONResponse:
    return JSONResponse(
        status_code=429,
        headers={"Retry-After": "2"},
        content={
            "code": "AI_ENGINE_BUSY",
            "message": message,
            "timestamp": datetime.now(UTC).isoformat(),
            "correlationId": getattr(request.state, "correlation_id", None),
        },
    )


@router.post("/forecast", response_model=ForecastResponse)
def generate_forecast(req: ForecastRequest, request: Request):
    op = "forecast_demand" if req.target == "DEMAND" else "forecast_solar"
    svc = get_intelligence_service()
    if not svc.available:
        record_operation(op, "error", 0.0)
        return JSONResponse(
            status_code=503,
            content={
                "code": "AI_ARTIFACTS_UNAVAILABLE",
                "message": svc.load_error or "Forecasting artifacts are unavailable.",
                "timestamp": datetime.now(UTC).isoformat(),
                "correlationId": getattr(request.state, "correlation_id", None),
            },
        )
    try:
        with get_cpu_admission_guard().acquire():
            return svc.forecast(req)
    except CpuAdmissionError as exc:
        record_operation(op, "busy", 0.0)
        return _busy_response(request, str(exc))


@router.post("/anomalies", response_model=AnomalyResponse)
def detect_anomalies(req: AnomalyRequest, request: Request):
    svc = get_intelligence_service()
    if not svc.available:
        record_operation("anomalies", "error", 0.0)
        return JSONResponse(
            status_code=503,
            content={
                "code": "AI_ARTIFACTS_UNAVAILABLE",
                "message": svc.load_error or "Anomaly detection artifacts are unavailable.",
                "timestamp": datetime.now(UTC).isoformat(),
                "correlationId": getattr(request.state, "correlation_id", None),
            },
        )
    try:
        with get_cpu_admission_guard().acquire():
            return svc.detect_anomalies(req)
    except CpuAdmissionError as exc:
        record_operation("anomalies", "busy", 0.0)
        return _busy_response(request, str(exc))


@router.post("/optimize", response_model=OptimizationResponse)
def optimize_dispatch(req: OptimizationRequest, request: Request):
    try:
        with get_cpu_admission_guard().acquire(), track_active_operation("optimize"):
            return solve_dispatch_optimization(req)
    except CpuAdmissionError as exc:
        record_operation("optimize", "busy", 0.0)
        return _busy_response(request, str(exc))
