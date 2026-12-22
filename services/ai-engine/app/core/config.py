"""Environment-driven settings for EnergyIQ AI Engine (zero hardcoded secrets)."""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="AI_ENGINE_",
        env_file=None,
        extra="ignore",
        case_sensitive=False,
    )

    service_name: str = "ai-engine"
    version: str = "0.1.0"
    stage: str = "phase1-foundation"
    env: Literal["local", "ci", "production"] = "local"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = Field(default="INFO")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
