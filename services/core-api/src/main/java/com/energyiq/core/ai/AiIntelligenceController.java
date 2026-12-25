package com.energyiq.core.ai;

import com.energyiq.core.security.VisitorSessionAuthService;
import java.util.LinkedHashMap;
import java.util.Map;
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

    private final AiEngineClient aiEngineClient;
    private final AdvisorProposalService proposalService;
    private final VisitorSessionAuthService sessionAuthService;

    public AiIntelligenceController(
            AiEngineClient aiEngineClient,
            AdvisorProposalService proposalService,
            VisitorSessionAuthService sessionAuthService
    ) {
        this.aiEngineClient = aiEngineClient;
        this.proposalService = proposalService;
        this.sessionAuthService = sessionAuthService;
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
