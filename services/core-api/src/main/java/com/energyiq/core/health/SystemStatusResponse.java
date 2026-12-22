package com.energyiq.core.health;

import java.time.Instant;
import java.util.List;

public record SystemStatusResponse(
        String schemaVersion,
        ServiceStatus overallStatus,
        Instant checkedAt,
        String dataClassification,
        List<ServiceHealthSnapshot> services
) {}
