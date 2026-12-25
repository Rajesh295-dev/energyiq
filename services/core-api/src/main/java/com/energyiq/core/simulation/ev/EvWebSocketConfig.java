package com.energyiq.core.simulation.ev;

import com.energyiq.core.config.OriginAuthProperties;
import com.energyiq.core.security.VisitorSessionAuthService;
import com.energyiq.core.simulation.CampusSimulationService;
import java.net.URI;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.HandshakeInterceptor;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * Registers plain RFC 6455 WebSocket endpoint /ws/v1/simulation/campus?sessionId=<id> (ADR-0003).
 * Restricts origins strictly from energyiq.cors.allowed-origins (wildcard rejected) and validates
 * sessionId before HTTP upgrade.
 */
@Configuration
@EnableWebSocket
public class EvWebSocketConfig implements WebSocketConfigurer {
    private final EvTelemetryWebSocketHandler handler;
    private final OriginAuthProperties originAuthProperties;
    private final VisitorSessionAuthService sessionAuthService;
    private final String[] allowedOrigins;

    public EvWebSocketConfig(
            EvTelemetryWebSocketHandler handler,
            OriginAuthProperties originAuthProperties,
            VisitorSessionAuthService sessionAuthService,
            @Value("${energyiq.cors.allowed-origins:}") String originsCsv
    ) {
        this.handler = handler;
        this.originAuthProperties = originAuthProperties;
        this.sessionAuthService = sessionAuthService;
        List<String> parsed = Arrays.stream(originsCsv.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty() && !"*".equals(s))
                .toList();
        this.allowedOrigins = parsed.toArray(String[]::new);
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        var registration = registry.addHandler(handler, "/ws/v1/simulation/campus")
                .addInterceptors(
                        new OriginAuthHandshakeInterceptor(originAuthProperties),
                        new SessionIdHandshakeInterceptor(sessionAuthService)
                );
        if (allowedOrigins.length > 0) {
            registration.setAllowedOrigins(allowedOrigins);
        }
    }

    static final class OriginAuthHandshakeInterceptor implements HandshakeInterceptor {
        private final OriginAuthProperties properties;

        OriginAuthHandshakeInterceptor(OriginAuthProperties properties) {
            this.properties = properties;
        }

        @Override
        public boolean beforeHandshake(
                ServerHttpRequest request,
                ServerHttpResponse response,
                WebSocketHandler wsHandler,
                Map<String, Object> attributes
        ) {
            if (!properties.getOriginAuth().isEnabled()) {
                return true;
            }
            String provided = request.getHeaders().getFirst(properties.getOriginAuth().getHeaderName());
            if (!properties.matchesSecret(provided)) {
                response.setStatusCode(HttpStatus.UNAUTHORIZED);
                return false;
            }
            return true;
        }

        @Override
        public void afterHandshake(
                ServerHttpRequest request,
                ServerHttpResponse response,
                WebSocketHandler wsHandler,
                Exception exception
        ) {}
    }

    static final class SessionIdHandshakeInterceptor implements HandshakeInterceptor {
        private final VisitorSessionAuthService sessionAuthService;

        SessionIdHandshakeInterceptor(VisitorSessionAuthService sessionAuthService) {
            this.sessionAuthService = sessionAuthService;
        }

        @Override
        public boolean beforeHandshake(
                ServerHttpRequest request,
                ServerHttpResponse response,
                WebSocketHandler wsHandler,
                Map<String, Object> attributes
        ) {
            URI uri = request.getURI();
            String raw = UriComponentsBuilder.fromUri(uri).build().getQueryParams().getFirst("sessionId");
            if (raw == null || raw.isBlank()) {
                return false;
            }
            try {
                String normalized = CampusSimulationService.normalizeSessionId(raw);
                if (normalized == null) {
                    return false;
                }
                String token = request.getHeaders().getFirst(VisitorSessionAuthService.SESSION_TOKEN_HEADER);
                if (token != null && !token.isBlank()) {
                    if (!sessionAuthService.isWebSocketAuthorized(normalized, token)) {
                        response.setStatusCode(HttpStatus.UNAUTHORIZED);
                        return false;
                    }
                    attributes.put(EvTelemetryWebSocketHandler.WS_AUTH_ATTR, Boolean.TRUE);
                } else {
                    // Native browser WebSocket cannot attach custom HTTP headers;
                    // defer to first-frame AUTH before sending any telemetry.
                    attributes.put(EvTelemetryWebSocketHandler.WS_AUTH_ATTR, Boolean.FALSE);
                }
                attributes.put(EvTelemetryWebSocketHandler.SESSION_ID_ATTR, normalized);
                return true;
            } catch (IllegalArgumentException ex) {
                return false;
            }
        }

        @Override
        public void afterHandshake(
                ServerHttpRequest request,
                ServerHttpResponse response,
                WebSocketHandler wsHandler,
                Exception exception
        ) {}
    }
}
