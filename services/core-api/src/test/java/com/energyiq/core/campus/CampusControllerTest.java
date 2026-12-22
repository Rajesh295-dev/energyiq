package com.energyiq.core.campus;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class CampusControllerTest {

    @Autowired MockMvc mockMvc;

    @Test
    void getCampusMatchesActiveContract() throws Exception {
        mockMvc.perform(get("/api/v1/campus").header("X-Correlation-Id", "campus-req-0001"))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Correlation-Id", "campus-req-0001"))
                .andExpect(jsonPath("$.id").value("gautam-university"))
                .andExpect(jsonPath("$.isFictional").value(true))
                .andExpect(jsonPath("$.provenance").value("SIMULATED"))
                .andExpect(jsonPath("$.assetCount").value(13))
                .andExpect(jsonPath("$.linkCount").value(13))
                .andExpect(jsonPath("$.scenarioCount").value(7));
    }

    @Test
    void listAssetsSupportsCategoryFilterAndRejectsUnknownCategory() throws Exception {
        mockMvc.perform(get("/api/v1/assets").param("category", "SOLAR_PV"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provenance").value("SIMULATED"))
                .andExpect(jsonPath("$.unitSystem").value("SI"))
                .andExpect(jsonPath("$.assets", hasSize(2)));

        mockMvc.perform(get("/api/v1/assets").param("category", "NOT_REAL"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAMETER"))
                .andExpect(jsonPath("$.correlationId").isNotEmpty());
    }

    @Test
    void getAssetDetailReturnsLinksAndStructuredNotFound() throws Exception {
        mockMvc.perform(get("/api/v1/assets/bess-central-01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.asset.energyCapacityKwh").value(2000.0))
                .andExpect(jsonPath("$.inboundLinks", hasSize(1)))
                .andExpect(jsonPath("$.outboundLinks", hasSize(2)));

        mockMvc.perform(get("/api/v1/assets/missing-asset-99"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ASSET_NOT_FOUND"))
                .andExpect(jsonPath("$.correlationId").isNotEmpty());

        mockMvc.perform(get("/api/v1/assets/INVALID_ID!"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    @Test
    void listLinksAndScenariosReturnCanonicalCounts() throws Exception {
        mockMvc.perform(get("/api/v1/links"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.links", hasSize(13)))
                .andExpect(jsonPath("$.provenance").value("SIMULATED"));

        mockMvc.perform(get("/api/v1/scenarios"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scenarios", hasSize(7)))
                .andExpect(jsonPath("$.provenance").value("SIMULATED"));
    }
}
