#!/bin/sh
# Idempotently enables Grafana Public Dashboards ONLY for the three curated public-safe views,
# using Grafana-compliant 32-char lowercase hex access tokens and RFC 4122 UUIDs.
# Internal runtime dashboards (Spring Boot, Python, PostgreSQL, WebSocket/Simulation) stay private.

set -eu

BASE="${GRAFANA_INTERNAL_URL:-http://127.0.0.1:3001}"
USER="${GRAFANA_ADMIN_USER:-admin}"
PASS="${GRAFANA_ADMIN_PASSWORD:?GRAFANA_ADMIN_PASSWORD is required}"

enable_public_dashboard() {
  dash_uid="$1"
  pub_uid="$2"
  token="$3"

  # Wait until provisioned dashboard appears in Grafana's metadata store
  attempt=0
  while [ "$attempt" -lt 30 ]; do
    code=$(curl -sS -o /dev/null -w "%{http_code}" -u "${USER}:${PASS}" \
      "${BASE}/api/dashboards/uid/${dash_uid}" || true)
    if [ "$code" = "200" ]; then
      break
    fi
    attempt=$((attempt + 1))
    sleep 1
  done

  if [ "$attempt" -ge 30 ]; then
    echo "ERROR: Timed out waiting for dashboard ${dash_uid} to provision." >&2
    return 1
  fi

  existing=$(curl -sS -u "${USER}:${PASS}" \
    "${BASE}/api/dashboards/uid/${dash_uid}/public-dashboards" || true)

  if printf '%s' "$existing" | grep -q "\"accessToken\":\"${token}\"" \
    && printf '%s' "$existing" | grep -q '"isEnabled":true'; then
    echo "Public dashboard already active: ${dash_uid} -> /public-dashboards/${token}"
  else
    # Clean any stale public-dashboard mapping before creating the deterministic mapping
    old_uid=$(printf '%s' "$existing" | sed -n 's/.*"uid":"\([^"]*\)".*/\1/p')
    if [ -n "$old_uid" ]; then
      curl -sS -o /dev/null -X DELETE -u "${USER}:${PASS}" \
        "${BASE}/api/dashboards/uid/${dash_uid}/public-dashboards/${old_uid}" || true
    fi

    payload="{\"uid\":\"${pub_uid}\",\"accessToken\":\"${token}\",\"isEnabled\":true,\"timeSelectionEnabled\":true,\"annotationsEnabled\":false,\"share\":\"public\"}"
    resp_code=$(curl -sS -o /tmp/pub_resp.json -w "%{http_code}" -X POST \
      -u "${USER}:${PASS}" \
      -H "Content-Type: application/json" \
      -d "$payload" \
      "${BASE}/api/dashboards/uid/${dash_uid}/public-dashboards" || true)

    if [ "$resp_code" != "200" ] && [ "$resp_code" != "201" ]; then
      echo "ERROR: Failed to enable public dashboard ${dash_uid} (HTTP ${resp_code}): $(cat /tmp/pub_resp.json)" >&2
      return 1
    fi
    echo "Enabled public dashboard: ${dash_uid} -> /public-dashboards/${token}"
  fi

  # Verify the public endpoint resolves anonymously with HTTP 200 (never exposing admin routes)
  pub_code=$(curl -sS -o /dev/null -w "%{http_code}" "${BASE}/api/public/dashboards/${token}" || true)
  if [ "$pub_code" != "200" ]; then
    echo "ERROR: Public verification failed for /api/public/dashboards/${token} (HTTP ${pub_code})" >&2
    return 1
  fi
}

enable_public_dashboard "energyiq-campus-energy" "e1900001-0000-4000-8000-000000000001" "e1900001000040008000000000000001"
enable_public_dashboard "energyiq-ev-operations" "e1900002-0000-4000-8000-000000000002" "e1900002000040008000000000000002"
enable_public_dashboard "energyiq-system-health" "e1900003-0000-4000-8000-000000000003" "e1900003000040008000000000000003"
enable_public_dashboard "energyiq-ai-observability" "e1900004-0000-4000-8000-000000000004" "e1900004000040008000000000000004"
echo "All four curated public Grafana dashboards verified active."
