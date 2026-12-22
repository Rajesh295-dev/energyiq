"""Pydantic v2 response schemas matching contracts/openapi/ai-engine-v1.yaml."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

Provenance = Literal[
    "SIMULATED",
    "HISTORICAL",
    "PREDICTED",
    "EXTERNAL",
    "OPTIMIZED_RECOMMENDATION",
]


class HealthResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    service: Literal["ai-engine"] = "ai-engine"
    status: Literal["UP", "DOWN"]
    checkedAt: datetime


class ReadinessResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    service: Literal["ai-engine"] = "ai-engine"
    status: Literal["UP", "DEGRADED", "DOWN"]
    version: str
    stage: str
    checkedAt: datetime
    provenanceDefault: Provenance
    unitSystem: Literal["SI"] = "SI"


class CapabilityItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    status: Literal["ACTIVE", "PLANNED"]
    targetPhase: str
    provenance: Provenance


class CapabilitiesResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    service: Literal["ai-engine"] = "ai-engine"
    schemaVersion: str = "1.0.0"
    requiresPaidLlm: bool = False
    unitSystem: Literal["SI"] = "SI"
    capabilities: list[CapabilityItem]
