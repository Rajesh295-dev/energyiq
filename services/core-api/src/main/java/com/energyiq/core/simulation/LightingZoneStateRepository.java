package com.energyiq.core.simulation;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface LightingZoneStateRepository extends JpaRepository<LightingZoneStateEntity, LightingZoneStateId> {
    List<LightingZoneStateEntity> findByRunIdOrderByZoneIdAsc(String runId);
}
