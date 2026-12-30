package com.energyiq.core.ai;

import com.energyiq.core.ai.AiIntelligenceDtos.AnomalyRequestDto;
import com.energyiq.core.ai.AiIntelligenceDtos.ForecastRequestDto;
import com.energyiq.core.ai.AiIntelligenceDtos.OptimizationRequestDto;
import com.energyiq.core.security.VisitorSessionAuthService;
import com.energyiq.core.simulation.CampusSimulationService;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Proxies Phase 4–5 forecasting, anomaly-detection, optimization, and bounded Agentic Advisor
 * requests to internal `ai-engine`, and manages authoritative Phase 8A server-enforced action
 * proposal lifecycle (create / get / approve / dismiss) bound to X-Session-Token.
 */
@RestController
@RequestMapping("/api/v1/ai")
public class AiIntelligenceController {
    private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() {};

    private final AiEngineClient aiEngineClient;
    private final AdvisorProposalService proposalService;
    private final VisitorSessionAuthService sessionAuthService;
    private final ObjectMapper objectMapper;
    private final CampusSimulationService simulationService;

    public AiIntelligenceController(
            AiEngineClient aiEngineClient,
            AdvisorProposalService proposalService,
            VisitorSessionAuthService sessionAuthService
    ) {
        this(aiEngineClient, proposalService, sessionAuthService, new ObjectMapper().findAndRegisterModules(), null);
    }

    @Autowired
    public AiIntelligenceController(
            AiEngineClient aiEngineClient,
            AdvisorProposalService proposalService,
            VisitorSessionAuthService sessionAuthService,
            ObjectMapper objectMapper,
            CampusSimulationService simulationService
    ) {
        this.aiEngineClient = aiEngineClient;
        this.proposalService = proposalService;
        this.sessionAuthService = sessionAuthService;
        this.objectMapper = objectMapper;
        this.simulationService = simulationService;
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

    @PostMapping("/advisor/chat")
    @SuppressWarnings("unchecked")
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

        Map<String, Object> response = new LinkedHashMap<>(aiEngineClient.advisorChat(scoped));
        Object rawProposalObj = response.get("actionProposal");
        if (rawProposalObj instanceof Map<?, ?> rawProposal && !rawProposal.isEmpty()) {
            if (sessionId != null && !sessionId.isBlank() && sessionToken != null && !sessionToken.isBlank()) {
                String tokenHash = sessionAuthService.requireAuthorizedTokenHash(
                        sessionId, sessionToken, "proposal_register");
                Map<String, Object> managed = proposalService.registerProposalFromAdvisor(
                        sessionId, tokenHash, (Map<String, Object>) rawProposal);
                response.put("actionProposal", managed);
            } else {
                // Without a server-issued session credential, do not return an actionable proposal ID
                response.put("actionProposal", null);
            }
        }
        return response;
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
