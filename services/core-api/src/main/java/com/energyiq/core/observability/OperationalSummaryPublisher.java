package com.energyiq.core.observability;

import com.energyiq.core.health.ServiceHealthSnapshot;
import com.energyiq.core.health.ServiceStatus;
import com.energyiq.core.health.SystemStatusResponse;
import com.energyiq.core.health.SystemStatusService;
import com.energyiq.core.observability.PublicEventLogPublisher.Channel;
import com.energyiq.core.observability.PublicEventLogPublisher.Level;
import com.energyiq.core.simulation.ev.EvTelemetryMetrics;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.util.Locale;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import org.springframework.stereotype.Component;

/**
 * Publishes bounded, rate-limited, sanitized System Health operational summaries (~60s)
 * to Loki (`channel="system-health"`) when `LOKI_PUSH_URL` is configured.
 * Zero background threads are started when Loki is disabled.
 */
@Component
public class OperationalSummaryPublisher {

    private static final long INITIAL_DELAY_MS = 10_000L;

    private final SystemStatusService systemStatusService;
    private final EvTelemetryMetrics evMetrics;
    private final PublicEventLogPublisher eventPublisher;
    private final long summaryIntervalMs;
    private final long summaryDedupMs;
    private final AtomicLong lastSystemSummaryAtMs = new AtomicLong(0L);
    private volatile String lastSystemSummaryMsg = null;
    private ScheduledExecutorService scheduler;

    public OperationalSummaryPublisher(
            SystemStatusService systemStatusService,
            EvTelemetryMetrics evMetrics,
            PublicEventLogPublisher eventPublisher
    ) {
        this(systemStatusService, evMetrics, eventPublisher, 15_000L);
    }

    @org.springframework.beans.factory.annotation.Autowired
    public OperationalSummaryPublisher(
            SystemStatusService systemStatusService,
            EvTelemetryMetrics evMetrics,
            PublicEventLogPublisher eventPublisher,
            @org.springframework.beans.factory.annotation.Value("${energyiq.observability.system-health-summary-interval-ms:15000}") long summaryIntervalMs
    ) {
        this.systemStatusService = systemStatusService;
        this.evMetrics = evMetrics;
        this.eventPublisher = eventPublisher;
        this.summaryIntervalMs = Math.max(5_000L, summaryIntervalMs);
        this.summaryDedupMs = Math.max(60_000L, this.summaryIntervalMs * 4L);
    }

    @PostConstruct
    void start() {
        if (!eventPublisher.isEnabled()) {
            return;
        }
        this.scheduler = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "energyiq-health-summary");
            t.setDaemon(true);
            return t;
        });
        this.scheduler.scheduleWithFixedDelay(
                () -> publishSystemHealthSummary(System.currentTimeMillis()),
                INITIAL_DELAY_MS,
                summaryIntervalMs,
                TimeUnit.MILLISECONDS
        );
    }

    @PreDestroy
    void stop() {
        if (scheduler != null) {
            scheduler.shutdownNow();
        }
    }

    void publishSystemHealthSummary(long nowMs) {
        if (!eventPublisher.isEnabled()) {
            return;
        }
        long prevMs = lastSystemSummaryAtMs.get();
        if (prevMs > 0L && (nowMs - prevMs) < summaryIntervalMs) {
            return;
        }

        SystemStatusResponse status = systemStatusService.getSystemStatus();
        String dbStatus = findStatus(status, "database");
        String aiStatus = findStatus(status, "ai-engine");
        int sessions = evMetrics.getActiveSessionsCount();
        int wsConns = evMetrics.getWsConnectionsCount();

        String msg = String.format(
                Locale.ROOT,
                "System health summary: overall=%s (core-api=UP, database=%s, ai-engine=%s, sessions=%d, ws=%d)",
                status.overallStatus(),
                dbStatus,
                aiStatus,
                sessions,
                wsConns
        );

        // Do not duplicate unchanged summaries solely to create visual activity
        if (msg.equals(lastSystemSummaryMsg) && prevMs > 0L && (nowMs - prevMs) < summaryDedupMs) {
            return;
        }
        if (lastSystemSummaryAtMs.compareAndSet(prevMs, nowMs)) {
            lastSystemSummaryMsg = msg;
            Level lvl = status.overallStatus() == ServiceStatus.UP
                    ? Level.INFO
                    : status.overallStatus() == ServiceStatus.DEGRADED ? Level.WARN : Level.ERROR;
            eventPublisher.publish(Channel.SYSTEM_HEALTH, lvl, msg);
        }
    }

    private static String findStatus(SystemStatusResponse status, String serviceName) {
        return status.services().stream()
                .filter(s -> serviceName.equals(s.service()))
                .map(ServiceHealthSnapshot::status)
                .map(Enum::name)
                .findFirst()
                .orElse("UNKNOWN");
    }
}
