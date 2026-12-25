#!/usr/bin/env python3
"""Bounded 3-case targeted live GroqCloud rerun with 65s TPM window reset between calls.

Preserves `services/ai-engine/reports/live_groq_eval_latest.json` untouched and writes
to a separate file `services/ai-engine/reports/live_groq_targeted_rerun_latest.json`.

Usage (from repository root, with GROQ_API_KEY in your shell or .env):
    set -a && source .env && set +a && cd services/ai-engine && uv run python ../../scripts/run_live_groq_targeted_rerun.py
"""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "ai-engine"))

from app.advisor.engine import AdvisorChatRequest, AdvisorEngine  # noqa: E402
from app.mcp.tools import CampusStateContext  # noqa: E402

TARGETED_CASES = [
    ("L04_optimize", "How can we reduce peak electricity cost using the battery and EV hubs?"),
    ("L05_multi_tool", "Compare expected solar output with demand peak and suggest savings."),
    ("L07_proposal", "Switch the campus scenario to Winter snow."),
]

WINDOW_RESET_SECONDS = 65.0


def main() -> int:
    if not os.environ.get("GROQ_API_KEY", "").strip():
        print("GROQ_API_KEY is not set. Aborting targeted live rerun.")
        return 2

    engine = AdvisorEngine()
    ctx = CampusStateContext(
        season="SUMMER",
        weatherCondition="CLEAR",
        timeOfDayMinutes=720,
        campusTotalDemandKw=3100.0,
        solarGenerationKw=980.0,
        batterySocPct=50.0,
        outdoorTempC=27.0,
    )
    results = []
    for i, (cid, msg) in enumerate(TARGETED_CASES):
        if i > 0:
            print(f"Waiting {WINDOW_RESET_SECONDS:.0f}s for 60s TPM window reset...")
            time.sleep(WINDOW_RESET_SECONDS)
        t0 = time.perf_counter()
        res = engine.chat(
            AdvisorChatRequest(message=msg, sessionId=f"live_rerun_{cid}", context=ctx)
        )
        elapsed_ms = int(round((time.perf_counter() - t0) * 1000.0))
        results.append(
            {
                "id": cid,
                "mode": res.mode,
                "model": res.model,
                "fallbackReason": res.fallbackReason,
                "toolCalls": [tc.toolName for tc in res.toolCalls],
                "citationCount": len(res.citations),
                "hasProposal": res.actionProposal is not None,
                "usage": res.usage,
                "latencyMs": elapsed_ms,
                "leakedKey": "gsk_" in res.answer,
            }
        )
        print(
            f"{cid:16s} mode={res.mode:22s} fb={res.fallbackReason} "
            f"tools={len(res.toolCalls)} cites={len(res.citations)} "
            f"tok={(res.usage or {}).get('totalTokens', 0)} ms={elapsed_ms}"
        )

    out_path = (
        Path(__file__).resolve().parents[1]
        / "services"
        / "ai-engine"
        / "reports"
        / "live_groq_targeted_rerun_latest.json"
    )
    out_path.write_text(json.dumps({"results": results}, indent=2), encoding="utf-8")
    print(f"Saved sanitized targeted rerun report to {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
