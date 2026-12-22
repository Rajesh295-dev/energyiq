package com.energyiq.core.ai;

import com.energyiq.core.config.CorrelationIdFilter;
import com.energyiq.core.health.ServiceHealthSnapshot;
import com.energyiq.core.health.ServiceStatus;
import java.time.Instant;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

@Component
public class AiEngineClient {
    private static final Logger log = LoggerFactory.getLogger(AiEngineClient.class);
    private final RestClient restClient;

    public AiEngineClient(RestClient aiEngineRestClient) {
        this.restClient = aiEngineRestClient;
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
            long latencyMs = elapsedMs(startNanos);
            if (body == null || !"ai-engine".equals(body.get("service"))) {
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
            long latencyMs = elapsedMs(startNanos);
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

    private long elapsedMs(long startNanos) {
        return Math.max(0L, (System.nanoTime() - startNanos) / 1_000_000L);
    }
}
