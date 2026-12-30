package com.energyiq.core.observability;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * Configuration properties for the opt-in asynchronous private metrics relay.
 * Disabled by default so local Docker Compose continues scraping ai-engine and
 * postgres-exporter directly with zero extra threads or DB connections.
 */
@Component
@ConfigurationProperties(prefix = "energyiq.observability.relay")
public class PrivateMetricsRelayProperties {
    private boolean enabled = false;
    private long pollIntervalMs = 10_000L;
    private long staleAfterMs = 25_000L;
    private long aiConnectTimeoutMs = 1_000L;
    private long aiReadTimeoutMs = 1_500L;
    private long aiTotalTimeoutMs = 2_500L;
    private int aiMaxResponseBytes = 65_536;
    private int dbStatementTimeoutMs = 1_500;
    private long dbAcquireTimeoutMs = 2_000L;

    public boolean isEnabled() {
        return enabled;
    }

    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }

    public long getPollIntervalMs() {
        return Math.max(5_000L, pollIntervalMs);
    }

    public void setPollIntervalMs(long pollIntervalMs) {
        this.pollIntervalMs = pollIntervalMs;
    }

    public long getStaleAfterMs() {
        return Math.max(getPollIntervalMs() + 2_000L, staleAfterMs);
    }

    public void setStaleAfterMs(long staleAfterMs) {
        this.staleAfterMs = staleAfterMs;
    }

    public long getAiConnectTimeoutMs() {
        return Math.max(100L, Math.min(10_000L, aiConnectTimeoutMs));
    }

    public void setAiConnectTimeoutMs(long aiConnectTimeoutMs) {
        this.aiConnectTimeoutMs = aiConnectTimeoutMs;
    }

    public long getAiReadTimeoutMs() {
        return Math.max(100L, Math.min(10_000L, aiReadTimeoutMs));
    }

    public void setAiReadTimeoutMs(long aiReadTimeoutMs) {
        this.aiReadTimeoutMs = aiReadTimeoutMs;
    }

    public long getAiTotalTimeoutMs() {
        return Math.max(getAiReadTimeoutMs(), Math.min(15_000L, aiTotalTimeoutMs));
    }

    public void setAiTotalTimeoutMs(long aiTotalTimeoutMs) {
        this.aiTotalTimeoutMs = aiTotalTimeoutMs;
    }

    public int getAiMaxResponseBytes() {
        return Math.max(1_024, Math.min(262_144, aiMaxResponseBytes));
    }

    public void setAiMaxResponseBytes(int aiMaxResponseBytes) {
        this.aiMaxResponseBytes = aiMaxResponseBytes;
    }

    public int getDbStatementTimeoutMs() {
        return Math.max(100, Math.min(10_000, dbStatementTimeoutMs));
    }

    public void setDbStatementTimeoutMs(int dbStatementTimeoutMs) {
        this.dbStatementTimeoutMs = dbStatementTimeoutMs;
    }

    public long getDbAcquireTimeoutMs() {
        return Math.max(200L, Math.min(10_000L, dbAcquireTimeoutMs));
    }

    public void setDbAcquireTimeoutMs(long dbAcquireTimeoutMs) {
        this.dbAcquireTimeoutMs = dbAcquireTimeoutMs;
    }
}
