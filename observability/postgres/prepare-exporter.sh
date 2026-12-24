#!/bin/sh
# Idempotently ensures the least-privilege PostgreSQL exporter role exists with the configured
# credential AND generates a 0600 PGPASSFILE owned by UID 65534 (nobody) for postgres-exporter.
# Passes credentials via psql stdin variables (never CLI args) and keeps passwords out of DSN logs.

set -eu

DB_HOST="${POSTGRES_HOST:-postgres}"
DB_PORT="${POSTGRES_PORT:-5432}"
DB_NAME="${POSTGRES_DB:-energyiq}"
ADMIN_USER="${POSTGRES_USER:-energyiq}"
EXPORTER_USER="${POSTGRES_EXPORTER_USER:-energyiq_exporter}"
EXPORTER_PASS="${POSTGRES_EXPORTER_PASSWORD:?POSTGRES_EXPORTER_PASSWORD must be set}"

# Feed variables + SQL via stdin so the password never appears in psql's process argv
{
  printf "\\set exporter_user '%s'\n" "$(printf '%s' "$EXPORTER_USER" | sed "s/'/''/g")"
  printf "\\set exporter_password '%s'\n" "$(printf '%s' "$EXPORTER_PASS" | sed "s/'/''/g")"
  cat /init-exporter-role.sql
} | PGPASSWORD="${POSTGRES_PASSWORD:?POSTGRES_PASSWORD must be set}" psql \
  -h "$DB_HOST" \
  -p "$DB_PORT" \
  -U "$ADMIN_USER" \
  -d "$DB_NAME" \
  -v ON_ERROR_STOP=1 >/dev/null

# Escape backslashes and colons per PostgreSQL .pgpass format specification
escaped_pass=$(printf '%s' "$EXPORTER_PASS" | sed -e 's/\\/\\\\/g' -e 's/:/\\:/g')

mkdir -p /var/run/pgpass
chown 65534:65534 /var/run/pgpass
chmod 0700 /var/run/pgpass
umask 077
printf '%s:%s:%s:%s:%s\n' "$DB_HOST" "$DB_PORT" "$DB_NAME" "$EXPORTER_USER" "$escaped_pass" > /var/run/pgpass/pgpass
chown 65534:65534 /var/run/pgpass/pgpass
chmod 0600 /var/run/pgpass/pgpass

echo "PostgreSQL exporter role verified and PGPASSFILE prepared (mode 0600, uid 65534)."
