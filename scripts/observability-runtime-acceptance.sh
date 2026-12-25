#!/usr/bin/env bash
# EnergyIQ — Host-Side Observability Runtime & Security Acceptance Script
# Runs in the owner's Mac terminal (Docker host). Preserves existing volumes,
# docker-compose.db-host.yml, and open-webui on port 3000. Never prints secrets.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

COMPOSE_ARGS=(-f docker-compose.yml -f docker-compose.observability.yml)
if [[ "${USE_DB_HOST_OVERLAY:-0}" == "1" ]]; then
  COMPOSE_ARGS+=(-f docker-compose.db-host.yml)
fi

GRAFANA_ONLY=0
if [[ "${1:-}" == "--grafana-only" || "${SKIP_ROTATION:-0}" == "1" ]]; then
  GRAFANA_ONLY=1
fi

OPEN_WEBUI_BEFORE=""
NEW_EXPORTER_PASS=""
FAKE_PASS=""
SYNTHETIC_FAILURE_ACTIVE=0

dc() {
  docker compose "${COMPOSE_ARGS[@]}" "$@"
}

wait_until() {
  local desc="$1"
  local max_attempts="$2"
  local interval_s="$3"
  shift 3
  local attempt=1
  while (( attempt <= max_attempts )); do
    if "$@" >/dev/null 2>&1; then
      return 0
    fi
    sleep "$interval_s"
    attempt=$((attempt + 1))
  done
  echo "FAIL: Timed out waiting for: ${desc}" >&2
  return 1
}

set_exporter_role_password_stdin() {
  local target_pass="$1"
  local escaped
  escaped="$(printf '%s' "$target_pass" | sed "s/'/''/g")"
  {
    printf "\\set pw '%s'\n" "$escaped"
    printf "\\set role_name '%s'\n" "${POSTGRES_EXPORTER_USER:-energyiq_exporter}"
    cat <<'SQL'
SELECT format('ALTER ROLE %I WITH PASSWORD %L', :'role_name', :'pw') \gexec
SQL
  } | dc exec -T postgres psql -U "${POSTGRES_USER:-energyiq}" -d "${POSTGRES_DB:-energyiq}" -v ON_ERROR_STOP=1 >/dev/null
}

cleanup() {
  local rc=$?
  if (( SYNTHETIC_FAILURE_ACTIVE == 1 )) && [[ -n "$NEW_EXPORTER_PASS" ]]; then
    echo "Recovery: restoring real exporter role password in PostgreSQL..." >&2
    set_exporter_role_password_stdin "$NEW_EXPORTER_PASS" || true
    dc up -d --force-recreate postgres-exporter-init postgres-exporter >/dev/null 2>&1 || true
  fi
  unset NEW_EXPORTER_PASS FAKE_PASS
  if (( rc != 0 )); then
    echo "ACCEPTANCE_STATUS=FAIL (exit=${rc})" >&2
  fi
}
trap cleanup EXIT INT TERM

echo "=== 0. Pre-flight: Preserve Open WebUI, existing volumes, and compose overlays ==="
if docker inspect open-webui >/dev/null 2>&1; then
  OPEN_WEBUI_BEFORE="$(docker inspect -f '{{.Id}}|{{.State.StartedAt}}|{{.State.Health.Status}}' open-webui)"
  echo "open-webui before: ${OPEN_WEBUI_BEFORE}"
else
  echo "open-webui before: NOT_PRESENT"
fi

docker compose -f docker-compose.yml -f docker-compose.db-host.yml -f docker-compose.observability.yml config --quiet
echo "Compose overlays (base + db-host + observability) syntax: PASS"

for vol in energyiq_pgdata; do
  docker volume inspect "$vol" >/dev/null
done
echo "Persistent volume energyiq_pgdata present before run: PASS"

if (( GRAFANA_ONLY == 0 )); then
echo "=== 1. Rotate exporter credential atomically in .env (0600) and purge old exporter log buffer ==="
NEW_EXPORTER_PASS="$(openssl rand -hex 24)"
export NEW_EXPORTER_PASS
python3 - <<'PY'
import os, pathlib, tempfile

env_path = pathlib.Path(".env")
new_user = os.environ.get("POSTGRES_EXPORTER_USER", "energyiq_exporter")
new_pass = os.environ["NEW_EXPORTER_PASS"]

existing_lines = env_path.read_text(encoding="utf-8").splitlines() if env_path.exists() else []
kept = [line for line in existing_lines if not line.startswith("POSTGRES_EXPORTER_")]
kept.append(f"POSTGRES_EXPORTER_USER={new_user}")
kept.append(f"POSTGRES_EXPORTER_PASSWORD={new_pass}")

fd, tmp_name = tempfile.mkstemp(prefix=".env.tmp.", dir=str(env_path.parent))
try:
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        fh.write("\n".join(kept) + "\n")
        fh.flush()
        os.fsync(fh.fileno())
    os.chmod(tmp_name, 0o600)
    os.replace(tmp_name, env_path)
except Exception:
    if os.path.exists(tmp_name):
        os.unlink(tmp_name)
    raise
PY
chmod 600 .env
set -a && source .env && set +a

# Remove ONLY prior exporter/init containers so old DSN-bearing JSON logs are cleared (zero volume removal)
dc rm -sf postgres-exporter grafana-public-init >/dev/null 2>&1 || true

echo "=== 2. Build & recreate targeted services without touching DB volumes ==="
dc up -d --build --force-recreate \
  core-api web postgres-exporter-init postgres-exporter prometheus grafana grafana-public-init

wait_until "core-api health" 45 2 curl -sf http://127.0.0.1:8081/actuator/health
wait_until "prometheus healthy" 30 2 curl -sf http://127.0.0.1:9090/-/healthy
wait_until "grafana healthy" 30 2 curl -sf http://127.0.0.1:3001/api/health
wait_until "grafana-public-init exit 0" 30 2 bash -c '
  status=$(docker inspect -f "{{.State.Status}}|{{.State.ExitCode}}" "$(docker compose -f docker-compose.yml -f docker-compose.observability.yml ps -aq grafana-public-init)" 2>/dev/null || true)
  [[ "$status" == "exited|0" ]]
'

echo "=== 3. Verify PostgreSQL 16 pg_monitor inheritance & least privilege ==="
dc exec -T -e PGPASSWORD="$NEW_EXPORTER_PASS" postgres \
  psql -h 127.0.0.1 -U "${POSTGRES_EXPORTER_USER:-energyiq_exporter}" -d "${POSTGRES_DB:-energyiq}" -v ON_ERROR_STOP=1 -tAc \
  "SELECT rolsuper, rolinherit, pg_has_role(current_user, 'pg_monitor', 'USAGE'), (SELECT count(*) >= 1 FROM pg_stat_activity) FROM pg_roles WHERE rolname = current_user;" \
  | grep -qx 'f|t|t|t'
echo "PostgreSQL pg_monitor INHERIT & least-privilege verification: PASS"

echo "=== 4. Synthetic wrong-password failure check & zero credential log leakage ==="
TEST_START_ISO="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
FAKE_PASS="synthetic_bad_secret_$(openssl rand -hex 8)"
SYNTHETIC_FAILURE_ACTIVE=1
set_exporter_role_password_stdin "$FAKE_PASS"
dc restart postgres-exporter >/dev/null

# Wait for an actual failed scrape (pg_up == 0) AND auth error log entry before scanning logs
wait_until "prometheus observes pg_up == 0 on synthetic failure" 30 2 bash -c '
  curl -sf --get --data-urlencode "query=pg_up" http://127.0.0.1:9090/api/v1/query \
    | python3 -c "import json,sys; d=json.load(sys.stdin)[\"data\"][\"result\"]; assert d and float(d[0][\"value\"][1]) == 0.0"
'
wait_until "exporter logs password authentication failed" 15 1 bash -c "
  docker compose -f docker-compose.yml -f docker-compose.observability.yml logs --since '$TEST_START_ISO' postgres-exporter | grep -qi 'password authentication failed'
"

if dc logs --since "$TEST_START_ISO" postgres-exporter | grep -Fq -e "$FAKE_PASS" -e "$NEW_EXPORTER_PASS"; then
  echo "FAIL: Secret leaked in postgres-exporter logs during failed auth!" >&2
  exit 1
fi
echo "Zero credential exposure during verified failed auth: PASS"

# Restore real password and recover
set_exporter_role_password_stdin "$NEW_EXPORTER_PASS"
SYNTHETIC_FAILURE_ACTIVE=0
dc up -d --force-recreate postgres-exporter-init postgres-exporter >/dev/null

echo "=== 5. Verify fresh Prometheus targets, pg_up == 1, and PostgreSQL metrics ==="
wait_until "all 4 Prometheus targets up and fresh pg_up == 1" 40 2 python3 - <<'PY'
import json, time, urllib.parse, urllib.request

def q(expr):
    url = "http://127.0.0.1:9090/api/v1/query?query=" + urllib.parse.quote(expr)
    with urllib.request.urlopen(url, timeout=3) as r:
        payload = json.loads(r.read().decode())
    assert payload["status"] == "success"
    return payload["data"]["result"]

with urllib.request.urlopen("http://127.0.0.1:9090/api/v1/targets", timeout=3) as r:
    tpayload = json.loads(r.read().decode())
health = {t["labels"]["job"]: t["health"] for t in tpayload["data"]["activeTargets"]}
for job in ("prometheus", "core-api", "ai-engine", "postgres-exporter"):
    assert health.get(job) == "up", health

pg_up = q("pg_up")
assert len(pg_up) >= 1 and float(pg_up[0]["value"][1]) == 1.0, pg_up
assert (time.time() - float(pg_up[0]["value"][0])) <= 30.0, "Stale pg_up sample"

commits = q('pg_stat_database_xact_commit{datname="energyiq"}')
max_conns = q("pg_settings_max_connections")
assert len(commits) >= 1 and float(commits[0]["value"][1]) >= 0.0, commits
assert len(max_conns) >= 1 and float(max_conns[0]["value"][1]) > 0.0, max_conns
PY
echo "Prometheus targets (4/4 UP) + fresh pg_up=1 + PostgreSQL metrics: PASS"
else
  set -a && source .env && set +a
  echo "Targeted Grafana acceptance mode (--grafana-only): skipping credential rotation & synthetic auth failure."
fi

echo "=== 6. Verify actual Grafana public panel rendering & private boundary ==="
python3 - <<'PY'
import json, time, urllib.error, urllib.request

tokens = [
    "e1900001000040008000000000000001",
    "e1900002000040008000000000000002",
    "e1900003000040008000000000000003",
]

def extract_panels(meta):
    if isinstance(meta.get("panels"), list):
        return meta["panels"]
    dash = meta.get("dashboard")
    if isinstance(dash, dict) and isinstance(dash.get("panels"), list):
        return dash["panels"]
    return []

for tok in tokens:
    with urllib.request.urlopen(f"http://127.0.0.1:3001/public-dashboards/{tok}?kiosk&theme=dark", timeout=5) as r:
        assert r.status == 200
    with urllib.request.urlopen(f"http://127.0.0.1:3001/api/public/dashboards/{tok}", timeout=5) as r:
        assert r.status == 200
        meta = json.loads(r.read().decode())
    panels = [p for p in extract_panels(meta) if p.get("targets")]
    assert len(panels) >= 1, f"No queryable panels found in {tok}: keys={list(meta.keys())}"
    pid = panels[0]["id"]
    now_ms = int(time.time() * 1000)
    from_ms = now_ms - 15 * 60 * 1000
    query_url = f"http://127.0.0.1:3001/api/public/dashboards/{tok}/panels/{pid}/query"
    query_payload = {
        "intervalMs": 5000,
        "maxDataPoints": 180,
        "queryCachingTTL": 0,
        "timeRange": {
            "from": str(from_ms),
            "to": str(now_ms),
            "timezone": "utc",
        },
    }
    req = urllib.request.Request(
        query_url,
        data=json.dumps(query_payload).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            assert r.status == 200
            qres = json.loads(r.read().decode())
    except urllib.error.HTTPError as exc:
        body = exc.read().decode(errors="replace")[:500]
        raise AssertionError(
            f"Public panel query failed: dashboard={tok} panel={pid} url={query_url} "
            f"status={exc.code} payload={json.dumps(query_payload)} body={body}"
        ) from exc
    results = qres.get("results", {})
    assert any(not res.get("error") and res.get("frames") for res in results.values()), qres

    log_panels = [p for p in panels if p.get("type") == "logs"]
    assert len(log_panels) == 1, f"Expected 1 Loki logs panel in {tok}, got {len(log_panels)}"
    log_pid = log_panels[0]["id"]
    log_url = f"http://127.0.0.1:3001/api/public/dashboards/{tok}/panels/{log_pid}/query"
    log_payload = {
        "intervalMs": 5000,
        "maxDataPoints": 180,
        "queryCachingTTL": 0,
        "timeRange": {
            "from": str(from_ms),
            "to": str(now_ms),
            "timezone": "utc",
        },
    }
    log_req = urllib.request.Request(
        log_url,
        data=json.dumps(log_payload).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(log_req, timeout=5) as r:
            assert r.status == 200
            lqres = json.loads(r.read().decode())
    except urllib.error.HTTPError as exc:
        body = exc.read().decode(errors="replace")[:500]
        raise AssertionError(
            f"Public logs query failed: dashboard={tok} panel={log_pid} url={log_url} "
            f"status={exc.code} payload={json.dumps(log_payload)} body={body}"
        ) from exc
    lresults = lqres.get("results", {})
    assert any(not res.get("error") for res in lresults.values()), lqres

# Confirm unrestricted queries and private internal dashboards remain blocked anonymously
for method, path, body in [
    ("GET", "/api/datasources", None),
    ("POST", "/api/ds/query", b'{"queries":[{"refId":"A","expr":"up"}]}'),
    ("GET", "/api/dashboards/uid/energyiq-postgresql", None),
]:
    req = urllib.request.Request(
        f"http://127.0.0.1:3001{path}",
        data=body,
        headers={"Content-Type": "application/json"} if body else {},
        method=method,
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            raise AssertionError(f"Expected 401/403 on {path}, got {r.status}")
    except urllib.error.HTTPError as exc:
        assert exc.code in (401, 403), f"Expected 401/403 on {path}, got {exc.code}"
print("Grafana public panel query rendering (3/3) + private auth boundary: PASS")
PY

echo "=== 7. Verify idempotency, persistent data, Core API probe, Open WebUI, and resource usage ==="
dc up -d --force-recreate postgres-exporter-init grafana-public-init >/dev/null
wait_until "idempotent init exit 0" 20 1 bash -c '
  s1=$(docker inspect -f "{{.State.ExitCode}}" "$(docker compose -f docker-compose.yml -f docker-compose.observability.yml ps -aq postgres-exporter-init)")
  s2=$(docker inspect -f "{{.State.ExitCode}}" "$(docker compose -f docker-compose.yml -f docker-compose.observability.yml ps -aq grafana-public-init)")
  [[ "$s1" == "0" && "$s2" == "0" ]]
'

curl -sf http://127.0.0.1:8081/api/v1/system/dashboards | grep -q '"grafanaReachable":true'
for vol in energyiq_pgdata energyiq_prom_data energyiq_loki_data energyiq_grafana_data; do
  docker volume inspect "$vol" >/dev/null
done
dc exec -T postgres psql -U "${POSTGRES_USER:-energyiq}" -d "${POSTGRES_DB:-energyiq}" -tAc \
  "SELECT count(*) || '|' || (SELECT max(version::int) FROM flyway_schema_history WHERE success) FROM energy_asset;" \
  | grep -qx '14|5'

if [[ -n "$OPEN_WEBUI_BEFORE" ]]; then
  OPEN_WEBUI_AFTER="$(docker inspect -f '{{.Id}}|{{.State.StartedAt}}|{{.State.Health.Status}}' open-webui)"
  echo "open-webui after:  ${OPEN_WEBUI_AFTER}"
  [[ "$OPEN_WEBUI_BEFORE" == "$OPEN_WEBUI_AFTER" ]]
fi

docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}'
services/ai-engine/.venv/bin/python scripts/validate_live_contracts.py
echo "OBSERVABILITY_RUNTIME_ACCEPTANCE=PASS"
