package com.energyiq.core.observability;

import com.energyiq.core.observability.PrivateMetricsRelayService.RelayResult;
import com.energyiq.core.observability.PrivateMetricsRelayService.RelayStatus;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Exposes isolated Prometheus text endpoints relaying private AI Engine and PostgreSQL catalog
 * metrics when {@code PRIVATE_METRICS_RELAY_ENABLED=true}. Protected exclusively by Bearer
 * {@code OBSERVABILITY_SCRAPE_TOKEN} in {@code OriginAuthFilter} when origin auth is enabled.
 *
 * <p>Note: in cloud mode, scraping {@code /internal/observability/postgres/metrics} as logical
 * {@code job="postgres-exporter"} is backed by this Core API relay, not an independent exporter.
 */
@RestController
@RequestMapping("/internal/observability")
public class PrivateMetricsRelayController {
    private static final MediaType PROMETHEUS_TEXT_MEDIA_TYPE =
            MediaType.parseMediaType("text/plain; version=0.0.4; charset=utf-8");

    private final PrivateMetricsRelayService relayService;

    public PrivateMetricsRelayController(PrivateMetricsRelayService relayService) {
        this.relayService = relayService;
    }

    @GetMapping("/ai-engine/metrics")
    public ResponseEntity<String> aiEngineMetrics() {
        return toResponse("ai-engine", relayService.getAiEngineMetrics());
    }

    @GetMapping("/postgres/metrics")
    public ResponseEntity<String> postgresMetrics() {
        return toResponse("postgres", relayService.getPostgresMetrics());
    }

    private ResponseEntity<String> toResponse(String source, RelayResult result) {
        if (result.status() == RelayStatus.DISABLED) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .cacheControl(CacheControl.noStore())
                    .build();
        }
        if (result.status() == RelayStatus.UNAVAILABLE) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .cacheControl(CacheControl.noStore())
                    .header("X-EnergyIQ-Collection-Backend", "core-api-relay")
                    .header("X-EnergyIQ-Metrics-Source", source)
                    .header("X-EnergyIQ-Collection-State", "UNAVAILABLE")
                    .contentType(MediaType.TEXT_PLAIN)
                    .body("# upstream " + source + " metrics unavailable or stale\n");
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .header("X-EnergyIQ-Collection-Backend", "core-api-relay")
                .header("X-EnergyIQ-Metrics-Source", source)
                .header("X-EnergyIQ-Collection-State", "FRESH")
                .header("X-EnergyIQ-Collected-At", result.collectedAt().toString())
                .contentType(PROMETHEUS_TEXT_MEDIA_TYPE)
                .body(result.payload());
    }
}
