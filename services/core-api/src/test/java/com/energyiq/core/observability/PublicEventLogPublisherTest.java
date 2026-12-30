package com.energyiq.core.observability;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.headerDoesNotExist;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withNoContent;

import com.energyiq.core.observability.PublicEventLogPublisher.Channel;
import com.energyiq.core.observability.PublicEventLogPublisher.Level;
import com.energyiq.core.simulation.ev.EvTelemetryMetrics;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class PublicEventLogPublisherTest {

    @Test
    void sanitizesSensitiveTokensSessionIdsIpsAndControlChars() {
        String raw = "Conn failed\nfor s-visitor12345678 from 10.0.4.22 with password=supersecret dsn=postgresql://u:p@db:5432/e";
        String sanitized = PublicEventLogPublisher.sanitizeMessage(raw);

        assertThat(sanitized).doesNotContain("\n");
        assertThat(sanitized).doesNotContain("s-visitor12345678");
        assertThat(sanitized).doesNotContain("10.0.4.22");
        assertThat(sanitized).doesNotContain("supersecret");
        assertThat(sanitized).doesNotContain("postgresql://");
        assertThat(sanitized).contains("[session]");
        assertThat(sanitized).contains("[ip]");
        assertThat(sanitized).contains("[REDACTED]");
    }

    @Test
    void disabledWhenLokiUrlIsBlankAndPushesSanitizedStreamOnlyOnTransitionsWhenEnabled() {
        PublicEventLogPublisher disabled = new PublicEventLogPublisher(new ObjectMapper(), RestClient.builder(), "");
        assertThat(disabled.isEnabled()).isFalse();

        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("http://loki:3100/loki/api/v1/push"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withNoContent());

        PublicEventLogPublisher publisher = new PublicEventLogPublisher(
                new ObjectMapper(),
                builder,
                "http://loki:3100/loki/api/v1/push",
                false
        );
        EvTelemetryMetrics metrics = new EvTelemetryMetrics(new SimpleMeterRegistry(), publisher);

        // First call transitions band -> NORMAL and solar -> active (2 events)
        metrics.recordGlobalAggregate(Map.of(), Map.of(), Map.of(), Map.of(), 2200.0, 450.0, 1750.0, 0.0);
        // Repeated identical tick emits 0 new campus-energy events
        metrics.recordGlobalAggregate(Map.of(), Map.of(), Map.of(), Map.of(), 2210.0, 455.0, 1755.0, 0.0);

        publisher.flushBatch();
        server.verify();
    }

    @Test
    void publishesSanitizedScenarioTransitionEventsForSeasonWeatherAndDayNight() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        java.util.concurrent.atomic.AtomicReference<String> pushedBody = new java.util.concurrent.atomic.AtomicReference<>("");

        server.expect(request -> {
                    assertThat(request.getMethod()).isEqualTo(HttpMethod.POST);
                    assertThat(request.getURI().toString()).isEqualTo("http://loki:3100/loki/api/v1/push");
                    pushedBody.set(request.getBody().toString());
                })
                .andRespond(withNoContent());

        PublicEventLogPublisher publisher = new PublicEventLogPublisher(
                new ObjectMapper(),
                builder,
                "http://loki:3100/loki/api/v1/push",
                false
        );
        EvTelemetryMetrics metrics = new EvTelemetryMetrics(new SimpleMeterRegistry(), publisher);

        metrics.recordScenarioTransition("EXPLORE", "WINTER", "CLEAR", 720, 2100.5, 420.0, 1680.5);
        metrics.recordScenarioTransition("EXPLORE", "WINTER", "RAIN", 720, 2110.0, 95.0, 2015.0);
        metrics.recordScenarioTransition("EXPLORE", "WINTER", "RAIN", 1320, 1980.0, 0.0, 1980.0);

        publisher.flushBatch();
        server.verify();

        String body = pushedBody.get();
        assertThat(body).contains("campus-energy");
        assertThat(body).contains("Scenario transition [EXPLORE]: season=WINTER, weather=CLEAR, time=12:00");
        assertThat(body).contains("Scenario transition [EXPLORE]: season=WINTER, weather=RAIN, time=12:00");
        assertThat(body).contains("Scenario transition [EXPLORE]: season=WINTER, weather=RAIN, time=22:00");
        assertThat(body).doesNotContain("s-test");
        assertThat(body).doesNotContain("sessionId");
    }

    @Test
    void rateLimitsAndDeduplicatesCampusEnergySummariesAndTracksLokiRecovery() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        java.util.concurrent.atomic.AtomicReference<String> recoveredBody = new java.util.concurrent.atomic.AtomicReference<>("");

        // First flush fails (500) -> increments failure counter; second flush succeeds -> emits recovery
        server.expect(requestTo("http://loki:3100/loki/api/v1/push"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(org.springframework.test.web.client.response.MockRestResponseCreators.withServerError());
        server.expect(requestTo("http://loki:3100/loki/api/v1/push"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withNoContent());
        server.expect(request -> {
                    assertThat(request.getURI().toString()).isEqualTo("http://loki:3100/loki/api/v1/push");
                    recoveredBody.set(request.getBody().toString());
                })
                .andRespond(withNoContent());

        PublicEventLogPublisher publisher = new PublicEventLogPublisher(
                new ObjectMapper(),
                builder,
                "http://loki:3100/loki/api/v1/push",
                false
        );
        EvTelemetryMetrics metrics = new EvTelemetryMetrics(new SimpleMeterRegistry(), publisher);

        // Idle (0 sessions) -> 0 Campus Energy summaries
        metrics.maybePublishCampusSummary(20_000L, 1800.0, 200.0, 1600.0, 0);
        assertThat(publisher.getConsecutiveFlushFailures()).isZero();

        // Active (1 session) -> emits 1 summary (default 10s interval)
        metrics.maybePublishCampusSummary(20_000L, 1800.0, 200.0, 1600.0, 1);
        // Within 10s -> rate-limited
        metrics.maybePublishCampusSummary(25_000L, 1850.0, 220.0, 1630.0, 1);
        // After 10s with identical signature (<30s dedup) -> deduplicated
        metrics.maybePublishCampusSummary(32_000L, 1800.0, 200.0, 1600.0, 1);

        // First flush fails
        publisher.flushBatch();
        assertThat(publisher.getConsecutiveFlushFailures()).isEqualTo(1);

        // After 10s with changed values -> emits 2nd summary; flush succeeds & queues recovery event
        metrics.maybePublishCampusSummary(35_000L, 1920.0, 250.0, 1670.0, 1);
        publisher.flushBatch();
        assertThat(publisher.getConsecutiveFlushFailures()).isZero();
        assertThat(publisher.getLastFlushSuccessAt()).isNotNull();

        // Third flush delivers the recovery event
        publisher.flushBatch();
        server.verify();
        assertThat(recoveredBody.get()).contains("Loki event stream recovered after 1 failed flush attempt(s).");
    }

    @Test
    void sendsBasicAuthHeaderWhenCloudCredentialsAreConfigured() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        String expectedAuth = "Basic " + Base64.getEncoder()
                .encodeToString("123456:glc_test_write_token".getBytes(StandardCharsets.UTF_8));

        server.expect(requestTo("https://logs-prod.grafana.net/loki/api/v1/push"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, expectedAuth))
                .andRespond(withNoContent());

        PublicEventLogPublisher publisher = new PublicEventLogPublisher(
                new ObjectMapper(),
                builder,
                "https://logs-prod.grafana.net/loki/api/v1/push",
                "123456",
                "glc_test_write_token",
                false
        );

        assertThat(publisher.isEnabled()).isTrue();
        assertThat(publisher.isBasicAuthEnabled()).isTrue();
        assertThat(publisher.hasConfigurationError()).isFalse();

        publisher.publish(Channel.SYSTEM_HEALTH, Level.INFO, "Cloud Loki push verification.");
        publisher.flushBatch();
        server.verify();
    }

    @Test
    void omitsAuthorizationHeaderForUnauthenticatedLocalLoki() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        server.expect(requestTo("http://loki:3100/loki/api/v1/push"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(headerDoesNotExist(HttpHeaders.AUTHORIZATION))
                .andRespond(withNoContent());

        PublicEventLogPublisher publisher = new PublicEventLogPublisher(
                new ObjectMapper(),
                builder,
                "http://loki:3100/loki/api/v1/push",
                "",
                "",
                false
        );

        assertThat(publisher.isEnabled()).isTrue();
        assertThat(publisher.isBasicAuthEnabled()).isFalse();
        assertThat(publisher.hasConfigurationError()).isFalse();

        publisher.publish(Channel.CAMPUS_ENERGY, Level.INFO, "Local Loki push verification.");
        publisher.flushBatch();
        server.verify();
    }

    @Test
    void failsSafelyWhenCloudLokiCredentialsArePartiallyConfigured() {
        PublicEventLogPublisher missingToken = new PublicEventLogPublisher(
                new ObjectMapper(),
                RestClient.builder(),
                "https://logs-prod.grafana.net/loki/api/v1/push",
                "123456",
                "",
                false
        );
        assertThat(missingToken.isEnabled()).isFalse();
        assertThat(missingToken.isBasicAuthEnabled()).isFalse();
        assertThat(missingToken.hasConfigurationError()).isTrue();
        missingToken.publish(Channel.SYSTEM_HEALTH, Level.INFO, "Should be dropped safely.");
        missingToken.flushBatch();

        PublicEventLogPublisher missingUsername = new PublicEventLogPublisher(
                new ObjectMapper(),
                RestClient.builder(),
                "https://logs-prod.grafana.net/loki/api/v1/push",
                "   ",
                "glc_test_write_token",
                false
        );
        assertThat(missingUsername.isEnabled()).isFalse();
        assertThat(missingUsername.isBasicAuthEnabled()).isFalse();
        assertThat(missingUsername.hasConfigurationError()).isTrue();
        missingUsername.publish(Channel.SYSTEM_HEALTH, Level.INFO, "Should be dropped safely.");
        missingUsername.flushBatch();
    }
}
