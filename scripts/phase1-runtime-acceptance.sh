#!/usr/bin/env bash
# EnergyIQ Phase 1 + Phase 2 (V5 / OpenAPI 1.4.0) Runtime Acceptance (owner host-executed against running Compose stack).
# Preserves ordinary Surefire H2 tests by scoping PostgreSQL IT properties solely to Failsafe
# (-Dit.*), runs PostgresMigrationIT (Flyway V1-V5, 14 assets, 14 links, 20 lighting zones) on a unique
# disposable DB, restores ai-engine on failure via EXIT trap, and verifies Open WebUI remains untouched.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "$REPO_ROOT"

PROJECT="energyiq"
COMPOSE=(docker compose -p "$PROJECT" -f docker-compose.yml)
PY_VENV="${REPO_ROOT}/services/ai-engine/.venv/bin/python"
export JAVA_HOME="/Library/Java/JavaVirtualMachines/temurin-21.jdk/Contents/Home"

AI_ENGINE_STOPPED=0
CREATED_IT_DB=0
IT_DB="energyiq_it_$(date +%s)_$$"
IT_LOG=""
IT_EVIDENCE=""

# Ensure inherited shell SPRING_DATASOURCE_* vars cannot override Surefire H2 test config.
unset SPRING_DATASOURCE_URL SPRING_DATASOURCE_USERNAME SPRING_DATASOURCE_PASSWORD SPRING_DATASOURCE_DRIVER_CLASS_NAME

cleanup() {
  local exit_code=$?
  local cleanup_failed=0
  if [ "$AI_ENGINE_STOPPED" -eq 1 ]; then
    echo "CLEANUP: Restoring EnergyIQ ai-engine..."
    if ! "${COMPOSE[@]}" start ai-engine; then
      echo "ERROR: CLEANUP failed to restart EnergyIQ ai-engine." >&2
      cleanup_failed=1
    fi
  fi
  if [ "$CREATED_IT_DB" -eq 1 ]; then
    echo "CLEANUP: Dropping disposable test database ${IT_DB}..."
    if ! "${COMPOSE[@]}" exec -T postgres psql -U "$POSTGRES_USER" -d postgres \
      -c "DROP DATABASE \"${IT_DB}\" WITH (FORCE);"; then
      echo "ERROR: CLEANUP failed to drop disposable database ${IT_DB}." >&2
      cleanup_failed=1
    fi
  fi
  if [ -n "$IT_LOG" ] && [ -f "$IT_LOG" ] && [ "$exit_code" -eq 0 ] && [ "$cleanup_failed" -eq 0 ]; then
    rm -f "$IT_LOG"
  fi
  if [ -n "$IT_EVIDENCE" ] && [ -f "$IT_EVIDENCE" ] && [ "$exit_code" -eq 0 ] && [ "$cleanup_failed" -eq 0 ]; then
    rm -f "$IT_EVIDENCE"
  fi
  if [ "$exit_code" -ne 0 ]; then
    exit "$exit_code"
  fi
  if [ "$cleanup_failed" -ne 0 ]; then
    exit 1
  fi
}
trap cleanup EXIT

is_unpublished_port() {
  local value="${1:-}"
  case "$value" in
    ""|":0"|"0.0.0.0:0"|"[::]:0"|*:0) return 0 ;;
    *) return 1 ;;
  esac
}

wait_for_json_status() {
  local url="$1" field="$2" expected="$3" timeout_s="$4" label="$5"
  python3 - "$url" "$field" "$expected" "$timeout_s" "$label" <<'PY'
import json, sys, time, urllib.request
url, field, expected, timeout_s, label = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), sys.argv[5]
deadline = time.monotonic() + timeout_s
last_err = "none"
while time.monotonic() < deadline:
    try:
        with urllib.request.urlopen(url, timeout=3) as resp:
            if resp.status == 200:
                body = json.loads(resp.read().decode("utf-8"))
                if body.get(field) == expected:
                    print(f"READY [{label}]: {field}={expected}")
                    sys.exit(0)
                last_err = f"{field}={body.get(field)}"
            else:
                last_err = f"HTTP {resp.status}"
    except Exception as exc:
        last_err = type(exc).__name__
    time.sleep(1)
print(f"ERROR: Timed out after {timeout_s}s waiting for {label} ({url}); last={last_err}", file=sys.stderr)
sys.exit(1)
PY
}

# 1. Pre-flight tools, .env keys (values never printed), and running stack check
for bin in docker curl jq lsof python3; do
  command -v "$bin" >/dev/null || { echo "ERROR: missing required tool: $bin" >&2; exit 1; }
done
docker compose version >/dev/null
test -x "${JAVA_HOME}/bin/java" || { echo "ERROR: Temurin 21 not found at ${JAVA_HOME}" >&2; exit 1; }
test -x "$PY_VENV" || { echo "ERROR: missing project venv Python at ${PY_VENV}" >&2; exit 1; }
test -x "${REPO_ROOT}/services/core-api/mvnw" || { echo "ERROR: missing Maven Wrapper" >&2; exit 1; }
test -f .env || { echo "ERROR: missing .env" >&2; exit 1; }

python3 - <<'PY'
import pathlib, sys
required = [
    "POSTGRES_DB", "POSTGRES_USER", "POSTGRES_PASSWORD",
    "CORS_ALLOWED_ORIGINS", "AI_ENGINE_BASE_URL", "VITE_API_BASE_URL",
]
kv = {}
for line in pathlib.Path(".env").read_text(encoding="utf-8").splitlines():
    s = line.strip()
    if s and not s.startswith("#") and "=" in s:
        k, v = s.split("=", 1)
        kv[k.strip()] = v.strip()
missing = [k for k in required if not kv.get(k)]
if missing:
    print(f"ERROR: missing/empty required .env keys: {missing}", file=sys.stderr)
    sys.exit(1)
print("ENV_KEYS_OK=true")
PY

"${COMPOSE[@]}" ps

# 2. Capture Open WebUI baseline state BEFORE checks
OPENWEBUI_BEFORE="$(docker inspect -f '{{.Id}} {{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}} {{.State.StartedAt}}' open-webui)"
echo "OPENWEBUI_BEFORE=${OPENWEBUI_BEFORE}"

# 3. Load .env values into a local sub-context (keep SPRING_DATASOURCE_* unset!)
set -a && source .env && set +a
unset SPRING_DATASOURCE_URL SPRING_DATASOURCE_USERNAME SPRING_DATASOURCE_PASSWORD SPRING_DATASOURCE_DRIVER_CLASS_NAME

PG_PORT="${POSTGRES_HOST_PORT:-5432}"
EXPECTED_PG_BIND="127.0.0.1:${PG_PORT}"
PG_PUBLISHED="$("${COMPOSE[@]}" port postgres 5432 2>/dev/null || true)"
PG_PUBLISHED="$(printf '%s' "$PG_PUBLISHED" | head -n 1 | tr -d '\r')"

if is_unpublished_port "$PG_PUBLISHED"; then
  echo "Postgres currently unpublished (reported='${PG_PUBLISHED}')."
  CONFLICT_PG="$(lsof -nP -iTCP:"${PG_PORT}" -sTCP:LISTEN 2>/dev/null || true)"
  if [ -n "$CONFLICT_PG" ]; then
    echo "ERROR: Host port ${PG_PORT} is already used by another process; refusing to bind EnergyIQ postgres:" >&2
    echo "$CONFLICT_PG" >&2
    exit 1
  fi
  echo "Publishing EnergyIQ postgres on ${EXPECTED_PG_BIND} via db-host overlay (--no-build)..."
  docker compose -p "$PROJECT" -f docker-compose.yml -f docker-compose.db-host.yml up -d --no-build --no-deps postgres
  PG_WAIT_DEADLINE=$(( $(date +%s) + 45 ))
  until "${COMPOSE[@]}" exec -T postgres pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB" >/dev/null 2>&1; do
    if [ "$(date +%s)" -ge "$PG_WAIT_DEADLINE" ]; then
      echo "ERROR: Timed out waiting for EnergyIQ postgres readiness" >&2
      exit 1
    fi
    sleep 1
  done
  PG_PUBLISHED="$("${COMPOSE[@]}" port postgres 5432 2>/dev/null || true)"
  PG_PUBLISHED="$(printf '%s' "$PG_PUBLISHED" | head -n 1 | tr -d '\r')"
fi

if [ "$PG_PUBLISHED" != "$EXPECTED_PG_BIND" ]; then
  echo "ERROR: Expected postgres bound strictly to ${EXPECTED_PG_BIND}, got '${PG_PUBLISHED}'" >&2
  exit 1
fi
echo "POSTGRES_BINDING_OK=${PG_PUBLISHED}"

# 4. Bounded readiness baseline on currently running services
wait_for_json_status "http://127.0.0.1:8000/health/ready" "status" "UP" 30 "ai-engine baseline"
wait_for_json_status "http://127.0.0.1:8081/api/v1/system/status" "overallStatus" "UP" 30 "core-api baseline"

# 5. Create UNIQUE isolated disposable PostgreSQL DB (no pre-DROP; existing app DB untouched)
if [ "$IT_DB" = "$POSTGRES_DB" ]; then
  echo "ERROR: Isolated test DB name collided with POSTGRES_DB (${POSTGRES_DB})" >&2
  exit 1
fi
"${COMPOSE[@]}" exec -T postgres psql -U "$POSTGRES_USER" -d postgres \
  -c "CREATE DATABASE \"${IT_DB}\" OWNER \"${POSTGRES_USER}\";"
CREATED_IT_DB=1

IT_JDBC_URL="jdbc:postgresql://127.0.0.1:${PG_PORT}/${IT_DB}"
echo "PG_IT_TARGET_URL=${IT_JDBC_URL}"

# Run BOTH ordinary Surefire tests (H2 via application-test.yml) AND Failsafe PostgresMigrationIT
# (PostgreSQL scoped strictly via -Dit.* -> maven-failsafe-plugin systemPropertyVariables).
IT_LOG="$(mktemp -t energyiq_pg_it.XXXXXX)"
IT_EVIDENCE="$(mktemp -t energyiq_pg_evidence.XXXXXX)"
(
  cd services/core-api
  ./mvnw -B verify -Ppostgres-it \
    -Dit.datasource.url="${IT_JDBC_URL}" \
    -Dit.datasource.username="${POSTGRES_USER}" \
    -Dit.datasource.password="${POSTGRES_PASSWORD}" \
    -Dit.datasource.expected-db="${IT_DB}" \
    -Dit.ai-engine.base-url="http://127.0.0.1:8000" \
    -Dit.evidence-file="${IT_EVIDENCE}"
) 2>&1 | tee "$IT_LOG"

# Verify structured evidence JSON, Failsafe XML report, and Surefire H2 JSON log entries
python3 - "$IT_EVIDENCE" "$IT_LOG" "$IT_DB" "$IT_JDBC_URL" \
  "services/core-api/target/failsafe-reports/TEST-com.energyiq.core.campus.PostgresMigrationIT.xml" \
  "services/core-api/target/surefire-reports" <<'PY'
import json, pathlib, sys, xml.etree.ElementTree as ET

ev_path, log_path, it_db, it_url, fs_xml_path, sf_dir = sys.argv[1:7]

# 1. Structured evidence written directly by PostgresMigrationIT
ev = json.loads(pathlib.Path(ev_path).read_text(encoding="utf-8"))
assert ev.get("status") == "PASS", f"unexpected evidence status: {ev}"
assert ev.get("testClass") == "com.energyiq.core.campus.PostgresMigrationIT", f"unexpected testClass: {ev}"
assert "postgresql" in str(ev.get("databaseProduct", "")).lower(), f"non-PostgreSQL product: {ev}"
assert ev.get("databaseName") == it_db, f"databaseName mismatch: {ev.get('databaseName')} != {it_db}"
assert ev.get("jdbcUrl", "").startswith(it_url), f"jdbcUrl mismatch: {ev.get('jdbcUrl')} vs {it_url}"
assert ev.get("flywaySchemaVersion") == "5", f"unexpected flywaySchemaVersion: {ev}"
assert ev.get("campusCount") == 1 and ev.get("assetCount") == 14 and ev.get("linkCount") == 14 and ev.get("scenarioCount") == 7, f"unexpected counts: {ev}"
assert ev.get("lightingZoneCount") == 20, f"unexpected lightingZoneCount: {ev}"

# 2. Failsafe XML report confirming PostgresMigrationIT executed cleanly
fs_root = ET.parse(fs_xml_path).getroot()
assert int(fs_root.attrib["tests"]) == 1, f"expected 1 IT test, got {fs_root.attrib}"
assert int(fs_root.attrib["failures"]) == 0 and int(fs_root.attrib["errors"]) == 0 and int(fs_root.attrib["skipped"]) == 0, f"IT failures: {fs_root.attrib}"

# 3. Surefire XML reports confirming all 24 ordinary tests passed (9 Phase 1 + 9 Phase 2A + 3 Phase 2B+2C + 3 Env Sync)
sf_tests = sf_failures = sf_errors = sf_skipped = 0
for xml_file in pathlib.Path(sf_dir).glob("TEST-*.xml"):
    r = ET.parse(xml_file).getroot()
    sf_tests += int(r.attrib["tests"])
    sf_failures += int(r.attrib["failures"])
    sf_errors += int(r.attrib["errors"])
    sf_skipped += int(r.attrib["skipped"])
assert sf_tests == 24 and sf_failures == 0 and sf_errors == 0 and sf_skipped == 0, (
    f"unexpected surefire totals: tests={sf_tests} failures={sf_failures} errors={sf_errors} skipped={sf_skipped}"
)

# 4. Parse structured JSON log lines (handles escaped `\/` cleanly) to confirm H2 & PG Flyway targets
seen_h2 = False
seen_pg = False
for line in pathlib.Path(log_path).read_text(encoding="utf-8", errors="ignore").splitlines():
    s = line.strip()
    if not (s.startswith("{") and s.endswith("}")):
        continue
    try:
        rec = json.loads(s)
    except json.JSONDecodeError:
        continue
    if rec.get("logger_name") == "org.flywaydb.core.FlywayExecutor":
        msg = str(rec.get("message", ""))
        if msg.startswith("Database: jdbc:h2:mem:energyiq_test "):
            seen_h2 = True
        if msg.startswith(f"Database: {it_url} "):
            seen_pg = True
assert seen_h2, "Did not observe parsed Flyway H2 log entry for Surefire"
assert seen_pg, f"Did not observe parsed Flyway PostgreSQL log entry for {it_url}"

print(
    f"PG_IT_EVIDENCE_PASS: product={ev['databaseProduct']} {ev['databaseVersion']} "
    f"db={ev['databaseName']} flyway_v={ev['flywaySchemaVersion']} "
    f"counts=({ev['campusCount']},{ev['assetCount']},{ev['linkCount']},{ev['scenarioCount']},lzn={ev['lightingZoneCount']}) "
    f"failsafe=1/0/0 surefire={sf_tests}/0/0"
)
PY

# Confirm seed row counts inside isolated DB and drop only this execution's DB
IT_ASSET_COUNT="$("${COMPOSE[@]}" exec -T postgres psql -U "$POSTGRES_USER" -d "$IT_DB" -tAc "SELECT COUNT(*) FROM energy_asset;")"
IT_ZONE_COUNT="$("${COMPOSE[@]}" exec -T postgres psql -U "$POSTGRES_USER" -d "$IT_DB" -tAc "SELECT COUNT(*) FROM lighting_zone;")"
if [ "$IT_ASSET_COUNT" != "14" ] || [ "$IT_ZONE_COUNT" != "20" ]; then
  echo "ERROR: Expected 14 energy_asset and 20 lighting_zone rows in isolated DB ${IT_DB}, got assets='${IT_ASSET_COUNT}' zones='${IT_ZONE_COUNT}'" >&2
  exit 1
fi
"${COMPOSE[@]}" exec -T postgres psql -U "$POSTGRES_USER" -d postgres \
  -c "DROP DATABASE \"${IT_DB}\" WITH (FORCE);"
CREATED_IT_DB=0
echo "ISOLATED_PG_IT_DB_CLEANED=${IT_DB}"

# 6. Validate active Phase 1 + Phase 2 (V5 / OpenAPI 1.4.0) OpenAPI responses, counts & zero double-counting
"$PY_VENV" scripts/validate_live_contracts.py

# 6b. Verify live PUT lighting persistence across core-api restart + POST reset
python3 - <<'PY'
import json, urllib.error, urllib.request
req = urllib.request.Request(
    "http://127.0.0.1:8081/api/v1/simulation/lighting",
    data=json.dumps({"timeOfDayMinutes": 1320, "campusLightingMode": "ON"}).encode("utf-8"),
    headers={"Content-Type": "application/json", "Accept": "application/json"},
    method="PUT",
)
with urllib.request.urlopen(req, timeout=5) as resp:
    assert resp.status == 200
    body = json.loads(resp.read().decode("utf-8"))
assert body["timeLabel"] == "22:00" and body["campusLightingMode"] == "ON"
assert body["buildingInteriorLightingKw"] == 136.0 and body["buildingExteriorLightingKw"] == 17.0
assert body["outdoorSliceLightingKw"] == 33.6 and body["buildingLightingDoubleCountErrorKw"] == 0.0
print("LIVE_LIGHTING_PUT_PASS: 22:00 ON (136.0+17.0+33.6 kW, drift=0.0)")

# 6c. Verify full-campus V5 seasonal/weather validation & independent zone override
creq = urllib.request.Request(
    "http://127.0.0.1:8081/api/v1/simulation/campus",
    data=json.dumps({
        "season": "WINTER",
        "weatherCondition": "SNOW",
        "timeOfDayMinutes": 720,
        "campusLightingMode": "AUTO",
        "clearZoneOverrides": True,
        "zoneOverrides": {"lzn-lib-interior": {"mode": "OFF"}},
    }).encode("utf-8"),
    headers={"Content-Type": "application/json", "Accept": "application/json"},
    method="PUT",
)
with urllib.request.urlopen(creq, timeout=5) as resp:
    assert resp.status == 200
    cbody = json.loads(resp.read().decode("utf-8"))
assert cbody["season"] == "WINTER" and cbody["weatherCondition"] == "SNOW"
assert cbody["daylightDurationHours"] < 10.0
assert cbody["campusDoubleCountErrorKw"] == 0.0
lib_zone = next(z for z in cbody["zones"] if z["zoneId"] == "lzn-lib-interior")
assert lib_zone["overrideMode"] == "OFF" and lib_zone["activePowerKw"] == 0.0
print("LIVE_CAMPUS_PUT_PASS: WINTER SNOW 12:00 + lzn-lib-interior OFF (drift=0.0)")

# Confirm SNOW rejected in SUMMER with HTTP 400
bad_req = urllib.request.Request(
    "http://127.0.0.1:8081/api/v1/simulation/campus",
    data=json.dumps({"season": "SUMMER", "weatherCondition": "SNOW"}).encode("utf-8"),
    headers={"Content-Type": "application/json", "Accept": "application/json"},
    method="PUT",
)
try:
    urllib.request.urlopen(bad_req, timeout=5)
    raise AssertionError("Expected HTTP 400 for SUMMER + SNOW")
except urllib.error.HTTPError as exc:
    assert exc.code == 400, f"Expected HTTP 400 for SUMMER + SNOW, got {exc.code}"
print("LIVE_SNOW_GUARD_PASS: SUMMER + SNOW rejected with HTTP 400")
PY

# 7. Restart core-api ONLY (no rebuild) + bounded readiness + persistence/contract re-check
"${COMPOSE[@]}" restart core-api
wait_for_json_status "http://127.0.0.1:8081/api/v1/system/status" "overallStatus" "UP" 60 "core-api post-restart"
python3 - <<'PY'
import json, urllib.request
with urllib.request.urlopen("http://127.0.0.1:8081/api/v1/simulation/lighting", timeout=5) as resp:
    body = json.loads(resp.read().decode("utf-8"))
assert body["timeLabel"] == "22:00" and body["campusLightingMode"] == "ON", f"state did not persist: {body}"
print("LIVE_LIGHTING_PERSISTENCE_PASS: 22:00 ON survived core-api restart")

with urllib.request.urlopen("http://127.0.0.1:8081/api/v1/simulation/campus", timeout=5) as resp:
    cbody = json.loads(resp.read().decode("utf-8"))
lib_zone = next(z for z in cbody["zones"] if z["zoneId"] == "lzn-lib-interior")
assert cbody["season"] == "WINTER" and cbody["weatherCondition"] == "SNOW" and cbody["timeLabel"] == "12:00"
assert lib_zone["overrideMode"] == "OFF" and lib_zone["activePowerKw"] == 0.0
print("LIVE_CAMPUS_PERSISTENCE_PASS: WINTER SNOW 12:00 + lzn-lib-interior OFF survived core-api restart")

reset_req = urllib.request.Request(
    "http://127.0.0.1:8081/api/v1/simulation/lighting/reset",
    headers={"Accept": "application/json"},
    method="POST",
)
with urllib.request.urlopen(reset_req, timeout=5) as resp:
    rbody = json.loads(resp.read().decode("utf-8"))
assert rbody["timeLabel"] == "10:00" and rbody["campusLightingMode"] == "AUTO"
print("LIVE_LIGHTING_RESET_PASS: restored 10:00 AUTO")

creset_req = urllib.request.Request(
    "http://127.0.0.1:8081/api/v1/simulation/campus/reset",
    headers={"Accept": "application/json"},
    method="POST",
)
with urllib.request.urlopen(creset_req, timeout=5) as resp:
    crbody = json.loads(resp.read().decode("utf-8"))
assert crbody["season"] == "SPRING" and crbody["weatherCondition"] == "CLEAR" and crbody["timeLabel"] == "12:00"
print("LIVE_CAMPUS_RESET_PASS: restored SPRING CLEAR 12:00 AUTO")
PY
"$PY_VENV" scripts/validate_live_contracts.py

# 8. Degraded-mode full HTTP response time (incl. body read, <= 3000 ms) & catalog resilience check
AI_ENGINE_STOPPED=1
"${COMPOSE[@]}" stop ai-engine
python3 - <<'PY'
import json, time, urllib.request
t0 = time.perf_counter()
with urllib.request.urlopen("http://127.0.0.1:8081/api/v1/system/status", timeout=5) as resp:
    raw = resp.read()
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    assert resp.status == 200, f"expected 200, got {resp.status}"
body = json.loads(raw.decode("utf-8"))
ai_svc = next((s for s in body["services"] if s["service"] == "ai-engine"), None)
assert body["overallStatus"] == "DEGRADED", f"expected DEGRADED, got {body['overallStatus']}"
assert ai_svc is not None and ai_svc["status"] == "DEGRADED", f"unexpected ai-engine entry: {ai_svc}"
assert elapsed_ms <= 3000.0, f"degraded-mode full response exceeded 3000 ms: {elapsed_ms:.1f} ms"
print(f"DEGRADED_CHECK_PASS: overallStatus=DEGRADED full_body_elapsed_ms={elapsed_ms:.1f}")

with urllib.request.urlopen("http://127.0.0.1:8081/api/v1/assets", timeout=5) as resp:
    raw_assets = resp.read()
    assert resp.status == 200, f"catalog failed during degraded mode: {resp.status}"
assets = json.loads(raw_assets.decode("utf-8"))["assets"]
assert len(assets) == 14, f"expected 14 assets during degraded mode, got {len(assets)}"
print("CATALOG_DEGRADED_RESILIENCE_PASS: assets=14")
PY

# 9. Recover ai-engine + bounded readiness + confirm web UI serves EnergyIQ
"${COMPOSE[@]}" start ai-engine
AI_ENGINE_STOPPED=0
wait_for_json_status "http://127.0.0.1:8000/health/ready" "status" "UP" 45 "ai-engine recovery"
wait_for_json_status "http://127.0.0.1:8081/api/v1/system/status" "overallStatus" "UP" 45 "core-api recovery"
curl -fsS http://127.0.0.1:5173/ | grep -q "EnergyIQ" && echo "WEB_UI_CHECK=PASS"

# 10. Confirm Open WebUI is completely unaffected
OPENWEBUI_AFTER="$(docker inspect -f '{{.Id}} {{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}} {{.State.StartedAt}}' open-webui)"
echo "OPENWEBUI_AFTER=${OPENWEBUI_AFTER}"
if [ "$OPENWEBUI_BEFORE" != "$OPENWEBUI_AFTER" ]; then
  echo "ERROR: open-webui state changed during validation!" >&2
  exit 1
fi
echo "OPENWEBUI_UNCHANGED=PASS"
echo "ALL_PHASE1_AND_PHASE2_V5_LOCAL_RUNTIME_CHECKS=PASS"
