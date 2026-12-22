package com.energyiq.core.health;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.energyiq.core.ai.AiEngineClient;
import com.energyiq.core.config.CorrelationIdFilter;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.client.RestClient;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class SystemStatusTest {

    @Autowired MockMvc mockMvc;

    @Test
    void aiEngineClientReportsUpWhenHealthyAndPropagatesCorrelationId() {
        RestClient.Builder builder = RestClient.builder().baseUrl("http://ai-engine.internal:8000");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("http://ai-engine.internal:8000/health/ready"))
                .andExpect(header(CorrelationIdFilter.HEADER, "corr-health-0001"))
                .andRespond(withSuccess(
                        "{\"service\":\"ai-engine\",\"status\":\"UP\",\"stage\":\"phase1-foundation\"}",
                        MediaType.APPLICATION_JSON));

        MDC.put(CorrelationIdFilter.MDC_KEY, "corr-health-0001");
        try {
            ServiceHealthSnapshot snap = new AiEngineClient(builder.build()).checkReadiness();
            assertThat(snap.status()).isEqualTo(ServiceStatus.UP);
            assertThat(snap.message()).contains("phase1-foundation");
            server.verify();
        } finally {
            MDC.remove(CorrelationIdFilter.MDC_KEY);
        }
    }

    @Test
    void aiEngineClientDegradesOnServerErrorAndMalformedPayload() {
        RestClient.Builder b1 = RestClient.builder().baseUrl("http://ai-engine.internal:8000");
        MockRestServiceServer s1 = MockRestServiceServer.bindTo(b1).build();
        s1.expect(requestTo("http://ai-engine.internal:8000/health/ready")).andRespond(withServerError());
        assertThat(new AiEngineClient(b1.build()).checkReadiness().status()).isEqualTo(ServiceStatus.DEGRADED);

        RestClient.Builder b2 = RestClient.builder().baseUrl("http://ai-engine.internal:8000");
        MockRestServiceServer s2 = MockRestServiceServer.bindTo(b2).build();
        s2.expect(requestTo("http://ai-engine.internal:8000/health/ready"))
                .andRespond(withSuccess("{\"unexpected\":true}", MediaType.APPLICATION_JSON));
        assertThat(new AiEngineClient(b2.build()).checkReadiness().status()).isEqualTo(ServiceStatus.DEGRADED);
    }

    @Test
    void systemStatusDegradesGracefullyWhileCampusCatalogRemainsAvailable() throws Exception {
        long start = System.currentTimeMillis();
        mockMvc.perform(get("/api/v1/system/status"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.overallStatus").value("DEGRADED"))
                .andExpect(jsonPath("$.dataClassification").value("OPERATIONAL_STATUS"))
                .andExpect(jsonPath("$.services[0].service").value("core-api"))
                .andExpect(jsonPath("$.services[0].status").value("UP"))
                .andExpect(jsonPath("$.services[1].service").value("database"))
                .andExpect(jsonPath("$.services[1].status").value("UP"))
                .andExpect(jsonPath("$.services[2].service").value("ai-engine"))
                .andExpect(jsonPath("$.services[2].status").value("DEGRADED"));
        long elapsedMs = System.currentTimeMillis() - start;
        assertThat(elapsedMs).isLessThan(3000L);

        mockMvc.perform(get("/api/v1/assets"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.assets.length()").value(14));
    }
}
