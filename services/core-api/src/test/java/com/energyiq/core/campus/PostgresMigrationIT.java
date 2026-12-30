package com.energyiq.core.campus;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.energyiq.core.scenario.ScenarioDefinitionRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DatabaseMetaData;
import java.util.LinkedHashMap;
import java.util.Map;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Authoritative PostgreSQL 16 + Flyway integration test suite (mandatory for Phase 1 acceptance).
 * Executed via `./mvnw verify -Ppostgres-it -Dit.datasource.url=... -Dit.datasource.expected-db=...`
 * against an isolated real PostgreSQL database (owner host or GitHub Actions CI).
 */
@SpringBootTest
class PostgresMigrationIT {

    @Value("${energyiq.it.expected-db:}")
    String expectedDbName;

    @Value("${energyiq.it.evidence-file:}")
    String evidenceFilePath;

    @Autowired DataSource dataSource;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired Flyway flyway;
    @Autowired CampusRepository campusRepository;
    @Autowired EnergyAssetRepository assetRepository;
    @Autowired DistributionLinkRepository linkRepository;
    @Autowired ScenarioDefinitionRepository scenarioRepository;

    @Test
    void runsOnRealPostgresAndEnforcesSeedIdempotencyAndConstraints() throws Exception {
        assertThat(expectedDbName)
                .as("energyiq.it.expected-db must be set to the authorized isolated test database")
                .isNotBlank();

        String dbProduct;
        String dbVersion;
        String jdbcUrl;
        String actualDb;
        try (var conn = dataSource.getConnection()) {
            DatabaseMetaData meta = conn.getMetaData();
            dbProduct = meta.getDatabaseProductName();
            dbVersion = meta.getDatabaseProductVersion();
            jdbcUrl = meta.getURL();
            assertThat(dbProduct).containsIgnoringCase("PostgreSQL");
            assertThat(jdbcUrl).startsWith("jdbc:postgresql://");
            actualDb = jdbcTemplate.queryForObject("SELECT current_database()", String.class);
            assertThat(actualDb)
                    .as("Connected database must match authorized isolated database '%s'", expectedDbName)
                    .isEqualTo(expectedDbName);
        }

        // Re-running migrations must remain idempotent with zero duplicate records
        flyway.migrate();
        String schemaVersion = flyway.info().current().getVersion().getVersion();
        assertThat(schemaVersion).isEqualTo("7");
        long campusCount = campusRepository.count();
        long assetCount = assetRepository.count();
        long linkCount = linkRepository.count();
        long scenarioCount = scenarioRepository.count();
        long lightingZoneCount = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM lighting_zone", Long.class);
        assertThat(campusCount).isEqualTo(1L);
        assertThat(assetCount).isEqualTo(14L);
        assertThat(linkCount).isEqualTo(14L);
        assertThat(scenarioCount).isEqualTo(7L);
        assertThat(lightingZoneCount).isEqualTo(20L);

        // Verify bld-science ID preserved with updated display name and bld-sports-center headroom <= 5000 kW
        String scienceName = jdbcTemplate.queryForObject(
                "SELECT name FROM energy_asset WHERE id = 'bld-science'", String.class);
        assertThat(scienceName).isEqualTo("Curie Science & Mathematics Complex");
        Double totalLoadKw = jdbcTemplate.queryForObject(
                "SELECT COALESCE(SUM(rated_load_kw), 0) FROM energy_asset WHERE rated_load_kw IS NOT NULL", Double.class);
        Double outdoorLightingKw = jdbcTemplate.queryForObject(
                "SELECT COALESCE(SUM(rated_power_kw), 0) FROM lighting_zone WHERE asset_id IS NULL", Double.class);
        assertThat(totalLoadKw + outdoorLightingKw).isEqualTo(4975.44);
        assertThat(totalLoadKw + outdoorLightingKw).isLessThanOrEqualTo(5000.0);

        // Zero double-counting on Raman Engineering Hall: 697 base + 136 interior + 17 exterior == 850 kW
        Double engLightingTotal = jdbcTemplate.queryForObject(
                "SELECT COALESCE(SUM(rated_power_kw), 0) FROM lighting_zone WHERE asset_id = 'bld-engineering'",
                Double.class);
        assertThat(engLightingTotal).isEqualTo(153.0);

        // Invalid lighting_zone asset coupling (STREETLIGHT must have asset_id NULL)
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO lighting_zone (id, campus_id, asset_id, feeder_link_id, name, zone_type, fixture_count, fixture_rated_w, rated_power_kw, default_mode, default_dim_pct, egress_min_pct, schedule_profile, occupancy_coupled, daylight_responsive, provenance) "
                        + "VALUES ('bad-lzn-asset', 'gautam-university', 'bld-engineering', 'lnk-admin-eng', 'Bad', 'STREETLIGHT', 10, 100.00, 1.000, 'AUTO', 100.00, 0.00, 'DUSK_TO_DAWN', FALSE, TRUE, 'SIMULATED')"))
                .isInstanceOf(DataIntegrityViolationException.class);

        // Invalid lighting_zone rated_power_kw formula mismatch
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO lighting_zone (id, campus_id, asset_id, feeder_link_id, name, zone_type, fixture_count, fixture_rated_w, rated_power_kw, default_mode, default_dim_pct, egress_min_pct, schedule_profile, occupancy_coupled, daylight_responsive, provenance) "
                        + "VALUES ('bad-lzn-math', 'gautam-university', NULL, 'lnk-grid-admin', 'Bad Math', 'STREETLIGHT', 10, 100.00, 5.000, 'AUTO', 100.00, 0.00, 'DUSK_TO_DAWN', FALSE, TRUE, 'SIMULATED')"))
                .isInstanceOf(DataIntegrityViolationException.class);

        // Negative load check constraint
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO energy_asset (id, campus_id, name, category, description, schematic_x, schematic_y, rated_load_kw, provenance, unit_system) "
                        + "VALUES ('bad-neg-load', 'gautam-university', 'Bad', 'ACADEMIC', 'Invalid', 10, 10, -5, 'SIMULATED', 'SI')"))
                .isInstanceOf(DataIntegrityViolationException.class);

        // SoC range check constraint (soc_max_pct > soc_min_pct)
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO energy_asset (id, campus_id, name, category, description, schematic_x, schematic_y, energy_capacity_kwh, max_charge_kw, max_discharge_kw, soc_min_pct, soc_max_pct, initial_soc_pct, round_trip_efficiency, provenance, unit_system) "
                        + "VALUES ('bad-soc', 'gautam-university', 'Bad BESS', 'BATTERY_STORAGE', 'Invalid', 10, 10, 100, 20, 20, 80, 40, 50, 0.9, 'SIMULATED', 'SI')"))
                .isInstanceOf(DataIntegrityViolationException.class);

        // Self-loop link check constraint
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO distribution_link (id, campus_id, source_asset_id, target_asset_id, tier, capacity_kw, line_loss_factor, provenance) "
                        + "VALUES ('bad-self', 'gautam-university', 'bld-admin', 'bld-admin', 'LV_DISTRIBUTION', 100, 0.01, 'SIMULATED')"))
                .isInstanceOf(DataIntegrityViolationException.class);

        // Duplicate source/target pair unique constraint
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO distribution_link (id, campus_id, source_asset_id, target_asset_id, tier, capacity_kw, line_loss_factor, provenance) "
                        + "VALUES ('bad-dup', 'gautam-university', 'grid-main-substation', 'bld-admin', 'MV_FEEDER', 100, 0.01, 'SIMULATED')"))
                .isInstanceOf(DataIntegrityViolationException.class);

        // V6 advisor_action_proposals table invariants (PK uniqueness, NOT NULL, clean rollback)
        Long proposalCountBefore = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM advisor_action_proposals", Long.class);
        assertThat(proposalCountBefore).isNotNull();
        jdbcTemplate.update(
                "INSERT INTO advisor_action_proposals "
                        + "(proposal_id, session_id, session_token_hash, action_type, canonical_payload, payload_sha256, status, expected_sequence, summary, created_at, expires_at) "
                        + "VALUES ('prop-it-v6-test', 's-it-session-01', '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef', "
                        + "'UPDATE_SIMULATION', '{\"season\":\"WINTER\"}', 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210', "
                        + "'PENDING', 1, 'IT proposal check', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '10 minutes')");
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO advisor_action_proposals "
                        + "(proposal_id, session_id, session_token_hash, action_type, canonical_payload, payload_sha256, status, expected_sequence, summary, created_at, expires_at) "
                        + "VALUES ('prop-it-v6-test', 's-it-session-01', '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef', "
                        + "'UPDATE_SIMULATION', '{\"season\":\"WINTER\"}', 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210', "
                        + "'PENDING', 1, 'Duplicate PK', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '10 minutes')"))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO advisor_action_proposals "
                        + "(proposal_id, session_id, session_token_hash, action_type, canonical_payload, payload_sha256, status, expected_sequence, summary, created_at, expires_at) "
                        + "VALUES ('prop-it-v6-null', 's-it-session-01', NULL, "
                        + "'UPDATE_SIMULATION', '{}', 'abc', 'PENDING', 1, 'Null hash', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"))
                .isInstanceOf(DataIntegrityViolationException.class);
        jdbcTemplate.update("DELETE FROM advisor_action_proposals WHERE proposal_id = 'prop-it-v6-test'");

        // V7 visitor_simulation_controls invariants (constraints, revision non-negative, clean delete)
        jdbcTemplate.update(
                "INSERT INTO visitor_simulation_controls "
                        + "(session_id, session_token_hash, control_revision, timezone, latitude_deg, longitude_deg, location_label, simulation_mode, season, day_of_year, local_date, weather_condition, time_of_day_minutes, campus_lighting_mode, campus_lighting_dim_pct, zone_overrides_json, expires_at, updated_at) "
                        + "VALUES ('vsc-it-01', '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef', 1, 'America/New_York', 40.0, -74.0, 'New York, USA', 'EXPLORE', 'WINTER', 355, CURRENT_DATE, 'SNOW', 720, 'AUTO', 100.00, '{}', CURRENT_TIMESTAMP + INTERVAL '2 hours', CURRENT_TIMESTAMP)");
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO visitor_simulation_controls "
                        + "(session_id, session_token_hash, control_revision, timezone, latitude_deg, longitude_deg, location_label, simulation_mode, season, day_of_year, local_date, weather_condition, time_of_day_minutes, campus_lighting_mode, campus_lighting_dim_pct, zone_overrides_json, expires_at, updated_at) "
                        + "VALUES ('vsc-it-bad-rev', NULL, -1, 'America/New_York', 40.0, -74.0, 'Bad', 'EXPLORE', 'WINTER', 355, CURRENT_DATE, 'CLEAR', 720, 'AUTO', 100.00, '{}', CURRENT_TIMESTAMP + INTERVAL '2 hours', CURRENT_TIMESTAMP)"))
                .isInstanceOf(DataIntegrityViolationException.class);
        jdbcTemplate.update("DELETE FROM visitor_simulation_controls WHERE session_id = 'vsc-it-01'");

        if (evidenceFilePath != null && !evidenceFilePath.isBlank()) {
            Map<String, Object> evidence = new LinkedHashMap<>();
            evidence.put("testClass", getClass().getName());
            evidence.put("databaseProduct", dbProduct);
            evidence.put("databaseVersion", dbVersion);
            evidence.put("databaseName", actualDb);
            evidence.put("jdbcUrl", jdbcUrl);
            evidence.put("flywaySchemaVersion", schemaVersion);
            evidence.put("campusCount", campusCount);
            evidence.put("assetCount", assetCount);
            evidence.put("linkCount", linkCount);
            evidence.put("scenarioCount", scenarioCount);
            evidence.put("lightingZoneCount", lightingZoneCount);
            evidence.put("status", "PASS");
            Path out = Path.of(evidenceFilePath);
            if (out.getParent() != null) {
                Files.createDirectories(out.getParent());
            }
            Files.writeString(out, new ObjectMapper().writerWithDefaultPrettyPrinter().writeValueAsString(evidence));
        }
    }
}
