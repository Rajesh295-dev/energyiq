"""Bounded non-blocking admission control for CPU-bound ML & OR-Tools workloads."""

from __future__ import annotations

import threading
from collections.abc import Iterator
from contextlib import contextmanager


class CpuAdmissionError(RuntimeError):
    """Raised when concurrent CPU-bound AI workloads reach the configured cap."""


class CpuAdmissionGuard:
    """Prevents timed-out OR-Tools / sklearn workloads from piling up on a 1-worker process."""

    def __init__(self, max_concurrent: int = 2) -> None:
        self.max_concurrent = max_concurrent
        self._semaphore = threading.BoundedSemaphore(max_concurrent)

    @contextmanager
    def acquire(self) -> Iterator[None]:
        if not self._semaphore.acquire(blocking=False):
            raise CpuAdmissionError(
                f"AI Engine busy ({self.max_concurrent} concurrent tasks active); retry shortly."
            )
        try:
            yield
        finally:
            self._semaphore.release()


_SHARED_CPU_GUARD = CpuAdmissionGuard(max_concurrent=2)


def get_cpu_admission_guard() -> CpuAdmissionGuard:
    return _SHARED_CPU_GUARD
