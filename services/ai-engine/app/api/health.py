"""Health, readiness, and capability endpoints matching ai-engine-v1.yaml."""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter

from app.contracts.schemas import (
    CapabilitiesResponse,
    CapabilityItem,
    HealthResponse,
    ReadinessResponse,
)
from app.core.config import get_settings

router = APIRouter(tags=["Health"])


@router.get("/health/live", response_model=HealthResponse)
def health_live() -> HealthResponse:
    return HealthResponse(service="ai-engine", status="UP", checkedAt=datetime.now(UTC))


@router.get("/health/ready", response_model=ReadinessResponse)
def health_ready() -> ReadinessResponse:
    settings = get_settings()
    return ReadinessResponse(
        service="ai-engine",
        status="UP",
        version=settings.version,
        stage=settings.stage,
        checkedAt=datetime.now(UTC),
        provenanceDefault="SIMULATED",
        unitSystem="SI",
    )


@router.get("/api/v1/capabilities", response_model=CapabilitiesResponse)
def get_capabilities() -> CapabilitiesResponse:
    return CapabilitiesResponse(
        service="ai-engine",
        schemaVersion="1.0.0",
        requiresPaidLlm=False,
        unitSystem="SI",
        capabilities=[
            CapabilityItem(
                name="service_health",
                status="ACTIVE",
                targetPhase="phase-1",
                provenance="SIMULATED",
            ),
            CapabilityItem(
                name="demand_forecasting",
                status="PLANNED",
                targetPhase="phase-4",
                provenance="PREDICTED",
            ),
            CapabilityItem(
                name="anomaly_detection",
                status="PLANNED",
                targetPhase="phase-4",
                provenance="PREDICTED",
            ),
            CapabilityItem(
                name="energy_optimization",
                status="PLANNED",
                targetPhase="phase-5",
                provenance="OPTIMIZED_RECOMMENDATION",
            ),
            CapabilityItem(
                name="bounded_mcp_tools",
                status="PLANNED",
                targetPhase="phase-5",
                provenance="SIMULATED",
            ),
        ],
    )
