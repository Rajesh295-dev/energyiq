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
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.ParameterizedTypeReference;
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
}
