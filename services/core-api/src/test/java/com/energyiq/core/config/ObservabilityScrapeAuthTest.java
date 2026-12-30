package com.energyiq.core.config;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.head;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

class ObservabilityScrapeAuthTest {

    private static final String ORIGIN_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";
    private static final String SCRAPE_TOKEN = "abcdef0123456789abcdef0123456789abcdef0123456789";

    @Nested
    @SpringBootTest(
            properties = {
                    "energyiq.security.origin-auth.enabled=true",
                    "energyiq.security.origin-auth.secret=" + ORIGIN_SECRET,
                    "energyiq.security.observability-scrape-token=" + SCRAPE_TOKEN,
                    "energyiq.security.ev-fixtures-enabled=false",
                    "energyiq.cors.allowed-origins=https://energyiq.rajeshgautam766.workers.dev",
                    "management.endpoints.web.exposure.include=health,info,prometheus",
                    "management.endpoint.prometheus.enabled=true",
                    "management.prometheus.metrics.export.enabled=true"
            }
    )
    @AutoConfigureMockMvc
    @ActiveProfiles("test")
    class CloudWithScrapeTokenConfigured {

        @Autowired
        private MockMvc mockMvc;

        @Test
        void allowsGetPrometheusOnlyWithValidBearerScrapeToken() throws Exception {
            mockMvc.perform(get("/actuator/prometheus")
                            .header("Authorization", "Bearer " + SCRAPE_TOKEN))
                    .andExpect(status().isOk());

            mockMvc.perform(get("/actuator/prometheus"))
                    .andExpect(status().isUnauthorized())
                    .andExpect(header().exists("WWW-Authenticate"))
                    .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

            mockMvc.perform(get("/actuator/prometheus")
                            .header("Authorization", "Bearer wrong-scrape-token-value-1234567890"))
                    .andExpect(status().isUnauthorized())
                    .andExpect(header().exists("WWW-Authenticate"))
                    .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

            mockMvc.perform(get("/actuator/prometheus")
                            .header("Authorization", "Basic dXNlcjpwYXNz"))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

            mockMvc.perform(get("/actuator/prometheus")
                            .header("Authorization", SCRAPE_TOKEN))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

            mockMvc.perform(get("/actuator/prometheus")
                            .header("X-EnergyIQ-Origin-Auth", ORIGIN_SECRET))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
        }

        @Test
        void rejectsScrapeTokenOnOtherEndpointsAndMethodsAndKeepsHealthPublic() throws Exception {
            mockMvc.perform(post("/actuator/prometheus")
                            .header("Authorization", "Bearer " + SCRAPE_TOKEN))
                    .andExpect(status().isUnauthorized());

            mockMvc.perform(head("/actuator/prometheus")
                            .header("Authorization", "Bearer " + SCRAPE_TOKEN))
                    .andExpect(status().isUnauthorized());

            mockMvc.perform(get("/actuator/info")
                            .header("Authorization", "Bearer " + SCRAPE_TOKEN))
                    .andExpect(status().isUnauthorized());

            mockMvc.perform(get("/api/v1/system/status")
                            .header("Authorization", "Bearer " + SCRAPE_TOKEN))
                    .andExpect(status().isUnauthorized());

            mockMvc.perform(get("/actuator/env")
                            .header("Authorization", "Bearer " + SCRAPE_TOKEN))
                    .andExpect(status().isUnauthorized());

            mockMvc.perform(get("/actuator/health"))
                    .andExpect(status().isOk());
            mockMvc.perform(get("/actuator/health/liveness"))
                    .andExpect(status().isOk());
            mockMvc.perform(get("/actuator/health/readiness"))
                    .andExpect(status().isOk());
        }
    }

    @Nested
    @SpringBootTest(
            properties = {
                    "energyiq.security.origin-auth.enabled=true",
                    "energyiq.security.origin-auth.secret=" + ORIGIN_SECRET,
                    "energyiq.security.observability-scrape-token=",
                    "energyiq.security.ev-fixtures-enabled=false",
                    "energyiq.cors.allowed-origins=https://energyiq.rajeshgautam766.workers.dev",
                    "management.endpoints.web.exposure.include=health,info,prometheus",
                    "management.endpoint.prometheus.enabled=true",
                    "management.prometheus.metrics.export.enabled=true"
            }
    )
    @AutoConfigureMockMvc
    @ActiveProfiles("test")
    class CloudWithMissingScrapeToken {

        @Autowired
        private MockMvc mockMvc;

        @Test
        void failsClosedWhenScrapeTokenIsMissingInCloudMode() throws Exception {
            mockMvc.perform(get("/actuator/prometheus"))
                    .andExpect(status().isUnauthorized())
                    .andExpect(header().exists("WWW-Authenticate"));

            mockMvc.perform(get("/actuator/prometheus")
                            .header("Authorization", "Bearer " + SCRAPE_TOKEN))
                    .andExpect(status().isUnauthorized())
                    .andExpect(header().exists("WWW-Authenticate"));

            mockMvc.perform(get("/actuator/prometheus")
                            .header("X-EnergyIQ-Origin-Auth", ORIGIN_SECRET))
                    .andExpect(status().isUnauthorized())
                    .andExpect(header().exists("WWW-Authenticate"));

            mockMvc.perform(get("/actuator/health"))
                    .andExpect(status().isOk());
        }
    }

    @Nested
    @SpringBootTest(
            properties = {
                    "energyiq.security.origin-auth.enabled=false",
                    "management.endpoints.web.exposure.include=health,info,prometheus",
                    "management.endpoint.prometheus.enabled=true",
                    "management.prometheus.metrics.export.enabled=true"
            }
    )
    @AutoConfigureMockMvc
    @ActiveProfiles("test")
    class LocalModeWithoutOriginAuth {

        @Autowired
        private MockMvc mockMvc;

        @Test
        void keepsLocalPrometheusAndHealthAccessibleWithoutAuth() throws Exception {
            mockMvc.perform(get("/actuator/prometheus"))
                    .andExpect(status().isOk());

            mockMvc.perform(get("/actuator/health"))
                    .andExpect(status().isOk());
        }
    }
}
