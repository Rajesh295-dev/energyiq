package com.energyiq.core.health;

import java.time.Instant;
import java.util.List;

public record SystemStatusResponse(
        String schemaVersion,
        ServiceStatus overallStatus,
        Instant checkedAt,
        String dataClassification,
        List<ServiceHealthSnapshot> services,
        boolean evFixturesEnabled
) {
    /** Backward-compatible constructor defaulting evFixturesEnabled to false (fail-closed). */
    public SystemStatusResponse(
            String schemaVersion,
            ServiceStatus overallStatus,
            Instant checkedAt,
            String dataClassification,
            List<ServiceHealthSnapshot> services
    ) {
        this(schemaVersion, overallStatus, checkedAt, dataClassification, services, false);
    }
}
