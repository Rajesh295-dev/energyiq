package com.energyiq.core.ai;

import com.energyiq.core.config.CorrelationIdFilter;
import com.energyiq.core.health.ServiceHealthSnapshot;
import com.energyiq.core.health.ServiceStatus;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

@Component
public class AiEngineClient {
    private static final Logger log = LoggerFactory.getLogger(AiEngineClient.class);
    private final RestClient restClient;
    private final Timer probeTimer;
    private final Counter probeErrors;

    public AiEngineClient(RestClient aiEngineRestClient) {
        this(aiEngineRestClient, null);
    }

    @Autowired
    public AiEngineClient(RestClient aiEngineRestClient, @Nullable MeterRegistry registry) {
        this.restClient = aiEngineRestClient;
        MeterRegistry effective = registry != null ? registry : new SimpleMeterRegistry();
        this.probeTimer = Timer.builder("energyiq.ai.engine.probe.duration")
                .description("AI Engine readiness probe duration")
                .publishPercentileHistogram(true)
                .register(effective);
        this.probeErrors = Counter.builder("energyiq.ai.engine.probe.errors.total")
                .description("AI Engine readiness probe failures")
                .register(effective);
    }

    public ServiceHealthSnapshot checkReadiness() {
        long startNanos = System.nanoTime();
        String correlationId = MDC.get(CorrelationIdFilter.MDC_KEY);
        try {
            RestClient.RequestHeadersSpec<?> req = restClient.get().uri("/health/ready");
            if (correlationId != null && !correlationId.isBlank()) {
                req = req.header(CorrelationIdFilter.HEADER, correlationId);
            }
            Map<String, Object> body = req.retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            long elapsedNanos = Math.max(0L, System.nanoTime() - startNanos);
            probeTimer.record(Duration.ofNanos(elapsedNanos));
            long latencyMs = elapsedNanos / 1_000_000L;
            if (body == null || !"ai-engine".equals(body.get("service"))) {
                probeErrors.increment();
                return new ServiceHealthSnapshot(
                        "ai-engine",
                        ServiceStatus.DEGRADED,
                        latencyMs,
                        Instant.now(),
                        "AI service returned an unexpected readiness payload."
                );
            }
            Object rawStatus = body.get("status");
            if (!"UP".equals(rawStatus)) {
                probeErrors.increment();
                return new ServiceHealthSnapshot(
                        "ai-engine",
                        ServiceStatus.DEGRADED,
                        latencyMs,
                        Instant.now(),
                        "AI service reported non-UP readiness state."
                );
            }
            Object stage = body.get("stage");
            String note = stage != null ? "Ready (" + stage + ")." : "Ready.";
            return new ServiceHealthSnapshot("ai-engine", ServiceStatus.UP, latencyMs, Instant.now(), note);
        } catch (RestClientException ex) {
            long elapsedNanos = Math.max(0L, System.nanoTime() - startNanos);
            probeTimer.record(Duration.ofNanos(elapsedNanos));
            probeErrors.increment();
            long latencyMs = elapsedNanos / 1_000_000L;
            log.warn("AI engine readiness probe failed type={}", ex.getClass().getSimpleName());
            return new ServiceHealthSnapshot(
                    "ai-engine",
                    ServiceStatus.DEGRADED,
                    latencyMs,
                    Instant.now(),
                    "AI service unavailable; core campus catalog remains operational."
            );
        }
    }

    public Map<String, Object> forecast(Map<String, Object> requestBody) {
        return postWithDegradedFallback("/api/v1/forecast", requestBody, "FORECAST_RESPONSE");
    }

    public Map<String, Object> detectAnomalies(Map<String, Object> requestBody) {
        return postWithDegradedFallback("/api/v1/anomalies", requestBody, "ANOMALY_RESPONSE");
    }

    public Map<String, Object> optimize(Map<String, Object> requestBody) {
        return postWithDegradedFallback("/api/v1/optimize", requestBody, "OPTIMIZATION_RESPONSE");
    }

    public Map<String, Object> advisorChat(Map<String, Object> requestBody) {
        String correlationId = MDC.get(CorrelationIdFilter.MDC_KEY);
        try {
            RestClient.RequestBodySpec req = restClient.post()
                    .uri("/api/v1/advisor/chat")
                    .contentType(MediaType.APPLICATION_JSON);
            if (correlationId != null && !correlationId.isBlank()) {
                req = req.header(CorrelationIdFilter.HEADER, correlationId);
            }
            Map<String, Object> body = req.body(requestBody)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            if (body != null) {
                return body;
            }
        } catch (RestClientException ex) {
            log.warn("AI engine /api/v1/advisor/chat call failed type={} (returning DEGRADED fallback)", ex.getClass().getSimpleName());
        }
        Map<String, Object> degraded = new LinkedHashMap<>();
        degraded.put("schemaVersion", "1.0.0");
        degraded.put("kind", "ADVISOR_RESPONSE");
        degraded.put("mode", "DETERMINISTIC_FALLBACK");
        degraded.put("model", "core-api-degraded-v1");
        degraded.put("fallbackReason", "AI_ENGINE_UNAVAILABLE");
        degraded.put("answer", "The AI Advisor service is currently unavailable. Live campus simulation, Assets, and Monitor telemetry remain operational.");
        degraded.put("citations", java.util.List.of());
        degraded.put("toolCalls", java.util.List.of());
        degraded.put("latencyMs", 0);
        degraded.put("checkedAt", Instant.now().toString());
        return degraded;
    }

    public Map<String, Object> getMcpTools() {
        String correlationId = MDC.get(CorrelationIdFilter.MDC_KEY);
        try {
            RestClient.RequestHeadersSpec<?> req = restClient.get().uri("/api/v1/mcp/tools");
            if (correlationId != null && !correlationId.isBlank()) {
                req = req.header(CorrelationIdFilter.HEADER, correlationId);
            }
            Map<String, Object> body = req.retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            if (body != null) {
                return body;
            }
        } catch (RestClientException ex) {
            log.warn("AI engine /api/v1/mcp/tools call failed type={}", ex.getClass().getSimpleName());
        }
        Map<String, Object> empty = new LinkedHashMap<>();
        empty.put("schemaVersion", "1.0.0");
        empty.put("provenanceDefault", "SIMULATED");
        empty.put("unitSystem", "SI");
        empty.put("tools", java.util.List.of());
        return empty;
    }

    private Map<String, Object> postWithDegradedFallback(
            String uri,
            Map<String, Object> requestBody,
            String kind
    ) {
        String correlationId = MDC.get(CorrelationIdFilter.MDC_KEY);
        try {
            RestClient.RequestBodySpec req = restClient.post()
                    .uri(uri)
                    .contentType(MediaType.APPLICATION_JSON);
            if (correlationId != null && !correlationId.isBlank()) {
                req = req.header(CorrelationIdFilter.HEADER, correlationId);
            }
            Map<String, Object> body = req.body(requestBody)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            if (body != null) {
                return body;
            }
        } catch (RestClientException ex) {
            log.warn("AI engine {} call failed type={} (returning DEGRADED fallback)", uri, ex.getClass().getSimpleName());
        }
        Map<String, Object> degraded = new LinkedHashMap<>();
        degraded.put("schemaVersion", "1.0.0");
        degraded.put("status", "DEGRADED");
        degraded.put("kind", kind);
        degraded.put("provenance", "OPTIMIZATION_RESPONSE".equals(kind) ? "OPTIMIZED_RECOMMENDATION" : "PREDICTED");
        degraded.put("unitSystem", "SI");
        degraded.put("message", "AI service unavailable; simulation and core campus operations remain active.");
        degraded.put("checkedAt", Instant.now().toString());
        return degraded;
    }
}
