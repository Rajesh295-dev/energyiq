-- EnergyIQ Phase 2B+2C Forward-Only Migration: Complete Campus + Sports & Recreation Center
-- Preserves V1, V2, and V3 migrations untouched. Zero silent grid capacity upgrades.
-- Capacity audit: 4,350.00 (8 buildings) + 570.00 (2 EV hubs) + 55.44 (4 outdoor lighting)
--                 = 4,975.44 kW non-coincident peak <= 5,000.00 kW grid-main-substation limit (24.56 kW reserve).

-- 1. Allow RECREATION category without modifying V1
ALTER TABLE energy_asset DROP CONSTRAINT chk_asset_category;
ALTER TABLE energy_asset ADD CONSTRAINT chk_asset_category CHECK (
    category IN (
        'ACADEMIC', 'RESIDENCE', 'LIBRARY', 'RESEARCH', 'ADMINISTRATIVE', 'RECREATION',
        'SOLAR_PV', 'BATTERY_STORAGE', 'EV_CHARGING', 'UTILITY_GRID'
    )
);

-- 2. Expand simulation_run & lighting_zone_state constraints to persist DIM mode, dim level & weather triggers
ALTER TABLE simulation_run ADD COLUMN campus_lighting_dim_pct NUMERIC(5,2) NOT NULL DEFAULT 100.00;
ALTER TABLE simulation_run DROP CONSTRAINT chk_simrun_mode;
ALTER TABLE simulation_run ADD CONSTRAINT chk_simrun_mode CHECK (campus_lighting_mode IN ('AUTO', 'ON', 'OFF', 'DIM'));

ALTER TABLE lighting_zone_state ADD COLUMN dim_override_pct NUMERIC(5,2);
ALTER TABLE lighting_zone_state ADD CONSTRAINT chk_lzs_dim_override CHECK (
    dim_override_pct IS NULL OR (dim_override_pct >= 0 AND dim_override_pct <= 100)
);
ALTER TABLE lighting_zone_state DROP CONSTRAINT chk_lzs_override_mode;
ALTER TABLE lighting_zone_state ADD CONSTRAINT chk_lzs_override_mode CHECK (override_mode IN ('AUTO', 'ON', 'OFF', 'DIM'));
ALTER TABLE lighting_zone_state DROP CONSTRAINT chk_lzs_trigger;
ALTER TABLE lighting_zone_state ADD CONSTRAINT chk_lzs_trigger CHECK (
    trigger_reason IN (
        'DAYLIGHT_SUFFICIENT',
        'DUSK_SCHEDULE',
        'WEATHER_LOW_LUX',
        'OCCUPANCY_DAYLIGHT',
        'OCCUPANCY_EGRESS',
        'MANUAL_ON',
        'MANUAL_OFF',
        'MANUAL_DIM'
    )
);

-- 3. Preserve bld-science identity while updating display name per Phase 2B+2C masterplan
UPDATE energy_asset
SET name = 'Curie Science & Mathematics Complex'
WHERE id = 'bld-science';

-- 4. Add Sports & Recreation Center (gymnasium) — 220.00 kW fits inside 244.56 kW existing substation headroom
INSERT INTO energy_asset (
    id, campus_id, name, category, description,
    schematic_x, schematic_y, rated_load_kw, provenance, unit_system
) VALUES (
    'bld-sports-center',
    'gautam-university',
    'Sports & Recreation Center',
    'RECREATION',
    'Indoor gymnasium, multi-sport courts, fitness center, and athletic locker wings.',
    810.00, 460.00, 220.00, 'SIMULATED', 'SI'
) ON CONFLICT DO NOTHING;

-- Dedicated MV feeder directly from main substation (keeps existing building feeders untouched)
INSERT INTO distribution_link (
    id, campus_id, source_asset_id, target_asset_id,
    tier, capacity_kw, line_loss_factor, provenance
) VALUES (
    'lnk-grid-sports',
    'gautam-university',
    'grid-main-substation',
    'bld-sports-center',
    'MV_FEEDER',
    400.00,
    0.0070,
    'SIMULATED'
) ON CONFLICT DO NOTHING;

-- Carved lighting zones for Sports & Recreation Center (176.000 base + 36.000 int + 8.000 ext = 220.000 kW)
INSERT INTO lighting_zone (
    id, campus_id, asset_id, feeder_link_id, name, zone_type,
    fixture_count, fixture_rated_w, rated_power_kw,
    default_mode, default_dim_pct, egress_min_pct,
    schedule_profile, occupancy_coupled, daylight_responsive,
    dusk_elevation_deg, weather_lux_threshold, provenance
) VALUES
    ('lzn-sports-interior', 'gautam-university', 'bld-sports-center', 'lnk-grid-sports',
     'Sports & Recreation Center Interior Lighting', 'INTERIOR',
     180, 200.00, 36.000, 'AUTO', 100.00, 10.00, 'SPORTS_CENTER', TRUE, TRUE, 6.0, 0.35, 'SIMULATED'),
    ('lzn-sports-exterior', 'gautam-university', 'bld-sports-center', 'lnk-grid-sports',
     'Sports & Recreation Center Exterior Lighting', 'EXTERIOR',
     40, 200.00, 8.000, 'AUTO', 100.00, 0.00, 'DUSK_TO_DAWN', FALSE, TRUE, 6.0, 0.35, 'SIMULATED')
ON CONFLICT DO NOTHING;

-- Canonical full-campus Phase 2B+2C simulation state singleton (Spring Clear 12:00 AUTO)
INSERT INTO simulation_run (
    id, campus_id, scenario_id, random_seed, season, day_of_year,
    weather_condition, time_of_day_minutes, campus_lighting_mode, campus_lighting_dim_pct,
    sequence, status, provenance
) VALUES (
    'phase2bc-full-campus',
    'gautam-university',
    'normal-weekday',
    1001,
    'SPRING',
    110,
    'CLEAR',
    720,
    'AUTO',
    100.00,
    0,
    'PAUSED',
    'SIMULATED'
) ON CONFLICT DO NOTHING;
