package com.energyiq.core.simulation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.energyiq.core.simulation.SeasonalProfileCalculator.Season;
import com.energyiq.core.simulation.SeasonalProfileCalculator.WeatherCondition;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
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
class LocationEnvironmentTest {

    @Autowired MockMvc mockMvc;
    @Autowired ObjectMapper objectMapper;
    @Autowired WeatherProxyService weatherProxyService;

    @Test
    void hemisphereSeasonsAndSouthernSolarNoonInvertCorrectly() {
        LocalDate dec22 = LocalDate.of(2026, 12, 22);
        LocalDate jun21 = LocalDate.of(2026, 6, 21);

        assertThat(SeasonalProfileCalculator.resolveSeasonForLocation(dec22, 40.7)).isEqualTo(Season.WINTER);
        assertThat(SeasonalProfileCalculator.resolveSeasonForLocation(dec22, -33.9)).isEqualTo(Season.SUMMER);
        assertThat(SeasonalProfileCalculator.resolveSeasonForLocation(jun21, 40.7)).isEqualTo(Season.SUMMER);
        assertThat(SeasonalProfileCalculator.resolveSeasonForLocation(jun21, -33.9)).isEqualTo(Season.WINTER);

        // Sydney solar noon in December faces North (azimuth near 0 or 360), high elevation
        var sydNoon = SolarGeometryCalculator.computeAtLocation(
                356, 765, -33.9, 151.2, ZoneId.of("Australia/Sydney"), Instant.parse("2026-12-22T01:45:00Z")
        );
        assertThat(sydNoon.elevationDeg()).isGreaterThan(60.0);
        assertThat(sydNoon.azimuthDeg() < 45.0 || sydNoon.azimuthDeg() > 315.0).isTrue();

        // New York solar noon in December faces South (azimuth near 180), low elevation
        var nyNoon = SolarGeometryCalculator.computeAtLocation(
                356, 720, 40.7, -74.0, ZoneId.of("America/New_York"), Instant.parse("2026-12-22T17:00:00Z")
        );
        assertThat(nyNoon.elevationDeg()).isBetween(20.0, 32.0);
        assertThat(nyNoon.azimuthDeg()).isBetween(155.0, 205.0);
    }

    @Test
    void concurrentVisitorSessionsRemainCompletelyIsolatedAndWeatherFallsBackGracefully() throws Exception {
        // Alice: Sydney at local daytime 12:45 AEDT (Dec 22 -> Summer, DST active)
        String aliceRaw = mockMvc.perform(post("/api/v1/simulation/campus/sync")
                        .header("X-Session-Id", "session-alice-0001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "cityId": "sydney", "referenceInstantIso": "2026-12-22T01:45:00Z", "useLiveWeather": true }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.simulationMode", is("LIVE")))
                .andExpect(jsonPath("$.hemisphere", is("SOUTH")))
                .andExpect(jsonPath("$.season", is("SUMMER")))
                .andExpect(jsonPath("$.dstActive", is(true)))
                .andExpect(jsonPath("$.weatherSource", is("SIMULATED_FALLBACK")))
                .andExpect(jsonPath("$.hasExternalWeather", is(false)))
                .andReturn().getResponse().getContentAsString();
        JsonNode aliceLive = objectMapper.readTree(aliceRaw);
        assertThat(aliceLive.get("solarGenerationKw").asDouble()).isGreaterThan(300.0);

        // Bob: New York at local nighttime 02:00 EST (Dec 22 -> Winter, DST inactive)
        String bobRaw = mockMvc.perform(post("/api/v1/simulation/campus/sync")
                        .header("X-Session-Id", "session-bob-0002")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "cityId": "new-york", "referenceInstantIso": "2026-12-22T07:00:00Z", "useLiveWeather": false }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.simulationMode", is("LIVE")))
                .andExpect(jsonPath("$.hemisphere", is("NORTH")))
                .andExpect(jsonPath("$.season", is("WINTER")))
                .andExpect(jsonPath("$.dstActive", is(false)))
                .andExpect(jsonPath("$.solarGenerationKw").value(0.0))
                .andReturn().getResponse().getContentAsString();
        JsonNode bobLive = objectMapper.readTree(bobRaw);
        assertThat(bobLive.get("campusOutdoorLightingKw").asDouble()).isGreaterThan(40.0);

        // Alice switches manually to FALL Explore & turns Library interior OFF
        mockMvc.perform(put("/api/v1/simulation/campus")
                        .header("X-Session-Id", "session-alice-0001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "season": "FALL", "zoneOverrides": { "lzn-lib-interior": { "mode": "OFF" } } }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.simulationMode", is("EXPLORE")))
                .andExpect(jsonPath("$.season", is("FALL")));

        // Verify Bob's session was completely unaffected
        mockMvc.perform(get("/api/v1/simulation/campus")
                        .header("X-Session-Id", "session-bob-0002"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.simulationMode", is("LIVE")))
                .andExpect(jsonPath("$.season", is("WINTER")))
                .andExpect(jsonPath("$.timeLabel", is("02:00")));

        // Return Alice to Live restores Sydney Summer
        mockMvc.perform(post("/api/v1/simulation/campus/reset")
                        .header("X-Session-Id", "session-alice-0001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "cityId": "sydney", "referenceInstantIso": "2026-12-22T01:45:00Z", "useLiveWeather": false }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.simulationMode", is("LIVE")))
                .andExpect(jsonPath("$.season", is("SUMMER")));

        // Reject malformed X-Session-Id header
        mockMvc.perform(get("/api/v1/simulation/campus")
                        .header("X-Session-Id", "bad;id!"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code", is("INVALID_REQUEST")));
    }

    @Test
    void weatherProxyMapsWmoCodesRoundsCoordsAndRespectsObservedTemperatureHvacImpact() {
        assertThat(WeatherProxyService.mapWmoCode(0, 0.0)).isEqualTo(WeatherCondition.CLEAR);
        // WMO 1 ("Mainly clear") with 28% cloud cover (actual NY observation) must map to CLEAR/Sunny!
        assertThat(WeatherProxyService.mapWmoCode(1, 28.0)).isEqualTo(WeatherCondition.CLEAR);
        assertThat(WeatherProxyService.mapWmoCode(1, 60.0)).isEqualTo(WeatherCondition.PARTLY_CLOUDY);
        assertThat(WeatherProxyService.mapWmoCode(2, 50.0)).isEqualTo(WeatherCondition.PARTLY_CLOUDY);
        assertThat(WeatherProxyService.mapWmoCode(3, 95.0)).isEqualTo(WeatherCondition.OVERCAST);
        assertThat(WeatherProxyService.mapWmoCode(45, 90.0)).isEqualTo(WeatherCondition.FOG);
        assertThat(WeatherProxyService.mapWmoCode(48, 100.0)).isEqualTo(WeatherCondition.FOG);
        assertThat(WeatherProxyService.mapWmoCode(61, 100.0)).isEqualTo(WeatherCondition.RAIN);
        assertThat(WeatherProxyService.mapWmoCode(73, 100.0)).isEqualTo(WeatherCondition.SNOW);
        assertThat(LocationCatalog.roundApprox(40.7128)).isEqualTo(40.7);
        assertThat(LocationCatalog.roundApprox(-74.0060)).isEqualTo(-74.0);

        // Disabled in test profile -> deterministic fallback without throwing
        var obs = weatherProxyService.fetchCurrentWeather(40.7128, -74.0060);
        assertThat(obs.available()).isFalse();
        assertThat(obs.stale()).isFalse();
        assertThat(obs.source()).isEqualTo(WeatherProxyService.SOURCE_FALLBACK);

        // Observed extreme heat increases HVAC load factor vs mild 20 C
        var mild = SeasonalProfileCalculator.computeEnvironmentWithObservations(
                Season.SUMMER, WeatherCondition.CLEAR, 780, 65.0, 20.0, 10.0, 0.0, true
        );
        var hot = SeasonalProfileCalculator.computeEnvironmentWithObservations(
                Season.SUMMER, WeatherCondition.CLEAR, 780, 65.0, 36.0, 10.0, 0.0, true
        );
        var cloudy = SeasonalProfileCalculator.computeEnvironmentWithObservations(
                Season.SUMMER, WeatherCondition.PARTLY_CLOUDY, 780, 65.0, 20.0, 85.0, 0.0, true
        );
        assertThat(hot.hvacLoadFactor()).isGreaterThan(mild.hvacLoadFactor());
        assertThat(cloudy.weatherSolarAttenuation()).isLessThan(mild.weatherSolarAttenuation());
    }
}
