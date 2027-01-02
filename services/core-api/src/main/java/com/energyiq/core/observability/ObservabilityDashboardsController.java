package com.energyiq.core.observability;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;

/**
 * Exposes public-safe Grafana OSS dashboard embed descriptors (fixed deterministic public-dashboard
 * paths with zero credentials, zero arbitrary PromQL queries, and private admin links kept separate).
 */
@RestController
@RequestMapping("/api/v1/system")
public class ObservabilityDashboardsController {

    public record PublicDashboardDescriptor(
            String id,
            String title,
            String category,
            String description,
            String publicPath
    ) {}

    public record ObservabilityDashboardsResponse(
            String schemaVersion,
            Instant checkedAt,
            boolean grafanaConfigured,
            boolean grafanaReachable,
            String publicBaseUrl,
            String theme,
            String privateAdminNote,
            List<PublicDashboardDescriptor> publicDashboards
    ) {}

    private static final List<PublicDashboardDescriptor> PUBLIC_DASHBOARDS = List.of(
            new PublicDashboardDescriptor(
                    "campus-energy",
                    "Campus Energy",
                    "Energy & Grid",
                    "Prometheus-backed global campus demand, solar PV generation, net grid import, and energy balance drift.",
                    "/public-dashboards/e1900001000040008000000000000001?kiosk&theme=dark"
            ),
            new PublicDashboardDescriptor(
                    "ev-operations",
                    "EV Operations",
                    "EV Fleet",
                    "Charging demand by hub, waiting queues, active vehicle states, arrivals, departures, and curtailments.",
                    "/public-dashboards/e1900002000040008000000000000002?kiosk&theme=dark"
            ),
            new PublicDashboardDescriptor(
                    "system-health",
                    "System Health",
                    "Platform SLA",
                    "Service availability, telemetry freshness, aggregate throughput/p95 latency, and active session concurrency.",
                    "/public-dashboards/e1900003000040008000000000000003?kiosk&theme=dark"
            ),
            new PublicDashboardDescriptor(
                    "ai-observability",
                    "AI Observability",
                    "LLMOps & AI",
                    "AI Engine request performance, provider-reported token usage, resource utilization, model availability, operations summary, and simulated optimization impact.",
                    "/public-dashboards/e1900004000040008000000000000004?kiosk&theme=dark"
            )
    );

    private final RestClient probeClient;
    private final boolean configured;
    private final String publicBaseUrl;

    @Autowired
    public ObservabilityDashboardsController(
            RestClient.Builder builder,
            @Value("${energyiq.observability.grafana-internal-url:}") String internalUrl,
            @Value("${energyiq.observability.grafana-public-base-url:http://127.0.0.1:3001}") String publicBaseUrl,
            @Value("${energyiq.observability.probe-timeout-ms:500}") long timeoutMs
    ) {
        this.publicBaseUrl = sanitizePublicBaseUrl(publicBaseUrl);
        if (internalUrl == null || internalUrl.isBlank()) {
            this.configured = false;
            this.probeClient = null;
        } else {
            this.configured = true;
            SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
            factory.setConnectTimeout(Duration.ofMillis(Math.max(100L, timeoutMs)));
            factory.setReadTimeout(Duration.ofMillis(Math.max(150L, timeoutMs)));
            this.probeClient = builder.baseUrl(internalUrl.trim()).requestFactory(factory).build();
        }
    }

    ObservabilityDashboardsController(boolean configured, RestClient probeClient, String publicBaseUrl) {
        this.configured = configured;
        this.probeClient = probeClient;
        this.publicBaseUrl = sanitizePublicBaseUrl(publicBaseUrl);
    }

    @GetMapping("/dashboards")
    public ObservabilityDashboardsResponse listPublicDashboards() {
        boolean reachable = configured && isGrafanaHealthy();
        return new ObservabilityDashboardsResponse(
                "1.0.0",
                Instant.now(),
                configured,
                reachable,
                publicBaseUrl,
                "dark",
                "Administrative Grafana access, Explore, and internal runtime dashboards (Spring Boot, Python AI Engine, PostgreSQL, WebSocket/Tick internals) require authentication on the private Grafana instance.",
                PUBLIC_DASHBOARDS
        );
    }

    private boolean isGrafanaHealthy() {
        if (probeClient == null) {
            return false;
        }
        try {
            Map<String, Object> res = probeClient.get()
                    .uri("/api/health")
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            return res != null && "ok".equalsIgnoreCase(String.valueOf(res.get("database")));
        } catch (RuntimeException ex) {
            return false;
        }
    }

    private static String sanitizePublicBaseUrl(String raw) {
        if (raw == null || raw.isBlank()) {
            return "http://127.0.0.1:3001";
        }
        String trimmed = raw.trim();
        while (trimmed.endsWith("/")) {
            trimmed = trimmed.substring(0, trimmed.length() - 1);
        }
        return trimmed;
    }
}
