package com.energyiq.core.simulation.ev;

import com.energyiq.core.common.Provenance;
import com.energyiq.core.security.VisitorSessionAuthService;
import com.energyiq.core.simulation.CampusSimulationDtos.CampusSimulationResponse;
import com.energyiq.core.simulation.CampusSimulationService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

/**
 * Plain RFC 6455 JSON WebSocket handler implementing ADR-0003 + Phase 8A browser auth.
 * Supports both pre-authenticated handshake headers (X-Session-Token) and native browser
 * first-frame AUTH ({"type":"AUTH","sessionToken":"..."}). No telemetry is sent and no
 * ticker starts until the session credential is verified.
 */
@Component
public class EvTelemetryWebSocketHandler extends TextWebSocketHandler {
    public static final String SESSION_ID_ATTR = "energyiq.sessionId";
    public static final String WS_AUTH_ATTR = "energyiq.wsAuthenticated";
    public static final int MAX_CONNECTIONS_PER_SESSION = 4;
    private static final long HEARTBEAT_INTERVAL_TICKS = 15L;
    private static final long AUTH_TIMEOUT_SECONDS = 5L;

    private final CampusSimulationService simulationService;
    private final EvSessionTicker ticker;
    private final EvTelemetryMetrics metrics;
    private final VisitorSessionAuthService sessionAuthService;
    private final ObjectMapper objectMapper;
    private final ConcurrentHashMap<String, Set<WebSocketSession>> clientsBySession = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, AtomicInteger> tickCounters = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, ScheduledFuture<?>> pendingAuthTimers = new ConcurrentHashMap<>();
    private final ScheduledExecutorService authTimeoutScheduler = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "energyiq-ws-auth-timeout");
        t.setDaemon(true);
        return t;
    });

    public EvTelemetryWebSocketHandler(
            CampusSimulationService simulationService,
            EvSessionTicker ticker,
            EvTelemetryMetrics metrics,
            VisitorSessionAuthService sessionAuthService,
            ObjectMapper objectMapper
    ) {
        this.simulationService = simulationService;
        this.ticker = ticker;
        this.metrics = metrics;
        this.sessionAuthService = sessionAuthService;
        this.objectMapper = objectMapper;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        String sessionId = (String) session.getAttributes().get(SESSION_ID_ATTR);
        if (sessionId == null) {
            session.close(CloseStatus.POLICY_VIOLATION.withReason("Missing sessionId"));
            return;
        }
        boolean preAuth = Boolean.TRUE.equals(session.getAttributes().get(WS_AUTH_ATTR));
        if (preAuth || sessionAuthService.isWebSocketAuthorized(sessionId, null)) {
            activateAuthenticatedSession(session, sessionId);
            return;
        }
        // Session is registered with a server-issued credential: wait up to 5s for first-frame AUTH.
        // Zero telemetry is emitted until authenticated.
        ScheduledFuture<?> timeout = authTimeoutScheduler.schedule(() -> {
            pendingAuthTimers.remove(session.getId());
            if (!Boolean.TRUE.equals(session.getAttributes().get(WS_AUTH_ATTR)) && session.isOpen()) {
                try {
                    session.close(CloseStatus.POLICY_VIOLATION.withReason("Session authentication timeout"));
                } catch (IOException ignored) {
                    // socket already closed
                }
            }
        }, AUTH_TIMEOUT_SECONDS, TimeUnit.SECONDS);
        pendingAuthTimers.put(session.getId(), timeout);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
        if (Boolean.TRUE.equals(session.getAttributes().get(WS_AUTH_ATTR))) {
            return;
        }
        String sessionId = (String) session.getAttributes().get(SESSION_ID_ATTR);
        if (sessionId == null) {
            session.close(CloseStatus.POLICY_VIOLATION.withReason("Missing sessionId"));
            return;
        }
        String token = null;
        try {
            JsonNode node = objectMapper.readTree(message.getPayload());
            if (node != null && "AUTH".equals(node.path("type").asText())) {
                token = node.path("sessionToken").asText(null);
            }
        } catch (IOException ex) {
            session.close(CloseStatus.POLICY_VIOLATION.withReason("Invalid AUTH frame"));
            return;
        }
        if (token == null || token.isBlank() || !sessionAuthService.isWebSocketAuthorized(sessionId, token)) {
            cancelAuthTimer(session.getId());
            session.close(CloseStatus.POLICY_VIOLATION.withReason("Unauthorized session credential"));
            return;
        }
        cancelAuthTimer(session.getId());
        session.getAttributes().put(WS_AUTH_ATTR, Boolean.TRUE);
        synchronized (session) {
            if (session.isOpen()) {
                session.sendMessage(new TextMessage("{\"type\":\"AUTH_OK\"}"));
            }
        }
        activateAuthenticatedSession(session, sessionId);
    }

    private void activateAuthenticatedSession(WebSocketSession session, String sessionId) throws IOException {
        Set<WebSocketSession> group = clientsBySession.computeIfAbsent(sessionId, k -> ConcurrentHashMap.newKeySet());
        if (group.size() >= MAX_CONNECTIONS_PER_SESSION) {
            session.close(CloseStatus.POLICY_VIOLATION.withReason("Session connection limit exceeded"));
            return;
        }
        group.add(session);
        updateTotalConnections();

        CampusSimulationResponse initial = simulationService.getCurrentState(sessionId);
        sendEnvelope(session, "SNAPSHOT", initial);

        tickCounters.computeIfAbsent(sessionId, k -> new AtomicInteger(0));
        ticker.ensureRunning(sessionId, this::tickAndBroadcast);
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        cancelAuthTimer(session.getId());
        String sessionId = (String) session.getAttributes().get(SESSION_ID_ATTR);
        if (sessionId == null) {
            return;
        }
        Set<WebSocketSession> group = clientsBySession.get(sessionId);
        if (group != null) {
            group.remove(session);
            if (group.isEmpty()) {
                clientsBySession.remove(sessionId);
                tickCounters.remove(sessionId);
                ticker.stop(sessionId);
            }
        }
        updateTotalConnections();
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        metrics.incrementWsError();
        afterConnectionClosed(session, CloseStatus.SERVER_ERROR);
    }

    public int totalOpenConnections() {
        return clientsBySession.values().stream().mapToInt(Set::size).sum();
    }

    @PreDestroy
    public void shutdown() {
        for (ScheduledFuture<?> future : pendingAuthTimers.values()) {
            future.cancel(false);
        }
        pendingAuthTimers.clear();
        authTimeoutScheduler.shutdownNow();
    }

    private void cancelAuthTimer(String wsSessionId) {
        ScheduledFuture<?> future = pendingAuthTimers.remove(wsSessionId);
        if (future != null) {
            future.cancel(false);
        }
    }

    private void tickAndBroadcast(String sessionId) {
        Set<WebSocketSession> group = clientsBySession.get(sessionId);
        if (group == null || group.isEmpty()) {
            ticker.stop(sessionId);
            return;
        }
        if (!sessionAuthService.isSessionActive(sessionId)) {
            for (WebSocketSession ws : group) {
                try {
                    if (ws.isOpen()) {
                        ws.close(CloseStatus.POLICY_VIOLATION.withReason("Session expired"));
                    }
                } catch (IOException ignored) {
                    // socket already closed
                }
            }
            clientsBySession.remove(sessionId);
            tickCounters.remove(sessionId);
            ticker.stop(sessionId);
            updateTotalConnections();
            return;
        }
        CampusSimulationResponse updated = simulationService.stepSessionLive(sessionId, 1.0);
        int tick = tickCounters.computeIfAbsent(sessionId, k -> new AtomicInteger(0)).incrementAndGet();
        for (WebSocketSession ws : group) {
            if (!ws.isOpen()) {
                group.remove(ws);
                continue;
            }
            sendEnvelope(ws, "SNAPSHOT", updated);
            if (tick % HEARTBEAT_INTERVAL_TICKS == 0) {
                sendEnvelope(ws, "HEARTBEAT", updated);
            }
        }
        if (group.isEmpty()) {
            clientsBySession.remove(sessionId);
            tickCounters.remove(sessionId);
            ticker.stop(sessionId);
            updateTotalConnections();
        }
    }

    private void sendEnvelope(WebSocketSession ws, String eventType, CampusSimulationResponse sim) {
        try {
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("totalLoadKw", sim.campusTotalDemandKw());
            payload.put("totalSolarKw", sim.solarGenerationKw());
            payload.put("evChargingKw", sim.evChargingKw());
            payload.put("gridImportKw", sim.netGridImportKw());
            payload.put("gridExportKw", sim.netGridExportKw());
            payload.put("batterySocPct", 50.0);
            payload.put("energyBalanceErrorKw", sim.campusDoubleCountErrorKw());
            if ("SNAPSHOT".equals(eventType)) {
                // campusSimulation already embeds evSimulation; omit redundant top-level duplicate to ~halve egress.
                payload.put("campusSimulation", sim);
            }

            Map<String, Object> frame = new LinkedHashMap<>();
            frame.put("schemaVersion", "1.0.0");
            frame.put("eventType", eventType);
            frame.put("runId", sim.runId());
            frame.put("sequence", sim.sequence());
            frame.put("simulationTime", Instant.now().toString());
            frame.put("emittedAt", Instant.now().toString());
            frame.put("provenance", Provenance.SIMULATED.name());
            frame.put("unitSystem", "SI");
            frame.put("payload", payload);

            String json = objectMapper.writeValueAsString(frame);
            synchronized (ws) {
                if (ws.isOpen()) {
                    ws.sendMessage(new TextMessage(json));
                }
            }
            metrics.incrementWsFrame(eventType);
        } catch (IOException ex) {
            metrics.incrementWsError();
        }
    }

    private void updateTotalConnections() {
        metrics.setWsConnections(totalOpenConnections());
    }
}
