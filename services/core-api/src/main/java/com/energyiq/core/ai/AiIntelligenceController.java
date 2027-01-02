package com.energyiq.core.ai;

import com.energyiq.core.ai.AiIntelligenceDtos.AnomalyRequestDto;
import com.energyiq.core.ai.AiIntelligenceDtos.ForecastRequestDto;
import com.energyiq.core.ai.AiIntelligenceDtos.OptimizationRequestDto;
import com.energyiq.core.config.CorrelationIdFilter;
import com.energyiq.core.security.VisitorSessionAuthService;
import com.energyiq.core.simulation.CampusSimulationService;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpClient.Redirect;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

/**
 * Proxies Phase 4–5 forecasting, anomaly-detection, optimization, and bounded Agentic Advisor
 * requests to internal `ai-engine`, and manages authoritative Phase 8A server-enforced action
 * proposal lifecycle (create / get / approve / dismiss) bound to X-Session-Token.
 */
@RestController
@RequestMapping("/api/v1/ai")
public class AiIntelligenceController {
    private static final Logger log = LoggerFactory.getLogger(AiIntelligenceController.class);
    private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() {};

    private final AiEngineClient aiEngineClient;
    private final AdvisorProposalService proposalService;
    private final VisitorSessionAuthService sessionAuthService;
    private final ObjectMapper objectMapper;
    private final CampusSimulationService simulationService;
    private final URI advisorStreamUri;
    private final HttpClient streamHttpClient;

    public AiIntelligenceController(
            AiEngineClient aiEngineClient,
            AdvisorProposalService proposalService,
            VisitorSessionAuthService sessionAuthService
    ) {
        this(
                aiEngineClient,
                proposalService,
                sessionAuthService,
                new ObjectMapper().findAndRegisterModules(),
                null,
                "http://127.0.0.1:8000"
        );
    }

    @Autowired
    public AiIntelligenceController(
            AiEngineClient aiEngineClient,
            AdvisorProposalService proposalService,
            VisitorSessionAuthService sessionAuthService,
            ObjectMapper objectMapper,
            CampusSimulationService simulationService,
            @Value("${energyiq.ai-engine.base-url:http://127.0.0.1:8000}") String aiEngineBaseUrl
    ) {
        this.aiEngineClient = aiEngineClient;
        this.proposalService = proposalService;
        this.sessionAuthService = sessionAuthService;
        this.objectMapper = objectMapper;
        this.simulationService = simulationService;
        this.advisorStreamUri = buildStreamUri(aiEngineBaseUrl);
        this.streamHttpClient = HttpClient.newBuilder()
                // Pin HTTP/1.1: Uvicorn drops POST request bodies on cleartext HTTP/2 (h2c) upgrade headers.
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(3))
                .followRedirects(Redirect.NEVER)
                .build();
    }

    private static URI buildStreamUri(String baseUrl) {
        String trimmed = (baseUrl == null || baseUrl.isBlank()) ? "http://127.0.0.1:8000" : baseUrl.trim();
        while (trimmed.endsWith("/")) {
            trimmed = trimmed.substring(0, trimmed.length() - 1);
        }
        return URI.create(trimmed + "/api/v1/advisor/chat/stream");
    }

    @PostMapping("/forecast")
    public Map<String, Object> forecast(
            @Valid @RequestBody ForecastRequestDto request,
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId,
            @RequestHeader(value = VisitorSessionAuthService.SESSION_TOKEN_HEADER, required = false)
            String sessionToken
    ) {
        sessionAuthService.verifyAccessIfRegistered(sessionId, sessionToken, "ai_forecast");
        return aiEngineClient.forecast(objectMapper.convertValue(request, MAP_TYPE));
    }

    @PostMapping("/anomalies")
    public Map<String, Object> detectAnomalies(
            @Valid @RequestBody AnomalyRequestDto request,
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId,
            @RequestHeader(value = VisitorSessionAuthService.SESSION_TOKEN_HEADER, required = false)
            String sessionToken
    ) {
        sessionAuthService.verifyAccessIfRegistered(sessionId, sessionToken, "ai_anomalies");
        return aiEngineClient.detectAnomalies(objectMapper.convertValue(request, MAP_TYPE));
    }

    @PostMapping("/optimize")
    public Map<String, Object> optimize(
            @Valid @RequestBody OptimizationRequestDto request,
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId,
            @RequestHeader(value = VisitorSessionAuthService.SESSION_TOKEN_HEADER, required = false)
            String sessionToken
    ) {
        sessionAuthService.verifyAccessIfRegistered(sessionId, sessionToken, "ai_optimize");
        return aiEngineClient.optimize(objectMapper.convertValue(request, MAP_TYPE));
    }

    @GetMapping("/tools")
    public Map<String, Object> listTools() {
        return aiEngineClient.getMcpTools();
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> buildScopedAdvisorRequest(Map<String, Object> request, String sessionId) {
        Map<String, Object> scoped = new LinkedHashMap<>(request);
        if (sessionId != null && !sessionId.isBlank()) {
            scoped.put("sessionId", sessionId);
            if (simulationService != null) {
                var fc = simulationService.getAdvisorForecastContext(sessionId);
                Map<String, Object> ctx = scoped.get("context") instanceof Map<?, ?> existingCtx
                        ? new LinkedHashMap<>((Map<String, Object>) existingCtx)
                        : new LinkedHashMap<>();
                ctx.put("simulatedLocalDate", fc.simulatedLocalDate());
                ctx.put("timezone", fc.timezone());
                ctx.put("timeOfDayMinutes", fc.timeOfDayMinutes());
                ctx.put("recentDemandKw", fc.recentDemandKw());
                ctx.put("recentDemandTimestamps", fc.recentDemandTimestamps());
                ctx.put("historyTimestepMinutes", fc.historyTimestepMinutes());
                if (fc.historyInvalidatedReason() != null) {
                    ctx.put("historyInvalidatedReason", fc.historyInvalidatedReason());
                }
                scoped.put("context", ctx);
            }
        }
        return scoped;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> attachManagedProposal(
            Map<String, Object> response,
            String sessionId,
            String sessionToken
    ) {
        Object rawProposalObj = response.get("actionProposal");
        if (rawProposalObj instanceof Map<?, ?> rawProposal && !rawProposal.isEmpty()) {
            if (sessionId != null && !sessionId.isBlank() && sessionToken != null && !sessionToken.isBlank()) {
                String tokenHash = sessionAuthService.requireAuthorizedTokenHash(
                        sessionId, sessionToken, "proposal_register");
                Map<String, Object> managed = proposalService.registerProposalFromAdvisor(
                        sessionId, tokenHash, (Map<String, Object>) rawProposal);
                response.put("actionProposal", managed);
            } else {
                response.put("actionProposal", null);
            }
        }
        return response;
    }

    @PostMapping("/advisor/chat")
    public Map<String, Object> advisorChat(
            @RequestBody Map<String, Object> request,
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId,
            @RequestHeader(value = VisitorSessionAuthService.SESSION_TOKEN_HEADER, required = false)
            String sessionToken
    ) {
        if (request == null || request.isEmpty()) {
            throw new IllegalArgumentException("Advisor chat request body is required.");
        }
        sessionAuthService.verifyAccessIfRegistered(sessionId, sessionToken, "advisor_chat");
        Map<String, Object> scoped = buildScopedAdvisorRequest(request, sessionId);
        Map<String, Object> response = new LinkedHashMap<>(aiEngineClient.advisorChat(scoped));
        return attachManagedProposal(response, sessionId, sessionToken);
    }

    @PostMapping(value = "/advisor/chat/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public ResponseEntity<StreamingResponseBody> advisorChatStream(
            @RequestBody Map<String, Object> request,
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId,
            @RequestHeader(value = VisitorSessionAuthService.SESSION_TOKEN_HEADER, required = false)
            String sessionToken
    ) {
        if (request == null || request.isEmpty()) {
            throw new IllegalArgumentException("Advisor chat request body is required.");
        }
        sessionAuthService.verifyAccessIfRegistered(sessionId, sessionToken, "advisor_chat");
        Map<String, Object> scoped = buildScopedAdvisorRequest(request, sessionId);
        String correlationId = MDC.get(CorrelationIdFilter.MDC_KEY);

        StreamingResponseBody body = outputStream -> {
            byte[] payloadBytes = objectMapper.writeValueAsBytes(scoped);
            HttpRequest.Builder reqBuilder = HttpRequest.newBuilder(advisorStreamUri)
                    .timeout(Duration.ofSeconds(40))
                    .header("Content-Type", MediaType.APPLICATION_JSON_VALUE)
                    .header("Accept", MediaType.TEXT_EVENT_STREAM_VALUE)
                    .POST(HttpRequest.BodyPublishers.ofByteArray(payloadBytes));
            if (correlationId != null && !correlationId.isBlank()) {
                reqBuilder.header(CorrelationIdFilter.HEADER, correlationId);
            }

            boolean emittedToolOrContent = false;
            try {
                HttpResponse<InputStream> upstream = streamHttpClient.send(
                        reqBuilder.build(), HttpResponse.BodyHandlers.ofInputStream());
                if (upstream.statusCode() >= 400) {
                    log.warn("AI engine /api/v1/advisor/chat/stream returned status={}; falling back to non-streaming",
                            upstream.statusCode());
                    try (InputStream ignored = upstream.body()) {
                        writeFallbackDoneSse(outputStream, scoped, sessionId, sessionToken);
                    }
                    return;
                }
                try (InputStream is = upstream.body();
                        BufferedReader reader = new BufferedReader(
                                new InputStreamReader(is, StandardCharsets.UTF_8))) {
                    String currentEvent = "";
                    String line;
                    while ((line = reader.readLine()) != null) {
                        if (line.startsWith("event:")) {
                            currentEvent = line.substring(6).trim();
                            if ("tool".equals(currentEvent) || "token".equals(currentEvent)) {
                                emittedToolOrContent = true;
                            }
                            outputStream.write((line + "\n").getBytes(StandardCharsets.UTF_8));
                        } else if (line.startsWith("data:") && "done".equals(currentEvent)) {
                            String rawJson = line.substring(5).trim();
                            try {
                                Map<String, Object> doneObj = new LinkedHashMap<>(
                                        objectMapper.readValue(rawJson, MAP_TYPE));
                                attachManagedProposal(doneObj, sessionId, sessionToken);
                                String rewritten = "data: " + objectMapper.writeValueAsString(doneObj) + "\n";
                                outputStream.write(rewritten.getBytes(StandardCharsets.UTF_8));
                            } catch (Exception parseEx) {
                                log.warn("Failed rewriting Advisor SSE done event type={}",
                                        parseEx.getClass().getSimpleName());
                                outputStream.write((line + "\n").getBytes(StandardCharsets.UTF_8));
                            }
                        } else {
                            outputStream.write((line + "\n").getBytes(StandardCharsets.UTF_8));
                            if (line.isEmpty()) {
                                currentEvent = "";
                                outputStream.flush();
                            }
                        }
                    }
                    outputStream.flush();
                }
            } catch (IOException ioEx) {
                log.warn("Advisor SSE stream I/O ended type={} emitted={}",
                        ioEx.getClass().getSimpleName(), emittedToolOrContent);
                if (!emittedToolOrContent) {
                    try {
                        writeFallbackDoneSse(outputStream, scoped, sessionId, sessionToken);
                    } catch (IOException ignored) {
                        // Client already disconnected
                    }
                }
            } catch (Exception ex) {
                log.warn("AI engine /api/v1/advisor/chat/stream failed type={} emitted={}",
                        ex.getClass().getSimpleName(), emittedToolOrContent);
                if (ex instanceof InterruptedException) {
                    Thread.currentThread().interrupt();
                }
                try {
                    if (!emittedToolOrContent) {
                        writeFallbackDoneSse(outputStream, scoped, sessionId, sessionToken);
                    } else {
                        String errSse = "event: error\ndata: {\"code\":\"STREAM_INTERRUPTED\","
                                + "\"message\":\"Advisor stream interrupted after partial response.\"}\n\n";
                        outputStream.write(errSse.getBytes(StandardCharsets.UTF_8));
                        outputStream.flush();
                    }
                } catch (IOException ignored) {
                    // Client already disconnected
                }
            }
        };

        return ResponseEntity.ok()
                .contentType(MediaType.TEXT_EVENT_STREAM)
                .header("Cache-Control", "no-cache, no-transform")
                .header("X-Accel-Buffering", "no")
                .body(body);
    }

    private void writeFallbackDoneSse(
            java.io.OutputStream outputStream,
            Map<String, Object> scopedRequest,
            String sessionId,
            String sessionToken
    ) throws IOException {
        Map<String, Object> fallback = new LinkedHashMap<>(aiEngineClient.advisorChat(scopedRequest));
        fallback.putIfAbsent("inferenceMode", "non_streaming");
        attachManagedProposal(fallback, sessionId, sessionToken);
        String sse = "event: done\ndata: " + objectMapper.writeValueAsString(fallback) + "\n\n";
        outputStream.write(sse.getBytes(StandardCharsets.UTF_8));
        outputStream.flush();
    }

    @GetMapping("/proposals/{proposalId}")
    public Map<String, Object> getProposal(
            @PathVariable String proposalId,
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId,
            @RequestHeader(value = VisitorSessionAuthService.SESSION_TOKEN_HEADER, required = false)
            String sessionToken
    ) {
        return proposalService.getProposal(proposalId, sessionId, sessionToken);
    }

    @PostMapping("/proposals/{proposalId}/approve")
    @SuppressWarnings("unchecked")
    public Map<String, Object> approveProposal(
            @PathVariable String proposalId,
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId,
            @RequestHeader(value = VisitorSessionAuthService.SESSION_TOKEN_HEADER, required = false)
            String sessionToken,
            @RequestBody(required = false) Map<String, Object> body
    ) {
        Map<String, Object> payload = null;
        boolean strictSequence = false;
        if (body != null) {
            if (body.get("payload") instanceof Map<?, ?> p) {
                payload = (Map<String, Object>) p;
            }
            if (Boolean.TRUE.equals(body.get("strictSequence"))) {
                strictSequence = true;
            }
        }
        return proposalService.approveProposal(proposalId, sessionId, sessionToken, payload, strictSequence);
    }

    @PostMapping("/proposals/{proposalId}/dismiss")
    public Map<String, Object> dismissProposal(
            @PathVariable String proposalId,
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId,
            @RequestHeader(value = VisitorSessionAuthService.SESSION_TOKEN_HEADER, required = false)
            String sessionToken
    ) {
        return proposalService.dismissProposal(proposalId, sessionId, sessionToken);
    }
}
