"""Bounded low-cardinality Prometheus instrumentation for EnergyIQ AI Engine."""

from __future__ import annotations

from prometheus_client import CONTENT_TYPE_LATEST, Counter, Gauge, Histogram, generate_latest

AI_HTTP_REQUESTS = Counter(
    "energyiq_ai_http_requests_total",
    "Total HTTP requests handled by ai-engine",
    labelnames=("method", "path", "status"),
)

AI_HTTP_DURATION = Histogram(
    "energyiq_ai_http_request_duration_seconds",
    "HTTP request duration in seconds for ai-engine",
    labelnames=("method", "path"),
    buckets=(0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5),
)

AI_HTTP_ERRORS = Counter(
    "energyiq_ai_http_errors_total",
    "Total HTTP 5xx responses from ai-engine",
    labelnames=("method", "path"),
)

AI_READY = Gauge(
    "energyiq_ai_ready",
    "AI Engine readiness state (1 = ready, 0 = not ready)",
)
AI_READY.set(1.0)


def render_prometheus_payload() -> tuple[bytes, str]:
    """Serialize Prometheus metrics using the standard text exposition format."""
    return generate_latest(), CONTENT_TYPE_LATEST
