package com.energyiq.core.simulation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.micrometer.core.instrument.MeterRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestExecutionListeners;
import org.springframework.test.context.support.DependencyInjectionTestExecutionListener;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestExecutionListeners(
        listeners = DependencyInjectionTestExecutionListener.class,
        mergeMode = TestExecutionListeners.MergeMode.REPLACE_DEFAULTS
)
class ScenarioTelemetryTransitionTest {

    private static final String TEST_SESSION = "s-testscenariotelemetry01";

    @Autowired MockMvc mockMvc;
    @Autowired ObjectMapper objectMapper;
    @Autowired MeterRegistry meterRegistry;

    @Test
    void seasonWeatherAndDayNightTransitionsUpdateSessionAndGlobalAggregateMetrics() throws Exception {
        // 1. Initialize LIVE visitor session at daytime (12:00)
        mockMvc.perform(post("/api/v1/simulation/campus/sync")
                        .header("X-Session-Id", TEST_SESSION)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"timezone":"America/New_York","useLiveWeather":false,"referenceInstantIso":"2026-06-21T16:00:00Z"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.simulationMode").value("LIVE"));

        double liveSolar = meterRegistry.get("energyiq_campus_solar_kw").tag("scope", "global_aggregate").gauge().value();
        assertThat(liveSolar).isGreaterThan(0.0);

        // 2. Season transition (SUMMER -> WINTER) updates EXPLORE session & global aggregate gauges
        MvcResult winterRes = mockMvc.perform(put("/api/v1/simulation/campus")
                        .header("X-Session-Id", TEST_SESSION)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"season":"WINTER"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.simulationMode").value("EXPLORE"))
                .andExpect(jsonPath("$.season").value("WINTER"))
                .andReturn();
        JsonNode winterJson = objectMapper.readTree(winterRes.getResponse().getContentAsString());
        double winterDemand = meterRegistry.get("energyiq_campus_demand_kw").tag("scope", "global_aggregate").gauge().value();
        assertThat(winterDemand).isGreaterThanOrEqualTo(winterJson.get("campusTotalDemandKw").asDouble());

        // 3. Weather transition (CLEAR -> RAIN) attenuates solar in session & global aggregate
        double clearSolar = meterRegistry.get("energyiq_campus_solar_kw").tag("scope", "global_aggregate").gauge().value();
        MvcResult rainRes = mockMvc.perform(put("/api/v1/simulation/campus")
                        .header("X-Session-Id", TEST_SESSION)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"weatherCondition":"RAIN"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.weatherCondition").value("RAIN"))
                .andReturn();
        JsonNode rainJson = objectMapper.readTree(rainRes.getResponse().getContentAsString());
        double rainSolar = meterRegistry.get("energyiq_campus_solar_kw").tag("scope", "global_aggregate").gauge().value();
        assertThat(rainJson.get("solarGenerationKw").asDouble()).isLessThan(winterJson.get("solarGenerationKw").asDouble());
        assertThat(rainSolar).isLessThan(clearSolar);

        // 4. Day/Night transition (12:00 -> 22:00 Night) drops session solar to 0 and updates global aggregate
        MvcResult nightRes = mockMvc.perform(put("/api/v1/simulation/campus")
                        .header("X-Session-Id", TEST_SESSION)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"timeOfDayMinutes":1320}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.timeOfDayMinutes").value(1320))
                .andReturn();
        JsonNode nightJson = objectMapper.readTree(nightRes.getResponse().getContentAsString());
        assertThat(nightJson.get("solarGenerationKw").asDouble()).isEqualTo(0.0);
        assertThat(meterRegistry.get("energyiq_ev_active_sessions").gauge().value()).isGreaterThanOrEqualTo(1.0);
    }
}
