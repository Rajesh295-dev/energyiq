package com.energyiq.core.simulation.ev;

import com.energyiq.core.common.Provenance;
import com.energyiq.core.simulation.CampusSimulationDtos.CampusSimulationResponse;
import com.energyiq.core.simulation.CampusSimulationService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

/**
 * Plain RFC 6455 JSON WebSocket handler implementing ADR-0003.
 * Enforces per-session isolation, MAX_WS_CONNECTIONS_PER_SESSION = 4, 15s heartbeats,
 * and stops the session ticker immediately when the last client disconnects.
 */
@Component
public class EvTelemetryWebSocketHandler extends TextWebSocketHandler {
    public static final String SESSION_ID_ATTR = "energyiq.sessionId";
    public static final int MAX_CONNECTIONS_PER_SESSION = 4;
    private static final long HEARTBEAT_INTERVAL_TICKS = 15L;

    private final CampusSimulationService simulationService;
    private final EvSessionTicker ticker;
    private final EvTelemetryMetrics metrics;
    private final ObjectMapper objectMapper;
    private final ConcurrentHashMap<String, Set<WebSocketSession>> clientsBySession = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, AtomicInteger> tickCounters = new ConcurrentHashMap<>();

    public EvTelemetryWebSocketHandler(
            CampusSimulationService simulationService,
            EvSessionTicker ticker,
            EvTelemetryMetrics metrics,
            ObjectMapper objectMapper
    ) {
        this.simulationService = simulationService;
        this.ticker = ticker;
        this.metrics = metrics;
        this.objectMapper = objectMapper;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        String sessionId = (String) session.getAttributes().get(SESSION_ID_ATTR);
        if (sessionId == null) {
            session.close(CloseStatus.POLICY_VIOLATION.withReason("Missing sessionId"));
            return;
        }
        Set<WebSocketSession> group = clientsBySession.computeIfAbsent(sessionId, k -> ConcurrentHashMap.newKeySet());
        if (group.size() >= MAX_CONNECTIONS_PER_SESSION) {
            session.close(CloseStatus.POLICY_VIOLATION.withReason("Session connection limit exceeded"));
            return;
        }
        group.add(session);
        updateTotalConnections();

        // Send initial authoritative SNAPSHOT immediately on connect
        CampusSimulationResponse initial = simulationService.getCurrentState(sessionId);
        sendEnvelope(session, "SNAPSHOT", initial);

        // Start 1 Hz idle-zero ticker for this session
        tickCounters.computeIfAbsent(sessionId, k -> new AtomicInteger(0));
        ticker.ensureRunning(sessionId, this::tickAndBroadcast);
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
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

    private void tickAndBroadcast(String sessionId) {
        Set<WebSocketSession> group = clientsBySession.get(sessionId);
        if (group == null || group.isEmpty()) {
            ticker.stop(sessionId);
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
                payload.put("campusSimulation", sim);
                payload.put("evSimulation", sim.evSimulation());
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
