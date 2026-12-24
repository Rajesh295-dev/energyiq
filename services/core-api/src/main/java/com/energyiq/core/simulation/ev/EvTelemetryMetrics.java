package com.energyiq.core.simulation.ev;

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

    public EvTelemetryMetrics(MeterRegistry registry) {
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
        activeSessions.set(Math.max(0, count));
    }

    public void setWsConnections(int count) {
        wsConnections.set(Math.max(0, count));
    }

    public void setActiveTickers(int count) {
        activeTickers.set(Math.max(0, count));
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
    }

    public void recordSimulationTickNanos(long nanos) {
        if (nanos >= 0L) {
            simulationTickTimer.record(Duration.ofNanos(nanos));
        }
    }

    public void incrementArrivals(int count) {
        if (count > 0) {
            evArrivals.increment(count);
        }
    }

    public void incrementDepartures(int count) {
        if (count > 0) {
            evDepartures.increment(count);
        }
    }

    public void incrementInvalidTransitions() {
        invalidTransitions.increment();
    }

    public void incrementWsError() {
        wsErrors.increment();
    }

    public void incrementWsFrame(String type) {
        if ("HEARTBEAT".equals(type)) {
            wsFramesHeartbeat.increment();
        } else {
            wsFramesSnapshot.increment();
        }
    }
}
