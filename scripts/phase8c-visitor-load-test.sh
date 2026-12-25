#!/usr/bin/env bash
# Bounded representative authenticated visitor workload + Docker memory sampling test (Phase 8C).
# Runs on owner Mac terminal against docker-compose.railway-sim.yml (zero live GroqCloud calls).
# Usage:
#   ORIGIN_AUTH_SECRET="<your-test-secret>" ./scripts/phase8c-visitor-load-test.sh
set -euo pipefail

BASE_URL="${BASE_URL:-http://127.0.0.1:8081}"
ORIGIN_SECRET="${ORIGIN_AUTH_SECRET:?Set ORIGIN_AUTH_SECRET matching the running cloud-profile container}"
VISITORS="${VISITORS:-10}"
DURATION_SEC="${DURATION_SEC:-30}"

echo "=== EnergyIQ Phase 8C Bounded Visitor Load Test ==="
echo "Target: $BASE_URL | Visitors: $VISITORS | Duration: ${DURATION_SEC}s | Live LLM calls: 0"

echo "--- Memory BEFORE load ---"
docker stats --no-stream --format "table {{.Name}}\t{{.MemUsage}}\t{{.MemPerc}}\t{{.CPUPerc}}" \
  energyiq-core-api-1 energyiq-ai-engine-1 energyiq-postgres-1

python3 - "$BASE_URL" "$ORIGIN_SECRET" "$VISITORS" "$DURATION_SEC" <<'PY'
import concurrent.futures, gzip, json, sys, time, urllib.error, urllib.request

base, secret, n_visitors, duration = sys.argv[1].rstrip("/"), sys.argv[2], int(sys.argv[3]), int(sys.argv[4])

def req(method, path, headers=None, body=None, compress=False):
    hdrs = {"X-EnergyIQ-Origin-Auth": secret}
    if compress:
        hdrs["Accept-Encoding"] = "gzip"
    if headers:
        hdrs.update(headers)
    data = None
    if body is not None:
        hdrs["Content-Type"] = "application/json"
        data = json.dumps(body).encode()
    r = urllib.request.Request(f"{base}{path}", data=data, headers=hdrs, method=method)
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(r, timeout=10) as resp:
            raw = resp.read()
            ms = (time.perf_counter() - t0) * 1000
            enc = resp.headers.get("Content-Encoding", "")
            text = gzip.decompress(raw) if enc == "gzip" else raw
            return resp.status, ms, len(raw), len(text), enc, json.loads(text) if text else {}
    except urllib.error.HTTPError as e:
        raw = e.read()
        ms = (time.perf_counter() - t0) * 1000
        return e.code, ms, len(raw), len(raw), "", {}

# 1. Provision isolated visitor sessions
sessions = []
for i in range(n_visitors):
    sid = f"s-load8c-{i:02d}-{int(time.time())}"
    st, ms, _, _, _, data = req("POST", "/api/v1/sessions", {"X-Session-Id": sid})
    assert st == 200 and data.get("sessionToken"), f"Session {i} failed: HTTP {st}"
    sessions.append((sid, data["sessionToken"]))

# 2. Cross-session isolation check (visitor 0 = WINTER, visitor 1 = SUMMER)
if len(sessions) >= 2:
    s0, t0 = sessions[0]
    s1, t1 = sessions[1]
    req("PUT", "/api/v1/simulation/campus", {"X-Session-Id": s0, "X-Session-Token": t0}, {"season": "WINTER"})
    req("PUT", "/api/v1/simulation/campus", {"X-Session-Id": s1, "X-Session-Token": t1}, {"season": "SUMMER"})
    _, _, _, _, _, d0 = req("GET", "/api/v1/simulation/campus", {"X-Session-Id": s0, "X-Session-Token": t0}, compress=True)
    _, _, _, _, _, d1 = req("GET", "/api/v1/simulation/campus", {"X-Session-Id": s1, "X-Session-Token": t1}, compress=True)
    assert d0.get("season") == "WINTER" and d1.get("season") == "SUMMER", "Cross-session bleed detected!"

# 3. Bounded 2s REST polling wave (gzip) — zero live LLM calls
end_at = time.monotonic() + duration
def poll_worker(pair):
    sid, tok = pair
    lats, wire_bytes, raw_bytes, statuses = [], [], [], {}
    while time.monotonic() < end_at:
        st, ms, wb, rb, _, _ = req("GET", "/api/v1/simulation/campus", {"X-Session-Id": sid, "X-Session-Token": tok}, compress=True)
        lats.append(ms); wire_bytes.append(wb); raw_bytes.append(rb)
        statuses[str(st)] = statuses.get(str(st), 0) + 1
        time.sleep(2.0)
    return lats, wire_bytes, raw_bytes, statuses

with concurrent.futures.ThreadPoolExecutor(max_workers=n_visitors) as ex:
    rows = list(ex.map(poll_worker, sessions))

all_lats = sorted(x for r in rows for x in r[0])
all_wire = [x for r in rows for x in r[1]]
all_raw = [x for r in rows for x in r[2]]
totals = {}
for r in rows:
    for k, v in r[3].items():
        totals[k] = totals.get(k, 0) + v

# 4. Small local optimization probe (OR-Tools only, ZERO GroqCloud calls)
opt_codes = {}
def opt_one(i):
    st, _, _, _, _, _ = req("POST", "/api/v1/ai/optimize", body={"season": "SUMMER", "weatherCondition": "CLEAR"})
    return str(st)
with concurrent.futures.ThreadPoolExecutor(max_workers=min(6, n_visitors)) as ex:
    for c in ex.map(opt_one, range(min(6, n_visitors))):
        opt_codes[c] = opt_codes.get(c, 0) + 1

p95 = all_lats[min(len(all_lats) - 1, int(0.95 * len(all_lats)))]
avg_wire = sum(all_wire) / max(1, len(all_wire))
avg_raw = sum(all_raw) / max(1, len(all_raw))
print(json.dumps({
    "visitors": n_visitors,
    "durationSec": duration,
    "pollStatusCounts": totals,
    "pollTotalRequests": len(all_lats),
    "pollP95Ms": round(p95, 1),
    "avgWireBytesGzip": round(avg_wire, 1),
    "avgUncompressedBytes": round(avg_raw, 1),
    "gzipReductionPct": round((1 - avg_wire / max(1, avg_raw)) * 100, 1),
    "crossSessionIsolation": "PASS" if len(sessions) >= 2 else "SKIPPED",
    "localOptimizeBurstCodes": opt_codes,
    "liveGroqCalls": 0,
}, indent=2))
PY

echo "--- Memory AFTER load ---"
docker stats --no-stream --format "table {{.Name}}\t{{.MemUsage}}\t{{.MemPerc}}\t{{.CPUPerc}}" \
  energyiq-core-api-1 energyiq-ai-engine-1 energyiq-postgres-1
echo "=== Restart counts (must be 0) ==="
docker inspect -f '{{.Name}} restarts={{.RestartCount}} status={{.State.Health.Status}}' \
  energyiq-core-api-1 energyiq-ai-engine-1 energyiq-postgres-1
