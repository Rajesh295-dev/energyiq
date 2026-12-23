package com.energyiq.core.simulation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class CampusSimulationTest {

    @Autowired MockMvc mockMvc;
    @Autowired ObjectMapper objectMapper;

    @Test
    void fullCampusReturnsEightBuildingsTwentyZonesAndExactCapacityHeadroom() throws Exception {
        mockMvc.perform(post("/api/v1/simulation/campus/reset"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.schemaVersion", is("1.5.0")))
                .andExpect(jsonPath("$.provenance", is("SIMULATED")))
                .andExpect(jsonPath("$.season", is("SPRING")))
                .andExpect(jsonPath("$.campusRatedNonCoincidentKw", is(4975.44)))
                .andExpect(jsonPath("$.gridImportCapacityKw", is(5000.0)))
                .andExpect(jsonPath("$.campusDoubleCountErrorKw", is(0.0)))
                .andExpect(jsonPath("$.buildings", hasSize(8)))
                .andExpect(jsonPath("$.zones", hasSize(20)))
                .andExpect(jsonPath("$.evSimulation.totalPorts", is(26)))
                .andExpect(jsonPath("$.evSimulation.evEnergyBalanceErrorKw", is(0.0)));
    }

    @Test
    void independentBuildingLightingChangesOnlyTargetBuildingAndSumsExactly() throws Exception {
        String nightRaw = mockMvc.perform(put("/api/v1/simulation/campus")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "season": "SPRING", "weatherCondition": "CLEAR", "timeOfDayMinutes": 1320, "campusLightingMode": "AUTO", "clearZoneOverrides": true }
                                """))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode before = objectMapper.readTree(nightRaw);
        double libBefore = buildingById(before, "bld-library").get("totalDemandKw").asDouble();
        double engBefore = buildingById(before, "bld-engineering").get("totalDemandKw").asDouble();
        double sportsBefore = buildingById(before, "bld-sports-center").get("totalDemandKw").asDouble();
        double outdoorBefore = before.get("campusOutdoorLightingKw").asDouble();
        double totalBefore = before.get("campusTotalDemandKw").asDouble();

        // Turn OFF only Central Knowledge Library interior (84.0 kW)
        String afterRaw = mockMvc.perform(put("/api/v1/simulation/campus")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "zoneOverrides": { "lzn-lib-interior": { "mode": "OFF" } } }
                                """))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode after = objectMapper.readTree(afterRaw);
        assertThat(buildingById(after, "bld-library").get("totalDemandKw").asDouble())
                .isCloseTo(libBefore - 84.0, org.assertj.core.data.Offset.offset(0.01));
        assertThat(buildingById(after, "bld-engineering").get("totalDemandKw").asDouble()).isEqualTo(engBefore);
        assertThat(buildingById(after, "bld-sports-center").get("totalDemandKw").asDouble()).isEqualTo(sportsBefore);
        assertThat(after.get("campusOutdoorLightingKw").asDouble()).isEqualTo(outdoorBefore);
        assertThat(after.get("campusTotalDemandKw").asDouble())
                .isCloseTo(totalBefore - 84.0, org.assertj.core.data.Offset.offset(0.01));

        // Verify exact sum equality across all 8 buildings + EV + outdoor lighting
        double bldSum = 0.0;
        for (JsonNode b : after.get("buildings")) {
            bldSum += b.get("totalDemandKw").asDouble();
        }
        double expectedSum = bldSum + after.get("evChargingKw").asDouble() + after.get("campusOutdoorLightingKw").asDouble();
        assertThat(after.get("campusTotalDemandKw").asDouble())
                .isCloseTo(expectedSum, org.assertj.core.data.Offset.offset(0.02));

        // Verify DIM 50% on streetlights affects only streetlights (12.0 kW)
        String dimRaw = mockMvc.perform(put("/api/v1/simulation/campus")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "zoneOverrides": { "lzn-campus-streets": { "mode": "DIM", "dimPct": 50.0 } } }
                                """))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode dimmed = objectMapper.readTree(dimRaw);
        assertThat(dimmed.get("campusOutdoorLightingKw").asDouble())
                .isCloseTo(outdoorBefore - 12.0, org.assertj.core.data.Offset.offset(0.01));
    }

    @Test
    void seasonalProfilesWeatherAttenuationAndSnowRestrictionWorkDeterministically() throws Exception {
        JsonNode summer = fetchSeason("SUMMER", "CLEAR", 720);
        JsonNode winter = fetchSeason("WINTER", "CLEAR", 720);
        JsonNode winterSnow = fetchSeason("WINTER", "SNOW", 720);
        JsonNode summerOvercast = fetchSeason("SUMMER", "OVERCAST", 720);

        assertThat(summer.get("daylightDurationHours").asDouble() - winter.get("daylightDurationHours").asDouble())
                .isGreaterThanOrEqualTo(5.0);
        assertThat(summer.get("outdoorTempC").asDouble()).isGreaterThan(winter.get("outdoorTempC").asDouble() + 15.0);
        assertThat(summer.get("solarGenerationKw").asDouble()).isGreaterThan(winter.get("solarGenerationKw").asDouble());

        // Overcast suppresses solar PV by >= 65% vs Clear at identical season/time
        assertThat(summerOvercast.get("solarGenerationKw").asDouble())
                .isLessThanOrEqualTo(summer.get("solarGenerationKw").asDouble() * 0.35);

        // Snow is valid in Winter and suppresses solar heavily
        assertThat(winterSnow.get("solarGenerationKw").asDouble())
                .isLessThan(winter.get("solarGenerationKw").asDouble() * 0.25);

        // Snow rejected in Summer
        mockMvc.perform(put("/api/v1/simulation/campus")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "season": "SUMMER", "weatherCondition": "SNOW" }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code", is("INVALID_REQUEST")));

        mockMvc.perform(post("/api/v1/simulation/campus/reset")).andExpect(status().isOk());
    }

    private JsonNode fetchSeason(String season, String weather, int minutes) throws Exception {
        String raw = mockMvc.perform(put("/api/v1/simulation/campus")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "season": "%s", "weatherCondition": "%s", "timeOfDayMinutes": %d, "campusLightingMode": "AUTO", "clearZoneOverrides": true }
                                """.formatted(season, weather, minutes)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(raw);
    }

    private JsonNode buildingById(JsonNode root, String id) {
        for (JsonNode b : root.get("buildings")) {
            if (id.equals(b.get("assetId").asText())) return b;
        }
        throw new AssertionError("Missing building " + id);
    }
}
