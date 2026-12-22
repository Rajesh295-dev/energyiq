-- EnergyIQ Phase 1 Schema Foundation (PostgreSQL 16; owned exclusively by core-api)
-- All fictional campus baselines use explicit SI units and SIMULATED provenance.

CREATE TABLE campus (
    id              VARCHAR(64)  PRIMARY KEY,
    name            VARCHAR(120) NOT NULL,
    is_fictional    BOOLEAN      NOT NULL DEFAULT TRUE,
    provenance      VARCHAR(32)  NOT NULL,
    timezone        VARCHAR(64)  NOT NULL,
    currency_code   CHAR(3)      NOT NULL,
    canvas_width    INTEGER      NOT NULL,
    canvas_height   INTEGER      NOT NULL,
    schema_version  VARCHAR(16)  NOT NULL,
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_campus_id_slug CHECK (LENGTH(id) > 0 AND id = LOWER(id)),
    CONSTRAINT chk_campus_provenance CHECK (
        provenance IN ('SIMULATED', 'HISTORICAL', 'PREDICTED', 'EXTERNAL', 'OPTIMIZED_RECOMMENDATION')
    ),
    CONSTRAINT chk_campus_canvas CHECK (canvas_width > 0 AND canvas_height > 0)
);

CREATE TABLE energy_asset (
    id                    VARCHAR(64)   PRIMARY KEY,
    campus_id             VARCHAR(64)   NOT NULL REFERENCES campus(id),
    name                  VARCHAR(120)  NOT NULL,
    category              VARCHAR(32)   NOT NULL,
    description           VARCHAR(400)  NOT NULL,
    schematic_x           NUMERIC(6,2)  NOT NULL,
    schematic_y           NUMERIC(6,2)  NOT NULL,
    rated_load_kw         NUMERIC(10,2),
    rated_generation_kw   NUMERIC(10,2),
    energy_capacity_kwh   NUMERIC(10,2),
    max_charge_kw         NUMERIC(10,2),
    max_discharge_kw      NUMERIC(10,2),
    soc_min_pct           NUMERIC(5,2),
    soc_max_pct           NUMERIC(5,2),
    initial_soc_pct       NUMERIC(5,2),
    round_trip_efficiency NUMERIC(4,3),
    charger_count         INTEGER,
    flexible_load_ratio   NUMERIC(4,3),
    max_import_kw         NUMERIC(10,2),
    max_export_kw         NUMERIC(10,2),
    provenance            VARCHAR(32)   NOT NULL,
    unit_system           VARCHAR(16)   NOT NULL DEFAULT 'SI',
    CONSTRAINT chk_asset_id_slug CHECK (LENGTH(id) > 0 AND id = LOWER(id)),
    CONSTRAINT chk_asset_category CHECK (
        category IN (
            'ACADEMIC', 'RESIDENCE', 'LIBRARY', 'RESEARCH', 'ADMINISTRATIVE',
            'SOLAR_PV', 'BATTERY_STORAGE', 'EV_CHARGING', 'UTILITY_GRID'
        )
    ),
    CONSTRAINT chk_asset_provenance CHECK (
        provenance IN ('SIMULATED', 'HISTORICAL', 'PREDICTED', 'EXTERNAL', 'OPTIMIZED_RECOMMENDATION')
    ),
    CONSTRAINT chk_asset_coords CHECK (
        schematic_x >= 0 AND schematic_x <= 1000 AND schematic_y >= 0 AND schematic_y <= 650
    ),
    CONSTRAINT chk_asset_load CHECK (rated_load_kw IS NULL OR rated_load_kw >= 0),
    CONSTRAINT chk_asset_gen CHECK (rated_generation_kw IS NULL OR rated_generation_kw >= 0),
    CONSTRAINT chk_asset_bess_cap CHECK (energy_capacity_kwh IS NULL OR energy_capacity_kwh > 0),
    CONSTRAINT chk_asset_bess_charge CHECK (max_charge_kw IS NULL OR max_charge_kw > 0),
    CONSTRAINT chk_asset_bess_discharge CHECK (max_discharge_kw IS NULL OR max_discharge_kw > 0),
    CONSTRAINT chk_asset_soc_min CHECK (soc_min_pct IS NULL OR (soc_min_pct >= 0 AND soc_min_pct < 100)),
    CONSTRAINT chk_asset_soc_max CHECK (soc_max_pct IS NULL OR (soc_max_pct > 0 AND soc_max_pct <= 100)),
    CONSTRAINT chk_asset_soc_range CHECK (
        soc_min_pct IS NULL OR soc_max_pct IS NULL OR soc_max_pct > soc_min_pct
    ),
    CONSTRAINT chk_asset_initial_soc CHECK (
        initial_soc_pct IS NULL
        OR (
            initial_soc_pct >= 0 AND initial_soc_pct <= 100
            AND (soc_min_pct IS NULL OR initial_soc_pct >= soc_min_pct)
            AND (soc_max_pct IS NULL OR initial_soc_pct <= soc_max_pct)
        )
    ),
    CONSTRAINT chk_asset_efficiency CHECK (
        round_trip_efficiency IS NULL OR (round_trip_efficiency > 0 AND round_trip_efficiency <= 1)
    ),
    CONSTRAINT chk_asset_chargers CHECK (charger_count IS NULL OR charger_count > 0),
    CONSTRAINT chk_asset_flex CHECK (
        flexible_load_ratio IS NULL OR (flexible_load_ratio >= 0 AND flexible_load_ratio <= 1)
    ),
    CONSTRAINT chk_asset_import CHECK (max_import_kw IS NULL OR max_import_kw > 0),
    CONSTRAINT chk_asset_export CHECK (max_export_kw IS NULL OR max_export_kw >= 0)
);

CREATE INDEX idx_energy_asset_campus_category ON energy_asset(campus_id, category);

CREATE TABLE distribution_link (
    id                VARCHAR(64)  PRIMARY KEY,
    campus_id         VARCHAR(64)  NOT NULL REFERENCES campus(id),
    source_asset_id   VARCHAR(64)  NOT NULL REFERENCES energy_asset(id),
    target_asset_id   VARCHAR(64)  NOT NULL REFERENCES energy_asset(id),
    tier              VARCHAR(32)  NOT NULL,
    capacity_kw       NUMERIC(10,2) NOT NULL,
    line_loss_factor  NUMERIC(5,4)  NOT NULL,
    provenance        VARCHAR(32)  NOT NULL,
    CONSTRAINT chk_link_id_slug CHECK (LENGTH(id) > 0 AND id = LOWER(id)),
    CONSTRAINT chk_link_not_self CHECK (source_asset_id <> target_asset_id),
    CONSTRAINT chk_link_tier CHECK (tier IN ('MV_FEEDER', 'LV_DISTRIBUTION', 'PV_INTERCONNECT')),
    CONSTRAINT chk_link_capacity CHECK (capacity_kw > 0),
    CONSTRAINT chk_link_loss CHECK (line_loss_factor >= 0 AND line_loss_factor < 0.2),
    CONSTRAINT chk_link_provenance CHECK (
        provenance IN ('SIMULATED', 'HISTORICAL', 'PREDICTED', 'EXTERNAL', 'OPTIMIZED_RECOMMENDATION')
    ),
    CONSTRAINT uq_link_source_target UNIQUE (source_asset_id, target_asset_id)
);

CREATE INDEX idx_distribution_link_campus ON distribution_link(campus_id);

CREATE TABLE scenario_definition (
    id                    VARCHAR(64)  PRIMARY KEY,
    campus_id             VARCHAR(64)  NOT NULL REFERENCES campus(id),
    name                  VARCHAR(120) NOT NULL,
    description           VARCHAR(400) NOT NULL,
    random_seed           BIGINT       NOT NULL,
    timestep_minutes      INTEGER      NOT NULL,
    horizon_hours         INTEGER      NOT NULL,
    load_multiplier       NUMERIC(5,3) NOT NULL,
    solar_multiplier      NUMERIC(5,3) NOT NULL,
    ev_multiplier         NUMERIC(5,3) NOT NULL,
    tariff_multiplier     NUMERIC(5,3) NOT NULL,
    optimization_enabled  BOOLEAN      NOT NULL DEFAULT FALSE,
    provenance            VARCHAR(32)  NOT NULL,
    CONSTRAINT chk_scenario_id_slug CHECK (LENGTH(id) > 0 AND id = LOWER(id)),
    CONSTRAINT chk_scenario_step CHECK (timestep_minutes IN (5, 15, 30, 60)),
    CONSTRAINT chk_scenario_horizon CHECK (horizon_hours BETWEEN 1 AND 168),
    CONSTRAINT chk_scenario_load CHECK (load_multiplier > 0 AND load_multiplier <= 3),
    CONSTRAINT chk_scenario_solar CHECK (solar_multiplier >= 0 AND solar_multiplier <= 2),
    CONSTRAINT chk_scenario_ev CHECK (ev_multiplier >= 0 AND ev_multiplier <= 4),
    CONSTRAINT chk_scenario_tariff CHECK (tariff_multiplier > 0 AND tariff_multiplier <= 5),
    CONSTRAINT chk_scenario_provenance CHECK (
        provenance IN ('SIMULATED', 'HISTORICAL', 'PREDICTED', 'EXTERNAL', 'OPTIMIZED_RECOMMENDATION')
    )
);
