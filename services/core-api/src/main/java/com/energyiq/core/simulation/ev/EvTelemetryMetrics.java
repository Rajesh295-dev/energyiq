package com.energyiq.core.simulation.ev;

import com.energyiq.core.observability.PublicEventLogPublisher;
import com.energyiq.core.observability.PublicEventLogPublisher.Channel;
import com.energyiq.core.observability.PublicEventLogPublisher.Level;
import com.energyiq.core.simulation.ev.EvModels.EvHubState;
import com.energyiq.core.simulation.ev.EvModels.EvLifecycleStatus;
import com.energyiq.core.simulation.ev.EvModels.EvPortStatus;
import com.energyiq.core.simulation.ev.EvModels.EvSimulationSnapshot;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.time.Duration;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Component;

/**
 * Low-cardinality Micrometer metrics for EnergyIQ simulation, EV fleet, WebSocket, and energy balance.
 *
 * SCOPE & CARDINALITY POLICY:
 * - Gauges represent global aggregates across all active visitor sessions (never mixed back into a single visitor view).
 * - STRICT CARDINALITY RULE: Never attach sessionId, vehicleId, or portId tags.
 */
@Component
public class EvTelemetryMetrics {
    private static final String SCOPE_TAG = "scope";
    private static final String SCOPE_GLOBAL = "global_aggregate";

    private final AtomicInteger activeSessions = new AtomicInteger(0);
    private final AtomicInteger wsConnections = new AtomicInteger(0);
    private final AtomicInteger activeTickers = new AtomicInteger(0);
    private final Map<EvLifecycleStatus, AtomicInteger> vehiclesByStatus = new EnumMap<>(EvLifecycleStatus.class);
    private final Map<String, AtomicInteger> queueDepthByHub = new ConcurrentHashMap<>();
    private final Map<String, AtomicLong> powerMilliKwByHub = new ConcurrentHashMap<>();
    private final Map<String, AtomicInteger> portCounts = new ConcurrentHashMap<>();
    private final AtomicLong campusDemandWatts = new AtomicLong(0);
    private final AtomicLong campusSolarWatts = new AtomicLong(0);
    private final AtomicLong campusGridImportWatts = new AtomicLong(0);
    private final AtomicLong campusReconErrorMilliWatts = new AtomicLong(0);
    private final Counter invalidTransitions;
    private final Counter wsErrors;
    private final Counter wsFramesSnapshot;
    private final Counter wsFramesHeartbeat;
    private final Counter curtailmentsHub;
    private final Counter curtailmentsGrid;
    private final Counter evArrivals;
    private final Counter evDepartures;
    private final Timer simulationTickTimer;
    private final PublicEventLogPublisher eventPublisher;

    private volatile String lastGridBand = null;
    private volatile Boolean lastSolarActive = null;
    private volatile Boolean lastReconAlert = null;
    private volatile int lastActiveSessionPresence = 0;
    private volatile int lastTotalWaiting = -1;
    private volatile int lastTotalCharging = -1;
    private final AtomicLong lastCampusSummaryAtMs = new AtomicLong(0L);
    private volatile String lastCampusSummarySignature = null;
    private final long campusSummaryIntervalMs;
    private final long campusSummaryDedupMs;

    public EvTelemetryMetrics(MeterRegistry registry) {
        this(registry, null, 10_000L);
    }

    public EvTelemetryMetrics(MeterRegistry registry, @Nullable PublicEventLogPublisher eventPublisher) {
        this(registry, eventPublisher, 10_000L);
    }

    @Autowired
    public EvTelemetryMetrics(
            MeterRegistry registry,
            @Nullable PublicEventLogPublisher eventPublisher,
            @org.springframework.beans.factory.annotation.Value("${energyiq.observability.campus-summary-interval-ms:10000}") long campusSummaryIntervalMs
    ) {
        this.campusSummaryIntervalMs = Math.max(5_000L, campusSummaryIntervalMs);
        this.campusSummaryDedupMs = Math.max(30_000L, this.campusSummaryIntervalMs * 3L);
        this.eventPublisher = eventPublisher;
        Gauge.builder("energyiq_ev_active_sessions", activeSessions, AtomicInteger::get)
                .description("Active isolated visitor simulation sessions")
                .register(registry);
        Gauge.builder("energyiq_ev_ws_connections", wsConnections, AtomicInteger::get)
                .description("Active WebSocket client connections")
                .register(registry);
        Gauge.builder("energyiq_ev_active_tickers", activeTickers, AtomicInteger::get)
                .description("Running per-session simulation tickers (0 when idle)")
                .register(registry);

        for (EvLifecycleStatus status : EvLifecycleStatus.values()) {
            AtomicInteger g = new AtomicInteger(0);
            vehiclesByStatus.put(status, g);
            Gauge.builder("energyiq_ev_vehicles", g, AtomicInteger::get)
                    .tag("status", status.name())
                    .description("Latest observed EV count by lifecycle status")
                    .register(registry);
        }

        for (String hubId : List.of(EvSimulationEngine.HUB_A_ID, EvSimulationEngine.HUB_B_ID)) {
            AtomicInteger q = new AtomicInteger(0);
            queueDepthByHub.put(hubId, q);
            Gauge.builder("energyiq_ev_queue_depth", q, AtomicInteger::get)
                    .tag("hub", hubId)
                    .description("Latest waiting queue depth per EV hub")
                    .register(registry);

            AtomicLong p = new AtomicLong(0);
            powerMilliKwByHub.put(hubId, p);
            Gauge.builder("energyiq_ev_power_kw", p, v -> v.get() / 1000.0)
                    .tag("hub", hubId)
                    .description("Latest aggregate EV charging power (kW) per hub")
                    .register(registry);

            for (EvPortStatus ps : EvPortStatus.values()) {
                String key = hubId + "|" + ps.name();
                AtomicInteger pc = new AtomicInteger(0);
                portCounts.put(key, pc);
                Gauge.builder("energyiq_ev_ports", pc, AtomicInteger::get)
                        .tag("hub", hubId)
                        .tag("state", ps.name())
                        .description("EV port counts across the 26 configured ports by hub and state")
                        .register(registry);
            }
        }

        this.invalidTransitions = Counter.builder("energyiq_ev_invalid_transitions_total")
                .description("Rejected invalid EV state machine transitions")
                .register(registry);
        this.wsErrors = Counter.builder("energyiq_ev_ws_errors_total")
                .description("WebSocket transport/send errors")
                .register(registry);
        this.wsFramesSnapshot = Counter.builder("energyiq_ev_ws_frames_total")
                .tag("type", "SNAPSHOT")
                .description("Published WebSocket SNAPSHOT frames")
                .register(registry);
        this.wsFramesHeartbeat = Counter.builder("energyiq_ev_ws_frames_total")
                .tag("type", "HEARTBEAT")
                .description("Published WebSocket HEARTBEAT frames")
                .register(registry);
        this.curtailmentsHub = Counter.builder("energyiq_ev_curtailments_total")
                .tag("reason", "HUB_CAPACITY_LIMIT")
                .description("Hub capacity curtailment ticks observed")
                .register(registry);
        this.curtailmentsGrid = Counter.builder("energyiq_ev_curtailments_total")
                .tag("reason", "GRID_CAPACITY_LIMIT")
                .description("Campus grid headroom curtailment ticks observed")
                .register(registry);
        this.evArrivals = Counter.builder("energyiq_ev_arrivals_total")
                .description("Total simulated EV arrivals spawned across sessions")
                .register(registry);
        this.evDepartures = Counter.builder("energyiq_ev_departures_total")
                .description("Total simulated EV departures completed across sessions")
                .register(registry);
        this.simulationTickTimer = Timer.builder("energyiq.simulation.tick.duration")
                .description("Authoritative simulation step latency")
                .publishPercentileHistogram(true)
                .register(registry);

        Gauge.builder("energyiq_campus_demand_kw", campusDemandWatts, v -> v.get() / 1000.0)
                .tag(SCOPE_TAG, SCOPE_GLOBAL)
                .description("Global aggregate simulated campus demand (kW) across active sessions")
                .register(registry);
        Gauge.builder("energyiq_campus_solar_kw", campusSolarWatts, v -> v.get() / 1000.0)
                .tag(SCOPE_TAG, SCOPE_GLOBAL)
                .description("Global aggregate simulated solar PV generation (kW) across active sessions")
                .register(registry);
        Gauge.builder("energyiq_campus_grid_import_kw", campusGridImportWatts, v -> v.get() / 1000.0)
                .tag(SCOPE_TAG, SCOPE_GLOBAL)
                .description("Global aggregate simulated net grid import (kW) across active sessions")
                .register(registry);
        Gauge.builder("energyiq_campus_reconciliation_error_kw", campusReconErrorMilliWatts, v -> v.get() / 1_000_000.0)
                .tag(SCOPE_TAG, SCOPE_GLOBAL)
                .description("Max observed campus energy conservation reconciliation error (kW)")
                .register(registry);
    }

    public void setActiveSessions(int count) {
        int clamped = Math.max(0, count);
        activeSessions.set(clamped);
        int presence = clamped > 0 ? 1 : 0;
        if (eventPublisher != null && presence != lastActiveSessionPresence) {
            lastActiveSessionPresence = presence;
            eventPublisher.publish(
                    Channel.SYSTEM_HEALTH,
                    Level.INFO,
                    presence > 0
                            ? "Simulation telemetry active (sessions=" + clamped + ")"
                            : "Simulation telemetry idle (0 active sessions)"
            );
        }
    }

    public void setWsConnections(int count) {
        wsConnections.set(Math.max(0, count));
    }

    public void setActiveTickers(int count) {
        activeTickers.set(Math.max(0, count));
    }

    public int getActiveSessionsCount() {
        return activeSessions.get();
    }

    public int getWsConnectionsCount() {
        return wsConnections.get();
    }

    public void recordSnapshot(EvSimulationSnapshot snapshot) {
        if (snapshot == null) {
            return;
        }
        for (AtomicInteger g : vehiclesByStatus.values()) {
            g.set(0);
        }
        snapshot.vehicles().forEach(v -> vehiclesByStatus.get(v.status()).incrementAndGet());

        boolean anyGridCurtail = snapshot.vehicles().stream()
                .anyMatch(v -> v.curtailmentReason().name().equals("GRID_CAPACITY_LIMIT"));
        if (anyGridCurtail) {
            curtailmentsGrid.increment();
        }
        for (EvHubState hub : snapshot.hubs()) {
            queueDepthByHub.computeIfAbsent(hub.hubId(), k -> new AtomicInteger()).set(hub.waitingCount());
            powerMilliKwByHub.computeIfAbsent(hub.hubId(), k -> new AtomicLong())
                    .set(Math.round(hub.livePowerKw().doubleValue() * 1000.0));
            if (hub.hubCurtailed()) {
                curtailmentsHub.increment();
            }
            for (EvPortStatus ps : EvPortStatus.values()) {
                AtomicInteger pc = portCounts.get(hub.hubId() + "|" + ps.name());
                if (pc != null) {
                    pc.set(0);
                }
            }
            hub.ports().forEach(p -> {
                AtomicInteger pc = portCounts.get(hub.hubId() + "|" + p.status().name());
                if (pc != null) {
                    pc.incrementAndGet();
                }
            });
        }
    }

    public void recordGlobalAggregate(
            Map<EvLifecycleStatus, Integer> totalVehiclesByStatus,
            Map<String, Integer> totalQueueByHub,
            Map<String, Double> totalPowerKwByHub,
            Map<String, Integer> totalPortsByKey,
            double totalDemandKw,
            double totalSolarKw,
            double totalGridImportKw,
            double maxReconErrorKw
    ) {
        for (EvLifecycleStatus status : EvLifecycleStatus.values()) {
            vehiclesByStatus.get(status).set(totalVehiclesByStatus.getOrDefault(status, 0));
        }
        for (String hubId : List.of(EvSimulationEngine.HUB_A_ID, EvSimulationEngine.HUB_B_ID)) {
            queueDepthByHub.computeIfAbsent(hubId, k -> new AtomicInteger())
                    .set(totalQueueByHub.getOrDefault(hubId, 0));
            powerMilliKwByHub.computeIfAbsent(hubId, k -> new AtomicLong())
                    .set(Math.round(totalPowerKwByHub.getOrDefault(hubId, 0.0) * 1000.0));
            for (EvPortStatus ps : EvPortStatus.values()) {
                String key = hubId + "|" + ps.name();
                AtomicInteger pc = portCounts.get(key);
                if (pc != null) {
                    pc.set(totalPortsByKey.getOrDefault(key, 0));
                }
            }
        }
        campusDemandWatts.set(Math.round(Math.max(0.0, totalDemandKw) * 1000.0));
        campusSolarWatts.set(Math.round(Math.max(0.0, totalSolarKw) * 1000.0));
        campusGridImportWatts.set(Math.round(Math.max(0.0, totalGridImportKw) * 1000.0));
        campusReconErrorMilliWatts.set(Math.round(Math.max(0.0, maxReconErrorKw) * 1_000_000.0));

        if (eventPublisher != null && eventPublisher.isEnabled()) {
            String band = totalDemandKw <= 0.01 ? "ZERO"
                    : totalGridImportKw >= 4500.0 ? "HIGH"
                    : totalGridImportKw >= 3500.0 ? "ELEVATED"
                    : "NORMAL";
            if (!band.equals(lastGridBand)) {
                lastGridBand = band;
                Level lvl = "HIGH".equals(band) ? Level.WARN : Level.INFO;
                eventPublisher.publish(
                        Channel.CAMPUS_ENERGY,
                        lvl,
                        String.format(
                                "Campus aggregate load band -> %s (demand=%.1f kW, solar=%.1f kW, grid=%.1f kW)",
                                band, totalDemandKw, totalSolarKw, totalGridImportKw
                        )
                );
            }
            boolean solarActive = totalSolarKw > 10.0;
            if (lastSolarActive == null || lastSolarActive != solarActive) {
                lastSolarActive = solarActive;
                eventPublisher.publish(
                        Channel.CAMPUS_ENERGY,
                        Level.INFO,
                        solarActive
                                ? String.format("Solar PV generation active (total=%.1f kW)", totalSolarKw)
                                : "Solar PV generation idle (0.0–10.0 kW)"
                );
            }
            boolean reconAlert = maxReconErrorKw > 0.1;
            if ((lastReconAlert == null && reconAlert) || (lastReconAlert != null && lastReconAlert != reconAlert)) {
                lastReconAlert = reconAlert;
                eventPublisher.publish(
                        Channel.CAMPUS_ENERGY,
                        reconAlert ? Level.WARN : Level.INFO,
                        reconAlert
                                ? String.format("Energy balance drift threshold exceeded (max=%.3f kW)", maxReconErrorKw)
                                : "Energy balance conservation drift resolved within tolerance"
                );
            }
            int totalWaiting = totalQueueByHub.values().stream().mapToInt(Integer::intValue).sum();
            if (lastTotalWaiting != -1 && ((lastTotalWaiting == 0 && totalWaiting > 0) || (lastTotalWaiting > 0 && totalWaiting == 0))) {
                eventPublisher.publish(
                        Channel.EV_OPERATIONS,
                        totalWaiting > 0 ? Level.WARN : Level.INFO,
                        totalWaiting > 0
                                ? "EV charging queue active (waiting=" + totalWaiting + ")"
                                : "EV charging queues cleared (waiting=0)"
                );
            }
            lastTotalWaiting = totalWaiting;

            int totalCharging = totalVehiclesByStatus.getOrDefault(EvLifecycleStatus.CHARGING, 0);
            if (lastTotalCharging == -1 || Math.abs(totalCharging - lastTotalCharging) >= 2 || (lastTotalCharging == 0 && totalCharging > 0) || (lastTotalCharging > 0 && totalCharging == 0)) {
                lastTotalCharging = totalCharging;
                double totalEvKw = totalPowerKwByHub.values().stream().mapToDouble(Double::doubleValue).sum();
                eventPublisher.publish(
                        Channel.EV_OPERATIONS,
                        Level.INFO,
                        String.format("EV charging state update (charging=%d, hubPower=%.1f kW)", totalCharging, totalEvKw)
                );
            }

            maybePublishCampusSummary(
                    System.currentTimeMillis(),
                    totalDemandKw,
                    totalSolarKw,
                    totalGridImportKw,
                    activeSessions.get()
            );
        }
    }

    /**
     * Emits a bounded aggregate Campus Energy summary at most once every 30s while simulation
     * activity is present, deduplicating identical steady-state readings for up to 90s.
     */
    public void maybePublishCampusSummary(
            long nowMs,
            double totalDemandKw,
            double totalSolarKw,
            double totalGridImportKw,
            int sessionCount
    ) {
        if (eventPublisher == null || !eventPublisher.isEnabled() || sessionCount <= 0) {
            return;
        }
        long prevMs = lastCampusSummaryAtMs.get();
        if (nowMs - prevMs < campusSummaryIntervalMs) {
            return;
        }
        String signature = String.format(
                java.util.Locale.ROOT,
                "%.1f|%.1f|%.1f|%d",
                totalDemandKw,
                totalSolarKw,
                totalGridImportKw,
                sessionCount
        );
        if (signature.equals(lastCampusSummarySignature) && (nowMs - prevMs) < campusSummaryDedupMs) {
            return;
        }
        if (lastCampusSummaryAtMs.compareAndSet(prevMs, nowMs)) {
            lastCampusSummarySignature = signature;
            eventPublisher.publish(
                    Channel.CAMPUS_ENERGY,
                    Level.INFO,
                    String.format(
                            java.util.Locale.ROOT,
                            "Campus energy summary: demand=%.1f kW, solar=%.1f kW, grid=%.1f kW, sessions=%d",
                            totalDemandKw,
                            totalSolarKw,
                            totalGridImportKw,
                            sessionCount
                    )
            );
        }
    }

    public void recordSimulationTickNanos(long nanos) {
        if (nanos >= 0L) {
            simulationTickTimer.record(Duration.ofNanos(nanos));
        }
    }

    public void incrementArrivals(int count) {
        if (count > 0) {
            evArrivals.increment(count);
            if (eventPublisher != null) {
                eventPublisher.publish(Channel.EV_OPERATIONS, Level.INFO, "EV arrival event (+" + count + " simulated vehicle)");
            }
        }
    }

    public void incrementDepartures(int count) {
        if (count > 0) {
            evDepartures.increment(count);
            if (eventPublisher != null) {
                eventPublisher.publish(Channel.EV_OPERATIONS, Level.INFO, "EV departure event (+" + count + " completed)");
            }
        }
    }

    public void incrementInvalidTransitions() {
        invalidTransitions.increment();
        if (eventPublisher != null) {
            eventPublisher.publish(Channel.SYSTEM_HEALTH, Level.WARN, "Invalid EV state transition prevented");
        }
    }

    public void incrementWsError() {
        wsErrors.increment();
        if (eventPublisher != null) {
            eventPublisher.publish(Channel.SYSTEM_HEALTH, Level.WARN, "WebSocket telemetry transport error recorded");
        }
    }

    public void incrementWsFrame(String type) {
        if ("HEARTBEAT".equals(type)) {
            wsFramesHeartbeat.increment();
        } else {
            wsFramesSnapshot.increment();
        }
    }

    /**
     * Publishes a single sanitized scenario-transition event to Loki (`campus-energy` channel)
     * when season, weather, time-of-day, or simulation mode changes. Never emits on 1 Hz ticks
     * and never includes session identifiers or private visitor data.
     */
    public void recordScenarioTransition(
            String simulationMode,
            String season,
            String weatherCondition,
            int timeOfDayMinutes,
            double demandKw,
            double solarKw,
            double gridImportKw
    ) {
        if (eventPublisher == null || !eventPublisher.isEnabled()) {
            return;
        }
        int clampedMins = Math.max(0, Math.min(1439, timeOfDayMinutes));
        String hhmm = String.format(java.util.Locale.ROOT, "%02d:%02d", clampedMins / 60, clampedMins % 60);
        String msg = String.format(
                java.util.Locale.ROOT,
                "Scenario transition [%s]: season=%s, weather=%s, time=%s (demand=%.1f kW, solar=%.1f kW, grid=%.1f kW)",
                simulationMode,
                season,
                weatherCondition,
                hhmm,
                demandKw,
                solarKw,
                gridImportKw
        );
        eventPublisher.publish(Channel.CAMPUS_ENERGY, Level.INFO, msg);
    }
}
