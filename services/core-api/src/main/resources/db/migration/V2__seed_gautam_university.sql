-- Canonical fictional Gautam University seed baseline (idempotent via ON CONFLICT DO NOTHING).
-- Provenance: SIMULATED. Coordinates are virtual 1000x650 schematic positions (NOT real GPS).

INSERT INTO campus (
    id, name, is_fictional, provenance, timezone, currency_code,
    canvas_width, canvas_height, schema_version
) VALUES (
    'gautam-university',
    'Gautam University',
    TRUE,
    'SIMULATED',
    'America/New_York',
    'USD',
    1000,
    650,
    '1.0.0'
) ON CONFLICT DO NOTHING;

-- 13 Energy Assets spanning all 9 required categories
INSERT INTO energy_asset (
    id, campus_id, name, category, description,
    schematic_x, schematic_y,
    rated_load_kw, rated_generation_kw,
    energy_capacity_kwh, max_charge_kw, max_discharge_kw,
    soc_min_pct, soc_max_pct, initial_soc_pct, round_trip_efficiency,
    charger_count, flexible_load_ratio,
    max_import_kw, max_export_kw,
    provenance, unit_system
) VALUES
    ('grid-main-substation', 'gautam-university', 'Main Utility Substation', 'UTILITY_GRID',
     'Primary fictional utility grid interconnection supplying and absorbing campus power.',
     100.00, 325.00, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
     5000.00, 2000.00, 'SIMULATED', 'SI'),

    ('bess-central-01', 'gautam-university', 'Central Campus Battery Bank', 'BATTERY_STORAGE',
     'Four-hour lithium-iron-phosphate battery storage for peak shaving and solar shifting.',
     240.00, 420.00, NULL, NULL, 2000.00, 500.00, 500.00, 10.00, 95.00, 50.00, 0.900,
     NULL, NULL, NULL, NULL, 'SIMULATED', 'SI'),

    ('solar-eng-roof', 'gautam-university', 'Engineering Rooftop Solar Array', 'SOLAR_PV',
     'South-facing rooftop photovoltaic installation above Raman Engineering Hall.',
     420.00, 120.00, NULL, 650.00, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
     NULL, NULL, 'SIMULATED', 'SI'),

    ('solar-west-canopy', 'gautam-university', 'West Lot Solar Canopy', 'SOLAR_PV',
     'Shaded parking canopy solar array feeding the west commuter EV charging hub.',
     240.00, 180.00, NULL, 550.00, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
     NULL, NULL, 'SIMULATED', 'SI'),

    ('bld-engineering', 'gautam-university', 'Raman Engineering Hall', 'ACADEMIC',
     'Lecture halls, robotics labs, and instructional computing classrooms.',
     420.00, 200.00, 850.00, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
     NULL, NULL, 'SIMULATED', 'SI'),

    ('bld-science', 'gautam-university', 'Curie Science Complex', 'ACADEMIC',
     'Chemistry, physics, and biology teaching wings with fume-hood HVAC load.',
     610.00, 200.00, 680.00, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
     NULL, NULL, 'SIMULATED', 'SI'),

    ('bld-research-lab', 'gautam-university', 'Advanced Materials Research Lab', 'RESEARCH',
     'High-density instrumentation facility with continuous base-load ventilation.',
     790.00, 220.00, 920.00, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
     NULL, NULL, 'SIMULATED', 'SI'),

    ('bld-library', 'gautam-university', 'Central Knowledge Library', 'LIBRARY',
     'Extended-hours study commons, archives climate control, and reading rooms.',
     520.00, 340.00, 420.00, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
     NULL, NULL, 'SIMULATED', 'SI'),

    ('bld-admin', 'gautam-university', 'Founders Administration Hall', 'ADMINISTRATIVE',
     'University offices, registrar services, and campus operations center.',
     340.00, 340.00, 280.00, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
     NULL, NULL, 'SIMULATED', 'SI'),

    ('bld-north-residence', 'gautam-university', 'North Quad Residence Hall', 'RESIDENCE',
     'Student housing complex with morning and evening domestic peak demand.',
     660.00, 470.00, 520.00, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
     NULL, NULL, 'SIMULATED', 'SI'),

    ('bld-south-residence', 'gautam-university', 'South Meadow Residence Hall', 'RESIDENCE',
     'Student apartments and dining commons connected to the southern feeder.',
     480.00, 510.00, 460.00, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
     NULL, NULL, 'SIMULATED', 'SI'),

    ('ev-west-hub', 'gautam-university', 'West Commuter EV Hub', 'EV_CHARGING',
     'Daytime Level 2 and fast-charging station array with flexible scheduling share.',
     240.00, 250.00, 350.00, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 16, 0.700,
     NULL, NULL, 'SIMULATED', 'SI'),

    ('ev-south-hub', 'gautam-university', 'South Lot EV Hub', 'EV_CHARGING',
     'Residential and fleet EV charging bank adjacent to South Meadow Residence Hall.',
     310.00, 520.00, 220.00, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 10, 0.650,
     NULL, NULL, 'SIMULATED', 'SI')
ON CONFLICT DO NOTHING;

-- 13 Directed Electrical Distribution Links (single connected undirected microgrid graph)
INSERT INTO distribution_link (
    id, campus_id, source_asset_id, target_asset_id,
    tier, capacity_kw, line_loss_factor, provenance
) VALUES
    ('lnk-grid-bess',       'gautam-university', 'grid-main-substation', 'bess-central-01',     'MV_FEEDER',       1000.00, 0.0080, 'SIMULATED'),
    ('lnk-grid-admin',      'gautam-university', 'grid-main-substation', 'bld-admin',           'MV_FEEDER',       1500.00, 0.0060, 'SIMULATED'),
    ('lnk-grid-ev-west',    'gautam-university', 'grid-main-substation', 'ev-west-hub',         'MV_FEEDER',       1200.00, 0.0080, 'SIMULATED'),
    ('lnk-pv-west-ev',      'gautam-university', 'solar-west-canopy',    'ev-west-hub',         'PV_INTERCONNECT',  650.00, 0.0050, 'SIMULATED'),
    ('lnk-pv-eng-bld',      'gautam-university', 'solar-eng-roof',       'bld-engineering',     'PV_INTERCONNECT',  750.00, 0.0050, 'SIMULATED'),
    ('lnk-admin-eng',       'gautam-university', 'bld-admin',            'bld-engineering',     'LV_DISTRIBUTION', 1400.00, 0.0080, 'SIMULATED'),
    ('lnk-admin-library',   'gautam-university', 'bld-admin',            'bld-library',         'LV_DISTRIBUTION',  900.00, 0.0060, 'SIMULATED'),
    ('lnk-eng-science',     'gautam-university', 'bld-engineering',      'bld-science',         'LV_DISTRIBUTION', 1800.00, 0.0080, 'SIMULATED'),
    ('lnk-sci-research',    'gautam-university', 'bld-science',          'bld-research-lab',    'LV_DISTRIBUTION', 1200.00, 0.0090, 'SIMULATED'),
    ('lnk-lib-north-res',   'gautam-university', 'bld-library',          'bld-north-residence', 'LV_DISTRIBUTION',  800.00, 0.0100, 'SIMULATED'),
    ('lnk-lib-south-res',   'gautam-university', 'bld-library',          'bld-south-residence', 'LV_DISTRIBUTION',  800.00, 0.0100, 'SIMULATED'),
    ('lnk-bess-ev-south',   'gautam-university', 'bess-central-01',      'ev-south-hub',        'LV_DISTRIBUTION',  600.00, 0.0070, 'SIMULATED'),
    ('lnk-bess-south-res',  'gautam-university', 'bess-central-01',      'bld-south-residence', 'LV_DISTRIBUTION',  700.00, 0.0080, 'SIMULATED')
ON CONFLICT DO NOTHING;

-- 7 Starter Deterministic Scenario Definitions
INSERT INTO scenario_definition (
    id, campus_id, name, description, random_seed, timestep_minutes, horizon_hours,
    load_multiplier, solar_multiplier, ev_multiplier, tariff_multiplier,
    optimization_enabled, provenance
) VALUES
    ('normal-weekday', 'gautam-university', 'Normal University Weekday',
     'Baseline academic schedule with moderate daytime occupancy, solar generation, and commuter EV arrivals.',
     1001, 15, 24, 1.000, 1.000, 1.000, 1.000, FALSE, 'SIMULATED'),

    ('weekend-operation', 'gautam-university', 'Weekend Operation',
     'Reduced classroom and office demand with steady research base load and residential occupancy.',
     1002, 15, 24, 0.620, 1.000, 0.550, 0.850, FALSE, 'SIMULATED'),

    ('summer-heatwave', 'gautam-university', 'Summer Heatwave',
     'Elevated cooling demand across campus buildings paired with high irradiance and peak utility pricing.',
     1003, 15, 24, 1.320, 1.220, 1.050, 1.350, FALSE, 'SIMULATED'),

    ('high-ev-demand', 'gautam-university', 'High EV Charging Demand',
     'Heavy simultaneous EV charging at west and south hubs testing feeder capacity and peak load.',
     1004, 15, 24, 1.050, 0.950, 1.850, 1.150, FALSE, 'SIMULATED'),

    ('reduced-solar', 'gautam-university', 'Reduced Solar Generation',
     'Overcast weather suppressing PV output to 30% of nominal clear-sky curve.',
     1005, 15, 24, 1.000, 0.300, 1.000, 1.100, FALSE, 'SIMULATED'),

    ('peak-pricing', 'gautam-university', 'Peak Electricity Pricing',
     'Unoptimized baseline under elevated time-of-use tariffs for comparison against battery scheduling.',
     1006, 15, 24, 1.080, 1.000, 1.100, 1.800, FALSE, 'SIMULATED'),

    ('optimized-battery', 'gautam-university', 'Optimized Battery Operation',
     'Equivalent demand, solar, EV, and tariff inputs to Peak Electricity Pricing with optimization enabled (Phase 5 solver).',
     1007, 15, 24, 1.080, 1.000, 1.100, 1.800, TRUE, 'SIMULATED')
ON CONFLICT DO NOTHING;
