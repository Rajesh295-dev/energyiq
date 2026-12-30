package com.energyiq.core.campus;

import static org.assertj.core.api.Assertions.assertThat;

import com.energyiq.core.simulation.SeasonalProfileCalculator;
import com.energyiq.core.simulation.SeasonalProfileCalculator.Season;
import com.energyiq.core.simulation.SeasonalProfileCalculator.WeatherCondition;
import com.energyiq.core.simulation.SolarGeometryCalculator;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;

/**
 * Pure-JVM cross-service contract parity test asserting Java operational calculators match
 * `contracts/data/campus-physics-v1.json` and `contracts/data/campus-physics-parity-v1.json`.
 */
class CampusPhysicsParityTest {
    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void javaCalculatorsMatchCanonicalPhysicsContractAndGoldenParityCases() throws Exception {
        Path repoRoot = Path.of("").toAbsolutePath().resolve("../..").normalize();
        JsonNode contract = mapper.readTree(
                Files.readString(repoRoot.resolve("contracts/data/campus-physics-v1.json")));
        assertThat(contract.path("latitudeDeg").asDouble()).isEqualTo(SolarGeometryCalculator.SYNTHETIC_LATITUDE_DEG);
        assertThat(contract.path("defaultTariffProfileId").asText()).isEqualTo("tariff-campus-java-v1");

        for (Season s : Season.values()) {
            JsonNode sn = contract.path("seasons").path(s.name());
            assertThat(sn.path("representativeDayOfYear").asInt()).isEqualTo(s.representativeDayOfYear);
            assertThat(sn.path("tempLowC").asDouble()).isEqualTo(s.tempLowC);
            assertThat(sn.path("tempHighC").asDouble()).isEqualTo(s.tempHighC);
            assertThat(sn.path("baseHvacFactor").asDouble()).isEqualTo(s.baseHvacFactor);
            assertThat(sn.path("academicOccupancyFactor").asDouble()).isEqualTo(s.academicOccupancyFactor);
            assertThat(sn.path("tariffSeasonFactor").asDouble()).isEqualTo(s.tariffSeasonFactor);
        }
        for (WeatherCondition w : WeatherCondition.values()) {
            JsonNode wn = contract.path("weathers").path(w.name());
            assertThat(wn.path("solarAttenuation").asDouble()).isEqualTo(w.solarAttenuation);
            assertThat(wn.path("tempOffsetC").asDouble()).isEqualTo(w.tempOffsetC);
        }

        JsonNode parity = mapper.readTree(
                Files.readString(repoRoot.resolve("contracts/data/campus-physics-parity-v1.json")));
        JsonNode tol = parity.path("tolerances");
        double elevTol = tol.path("solarElevationDeg").asDouble();
        double azimTol = tol.path("solarAzimuthDeg").asDouble();
        double tempTol = tol.path("outdoorTempC").asDouble();
        double solarTol = tol.path("solarGenerationKw").asDouble();
        double tariffTol = tol.path("activeTariffUsdPerKwh").asDouble();

        assertThat(parity.path("cases").size()).isGreaterThanOrEqualTo(100);
        for (JsonNode c : parity.path("cases")) {
            Season season = Season.valueOf(c.path("season").asText());
            WeatherCondition weather = WeatherCondition.valueOf(c.path("weatherCondition").asText());
            int doy = c.path("dayOfYear").asInt();
            int mins = c.path("timeOfDayMinutes").asInt();

            var solarPos = SolarGeometryCalculator.compute(doy, mins);
            var env = SeasonalProfileCalculator.computeEnvironment(season, weather, mins, solarPos.elevationDeg());
            var pv = SeasonalProfileCalculator.computeSolarGenerationKw(
                    java.math.BigDecimal.valueOf(1200.0), solarPos.elevationDeg(), weather, env.outdoorTempC());

            assertThat(Math.abs(solarPos.elevationDeg() - c.path("solarElevationDeg").asDouble())).isLessThanOrEqualTo(elevTol);
            assertThat(Math.abs(solarPos.azimuthDeg() - c.path("solarAzimuthDeg").asDouble())).isLessThanOrEqualTo(azimTol);
            assertThat(Math.abs(env.outdoorTempC() - c.path("outdoorTempC").asDouble())).isLessThanOrEqualTo(tempTol);
            assertThat(Math.abs(pv.doubleValue() - c.path("solarGenerationKw").asDouble())).isLessThanOrEqualTo(solarTol);
            assertThat(Math.abs(env.activeTariffUsdPerKwh() - c.path("activeTariffUsdPerKwh").asDouble())).isLessThanOrEqualTo(tariffTol);
        }
    }
}
