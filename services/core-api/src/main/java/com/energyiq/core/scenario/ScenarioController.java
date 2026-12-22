package com.energyiq.core.scenario;

import com.energyiq.core.scenario.ScenarioDtos.ScenarioListResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
public class ScenarioController {
    private final ScenarioQueryService queryService;

    public ScenarioController(ScenarioQueryService queryService) {
        this.queryService = queryService;
    }

    @GetMapping("/scenarios")
    public ScenarioListResponse listScenarios() {
        return queryService.listScenarios();
    }
}
