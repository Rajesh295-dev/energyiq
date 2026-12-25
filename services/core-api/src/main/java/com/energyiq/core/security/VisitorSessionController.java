package com.energyiq.core.security;

import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Issues anonymous visitor session credentials (X-Session-Token) distinct from public X-Session-Id.
 */
@RestController
@RequestMapping("/api/v1/sessions")
public class VisitorSessionController {
    private final VisitorSessionAuthService sessionAuthService;

    public VisitorSessionController(VisitorSessionAuthService sessionAuthService) {
        this.sessionAuthService = sessionAuthService;
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> createSession(
            @RequestHeader(value = VisitorSessionAuthService.SESSION_ID_HEADER, required = false)
            String requestedSessionId
    ) {
        VisitorSessionAuthService.IssuedSession issued =
                sessionAuthService.issueSession(requestedSessionId);
        return ResponseEntity.ok()
                .header("Cache-Control", "no-store")
                .body(Map.of(
                        "sessionId", issued.sessionId(),
                        "sessionToken", issued.sessionToken(),
                        "expiresAt", issued.expiresAt().toString()
                ));
    }
}
