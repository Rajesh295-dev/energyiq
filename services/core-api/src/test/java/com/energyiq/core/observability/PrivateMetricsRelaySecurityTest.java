package com.energyiq.core.observability;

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

class PrivateMetricsRelaySecurityTest {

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
                    "energyiq.observability.relay.enabled=false"
            }
    )
    @AutoConfigureMockMvc
    @ActiveProfiles("test")
    class RelayDisabledWithCloudAuth {

        @Autowired
        private MockMvc mockMvc;

        @Test
        void returns404WhenDisabledEvenWithValidBearerTokenAndRejectsUnauthorizedRequests() throws Exception {
            for (String path : new String[] {
                    "/internal/observability/ai-engine/metrics",
                    "/internal/observability/postgres/metrics"
            }) {
                // Missing token -> 401
                mockMvc.perform(get(path))
                        .andExpect(status().isUnauthorized())
                        .andExpect(header().exists("WWW-Authenticate"))
                        .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

                // Origin secret alone rejected on relay endpoints -> 401
                mockMvc.perform(get(path).header("X-EnergyIQ-Origin-Auth", ORIGIN_SECRET))
                        .andExpect(status().isUnauthorized())
                        .andExpect(header().exists("WWW-Authenticate"));

                // Bearer token rejected on POST / HEAD -> 401
                mockMvc.perform(post(path).header("Authorization", "Bearer " + SCRAPE_TOKEN))
                        .andExpect(status().isUnauthorized());
                mockMvc.perform(head(path).header("Authorization", "Bearer " + SCRAPE_TOKEN))
                        .andExpect(status().isUnauthorized());

                // Origin credentials must not bypass the GET-only boundary
                mockMvc.perform(head(path).header("X-EnergyIQ-Origin-Auth", ORIGIN_SECRET))
                        .andExpect(status().isUnauthorized());

                mockMvc.perform(post(path).header("X-EnergyIQ-Origin-Auth", ORIGIN_SECRET))
                        .andExpect(status().isUnauthorized());

                // Valid Bearer token -> 404 when feature flag is off
                mockMvc.perform(get(path).header("Authorization", "Bearer " + SCRAPE_TOKEN))
                        .andExpect(status().isNotFound())
                        .andExpect(header().string("Cache-Control", "no-store"));
            }
        }
    }

    @Nested
    @SpringBootTest(
            properties = {
                    "energyiq.security.origin-auth.enabled=true",
                    "energyiq.security.origin-auth.secret=" + ORIGIN_SECRET,
                    "energyiq.security.observability-scrape-token=" + SCRAPE_TOKEN,
                    "energyiq.security.ev-fixtures-enabled=false",
                    "energyiq.cors.allowed-origins=https://energyiq.rajeshgautam766.workers.dev",
                    "energyiq.observability.relay.enabled=true",
                    "energyiq.ai-engine.base-url=http://127.0.0.1:1"
            }
    )
    @AutoConfigureMockMvc
    @ActiveProfiles("test")
    class RelayEnabledWithUnavailableUpstreams {

        @Autowired
        private MockMvc mockMvc;

        @Test
        void returns503WhenUpstreamsAreUnavailableOrNonPostgres() throws Exception {
            mockMvc.perform(get("/internal/observability/ai-engine/metrics")
                            .header("Authorization", "Bearer " + SCRAPE_TOKEN))
                    .andExpect(status().isServiceUnavailable())
                    .andExpect(header().string("Cache-Control", "no-store"))
                    .andExpect(header().string("X-EnergyIQ-Collection-Backend", "core-api-relay"))
                    .andExpect(header().string("X-EnergyIQ-Collection-State", "UNAVAILABLE"));

            mockMvc.perform(get("/internal/observability/postgres/metrics")
                            .header("Authorization", "Bearer " + SCRAPE_TOKEN))
                    .andExpect(status().isServiceUnavailable())
                    .andExpect(header().string("Cache-Control", "no-store"))
                    .andExpect(header().string("X-EnergyIQ-Collection-Backend", "core-api-relay"))
                    .andExpect(header().string("X-EnergyIQ-Collection-State", "UNAVAILABLE"));
        }
    }
}
