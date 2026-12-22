package com.energyiq.core.scenario;

import com.energyiq.core.campus.CampusQueryService;
import com.energyiq.core.common.Provenance;
import com.energyiq.core.scenario.ScenarioDtos.ScenarioDefinitionDto;
import com.energyiq.core.scenario.ScenarioDtos.ScenarioListResponse;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class ScenarioQueryService {
    private final ScenarioDefinitionRepository repository;
    private final String schemaVersion;

    public ScenarioQueryService(
            ScenarioDefinitionRepository repository,
            @Value("${energyiq.schema-version:1.0.0}") String schemaVersion
    ) {
        this.repository = repository;
        this.schemaVersion = schemaVersion;
    }

    public ScenarioListResponse listScenarios() {
        List<ScenarioDefinitionDto> rows = repository
                .findByCampusIdOrderByRandomSeedAsc(CampusQueryService.DEFAULT_CAMPUS_ID)
                .stream()
                .map(ScenarioDefinitionDto::from)
                .toList();
        return new ScenarioListResponse(schemaVersion, Provenance.SIMULATED, rows);
    }
}
