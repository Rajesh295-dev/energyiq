package com.energyiq.core.common;

import java.time.Instant;
import java.util.List;

public record ErrorResponse(
        String code,
        String message,
        Instant timestamp,
        String correlationId,
        List<FieldErrorItem> fieldErrors
) {
    public record FieldErrorItem(String field, String issue) {}
}
