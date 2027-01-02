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
    stage: str = "phase5-agentic-ai"
    env: Literal["local", "ci", "production"] = "local"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = Field(default="INFO")

    # Provider-independent LLM settings (Phase 5B).
    # GROQ_API_KEY is intentionally read only from os.environ inside the Groq adapter,
    # never stored in Settings so it cannot leak in config dumps or reprs.
    llm_provider: Literal["groq", "ollama", "none"] = "groq"
    groq_model: str = "openai/gpt-oss-20b"
    groq_base_url: str = "https://api.groq.com/openai/v1"
    groq_timeout_seconds: float = Field(default=10.0, ge=1.0, le=30.0)
    groq_max_tokens: int = Field(default=700, ge=64, le=1024)
    ollama_base_url: str = "http://127.0.0.1:11434"
    ollama_model: str = "llama3.2:3b"
    ollama_timeout_seconds: float = Field(default=15.0, ge=1.0, le=60.0)
    advisor_rpm_per_session: int = Field(default=6, ge=1, le=60)
    advisor_max_concurrency: int = Field(default=4, ge=1, le=32)
    billing_tier: Literal["free_tier", "paid_tier", "local"] = "free_tier"
    advisor_streaming_enabled: bool = True


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
