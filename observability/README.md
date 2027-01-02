# EnergyIQ Observability Stack

Prometheus OSS (`127.0.0.1:9090`), Grafana OSS Light Theme (`127.0.0.1:3001`), and least-privilege PostgreSQL Exporter overlay for EnergyIQ (`ADR-0007`).

> **Host Safety, Credential Hygiene & Privacy**:
> - Port `3000` remains untouched (`open-webui`). All admin endpoints bind to `127.0.0.1`.
> - `GF_AUTH_ANONYMOUS_ENABLED=false` remains active; Explore and unrestricted datasource queries require Grafana admin authentication.
> - `postgres-exporter` authenticates via a passwordless DSN (`DATA_SOURCE_NAME=postgresql://<user>@postgres:5432/<db>?sslmode=disable`) paired with a `0600` `PGPASSFILE` owned by UID `65534` (`nobody`), provisioned idempotently by `postgres-exporter-init` (`observability/postgres/prepare-exporter.sh` using `INHERIT` + `pg_monitor` and stdin credential passing). Failed auth never logs a password in the `dsn` field.
> - Only the 4 curated public-safe dashboards use Grafana-compliant 32-char lowercase hex `accessToken`s (`/public-dashboards/e190000{1..4}00004000800000000000000{1..4}`).

## Provisioned Dashboards (8 Total)

### Public-Safe Folder (`EnergyIQ Public` — Embedded in `/monitor`)
1. `public/campus-energy.json` (`uid: energyiq-campus-energy` → `/public-dashboards/e1900001000040008000000000000001`)
2. `public/ev-operations.json` (`uid: energyiq-ev-operations` → `/public-dashboards/e1900002000040008000000000000002`)
3. `public/system-health.json` (`uid: energyiq-system-health` → `/public-dashboards/e1900003000040008000000000000003`) — all queries aggregate away internal `instance`/host/port labels.
4. `public/ai-observability.json` (`uid: energyiq-ai-observability` → `/public-dashboards/e1900004000040008000000000000004`) — bounded LLMOps, provider-reported token usage, resource utilization, operations summary, and simulated optimization impact (zero prompts/responses/credentials).

### Private Engineering Folder (`EnergyIQ Engineering` — Admin Login Required)
5. `internal/spring-boot-jvm.json` (`uid: energyiq-spring-boot-jvm`)
6. `internal/python-ai-engine.json` (`uid: energyiq-python-ai-engine`)
7. `internal/postgresql-performance.json` (`uid: energyiq-postgresql`)
8. `internal/websocket-simulation.json` (`uid: energyiq-ws-simulation`)

## Consolidated Host Acceptance Execution

Run the audited host acceptance script (supports `USE_DB_HOST_OVERLAY=1` to include `docker-compose.db-host.yml`, rotates `POSTGRES_EXPORTER_PASSWORD` atomically in `0600` `.env`, verifies synthetic auth failure with zero log leaks and guaranteed `trap` recovery, validates fresh `pg_up = 1`, `pg_monitor` role inheritance, live Grafana panel queries, private auth enforcement, idempotency, persistent volumes, and unchanged `open-webui`):

```sh
# Full closeout run (credential rotation + exporter failure test + Prometheus + Grafana + contracts)
./scripts/observability-runtime-acceptance.sh

# Targeted Grafana runtime acceptance (skips repeating credential rotation)
./scripts/observability-runtime-acceptance.sh --grafana-only
```

## Separate Security & Compatibility Evaluation: cAdvisor
`google/cadvisor` requires host root filesystem mounts, `/sys/fs/cgroup`, and `/var/run/docker.sock` (often needing privileged capabilities under Docker Desktop for macOS LinuxKit). Mounting the Docker daemon socket or relaxing container privileges violates EnergyIQ's minimal-privilege boundaries (`AGENTS.md`). Therefore, cAdvisor is explicitly **deferred** from `docker-compose.observability.yml`.
