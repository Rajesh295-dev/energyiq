package com.energyiq.core.ai;

import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Proxies Phase 4–5 forecasting, anomaly-detection, optimization, and bounded Agentic Advisor
 * requests to internal `ai-engine` with correlation-ID propagation, session scoping, and graceful
 * `DEGRADED` fallback.
 */
@RestController
@RequestMapping("/api/v1/ai")
public class AiIntelligenceController {

    private final AiEngineClient aiEngineClient;

    public AiIntelligenceController(AiEngineClient aiEngineClient) {
        this.aiEngineClient = aiEngineClient;
    }

    @PostMapping("/forecast")
    public Map<String, Object> forecast(@RequestBody Map<String, Object> request) {
        if (request == null || request.isEmpty()) {
            throw new IllegalArgumentException("Forecast request body is required.");
        }
        return aiEngineClient.forecast(request);
    }

    @PostMapping("/anomalies")
    public Map<String, Object> detectAnomalies(@RequestBody Map<String, Object> request) {
        if (request == null || request.isEmpty()) {
            throw new IllegalArgumentException("Anomaly detection request body is required.");
        }
        return aiEngineClient.detectAnomalies(request);
    }

    @PostMapping("/optimize")
    public Map<String, Object> optimize(@RequestBody Map<String, Object> request) {
        if (request == null || request.isEmpty()) {
            throw new IllegalArgumentException("Optimization request body is required.");
        }
        return aiEngineClient.optimize(request);
    }

    @GetMapping("/tools")
    public Map<String, Object> listTools() {
        return aiEngineClient.getMcpTools();
    }

    @PostMapping("/advisor/chat")
    public Map<String, Object> advisorChat(
            @RequestBody Map<String, Object> request,
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId
    ) {
        if (request == null || request.isEmpty()) {
            throw new IllegalArgumentException("Advisor chat request body is required.");
        }
        Map<String, Object> scoped = new LinkedHashMap<>(request);
        if (sessionId != null && !sessionId.isBlank()) {
            scoped.put("sessionId", sessionId);
        }
        return aiEngineClient.advisorChat(scoped);
    }
}
