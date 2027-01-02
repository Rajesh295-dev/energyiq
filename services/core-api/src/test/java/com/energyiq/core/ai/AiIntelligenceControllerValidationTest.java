package com.energyiq.core.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.energyiq.core.ai.AiIntelligenceDtos.AnomalyObservationDto;
import com.energyiq.core.ai.AiIntelligenceDtos.AnomalyRequestDto;
import com.energyiq.core.ai.AiIntelligenceDtos.ForecastRequestDto;
import com.energyiq.core.ai.AiIntelligenceDtos.ForecastTarget;
import com.energyiq.core.ai.AiIntelligenceDtos.OptimizationRequestDto;
import com.energyiq.core.security.VisitorSessionAuthService;
import com.energyiq.core.simulation.SeasonalProfileCalculator.Season;
import com.energyiq.core.simulation.SeasonalProfileCalculator.WeatherCondition;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

/**
 * Pure-JVM (no Mockito) validation and session-auth boundary tests for `/api/v1/ai/*`.
 */
class AiIntelligenceControllerValidationTest {
    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    private static class CountingAiEngineClient extends AiEngineClient {
        final AtomicInteger calls = new AtomicInteger(0);

        CountingAiEngineClient() {
            super(RestClient.create());
        }

        @Override
        public Map<String, Object> forecast(Map<String, Object> requestBody) {
            calls.incrementAndGet();
            return Map.of("kind", "FORECAST_RESPONSE");
        }

        @Override
        public Map<String, Object> detectAnomalies(Map<String, Object> requestBody) {
            calls.incrementAndGet();
            return Map.of("kind", "ANOMALY_RESPONSE");
        }

        @Override
        public Map<String, Object> optimize(Map<String, Object> requestBody) {
            calls.incrementAndGet();
            return Map.of("kind", "OPTIMIZATION_RESPONSE");
        }
    }

    @Test
    void rejectsOutOfRangeAndInvalidTimestepAiRequests() {
        var badForecast = new ForecastRequestDto(
                ForecastTarget.DEMAND, 72, 30, Season.WINTER, WeatherCondition.CLEAR,
                OffsetDateTime.parse("2026-12-25T12:00:00Z"), 2.0, List.of()
        );
        assertThat(validator.validate(badForecast)).isNotEmpty();

        var emptyAnomalies = new AnomalyRequestDto(List.of());
        assertThat(validator.validate(emptyAnomalies)).isNotEmpty();

        var badOpt = new OptimizationRequestDto(
                Season.SUMMER, WeatherCondition.CLEAR, 5.0, -1.0, 1100.0, 100.0,
                12, 30, false, null, null, List.of(), null, null
        );
        assertThat(validator.validate(badOpt)).hasSizeGreaterThanOrEqualTo(5);

        var validOpt = new OptimizationRequestDto(
                Season.SUMMER, WeatherCondition.CLEAR, 50.0, 1800.0, 1100.0, 5000.0,
                24, 60, false, null, null, List.of(), null, null
        );
        assertThat(validator.validate(validOpt)).isEmpty();
    }

    @Test
    void blocksUnauthorizedAiRequestsBeforeCallingAiEngineAndAllowsAuthorized() {
        var aiClient = new CountingAiEngineClient();
        var auth = new VisitorSessionAuthService(true);
        var controller = new AiIntelligenceController(aiClient, null, auth);

        var forecastReq = new ForecastRequestDto(
                ForecastTarget.DEMAND, 24, 60, Season.WINTER, WeatherCondition.CLEAR,
                OffsetDateTime.parse("2026-12-25T12:00:00Z"), 2.0, List.of(2500.0)
        );
        var anomalyReq = new AnomalyRequestDto(List.of(new AnomalyObservationDto(
                OffsetDateTime.parse("2026-12-25T12:00:00Z"), 2500.0,
                Season.WINTER, WeatherCondition.CLEAR, 2.0, null, null
        )));
        var optReq = new OptimizationRequestDto(
                Season.WINTER, WeatherCondition.CLEAR, null, null, null, null,
                null, null, null, null, null, null, null, null
        );

        assertThatThrownBy(() -> controller.forecast(forecastReq, "unreg_001", null))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.UNAUTHORIZED));
        assertThatThrownBy(() -> controller.detectAnomalies(anomalyReq, "unreg_001", "st_bad"))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.UNAUTHORIZED));
        assertThatThrownBy(() -> controller.optimize(optReq, null, null))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.UNAUTHORIZED));
        assertThat(aiClient.calls.get()).isZero();

        var session = auth.issueSession("valid_ai_001");
        assertThat(controller.forecast(forecastReq, session.sessionId(), session.sessionToken()))
                .containsEntry("kind", "FORECAST_RESPONSE");
        assertThat(controller.detectAnomalies(anomalyReq, session.sessionId(), session.sessionToken()))
                .containsEntry("kind", "ANOMALY_RESPONSE");
        assertThat(controller.optimize(optReq, session.sessionId(), session.sessionToken()))
                .containsEntry("kind", "OPTIMIZATION_RESPONSE");
        assertThat(aiClient.calls.get()).isEqualTo(3);
    }

    @Test
    void omitsNullOptionalFieldsWhenForwardingForecastAndOptimizeToAiEngine() {
        final java.util.concurrent.atomic.AtomicReference<Map<String, Object>> capturedForecast =
                new java.util.concurrent.atomic.AtomicReference<>();
        final java.util.concurrent.atomic.AtomicReference<Map<String, Object>> capturedOpt =
                new java.util.concurrent.atomic.AtomicReference<>();

        var capturingClient = new AiEngineClient(RestClient.create()) {
            @Override
            public Map<String, Object> forecast(Map<String, Object> requestBody) {
                capturedForecast.set(requestBody);
                return Map.of("kind", "FORECAST_RESPONSE");
            }

            @Override
            public Map<String, Object> optimize(Map<String, Object> requestBody) {
                capturedOpt.set(requestBody);
                return Map.of("kind", "OPTIMIZATION_RESPONSE");
            }
        };
        var auth = new VisitorSessionAuthService(true);
        var session = auth.issueSession("valid_non_null_001");
        var controller = new AiIntelligenceController(capturingClient, null, auth);

        controller.forecast(
                new ForecastRequestDto(
                        ForecastTarget.DEMAND, 24, 60, Season.WINTER, WeatherCondition.CLEAR,
                        OffsetDateTime.parse("2027-01-02T06:00:00Z"), null, null
                ),
                session.sessionId(),
                session.sessionToken()
        );
        controller.optimize(
                new OptimizationRequestDto(
                        Season.WINTER, WeatherCondition.CLEAR, null, null, null, null,
                        null, null, null, null, null, null, null, null
                ),
                session.sessionId(),
                session.sessionToken()
        );

        assertThat(capturedForecast.get()).doesNotContainKeys("outdoorTempC", "recentDemandKw");
        assertThat(capturedOpt.get())
                .doesNotContainKeys("startTimestamp", "outdoorTempC", "recentDemandKw", "baseDemandKw", "solarKw");
    }

    @Test
    void streamsOverHttp11WithoutH2cUpgradeAndFallsBackOnlyBeforeToolOrContent() throws Exception {
        var capturedUpgrade = new java.util.concurrent.atomic.AtomicReference<String>();
        var capturedVersion = new java.util.concurrent.atomic.AtomicReference<String>();
        var mode = new java.util.concurrent.atomic.AtomicReference<>("ok");

        com.sun.net.httpserver.HttpServer server = com.sun.net.httpserver.HttpServer.create(
                new java.net.InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/v1/advisor/chat/stream", exchange -> {
            capturedVersion.set(exchange.getProtocol());
            capturedUpgrade.set(exchange.getRequestHeaders().getFirst("Upgrade"));
            byte[] reqBody = exchange.getRequestBody().readAllBytes();
            String currentMode = mode.get();
            if ("bad400".equals(currentMode)) {
                byte[] err = "{\"code\":\"VALIDATION_ERROR\"}".getBytes(java.nio.charset.StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(400, err.length);
                exchange.getResponseBody().write(err);
                exchange.close();
                return;
            }
            if ("mid_error".equals(currentMode)) {
                byte[] partial = "event: tool\ndata: {\"toolName\":\"energyiq_get_campus_state\",\"status\":\"OK\"}\n\n"
                        .getBytes(java.nio.charset.StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "text/event-stream");
                exchange.sendResponseHeaders(200, partial.length);
                exchange.getResponseBody().write(partial);
                // Force truncation/error after tool emitted by throwing inside body stream or sending invalid EOF
                exchange.close();
                return;
            }
            String sse = "event: meta\ndata: {\"mode\":\"GROQ_CLOUD\"}\n\n"
                    + "event: token\ndata: {\"text\":\"BodyLen=" + reqBody.length + "\"}\n\n"
                    + "event: done\ndata: {\"schemaVersion\":\"1.0.0\",\"kind\":\"ADVISOR_RESPONSE\","
                    + "\"mode\":\"GROQ_CLOUD\",\"model\":\"openai/gpt-oss-20b\",\"answer\":\"ok\","
                    + "\"citations\":[],\"toolCalls\":[],\"latencyMs\":10,\"checkedAt\":\"2027-01-02T00:00:00Z\"}\n\n";
            byte[] bytes = sse.getBytes(java.nio.charset.StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "text/event-stream");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();

        try {
            var fallbackCalls = new AtomicInteger(0);
            var mockClient = new AiEngineClient(RestClient.create()) {
                @Override
                public Map<String, Object> advisorChat(Map<String, Object> requestBody) {
                    fallbackCalls.incrementAndGet();
                    return Map.of(
                            "schemaVersion", "1.0.0",
                            "kind", "ADVISOR_RESPONSE",
                            "mode", "GROQ_CLOUD",
                            "model", "openai/gpt-oss-20b",
                            "answer", "fallback-ok",
                            "citations", List.of(),
                            "toolCalls", List.of(),
                            "latencyMs", 25,
                            "checkedAt", "2027-01-02T00:00:00Z"
                    );
                }
            };
            var auth = new VisitorSessionAuthService(true);
            var session = auth.issueSession("valid_stream_001");
            var mapper = new com.fasterxml.jackson.databind.ObjectMapper().findAndRegisterModules();
            var controller = new AiIntelligenceController(
                    mockClient, null, auth, mapper, null,
                    "http://127.0.0.1:" + server.getAddress().getPort()
            );

            // 1. Happy path uses HTTP/1.1 without h2c Upgrade header and preserves body
            var okOut = new java.io.ByteArrayOutputStream();
            controller.advisorChatStream(
                    Map.of("message", "When will campus demand peak?"),
                    session.sessionId(),
                    session.sessionToken()
            ).getBody().writeTo(okOut);
            assertThat(capturedVersion.get()).isEqualTo("HTTP/1.1");
            assertThat(capturedUpgrade.get()).isNull();
            assertThat(okOut.toString(java.nio.charset.StandardCharsets.UTF_8))
                    .contains("event: meta")
                    .contains("event: done")
                    .contains("BodyLen=");
            assertThat(fallbackCalls.get()).isZero();

            // 2. HTTP 400 before any tool/content event falls back once to non-streaming
            mode.set("bad400");
            var fbOut = new java.io.ByteArrayOutputStream();
            controller.advisorChatStream(
                    Map.of("message", "When will campus demand peak?"),
                    session.sessionId(),
                    session.sessionToken()
            ).getBody().writeTo(fbOut);
            assertThat(fallbackCalls.get()).isEqualTo(1);
            assertThat(fbOut.toString(java.nio.charset.StandardCharsets.UTF_8))
                    .contains("fallback-ok");

            // 3. Tool event already emitted -> MUST NOT replay non-streaming (no duplicate tools)
            mode.set("mid_error");
            var midOut = new java.io.ByteArrayOutputStream();
            controller.advisorChatStream(
                    Map.of("message", "When will campus demand peak?"),
                    session.sessionId(),
                    session.sessionToken()
            ).getBody().writeTo(midOut);
            assertThat(fallbackCalls.get()).isEqualTo(1);
            assertThat(midOut.toString(java.nio.charset.StandardCharsets.UTF_8))
                    .contains("event: tool");
        } finally {
            server.stop(0);
        }
    }
}
