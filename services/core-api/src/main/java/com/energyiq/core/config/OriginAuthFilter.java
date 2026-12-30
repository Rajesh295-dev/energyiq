package com.energyiq.core.config;

import com.energyiq.core.common.ErrorResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Enforces fail-closed server-side origin authentication on all API, WebSocket, and actuator
 * endpoints except minimal health probes (/actuator/health*). When origin auth is enabled,
 * GET /actuator/prometheus and exact GET private metrics relay endpoints are exclusively
 * authenticated with the dedicated Bearer OBSERVABILITY_SCRAPE_TOKEN and fail closed when
 * missing or invalid.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 1)
public class OriginAuthFilter extends OncePerRequestFilter {
    private static final Set<String> BEARER_SCRAPE_PATHS = Set.of(
            "/actuator/prometheus",
            "/internal/observability/ai-engine/metrics",
            "/internal/observability/postgres/metrics"
    );
    private static final String AUTHORIZATION_HEADER = "Authorization";
    private static final String BEARER_PREFIX = "Bearer ";

    private static final Set<String> PUBLIC_HEALTH_PATHS = Set.of(
            "/actuator/health",
            "/actuator/health/liveness",
            "/actuator/health/readiness"
    );

    private final OriginAuthProperties properties;
    private final ObjectMapper objectMapper;

    public OriginAuthFilter(OriginAuthProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        if (!properties.getOriginAuth().isEnabled()) {
            return true;
        }
        String method = request.getMethod();
        if ("GET".equalsIgnoreCase(method) || "HEAD".equalsIgnoreCase(method)) {
            String path = request.getRequestURI();
            return PUBLIC_HEALTH_PATHS.contains(path);
        }
        return false;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        if (request.getRequestURI().startsWith("/internal/observability/")
                && !isPrometheusScrapeRequest(request)) {
            writeUnauthorized(response, "Only exact GET observability scrape requests are permitted.");
            return;
        }

        if (isPrometheusScrapeRequest(request)) {
            String bearerToken = extractBearerToken(request.getHeader(AUTHORIZATION_HEADER));
            if (!properties.matchesScrapeToken(bearerToken)) {
                response.setHeader("WWW-Authenticate", "Bearer realm=\"energyiq-metrics\"");
                writeUnauthorized(response, "Valid observability scrape authentication is required.");
                return;
            }
            filterChain.doFilter(request, response);
            return;
        }

        String headerName = properties.getOriginAuth().getHeaderName();
        String provided = request.getHeader(headerName);
        if (!properties.matchesSecret(provided)) {
            writeUnauthorized(response, "Valid origin authentication is required.");
            return;
        }
        filterChain.doFilter(request, response);
    }

    private boolean isPrometheusScrapeRequest(HttpServletRequest request) {
        return "GET".equalsIgnoreCase(request.getMethod())
                && BEARER_SCRAPE_PATHS.contains(request.getRequestURI());
    }

    private String extractBearerToken(String authorizationHeader) {
        if (authorizationHeader == null || authorizationHeader.length() <= BEARER_PREFIX.length()) {
            return null;
        }
        if (!authorizationHeader.regionMatches(true, 0, BEARER_PREFIX, 0, BEARER_PREFIX.length())) {
            return null;
        }
        String token = authorizationHeader.substring(BEARER_PREFIX.length()).trim();
        return token.isEmpty() ? null : token;
    }

    private void writeUnauthorized(HttpServletResponse response, String message) throws IOException {
        String correlationId = MDC.get(CorrelationIdFilter.MDC_KEY);
        if (correlationId == null || correlationId.isBlank()) {
            correlationId = response.getHeader(CorrelationIdFilter.HEADER);
        }
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setHeader("Cache-Control", "no-store");
        ErrorResponse body = new ErrorResponse(
                "UNAUTHORIZED",
                message,
                Instant.now(),
                correlationId != null ? correlationId : "uncorrelated",
                List.of()
        );
        objectMapper.writeValue(response.getOutputStream(), body);
    }
}
