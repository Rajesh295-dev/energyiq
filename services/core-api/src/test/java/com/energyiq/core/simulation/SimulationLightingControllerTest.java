package com.energyiq.core.simulation;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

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
class SimulationLightingControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void listsCanonicalLightingZonesAndVerticalSliceSubset() throws Exception {
        mockMvc.perform(get("/api/v1/lighting/zones"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provenance", is("SIMULATED")))
                .andExpect(jsonPath("$.unitSystem", is("SI")))
                .andExpect(jsonPath("$.zones", hasSize(20)));

        mockMvc.perform(get("/api/v1/lighting/zones").param("scope", "vertical-slice"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.zones", hasSize(4)))
                .andExpect(jsonPath("$.totalRatedPowerKw", is(186.6)));

        mockMvc.perform(get("/api/v1/lighting/zones").param("scope", "bad-scope"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code", is("INVALID_REQUEST")));
    }

    @Test
    void updatesClockAndLightingModesWithExactZeroDoubleCountingAndResets() throws Exception {
        mockMvc.perform(put("/api/v1/simulation/lighting")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "timeOfDayMinutes": 1320,
                                  "campusLightingMode": "ON"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.timeLabel", is("22:00")))
                .andExpect(jsonPath("$.daylightBand", is("NIGHT")))
                .andExpect(jsonPath("$.buildingRatedLoadKw", is(850.0)))
                .andExpect(jsonPath("$.buildingNonLightingRatedKw", is(697.0)))
                .andExpect(jsonPath("$.buildingInteriorLightingKw", is(136.0)))
                .andExpect(jsonPath("$.buildingExteriorLightingKw", is(17.0)))
                .andExpect(jsonPath("$.outdoorSliceLightingKw", is(33.6)))
                .andExpect(jsonPath("$.buildingLightingDoubleCountErrorKw", is(0.0)));

        mockMvc.perform(put("/api/v1/simulation/lighting")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "timeOfDayMinutes": 1320,
                                  "campusLightingMode": "OFF"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.buildingInteriorLightingKw", is(0.0)))
                .andExpect(jsonPath("$.buildingExteriorLightingKw", is(0.0)))
                .andExpect(jsonPath("$.outdoorSliceLightingKw", is(0.0)));

        // Reject out-of-range time and unknown slice zone
        mockMvc.perform(put("/api/v1/simulation/lighting")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "timeOfDayMinutes": 1500 }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code", is("VALIDATION_ERROR")));

        mockMvc.perform(put("/api/v1/simulation/lighting")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "zoneOverrides": { "lzn-campus-parking": "ON" } }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code", is("INVALID_REQUEST")));

        mockMvc.perform(post("/api/v1/simulation/lighting/reset"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.timeLabel", is("10:00")))
                .andExpect(jsonPath("$.campusLightingMode", is("AUTO")))
                .andExpect(jsonPath("$.daylightBand", is("DAY")));
    }

    @Test
    void allowsCorsPreflightForPutAndPostFromConfiguredOrigin() throws Exception {
        mockMvc.perform(options("/api/v1/simulation/lighting")
                        .header("Origin", "http://127.0.0.1:5173")
                        .header("Access-Control-Request-Method", "PUT")
                        .header("Access-Control-Request-Headers", "Content-Type,X-Correlation-Id"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://127.0.0.1:5173"))
                .andExpect(header().string("Access-Control-Allow-Methods", containsString("PUT")));

        mockMvc.perform(options("/api/v1/simulation/lighting/reset")
                        .header("Origin", "http://127.0.0.1:5173")
                        .header("Access-Control-Request-Method", "POST"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Methods", containsString("POST")));
    }
}
