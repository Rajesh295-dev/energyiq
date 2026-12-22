-- EnergyIQ Phase 2A Lighting Zone Foundation & Separated Runtime State (PostgreSQL 16 + H2 PG-mode portable)
-- Preserves V1 and V2 migrations untouched. All records carry explicit SIMULATED provenance and SI units.
-- Building lighting capacities are carved out of existing V2 energy_asset.rated_load_kw (0.0 kW double-counting).

CREATE TABLE lighting_zone (
    id                    VARCHAR(64)   PRIMARY KEY,
    campus_id             VARCHAR(64)   NOT NULL REFERENCES campus(id),
    asset_id              VARCHAR(64)   REFERENCES energy_asset(id),
    feeder_link_id        VARCHAR(64)   NOT NULL REFERENCES distribution_link(id),
    name                  VARCHAR(120)  NOT NULL,
    zone_type             VARCHAR(24)   NOT NULL,
    fixture_count         INTEGER       NOT NULL,
    fixture_rated_w       NUMERIC(8,2)  NOT NULL,
    rated_power_kw        NUMERIC(10,3) NOT NULL,
    default_mode          VARCHAR(8)    NOT NULL,
    default_dim_pct       NUMERIC(5,2)  NOT NULL,
    egress_min_pct        NUMERIC(5,2)  NOT NULL,
    schedule_profile      VARCHAR(32)   NOT NULL,
    occupancy_coupled     BOOLEAN       NOT NULL,
    daylight_responsive   BOOLEAN       NOT NULL,
    dusk_elevation_deg    NUMERIC(4,1)  NOT NULL DEFAULT 6.0,
    weather_lux_threshold NUMERIC(6,2)  NOT NULL DEFAULT 0.35,
    provenance            VARCHAR(32)   NOT NULL,
    CONSTRAINT chk_lzn_id_slug CHECK (LENGTH(id) > 0 AND id = LOWER(id)),
    CONSTRAINT chk_lzn_zone_type CHECK (
        zone_type IN ('INTERIOR', 'EXTERIOR', 'STREETLIGHT', 'PATHWAY', 'PARKING_LOT', 'COURTYARD')
    ),
    CONSTRAINT chk_lzn_asset_coupling CHECK (
        (zone_type IN ('INTERIOR', 'EXTERIOR') AND asset_id IS NOT NULL)
        OR (zone_type IN ('STREETLIGHT', 'PATHWAY', 'PARKING_LOT', 'COURTYARD') AND asset_id IS NULL)
    ),
    CONSTRAINT chk_lzn_fixture_count CHECK (fixture_count > 0),
    CONSTRAINT chk_lzn_fixture_w CHECK (fixture_rated_w > 0),
    CONSTRAINT chk_lzn_rated_kw CHECK (
        rated_power_kw > 0 AND ABS(rated_power_kw - (fixture_count * fixture_rated_w / 1000.0)) <= 0.001
    ),
    CONSTRAINT chk_lzn_default_mode CHECK (default_mode IN ('AUTO', 'ON', 'OFF', 'DIM')),
    CONSTRAINT chk_lzn_default_dim CHECK (default_dim_pct >= 0 AND default_dim_pct <= 100),
    CONSTRAINT chk_lzn_egress_min CHECK (egress_min_pct >= 0 AND egress_min_pct <= 100),
    CONSTRAINT chk_lzn_provenance CHECK (
        provenance IN ('SIMULATED', 'HISTORICAL', 'PREDICTED', 'EXTERNAL', 'OPTIMIZED_RECOMMENDATION')
    )
);

CREATE INDEX idx_lighting_zone_campus_type ON lighting_zone(campus_id, zone_type);
CREATE INDEX idx_lighting_zone_asset ON lighting_zone(asset_id);
CREATE INDEX idx_lighting_zone_feeder ON lighting_zone(feeder_link_id);

-- Mutable run state separated strictly from immutable lighting_zone definitions
CREATE TABLE simulation_run (
    id                    VARCHAR(64)  PRIMARY KEY,
    campus_id             VARCHAR(64)  NOT NULL REFERENCES campus(id),
    scenario_id           VARCHAR(64)  NOT NULL REFERENCES scenario_definition(id),
    random_seed           BIGINT       NOT NULL,
    season                VARCHAR(16)  NOT NULL,
    day_of_year           INTEGER      NOT NULL,
    weather_condition     VARCHAR(24)  NOT NULL,
    time_of_day_minutes   INTEGER      NOT NULL,
    campus_lighting_mode  VARCHAR(8)   NOT NULL,
    sequence              BIGINT       NOT NULL DEFAULT 0,
    status                VARCHAR(16)  NOT NULL,
    updated_at            TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    provenance            VARCHAR(32)  NOT NULL,
    CONSTRAINT chk_simrun_id_slug CHECK (LENGTH(id) > 0 AND id = LOWER(id)),
    CONSTRAINT chk_simrun_season CHECK (season IN ('SPRING', 'SUMMER', 'FALL', 'WINTER')),
    CONSTRAINT chk_simrun_day CHECK (day_of_year BETWEEN 1 AND 366),
    CONSTRAINT chk_simrun_weather CHECK (weather_condition IN ('CLEAR', 'PARTLY_CLOUDY', 'OVERCAST', 'RAIN', 'SNOW')),
    CONSTRAINT chk_simrun_time CHECK (time_of_day_minutes BETWEEN 0 AND 1439),
    CONSTRAINT chk_simrun_mode CHECK (campus_lighting_mode IN ('AUTO', 'ON', 'OFF')),
    CONSTRAINT chk_simrun_seq CHECK (sequence >= 0),
    CONSTRAINT chk_simrun_status CHECK (status IN ('RUNNING', 'PAUSED', 'COMPLETED', 'RESET')),
    CONSTRAINT chk_simrun_provenance CHECK (
        provenance IN ('SIMULATED', 'HISTORICAL', 'PREDICTED', 'EXTERNAL', 'OPTIMIZED_RECOMMENDATION')
    )
);

CREATE TABLE lighting_zone_state (
    run_id                VARCHAR(64)   NOT NULL REFERENCES simulation_run(id) ON DELETE CASCADE,
    zone_id               VARCHAR(64)   NOT NULL REFERENCES lighting_zone(id),
    override_mode         VARCHAR(8)    NOT NULL,
    is_manual_override    BOOLEAN       NOT NULL,
    effective_mode        VARCHAR(8)    NOT NULL,
    active_dim_pct        NUMERIC(5,2)  NOT NULL,
    active_power_kw       NUMERIC(10,3) NOT NULL,
    trigger_reason        VARCHAR(32)   NOT NULL,
    sequence              BIGINT        NOT NULL,
    simulation_time_label VARCHAR(5)    NOT NULL,
    updated_at            TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    provenance            VARCHAR(32)   NOT NULL,
    PRIMARY KEY (run_id, zone_id),
    CONSTRAINT chk_lzs_override_mode CHECK (override_mode IN ('AUTO', 'ON', 'OFF')),
    CONSTRAINT chk_lzs_effective_mode CHECK (effective_mode IN ('AUTO', 'ON', 'OFF', 'DIM')),
    CONSTRAINT chk_lzs_dim_pct CHECK (active_dim_pct >= 0 AND active_dim_pct <= 100),
    CONSTRAINT chk_lzs_active_kw CHECK (active_power_kw >= 0),
    CONSTRAINT chk_lzs_trigger CHECK (
        trigger_reason IN (
            'DAYLIGHT_SUFFICIENT',
            'DUSK_SCHEDULE',
            'OCCUPANCY_DAYLIGHT',
            'OCCUPANCY_EGRESS',
            'MANUAL_ON',
            'MANUAL_OFF'
        )
    ),
    CONSTRAINT chk_lzs_seq CHECK (sequence >= 0),
    CONSTRAINT chk_lzs_provenance CHECK (
        provenance IN ('SIMULATED', 'HISTORICAL', 'PREDICTED', 'EXTERNAL', 'OPTIMIZED_RECOMMENDATION')
    )
);

-- Seed all 18 canonical static lighting_zone rows (14 building carved + 4 outdoor = 55.440 kW)
INSERT INTO lighting_zone (
    id, campus_id, asset_id, feeder_link_id, name, zone_type,
    fixture_count, fixture_rated_w, rated_power_kw,
    default_mode, default_dim_pct, egress_min_pct,
    schedule_profile, occupancy_coupled, daylight_responsive,
    dusk_elevation_deg, weather_lux_threshold, provenance
) VALUES
    -- Raman Engineering Hall (Phase 2A vertical slice: 136 + 17 = 153 kW; 697 kW base -> 850 kW total)
    ('lzn-eng-interior', 'gautam-university', 'bld-engineering', 'lnk-admin-eng',
     'Raman Engineering Hall Interior Lighting', 'INTERIOR',
     680, 200.00, 136.000, 'AUTO', 100.00, 10.00, 'ACADEMIC_ENG', TRUE, TRUE, 6.0, 0.35, 'SIMULATED'),
    ('lzn-eng-exterior', 'gautam-university', 'bld-engineering', 'lnk-admin-eng',
     'Raman Engineering Hall Exterior Lighting', 'EXTERIOR',
     85, 200.00, 17.000, 'AUTO', 100.00, 0.00, 'DUSK_TO_DAWN', FALSE, TRUE, 6.0, 0.35, 'SIMULATED'),

    -- Remaining 6 buildings (seeded statically for Phase 2B/3 without rewriting V3)
    ('lzn-sci-interior', 'gautam-university', 'bld-science', 'lnk-eng-science',
     'Curie Science Complex Interior Lighting', 'INTERIOR',
     544, 200.00, 108.800, 'AUTO', 100.00, 10.00, 'ACADEMIC_SCI', TRUE, TRUE, 6.0, 0.35, 'SIMULATED'),
    ('lzn-sci-exterior', 'gautam-university', 'bld-science', 'lnk-eng-science',
     'Curie Science Complex Exterior Lighting', 'EXTERIOR',
     68, 200.00, 13.600, 'AUTO', 100.00, 0.00, 'DUSK_TO_DAWN', FALSE, TRUE, 6.0, 0.35, 'SIMULATED'),

    ('lzn-res-lab-interior', 'gautam-university', 'bld-research-lab', 'lnk-sci-research',
     'Advanced Materials Lab Interior Lighting', 'INTERIOR',
     644, 200.00, 128.800, 'AUTO', 100.00, 25.00, 'RESEARCH_LAB', TRUE, TRUE, 6.0, 0.35, 'SIMULATED'),
    ('lzn-res-lab-exterior', 'gautam-university', 'bld-research-lab', 'lnk-sci-research',
     'Advanced Materials Lab Exterior Lighting', 'EXTERIOR',
     92, 200.00, 18.400, 'AUTO', 100.00, 0.00, 'DUSK_TO_DAWN', FALSE, TRUE, 6.0, 0.35, 'SIMULATED'),

    ('lzn-lib-interior', 'gautam-university', 'bld-library', 'lnk-admin-library',
     'Central Knowledge Library Interior Lighting', 'INTERIOR',
     420, 200.00, 84.000, 'AUTO', 100.00, 10.00, 'LIBRARY_EXTENDED', TRUE, TRUE, 6.0, 0.35, 'SIMULATED'),
    ('lzn-lib-exterior', 'gautam-university', 'bld-library', 'lnk-admin-library',
     'Central Knowledge Library Exterior Lighting', 'EXTERIOR',
     63, 200.00, 12.600, 'AUTO', 100.00, 0.00, 'DUSK_TO_DAWN', FALSE, TRUE, 6.0, 0.35, 'SIMULATED'),

    ('lzn-adm-interior', 'gautam-university', 'bld-admin', 'lnk-grid-admin',
     'Founders Administration Hall Interior Lighting', 'INTERIOR',
     238, 200.00, 47.600, 'AUTO', 100.00, 10.00, 'ADMIN_OFFICE', TRUE, TRUE, 6.0, 0.35, 'SIMULATED'),
    ('lzn-adm-exterior', 'gautam-university', 'bld-admin', 'lnk-grid-admin',
     'Founders Administration Hall Exterior Lighting', 'EXTERIOR',
     42, 200.00, 8.400, 'AUTO', 100.00, 0.00, 'DUSK_TO_DAWN', FALSE, TRUE, 6.0, 0.35, 'SIMULATED'),

    ('lzn-nres-interior', 'gautam-university', 'bld-north-residence', 'lnk-lib-north-res',
     'North Quad Residence Interior Lighting', 'INTERIOR',
     390, 200.00, 78.000, 'AUTO', 100.00, 15.00, 'RESIDENCE', TRUE, TRUE, 6.0, 0.35, 'SIMULATED'),
    ('lzn-nres-exterior', 'gautam-university', 'bld-north-residence', 'lnk-lib-north-res',
     'North Quad Residence Exterior Lighting', 'EXTERIOR',
     52, 200.00, 10.400, 'AUTO', 100.00, 0.00, 'DUSK_TO_DAWN', FALSE, TRUE, 6.0, 0.35, 'SIMULATED'),

    ('lzn-sres-interior', 'gautam-university', 'bld-south-residence', 'lnk-lib-south-res',
     'South Meadow Residence Interior Lighting', 'INTERIOR',
     345, 200.00, 69.000, 'AUTO', 100.00, 15.00, 'RESIDENCE', TRUE, TRUE, 6.0, 0.35, 'SIMULATED'),
    ('lzn-sres-exterior', 'gautam-university', 'bld-south-residence', 'lnk-lib-south-res',
     'South Meadow Residence Exterior Lighting', 'EXTERIOR',
     46, 200.00, 9.200, 'AUTO', 100.00, 0.00, 'DUSK_TO_DAWN', FALSE, TRUE, 6.0, 0.35, 'SIMULATED'),

    -- 4 Separately Metered Outdoor Campus Lighting Zones (55.440 kW independent total)
    ('lzn-campus-streets', 'gautam-university', NULL, 'lnk-grid-admin',
     'Campus Avenue Streetlights', 'STREETLIGHT',
     120, 200.00, 24.000, 'AUTO', 100.00, 0.00, 'DUSK_TO_DAWN', FALSE, TRUE, 6.0, 0.35, 'SIMULATED'),
    ('lzn-campus-pathways', 'gautam-university', NULL, 'lnk-admin-library',
     'Pedestrian Pathway Bollard Lighting', 'PATHWAY',
     160, 60.00, 9.600, 'AUTO', 100.00, 0.00, 'PATHWAY_DIM', FALSE, TRUE, 6.0, 0.35, 'SIMULATED'),
    ('lzn-campus-parking', 'gautam-university', NULL, 'lnk-grid-ev-west',
     'Parking Lot Floodlights', 'PARKING_LOT',
     60, 300.00, 18.000, 'AUTO', 100.00, 0.00, 'PARKING_DIM', FALSE, TRUE, 6.0, 0.35, 'SIMULATED'),
    ('lzn-campus-courtyard', 'gautam-university', NULL, 'lnk-admin-eng',
     'Central Courtyard Accent Lighting', 'COURTYARD',
     48, 80.00, 3.840, 'AUTO', 100.00, 0.00, 'COURTYARD_DIM', FALSE, TRUE, 6.0, 0.35, 'SIMULATED')
ON CONFLICT DO NOTHING;

-- Canonical Phase 2A vertical-slice runtime state singleton (10:00 Spring Clear, AUTO)
INSERT INTO simulation_run (
    id, campus_id, scenario_id, random_seed, season, day_of_year,
    weather_condition, time_of_day_minutes, campus_lighting_mode,
    sequence, status, provenance
) VALUES (
    'phase2a-vertical-slice',
    'gautam-university',
    'normal-weekday',
    1001,
    'SPRING',
    110,
    'CLEAR',
    600,
    'AUTO',
    0,
    'PAUSED',
    'SIMULATED'
) ON CONFLICT DO NOTHING;
