"""Provider-independent LLM adapters: GroqCloud, Ollama (local), and deterministic fallback."""

from __future__ import annotations

import json
import logging
import os
import threading
import time
from collections import deque
from collections.abc import Iterator
from dataclasses import dataclass, field
from typing import Any, Literal, Protocol

import httpx

from app.core.config import get_settings
from app.core.metrics import record_llm_call, record_stream_error

logger = logging.getLogger("energyiq.ai.llm")

LlmMode = Literal["GROQ_CLOUD", "OLLAMA_LOCAL", "DETERMINISTIC_FALLBACK"]


@dataclass
class LlmToolCall:
    id: str
    name: str
    arguments: dict[str, Any] = field(default_factory=dict)


@dataclass
class LlmResponse:
    mode: LlmMode
    model: str
    content: str | None = None
    tool_calls: list[LlmToolCall] = field(default_factory=list)
    fallback_reason: str | None = None
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    cached_tokens: int = 0
    ttft_ms: int | None = None
    streaming: bool = False


@dataclass
class LlmStreamEvent:
    kind: Literal["token", "done"]
    text: str = ""
    response: LlmResponse | None = None


class LlmProvider(Protocol):
    mode: LlmMode
    model: str

    def complete(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
    ) -> LlmResponse: ...


class SessionRateLimiter:
    """Thread-safe sliding-window per-session rate limiter protecting free-tier LLM quotas."""

    def __init__(self, max_requests: int = 6, window_seconds: float = 60.0) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = {}

    def allow(self, session_key: str) -> bool:
        now = time.monotonic()
        with self._lock:
            dq = self._buckets.setdefault(session_key, deque())
            cutoff = now - self.window_seconds
            while dq and dq[0] <= cutoff:
                dq.popleft()
            if len(dq) >= self.max_requests:
                return False
            dq.append(now)
            return True


class GlobalQuotaBudget:
    """Thread-safe provider-wide RPM/RPD/TPM budget with reserve + reconcile accounting."""

    def __init__(
        self,
        max_rpm: int = 10,
        max_rpd: int = 100,
        max_tpm: int = 7200,
        max_tpd: int = 190000,
    ) -> None:
        self.max_rpm = max_rpm
        self.max_rpd = max_rpd
        self.max_tpm = max_tpm
        self.max_tpd = max_tpd
        self._lock = threading.Lock()
        self._next_id = 1
        self._minute_reqs: deque[float] = deque()
        self._day_reqs: deque[float] = deque()
        # Entries: [reservation_id, timestamp, tokens]
        self._minute_tokens: list[list[float | int]] = []
        self._day_tokens: list[list[float | int]] = []

    def _prune(self, now: float) -> None:
        min_cut = now - 60.0
        day_cut = now - 86400.0
        while self._minute_reqs and self._minute_reqs[0] <= min_cut:
            self._minute_reqs.popleft()
        while self._day_reqs and self._day_reqs[0] <= day_cut:
            self._day_reqs.popleft()
        self._minute_tokens = [e for e in self._minute_tokens if float(e[1]) > min_cut]
        self._day_tokens = [e for e in self._day_tokens if float(e[1]) > day_cut]

    def reserve(self, est_tokens: int) -> tuple[int | None, str | None]:
        """Atomically reserve request slot and estimated tokens before calling upstream."""
        now = time.monotonic()
        with self._lock:
            self._prune(now)
            if len(self._minute_reqs) >= self.max_rpm:
                return None, "GLOBAL_RPM_LIMIT"
            if len(self._day_reqs) >= self.max_rpd:
                return None, "GLOBAL_RPD_LIMIT"
            used_tokens = sum(int(e[2]) for e in self._minute_tokens)
            if used_tokens + est_tokens > self.max_tpm:
                return None, "GLOBAL_TPM_LIMIT"
            used_day_tokens = sum(int(e[2]) for e in self._day_tokens)
            if used_day_tokens + est_tokens > self.max_tpd:
                return None, "GLOBAL_TPD_LIMIT"
            rid = self._next_id
            self._next_id += 1
            self._minute_reqs.append(now)
            self._day_reqs.append(now)
            self._minute_tokens.append([rid, now, max(0, est_tokens)])
            self._day_tokens.append([rid, now, max(0, est_tokens)])
            return rid, None

    def reconcile(self, reservation_id: int, actual_tokens: int | None) -> None:
        """Replace estimated reservation with actual provider usage (or 0 on failed call)."""
        with self._lock:
            if actual_tokens is None:
                self._minute_tokens = [
                    e for e in self._minute_tokens if int(e[0]) != reservation_id
                ]
                self._day_tokens = [
                    e for e in self._day_tokens if int(e[0]) != reservation_id
                ]
                return
            for entry in self._minute_tokens:
                if int(entry[0]) == reservation_id:
                    entry[2] = max(0, int(actual_tokens))
                    break
            for entry in self._day_tokens:
                if int(entry[0]) == reservation_id:
                    entry[2] = max(0, int(actual_tokens))
                    break

    def try_consume(self, est_tokens: int) -> str | None:
        """Single-step helper used by tests and non-reconciling callers."""
        _rid, reason = self.reserve(est_tokens)
        return reason

    def used_tpm(self) -> int:
        with self._lock:
            self._prune(time.monotonic())
            return sum(int(e[2]) for e in self._minute_tokens)


_GLOBAL_GROQ_BUDGET = GlobalQuotaBudget()


class GroqCloudProvider:
    """OpenAI-compatible GroqCloud free-tier adapter. Reads GROQ_API_KEY solely from os.environ."""

    mode: LlmMode = "GROQ_CLOUD"

    def __init__(
        self,
        model: str | None = None,
        base_url: str | None = None,
        timeout_seconds: float | None = None,
        max_tokens: int | None = None,
        quota_budget: GlobalQuotaBudget | None = None,
    ) -> None:
        settings = get_settings()
        self.model = model or settings.groq_model
        self.base_url = (base_url or settings.groq_base_url).rstrip("/")
        self.timeout_seconds = timeout_seconds or settings.groq_timeout_seconds
        self.max_tokens = min(1024, max_tokens or settings.groq_max_tokens)
        self._quota_budget = quota_budget or _GLOBAL_GROQ_BUDGET
        self._semaphore = threading.BoundedSemaphore(settings.advisor_max_concurrency)

    def has_api_key(self) -> bool:
        key = os.environ.get("GROQ_API_KEY", "").strip()
        return len(key) > 0

    def complete(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
    ) -> LlmResponse:
        api_key = os.environ.get("GROQ_API_KEY", "").strip()
        if not api_key:
            record_llm_call(
                provider="groq",
                model=self.model,
                outcome="fallback",
                duration_s=0.0,
            )
            return LlmResponse(
                mode="DETERMINISTIC_FALLBACK",
                model="deterministic-rule-v1",
                fallback_reason="NO_API_KEY",
            )
        # Estimate input tokens + realistic completion reservation (reconciled to actual usage)
        est_input_chars = len(json.dumps(messages)) + (len(json.dumps(tools)) if tools else 0)
        est_tokens = max(1, est_input_chars // 4) + min(self.max_tokens, 320)
        reservation_id, budget_reason = self._quota_budget.reserve(est_tokens)
        if budget_reason is not None or reservation_id is None:
            record_llm_call(
                provider="groq",
                model=self.model,
                outcome="rate_limited",
                duration_s=0.0,
            )
            return LlmResponse(
                mode="DETERMINISTIC_FALLBACK",
                model="deterministic-rule-v1",
                fallback_reason=budget_reason or "GLOBAL_TPM_LIMIT",
            )
        if not self._semaphore.acquire(blocking=False):
            self._quota_budget.reconcile(reservation_id, None)
            record_llm_call(
                provider="groq",
                model=self.model,
                outcome="fallback",
                duration_s=0.0,
            )
            return LlmResponse(
                mode="DETERMINISTIC_FALLBACK",
                model="deterministic-rule-v1",
                fallback_reason="CONCURRENCY_LIMIT",
            )
        reconciled = False
        started = time.perf_counter()
        try:
            payload: dict[str, Any] = {
                "model": self.model,
                "messages": messages,
                "temperature": 0.1,
                "max_tokens": self.max_tokens,
            }
            if tools:
                payload["tools"] = tools
                payload["tool_choice"] = "auto"

            with httpx.Client(timeout=self.timeout_seconds) as client:
                resp = client.post(
                    f"{self.base_url}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    },
                    json=payload,
                )
            elapsed_s = max(0.0, time.perf_counter() - started)
            if resp.status_code == 429:
                record_llm_call(
                    provider="groq",
                    model=self.model,
                    outcome="rate_limited",
                    duration_s=elapsed_s,
                )
                logger.warning("GroqCloud free-tier rate limit reached (429); falling back.")
                return LlmResponse(
                    mode="DETERMINISTIC_FALLBACK",
                    model="deterministic-rule-v1",
                    fallback_reason="RATE_LIMITED",
                )
            if resp.status_code >= 400:
                record_llm_call(
                    provider="groq",
                    model=self.model,
                    outcome="error",
                    duration_s=elapsed_s,
                )
                logger.warning("GroqCloud error status=%s; falling back.", resp.status_code)
                return LlmResponse(
                    mode="DETERMINISTIC_FALLBACK",
                    model="deterministic-rule-v1",
                    fallback_reason=f"PROVIDER_HTTP_{resp.status_code}",
                )

            data = resp.json()
            usage = data.get("usage") or {}
            prompt_toks = int(usage.get("prompt_tokens") or 0)
            completion_toks = int(usage.get("completion_tokens") or 0)
            total_toks = int(usage.get("total_tokens") or (prompt_toks + completion_toks))
            prompt_details = usage.get("prompt_tokens_details") or {}
            cached_toks = (
                int(prompt_details.get("cached_tokens") or 0)
                if isinstance(prompt_details, dict)
                else 0
            )
            if total_toks > 0:
                self._quota_budget.reconcile(reservation_id, total_toks)
                reconciled = True
            record_llm_call(
                provider="groq",
                model=self.model,
                outcome="success",
                duration_s=elapsed_s,
                prompt_tokens=prompt_toks,
                completion_tokens=completion_toks,
                total_tokens=total_toks,
                cached_tokens=cached_toks,
            )

            msg = data["choices"][0]["message"]
            parsed_calls: list[LlmToolCall] = []
            for tc in msg.get("tool_calls") or []:
                fn = tc.get("function") or {}
                raw_args = fn.get("arguments") or "{}"
                try:
                    args = json.loads(raw_args) if isinstance(raw_args, str) else dict(raw_args)
                except Exception:
                    args = {}
                parsed_calls.append(
                    LlmToolCall(
                        id=str(tc.get("id", "")),
                        name=str(fn.get("name", "")),
                        arguments=args if isinstance(args, dict) else {},
                    )
                )
            return LlmResponse(
                mode="GROQ_CLOUD",
                model=self.model,
                content=msg.get("content"),
                tool_calls=parsed_calls,
                prompt_tokens=prompt_toks,
                completion_tokens=completion_toks,
                total_tokens=total_toks,
                cached_tokens=cached_toks,
                streaming=False,
            )
        except httpx.TimeoutException:
            # Ambiguous upstream outcome: keep conservative reservation in quota budget
            reconciled = True
            record_llm_call(
                provider="groq",
                model=self.model,
                outcome="timeout",
                duration_s=max(0.0, time.perf_counter() - started),
            )
            logger.warning("GroqCloud request timed out; retaining conservative token reservation.")
            return LlmResponse(
                mode="DETERMINISTIC_FALLBACK",
                model="deterministic-rule-v1",
                fallback_reason="TIMEOUT",
            )
        except Exception as exc:
            record_llm_call(
                provider="groq",
                model=self.model,
                outcome="error",
                duration_s=max(0.0, time.perf_counter() - started),
            )
            logger.warning("GroqCloud request failed type=%s; falling back.", type(exc).__name__)
            return LlmResponse(
                mode="DETERMINISTIC_FALLBACK",
                model="deterministic-rule-v1",
                fallback_reason="PROVIDER_UNAVAILABLE",
            )
        finally:
            if not reconciled:
                self._quota_budget.reconcile(reservation_id, None)
            self._semaphore.release()

    def complete_stream(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
        cancel_event: threading.Event | None = None,
    ) -> Iterator[LlmStreamEvent]:
        """Stream OpenAI-compatible SSE completion deltas from GroqCloud with genuine TTFT."""
        api_key = os.environ.get("GROQ_API_KEY", "").strip()
        if not api_key:
            record_llm_call(
                provider="groq",
                model=self.model,
                outcome="fallback",
                duration_s=0.0,
                streaming=True,
            )
            yield LlmStreamEvent(
                kind="done",
                response=LlmResponse(
                    mode="DETERMINISTIC_FALLBACK",
                    model="deterministic-rule-v1",
                    fallback_reason="NO_API_KEY",
                    streaming=True,
                ),
            )
            return

        est_input_chars = len(json.dumps(messages)) + (len(json.dumps(tools)) if tools else 0)
        est_tokens = max(1, est_input_chars // 4) + min(self.max_tokens, 320)
        reservation_id, budget_reason = self._quota_budget.reserve(est_tokens)
        if budget_reason is not None or reservation_id is None:
            record_llm_call(
                provider="groq",
                model=self.model,
                outcome="rate_limited",
                duration_s=0.0,
                streaming=True,
            )
            yield LlmStreamEvent(
                kind="done",
                response=LlmResponse(
                    mode="DETERMINISTIC_FALLBACK",
                    model="deterministic-rule-v1",
                    fallback_reason=budget_reason or "GLOBAL_TPM_LIMIT",
                    streaming=True,
                ),
            )
            return

        if not self._semaphore.acquire(blocking=False):
            self._quota_budget.reconcile(reservation_id, None)
            record_llm_call(
                provider="groq",
                model=self.model,
                outcome="fallback",
                duration_s=0.0,
                streaming=True,
            )
            yield LlmStreamEvent(
                kind="done",
                response=LlmResponse(
                    mode="DETERMINISTIC_FALLBACK",
                    model="deterministic-rule-v1",
                    fallback_reason="CONCURRENCY_LIMIT",
                    streaming=True,
                ),
            )
            return

        reconciled = False
        started = time.perf_counter()
        first_token_s: float | None = None
        content_parts: list[str] = []
        tool_call_accum: dict[int, dict[str, str]] = {}
        prompt_toks = 0
        completion_toks = 0
        total_toks = 0
        cached_toks = 0
        cancelled = False
        try:
            payload: dict[str, Any] = {
                "model": self.model,
                "messages": messages,
                "temperature": 0.1,
                "max_tokens": self.max_tokens,
                "stream": True,
                "stream_options": {"include_usage": True},
            }
            if tools:
                payload["tools"] = tools
                payload["tool_choice"] = "auto"

            with (
                httpx.Client(timeout=self.timeout_seconds) as client,
                client.stream(
                    "POST",
                    f"{self.base_url}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                        "Accept": "text/event-stream",
                    },
                    json=payload,
                ) as resp,
            ):
                if resp.status_code == 429:
                    elapsed_s = max(0.0, time.perf_counter() - started)
                    record_llm_call(
                        provider="groq",
                        model=self.model,
                        outcome="rate_limited",
                        duration_s=elapsed_s,
                        streaming=True,
                    )
                    record_stream_error("groq", "error")
                    yield LlmStreamEvent(
                        kind="done",
                        response=LlmResponse(
                            mode="DETERMINISTIC_FALLBACK",
                            model="deterministic-rule-v1",
                            fallback_reason="RATE_LIMITED",
                            streaming=True,
                        ),
                    )
                    return
                if resp.status_code >= 400:
                    elapsed_s = max(0.0, time.perf_counter() - started)
                    record_llm_call(
                        provider="groq",
                        model=self.model,
                        outcome="error",
                        duration_s=elapsed_s,
                        streaming=True,
                    )
                    record_stream_error("groq", "error")
                    yield LlmStreamEvent(
                        kind="done",
                        response=LlmResponse(
                            mode="DETERMINISTIC_FALLBACK",
                            model="deterministic-rule-v1",
                            fallback_reason=f"PROVIDER_HTTP_{resp.status_code}",
                            streaming=True,
                        ),
                    )
                    return

                for line in resp.iter_lines():
                    if cancel_event is not None and cancel_event.is_set():
                        cancelled = True
                        break
                    if not line or not line.startswith("data:"):
                        continue
                    raw_data = line[5:].strip()
                    if raw_data == "[DONE]":
                        break
                    try:
                        chunk = json.loads(raw_data)
                    except json.JSONDecodeError:
                        continue

                    usage = chunk.get("usage")
                    if isinstance(usage, dict):
                        prompt_toks = int(usage.get("prompt_tokens") or prompt_toks)
                        completion_toks = int(
                            usage.get("completion_tokens") or completion_toks
                        )
                        total_toks = int(
                            usage.get("total_tokens") or (prompt_toks + completion_toks)
                        )
                        prompt_details = usage.get("prompt_tokens_details") or {}
                        if isinstance(prompt_details, dict):
                            cached_toks = int(
                                prompt_details.get("cached_tokens") or cached_toks
                            )

                    choices = chunk.get("choices") or []
                    if not choices:
                        continue
                    delta = choices[0].get("delta") or {}

                    delta_content = delta.get("content")
                    if isinstance(delta_content, str) and delta_content:
                        if first_token_s is None:
                            first_token_s = max(0.0, time.perf_counter() - started)
                        content_parts.append(delta_content)
                        yield LlmStreamEvent(kind="token", text=delta_content)

                    for tc in delta.get("tool_calls") or []:
                        idx = int(tc.get("index", 0))
                        entry = tool_call_accum.setdefault(
                            idx, {"id": "", "name": "", "arguments": ""}
                        )
                        if tc.get("id"):
                            entry["id"] = str(tc["id"])
                        fn = tc.get("function") or {}
                        if fn.get("name"):
                            entry["name"] += str(fn["name"])
                        if fn.get("arguments"):
                            entry["arguments"] += str(fn["arguments"])

            elapsed_s = max(0.0, time.perf_counter() - started)
            if cancelled:
                reconciled = True
                record_llm_call(
                    provider="groq",
                    model=self.model,
                    outcome="cancelled",
                    duration_s=elapsed_s,
                    prompt_tokens=prompt_toks,
                    completion_tokens=completion_toks,
                    total_tokens=total_toks,
                    cached_tokens=cached_toks,
                    ttft_s=first_token_s,
                    streaming=True,
                )
                record_stream_error("groq", "cancelled")
                yield LlmStreamEvent(
                    kind="done",
                    response=LlmResponse(
                        mode="DETERMINISTIC_FALLBACK",
                        model=self.model,
                        fallback_reason="CANCELLED",
                        content="".join(content_parts),
                        prompt_tokens=prompt_toks,
                        completion_tokens=completion_toks,
                        total_tokens=total_toks,
                        cached_tokens=cached_toks,
                        ttft_ms=(
                            int(round(first_token_s * 1000.0))
                            if first_token_s is not None
                            else None
                        ),
                        streaming=True,
                    ),
                )
                return

            if total_toks > 0:
                self._quota_budget.reconcile(reservation_id, total_toks)
                reconciled = True

            record_llm_call(
                provider="groq",
                model=self.model,
                outcome="success",
                duration_s=elapsed_s,
                prompt_tokens=prompt_toks,
                completion_tokens=completion_toks,
                total_tokens=total_toks,
                cached_tokens=cached_toks,
                ttft_s=first_token_s,
                streaming=True,
            )

            parsed_calls: list[LlmToolCall] = []
            for idx in sorted(tool_call_accum.keys()):
                entry = tool_call_accum[idx]
                raw_args = entry["arguments"] or "{}"
                try:
                    args = json.loads(raw_args)
                except Exception:
                    args = {}
                parsed_calls.append(
                    LlmToolCall(
                        id=entry["id"],
                        name=entry["name"],
                        arguments=args if isinstance(args, dict) else {},
                    )
                )

            yield LlmStreamEvent(
                kind="done",
                response=LlmResponse(
                    mode="GROQ_CLOUD",
                    model=self.model,
                    content="".join(content_parts) if content_parts else None,
                    tool_calls=parsed_calls,
                    prompt_tokens=prompt_toks,
                    completion_tokens=completion_toks,
                    total_tokens=total_toks,
                    cached_tokens=cached_toks,
                    ttft_ms=(
                        int(round(first_token_s * 1000.0))
                        if first_token_s is not None
                        else None
                    ),
                    streaming=True,
                ),
            )
        except GeneratorExit:
            # Downstream closed early (client disconnect / abort)
            reconciled = True
            record_llm_call(
                provider="groq",
                model=self.model,
                outcome="cancelled",
                duration_s=max(0.0, time.perf_counter() - started),
                ttft_s=first_token_s,
                streaming=True,
            )
            record_stream_error("groq", "cancelled")
            raise
        except httpx.TimeoutException:
            reconciled = True
            record_llm_call(
                provider="groq",
                model=self.model,
                outcome="timeout",
                duration_s=max(0.0, time.perf_counter() - started),
                ttft_s=first_token_s,
                streaming=True,
            )
            record_stream_error("groq", "timeout")
            yield LlmStreamEvent(
                kind="done",
                response=LlmResponse(
                    mode="DETERMINISTIC_FALLBACK",
                    model="deterministic-rule-v1",
                    fallback_reason="TIMEOUT",
                    ttft_ms=(
                        int(round(first_token_s * 1000.0))
                        if first_token_s is not None
                        else None
                    ),
                    streaming=True,
                ),
            )
        except Exception as exc:
            record_llm_call(
                provider="groq",
                model=self.model,
                outcome="error",
                duration_s=max(0.0, time.perf_counter() - started),
                ttft_s=first_token_s,
                streaming=True,
            )
            record_stream_error("groq", "error")
            logger.warning(
                "GroqCloud stream failed type=%s; falling back.", type(exc).__name__
            )
            yield LlmStreamEvent(
                kind="done",
                response=LlmResponse(
                    mode="DETERMINISTIC_FALLBACK",
                    model="deterministic-rule-v1",
                    fallback_reason="PROVIDER_UNAVAILABLE",
                    streaming=True,
                ),
            )
        finally:
            if not reconciled:
                self._quota_budget.reconcile(reservation_id, None)
            self._semaphore.release()


class OllamaProvider:
    """Optional local Ollama adapter for offline development (never invoked unless selected)."""

    mode: LlmMode = "OLLAMA_LOCAL"

    def __init__(
        self,
        model: str | None = None,
        base_url: str | None = None,
        timeout_seconds: float | None = None,
    ) -> None:
        settings = get_settings()
        self.model = model or settings.ollama_model
        self.base_url = (base_url or settings.ollama_base_url).rstrip("/")
        self.timeout_seconds = timeout_seconds or settings.ollama_timeout_seconds

    def complete(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
    ) -> LlmResponse:
        payload: dict[str, Any] = {
            "model": self.model,
            "messages": messages,
            "stream": False,
        }
        if tools:
            payload["tools"] = tools
        started = time.perf_counter()
        try:
            with httpx.Client(timeout=self.timeout_seconds) as client:
                resp = client.post(f"{self.base_url}/api/chat", json=payload)
            elapsed_s = max(0.0, time.perf_counter() - started)
            if resp.status_code >= 400:
                record_llm_call(
                    provider="ollama",
                    model=self.model,
                    outcome="error",
                    duration_s=elapsed_s,
                )
                return LlmResponse(
                    mode="DETERMINISTIC_FALLBACK",
                    model="deterministic-rule-v1",
                    fallback_reason=f"OLLAMA_HTTP_{resp.status_code}",
                )
            raw = resp.json()
            msg = raw.get("message", {})
            prompt_toks = int(raw.get("prompt_eval_count") or 0)
            completion_toks = int(raw.get("eval_count") or 0)
            total_toks = prompt_toks + completion_toks
            record_llm_call(
                provider="ollama",
                model=self.model,
                outcome="success",
                duration_s=elapsed_s,
                prompt_tokens=prompt_toks,
                completion_tokens=completion_toks,
                total_tokens=total_toks,
            )
            parsed_calls: list[LlmToolCall] = []
            for idx, tc in enumerate(msg.get("tool_calls") or []):
                fn = tc.get("function") or {}
                args = fn.get("arguments") or {}
                parsed_calls.append(
                    LlmToolCall(
                        id=f"ollama-{idx}",
                        name=str(fn.get("name", "")),
                        arguments=args if isinstance(args, dict) else {},
                    )
                )
            return LlmResponse(
                mode="OLLAMA_LOCAL",
                model=self.model,
                content=msg.get("content"),
                tool_calls=parsed_calls,
                prompt_tokens=prompt_toks,
                completion_tokens=completion_toks,
                total_tokens=total_toks,
            )
        except httpx.TimeoutException:
            record_llm_call(
                provider="ollama",
                model=self.model,
                outcome="timeout",
                duration_s=max(0.0, time.perf_counter() - started),
            )
            return LlmResponse(
                mode="DETERMINISTIC_FALLBACK",
                model="deterministic-rule-v1",
                fallback_reason="TIMEOUT",
            )
        except Exception:
            record_llm_call(
                provider="ollama",
                model=self.model,
                outcome="error",
                duration_s=max(0.0, time.perf_counter() - started),
            )
            return LlmResponse(
                mode="DETERMINISTIC_FALLBACK",
                model="deterministic-rule-v1",
                fallback_reason="OLLAMA_UNAVAILABLE",
            )


class DeterministicFallbackProvider:
    mode: LlmMode = "DETERMINISTIC_FALLBACK"
    model = "deterministic-rule-v1"

    def complete(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
    ) -> LlmResponse:
        return LlmResponse(
            mode="DETERMINISTIC_FALLBACK",
            model=self.model,
            fallback_reason="DISABLED",
        )


def resolve_llm_provider() -> LlmProvider:
    settings = get_settings()
    if settings.llm_provider == "ollama":
        return OllamaProvider()
    if settings.llm_provider == "none":
        return DeterministicFallbackProvider()
    return GroqCloudProvider()
