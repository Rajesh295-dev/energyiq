package com.energyiq.core.scenario;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ScenarioDefinitionRepository extends JpaRepository<ScenarioDefinitionEntity, String> {
    List<ScenarioDefinitionEntity> findByCampusIdOrderByRandomSeedAsc(String campusId);
    long countByCampusId(String campusId);
}
