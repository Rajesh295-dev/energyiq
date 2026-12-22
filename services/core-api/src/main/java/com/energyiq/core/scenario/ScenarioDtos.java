package com.energyiq.core.scenario;

import com.energyiq.core.common.Provenance;
import java.math.BigDecimal;
import java.util.List;

public final class ScenarioDtos {
    private ScenarioDtos() {}

    public record ScenarioDefinitionDto(
            String id,
            String campusId,
            String name,
            String description,
            long randomSeed,
            int timestepMinutes,
            int horizonHours,
            BigDecimal loadMultiplier,
            BigDecimal solarMultiplier,
            BigDecimal evMultiplier,
            BigDecimal tariffMultiplier,
            boolean optimizationEnabled,
            Provenance provenance
    ) {
        public static ScenarioDefinitionDto from(ScenarioDefinitionEntity e) {
            return new ScenarioDefinitionDto(
                    e.getId(), e.getCampusId(), e.getName(), e.getDescription(), e.getRandomSeed(),
                    e.getTimestepMinutes(), e.getHorizonHours(), e.getLoadMultiplier(),
                    e.getSolarMultiplier(), e.getEvMultiplier(), e.getTariffMultiplier(),
                    e.isOptimizationEnabled(), e.getProvenance()
            );
        }
    }

    public record ScenarioListResponse(
            String schemaVersion,
            Provenance provenance,
            List<ScenarioDefinitionDto> scenarios
    ) {}
}
