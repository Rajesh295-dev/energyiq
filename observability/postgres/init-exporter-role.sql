-- Least-privilege non-superuser monitoring role for Prometheus PostgreSQL Exporter.
-- Idempotent across BOTH fresh databases and pre-existing persistent volumes (zero V1-V5 edits).
-- Uses INHERIT so the role inherits pg_monitor's read-only views without SET ROLE, while keeping
-- NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION and zero public table DML privileges.

SELECT format(
  'CREATE ROLE %I WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT NOREPLICATION',
  :'exporter_user',
  :'exporter_password'
)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'exporter_user')
\gexec

SELECT format(
  'ALTER ROLE %I WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT NOREPLICATION',
  :'exporter_user',
  :'exporter_password'
)
\gexec

SELECT format('GRANT pg_monitor TO %I', :'exporter_user') \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), :'exporter_user') \gexec
SELECT format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', :'exporter_user') \gexec
