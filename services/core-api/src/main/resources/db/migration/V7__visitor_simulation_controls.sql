-- SYS-03 Option A: Durable authoritative simulation control state in PostgreSQL.
-- Persists ONLY control fields and a dedicated monotonic control_revision (never 1 Hz EV telemetry).
-- Compatible with PostgreSQL 16 and H2 PG-mode.

CREATE TABLE visitor_simulation_controls (
    session_id            VARCHAR(128) PRIMARY KEY,
    session_token_hash    VARCHAR(64),
    control_revision      BIGINT NOT NULL DEFAULT 0,
    timezone              VARCHAR(64) NOT NULL,
    latitude_deg          DOUBLE PRECISION NOT NULL,
    longitude_deg         DOUBLE PRECISION NOT NULL,
    location_label        VARCHAR(160) NOT NULL,
    simulation_mode       VARCHAR(16) NOT NULL,
    season                VARCHAR(16) NOT NULL,
    day_of_year           INTEGER NOT NULL,
    local_date            DATE NOT NULL,
    weather_condition     VARCHAR(24) NOT NULL,
    time_of_day_minutes   INTEGER NOT NULL,
    campus_lighting_mode  VARCHAR(16) NOT NULL,
    campus_lighting_dim_pct NUMERIC(5,2) NOT NULL,
    zone_overrides_json   TEXT NOT NULL,
    expires_at            TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at            TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT chk_vsc_season CHECK (season IN ('SPRING', 'SUMMER', 'FALL', 'WINTER')),
    CONSTRAINT chk_vsc_weather CHECK (weather_condition IN ('CLEAR', 'PARTLY_CLOUDY', 'OVERCAST', 'FOG', 'RAIN', 'SNOW')),
    CONSTRAINT chk_vsc_mode CHECK (simulation_mode IN ('LIVE', 'EXPLORE')),
    CONSTRAINT chk_vsc_lighting_mode CHECK (campus_lighting_mode IN ('AUTO', 'ON', 'OFF', 'DIM')),
    CONSTRAINT chk_vsc_day_of_year CHECK (day_of_year BETWEEN 1 AND 366),
    CONSTRAINT chk_vsc_time_minutes CHECK (time_of_day_minutes BETWEEN 0 AND 1439),
    CONSTRAINT chk_vsc_dim_pct CHECK (campus_lighting_dim_pct BETWEEN 0 AND 100),
    CONSTRAINT chk_vsc_revision_nonneg CHECK (control_revision >= 0)
);

CREATE INDEX idx_visitor_sim_controls_expires_at
    ON visitor_simulation_controls (expires_at);

-- Track meaningful control-state revision independently of the 1 Hz EV telemetry sequence.
ALTER TABLE advisor_action_proposals
    ADD COLUMN expected_control_revision BIGINT;
