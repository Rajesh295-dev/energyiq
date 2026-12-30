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
}
