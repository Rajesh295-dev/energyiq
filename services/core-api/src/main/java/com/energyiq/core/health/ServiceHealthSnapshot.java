package com.energyiq.core.health;

import java.time.Instant;

public record ServiceHealthSnapshot(
        String service,
        ServiceStatus status,
        long latencyMs,
        Instant checkedAt,
        String message
) {}
