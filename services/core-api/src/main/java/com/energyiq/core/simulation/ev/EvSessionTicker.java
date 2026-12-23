package com.energyiq.core.simulation.ev;

import jakarta.annotation.PreDestroy;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import org.springframework.stereotype.Component;

/**
 * Idle-zero per-session simulation ticker using a bounded 2-thread daemon pool.
 * Starts a 1 Hz tick ONLY when a session has >= 1 active WebSocket connection,
 * and cancels it immediately when the last client disconnects.
 */
@Component
public class EvSessionTicker {
    private static final long TICK_INTERVAL_MS = 1000L;
    private final ScheduledExecutorService executor = Executors.newScheduledThreadPool(2, r -> {
        Thread t = new Thread(r, "energyiq-ev-ticker");
        t.setDaemon(true);
        return t;
    });
    private final ConcurrentHashMap<String, ScheduledFuture<?>> activeTasks = new ConcurrentHashMap<>();
    private final EvTelemetryMetrics metrics;

    public EvSessionTicker(EvTelemetryMetrics metrics) {
        this.metrics = metrics;
    }

    public void ensureRunning(String sessionId, Consumer<String> onTick) {
        activeTasks.computeIfAbsent(sessionId, id -> {
            ScheduledFuture<?> future = executor.scheduleWithFixedDelay(
                    () -> {
                        try {
                            onTick.accept(id);
                        } catch (RuntimeException ignored) {
                            metrics.incrementWsError();
                        }
                    },
                    TICK_INTERVAL_MS,
                    TICK_INTERVAL_MS,
                    TimeUnit.MILLISECONDS
            );
            metrics.setActiveTickers(activeTasks.size() + 1);
            return future;
        });
        metrics.setActiveTickers(activeTasks.size());
    }

    public void stop(String sessionId) {
        ScheduledFuture<?> future = activeTasks.remove(sessionId);
        if (future != null) {
            future.cancel(false);
        }
        metrics.setActiveTickers(activeTasks.size());
    }

    public int activeTickerCount() {
        return activeTasks.size();
    }

    @PreDestroy
    public void shutdown() {
        activeTasks.values().forEach(f -> f.cancel(false));
        activeTasks.clear();
        metrics.setActiveTickers(0);
        executor.shutdownNow();
    }
}
