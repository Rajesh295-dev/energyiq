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
        assertThat(schemaVersion).isEqualTo("2");
        long campusCount = campusRepository.count();
        long assetCount = assetRepository.count();
        long linkCount = linkRepository.count();
        long scenarioCount = scenarioRepository.count();
        assertThat(campusCount).isEqualTo(1L);
        assertThat(assetCount).isEqualTo(13L);
        assertThat(linkCount).isEqualTo(13L);
        assertThat(scenarioCount).isEqualTo(7L);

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
            evidence.put("status", "PASS");
            Path out = Path.of(evidenceFilePath);
            if (out.getParent() != null) {
                Files.createDirectories(out.getParent());
            }
            Files.writeString(out, new ObjectMapper().writerWithDefaultPrettyPrinter().writeValueAsString(evidence));
        }
    }
}
