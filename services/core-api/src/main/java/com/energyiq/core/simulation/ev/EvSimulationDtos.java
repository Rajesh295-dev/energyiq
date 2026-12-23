package com.energyiq.core.simulation.ev;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;

public final class EvSimulationDtos {
    private EvSimulationDtos() {}

    public record EvFixtureRequest(
            @NotBlank String fixtureId,
            Long seed,
            @DecimalMin("1.0") @DecimalMax("600.0") Double timeScale
    ) {}

    public record EvFixtureStepRequest(
            @DecimalMin("1.0") @DecimalMax("600.0") double dtSeconds
    ) {}
}
