package com.energyiq.core.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.energyiq.core.config.CorrelationIdFilter;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class AiIntelligenceClientTest {

    @Test
    void proxiesForecastAndAnomaliesWithCorrelationIdAndDegradesGracefullyWhenUnavailable() {
        RestClient.Builder builder = RestClient.builder().baseUrl("http://ai-engine.internal:8000");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        server.expect(requestTo("http://ai-engine.internal:8000/api/v1/forecast"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(CorrelationIdFilter.HEADER, "corr-ai-0001"))
                .andRespond(withSuccess(
                        "{\"schemaVersion\":\"1.0.0\",\"provenance\":\"PREDICTED\",\"kind\":\"FORECAST_RESPONSE\",\"points\":[]}",
                        MediaType.APPLICATION_JSON));

        server.expect(requestTo("http://ai-engine.internal:8000/api/v1/anomalies"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(CorrelationIdFilter.HEADER, "corr-ai-0001"))
                .andRespond(withServerError());

        server.expect(requestTo("http://ai-engine.internal:8000/api/v1/optimize"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(CorrelationIdFilter.HEADER, "corr-ai-0001"))
                .andRespond(withSuccess(
                        "{\"schemaVersion\":\"1.0.0\",\"provenance\":\"OPTIMIZED_RECOMMENDATION\",\"kind\":\"OPTIMIZATION_RESPONSE\",\"status\":\"OPTIMAL\",\"constraintViolations\":0,\"schedule\":[]}",
                        MediaType.APPLICATION_JSON));

        AiEngineClient client = new AiEngineClient(builder.build());
        MDC.put(CorrelationIdFilter.MDC_KEY, "corr-ai-0001");
        try {
            Map<String, Object> forecast = client.forecast(Map.of("target", "DEMAND"));
            assertThat(forecast.get("provenance")).isEqualTo("PREDICTED");
            assertThat(forecast.get("kind")).isEqualTo("FORECAST_RESPONSE");

            Map<String, Object> anomalies = client.detectAnomalies(Map.of("observations", java.util.List.of()));
            assertThat(anomalies.get("status")).isEqualTo("DEGRADED");
            assertThat(anomalies.get("kind")).isEqualTo("ANOMALY_RESPONSE");

            Map<String, Object> optimize = client.optimize(Map.of("season", "SUMMER"));
            assertThat(optimize.get("provenance")).isEqualTo("OPTIMIZED_RECOMMENDATION");
            assertThat(optimize.get("status")).isEqualTo("OPTIMAL");

            server.verify();
        } finally {
            MDC.remove(CorrelationIdFilter.MDC_KEY);
        }
    }

    @Test
    void proxiesAdvisorChatAndFallsBackDeterministicallyWhenUnavailable() {
        RestClient.Builder builder = RestClient.builder().baseUrl("http://ai-engine.internal:8000");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        server.expect(requestTo("http://ai-engine.internal:8000/api/v1/advisor/chat"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(CorrelationIdFilter.HEADER, "corr-adv-0001"))
                .andRespond(withServerError());

        server.expect(requestTo("http://ai-engine.internal:8000/api/v1/mcp/tools"))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess(
                        "{\"schemaVersion\":\"1.0.0\",\"tools\":[{\"name\":\"energyiq_get_campus_state\"}]}",
                        MediaType.APPLICATION_JSON));

        AiEngineClient client = new AiEngineClient(builder.build());
        MDC.put(CorrelationIdFilter.MDC_KEY, "corr-adv-0001");
        try {
            Map<String, Object> chat = client.advisorChat(Map.of("message", "Peak demand?"));
            assertThat(chat.get("mode")).isEqualTo("DETERMINISTIC_FALLBACK");
            assertThat(chat.get("fallbackReason")).isEqualTo("AI_ENGINE_UNAVAILABLE");

            Map<String, Object> tools = client.getMcpTools();
            assertThat(tools.get("schemaVersion")).isEqualTo("1.0.0");
            server.verify();
        } finally {
            MDC.remove(CorrelationIdFilter.MDC_KEY);
        }
    }
}
