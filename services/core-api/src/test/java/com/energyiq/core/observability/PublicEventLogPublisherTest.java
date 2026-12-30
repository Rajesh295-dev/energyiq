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
import com.sun.net.httpserver.HttpServer;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.client.response.MockRestResponseCreators;
import org.springframework.web.client.ResourceAccessException;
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

    @Test
    void configuresCloudFriendlyDefaultTimeoutsAndClampsCustomValues() {
        PublicEventLogPublisher defaults = new PublicEventLogPublisher(
                new ObjectMapper(),
                RestClient.builder(),
                "https://logs-prod.grafana.net/loki/api/v1/push",
                "123456",
                "glc_test_write_token",
                true
        );
        assertThat(defaults.getConnectTimeoutMs()).isEqualTo(2000);
        assertThat(defaults.getReadTimeoutMs()).isEqualTo(5000);

        PublicEventLogPublisher custom = new PublicEventLogPublisher(
                new ObjectMapper(),
                RestClient.builder(),
                "https://logs-prod.grafana.net/loki/api/v1/push",
                "123456",
                "glc_test_write_token",
                true,
                3500,
                7500,
                15_000L
        );
        assertThat(custom.getConnectTimeoutMs()).isEqualTo(3500);
        assertThat(custom.getReadTimeoutMs()).isEqualTo(7500);

        PublicEventLogPublisher invalidUrl = new PublicEventLogPublisher(
                new ObjectMapper(),
                RestClient.builder(),
                "not-a-valid-url",
                "",
                "",
                true
        );
        assertThat(invalidUrl.isEnabled()).isFalse();
        assertThat(invalidUrl.hasConfigurationError()).isTrue();
    }

    @Test
    void tracksDeliveredAndDroppedCountersAndClassifiesFailuresWithoutLeakingSecrets() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        // 1st flush -> 401 Unauthorized (must record httpStatus=401, never body/header/URL)
        server.expect(requestTo("https://logs-prod.grafana.net/loki/api/v1/push"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(MockRestResponseCreators.withStatus(HttpStatus.UNAUTHORIZED)
                        .body("secret-response-body-do-not-log"));
        // 2nd flush -> SocketTimeoutException wrapped in ResourceAccessException
        server.expect(requestTo("https://logs-prod.grafana.net/loki/api/v1/push"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(request -> {
                    throw new ResourceAccessException(
                            "https://logs-prod.grafana.net/loki/api/v1/push?token=supersecret",
                            new SocketTimeoutException("Read timed out")
                    );
                });
        // 3rd flush -> 204 No Content
        server.expect(requestTo("https://logs-prod.grafana.net/loki/api/v1/push"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withNoContent());

        PublicEventLogPublisher publisher = new PublicEventLogPublisher(
                new ObjectMapper(),
                builder,
                "https://logs-prod.grafana.net/loki/api/v1/push",
                "123456",
                "glc_test_write_token",
                false,
                2000,
                5000,
                60_000L
        );

        // Overflow bounded queue (256) by 4 events -> droppedEvents == 4
        for (int i = 0; i < 260; i++) {
            publisher.publish(Channel.SYSTEM_HEALTH, Level.INFO, "Event " + i);
        }
        assertThat(publisher.getDroppedEvents()).isEqualTo(4);

        publisher.flushBatch();
        assertThat(publisher.getConsecutiveFlushFailures()).isEqualTo(1);
        assertThat(publisher.getTotalFailedFlushes()).isEqualTo(1);
        assertThat(publisher.getLastFailureReason()).isEqualTo("httpStatus=401");

        publisher.flushBatch();
        assertThat(publisher.getConsecutiveFlushFailures()).isEqualTo(2);
        assertThat(publisher.getTotalFailedFlushes()).isEqualTo(2);
        assertThat(publisher.getLastFailureReason())
                .isEqualTo("exception=ResourceAccessException(SocketTimeoutException)");
        assertThat(publisher.getLastFailureReason()).doesNotContain("supersecret");
        assertThat(publisher.getLastFailureReason()).doesNotContain("logs-prod.grafana.net");

        publisher.flushBatch();
        assertThat(publisher.getConsecutiveFlushFailures()).isZero();
        assertThat(publisher.getSuccessfulFlushes()).isEqualTo(1);
        assertThat(publisher.getDeliveredEvents()).isEqualTo(32);
        server.verify();
    }

    @Test
    void runFlushSafelyPreventsUnexpectedExceptionsFromEscapingScheduler() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("http://loki:3100/loki/api/v1/push"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(request -> {
                    throw new IllegalStateException("unexpected boom");
                });
        server.expect(requestTo("http://loki:3100/loki/api/v1/push"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withNoContent());

        PublicEventLogPublisher publisher = new PublicEventLogPublisher(
                new ObjectMapper(),
                builder,
                "http://loki:3100/loki/api/v1/push",
                false
        );

        publisher.publish(Channel.SYSTEM_HEALTH, Level.INFO, "First event");
        publisher.runFlushSafely();
        assertThat(publisher.getConsecutiveFlushFailures()).isEqualTo(1);
        assertThat(publisher.getLastFailureReason()).isEqualTo("exception=IllegalStateException");

        publisher.publish(Channel.SYSTEM_HEALTH, Level.INFO, "Second event");
        publisher.runFlushSafely();
        assertThat(publisher.getConsecutiveFlushFailures()).isZero();
        assertThat(publisher.getSuccessfulFlushes()).isEqualTo(1);
        assertThat(publisher.getDeliveredEvents()).isEqualTo(1);
        server.verify();
    }

    @Test
    void deliversBatchToExactFullPushPathOverHttp() throws IOException {
        AtomicReference<String> receivedPath = new AtomicReference<>("");
        AtomicReference<String> receivedMethod = new AtomicReference<>("");
        AtomicReference<String> receivedAuth = new AtomicReference<>("");
        AtomicReference<String> receivedContentType = new AtomicReference<>("");
        AtomicReference<String> receivedBody = new AtomicReference<>("");
        AtomicInteger hits = new AtomicInteger(0);

        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/loki/api/v1/push", exchange -> {
            hits.incrementAndGet();
            receivedPath.set(exchange.getRequestURI().getPath());
            receivedMethod.set(exchange.getRequestMethod());
            receivedAuth.set(exchange.getRequestHeaders().getFirst(HttpHeaders.AUTHORIZATION));
            receivedContentType.set(exchange.getRequestHeaders().getFirst(HttpHeaders.CONTENT_TYPE));
            receivedBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            exchange.sendResponseHeaders(204, -1);
            exchange.close();
        });
        server.start();
        try {
            int port = server.getAddress().getPort();
            String fullUrl = "http://127.0.0.1:" + port + "/loki/api/v1/push";
            String expectedAuth = "Basic " + Base64.getEncoder()
                    .encodeToString("999001:synthetic-token-value".getBytes(StandardCharsets.UTF_8));

            PublicEventLogPublisher publisher = new PublicEventLogPublisher(
                    new ObjectMapper(),
                    RestClient.builder(),
                    fullUrl,
                    "999001",
                    "synthetic-token-value",
                    true,
                    2000,
                    5000,
                    30_000L
            );

            publisher.publish(Channel.EV_OPERATIONS, Level.INFO, "Integration push check.");
            publisher.flushBatch();

            assertThat(hits.get()).isEqualTo(1);
            assertThat(receivedPath.get()).isEqualTo("/loki/api/v1/push");
            assertThat(receivedMethod.get()).isEqualTo("POST");
            assertThat(receivedAuth.get()).isEqualTo(expectedAuth);
            assertThat(receivedContentType.get()).contains("application/json");
            assertThat(receivedBody.get()).contains("public_events");
            assertThat(receivedBody.get()).contains("ev-operations");
            assertThat(receivedBody.get()).contains("Integration push check.");
            assertThat(publisher.getSuccessfulFlushes()).isEqualTo(1);
            assertThat(publisher.getDeliveredEvents()).isEqualTo(1);
            assertThat(publisher.getDroppedEvents()).isZero();
        } finally {
            server.stop(0);
        }
    }
}
