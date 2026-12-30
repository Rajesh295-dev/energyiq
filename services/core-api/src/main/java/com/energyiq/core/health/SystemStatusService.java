package com.energyiq.core.health;

import com.energyiq.core.ai.AiEngineClient;
import com.energyiq.core.config.OriginAuthProperties;
import com.energyiq.core.observability.PublicEventLogPublisher;
import com.energyiq.core.observability.PublicEventLogPublisher.Channel;
import com.energyiq.core.observability.PublicEventLogPublisher.Level;
import java.sql.Connection;
import java.time.Instant;
import java.util.List;
import javax.sql.DataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;

@Service
public class SystemStatusService {
    private static final Logger log = LoggerFactory.getLogger(SystemStatusService.class);

    private final DataSource dataSource;
    private final AiEngineClient aiEngineClient;
    private final String schemaVersion;
    private final PublicEventLogPublisher eventPublisher;
    private final boolean evFixturesEnabled;
    private volatile ServiceStatus lastOverallStatus = null;

    public SystemStatusService(
            DataSource dataSource,
            AiEngineClient aiEngineClient,
            String schemaVersion
    ) {
        this(dataSource, aiEngineClient, schemaVersion, null, null);
    }

    @Autowired
    public SystemStatusService(
            DataSource dataSource,
            AiEngineClient aiEngineClient,
            @Value("${energyiq.schema-version:1.0.0}") String schemaVersion,
            @Nullable PublicEventLogPublisher eventPublisher,
            @Nullable OriginAuthProperties originAuthProperties
    ) {
        this.dataSource = dataSource;
        this.aiEngineClient = aiEngineClient;
        this.schemaVersion = schemaVersion;
        this.eventPublisher = eventPublisher;
        this.evFixturesEnabled = originAuthProperties != null && originAuthProperties.isEvFixturesEnabled();
    }

    public SystemStatusResponse getSystemStatus() {
        Instant checkedAt = Instant.now();
        ServiceHealthSnapshot core = new ServiceHealthSnapshot(
                "core-api",
                ServiceStatus.UP,
                0L,
                checkedAt,
                "Core API operational."
        );
        ServiceHealthSnapshot database = checkDatabase();
        ServiceHealthSnapshot aiEngine = aiEngineClient.checkReadiness();

        ServiceStatus overall;
        if (database.status() == ServiceStatus.DOWN) {
            overall = ServiceStatus.DOWN;
        } else if (aiEngine.status() != ServiceStatus.UP) {
            overall = ServiceStatus.DEGRADED;
        } else {
            overall = ServiceStatus.UP;
        }

        if (eventPublisher != null && overall != lastOverallStatus) {
            lastOverallStatus = overall;
            Level lvl = overall == ServiceStatus.UP ? Level.INFO : overall == ServiceStatus.DEGRADED ? Level.WARN : Level.ERROR;
            eventPublisher.publish(
                    Channel.SYSTEM_HEALTH,
                    lvl,
                    String.format("System status -> %s (database=%s, ai-engine=%s)", overall, database.status(), aiEngine.status())
            );
        }

        return new SystemStatusResponse(
                schemaVersion,
                overall,
                checkedAt,
                "OPERATIONAL_STATUS",
                List.of(core, database, aiEngine),
                evFixturesEnabled
        );
    }

    private ServiceHealthSnapshot checkDatabase() {
        long start = System.nanoTime();
        try (Connection conn = dataSource.getConnection()) {
            boolean valid = conn.isValid(2);
            long latencyMs = Math.max(0L, (System.nanoTime() - start) / 1_000_000L);
            if (valid) {
                return new ServiceHealthSnapshot(
                        "database", ServiceStatus.UP, latencyMs, Instant.now(), "Database connection valid.");
            }
            return new ServiceHealthSnapshot(
                    "database", ServiceStatus.DOWN, latencyMs, Instant.now(), "Database validation returned false.");
        } catch (Exception ex) {
            long latencyMs = Math.max(0L, (System.nanoTime() - start) / 1_000_000L);
            log.warn("Database readiness check failed type={}", ex.getClass().getSimpleName());
            return new ServiceHealthSnapshot(
                    "database", ServiceStatus.DOWN, latencyMs, Instant.now(), "Database unreachable.");
        }
    }
}
