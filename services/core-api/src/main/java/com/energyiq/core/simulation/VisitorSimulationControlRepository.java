package com.energyiq.core.simulation;

import java.time.Instant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface VisitorSimulationControlRepository
        extends JpaRepository<VisitorSimulationControlEntity, String> {

    @Modifying
    @Query("DELETE FROM VisitorSimulationControlEntity v WHERE v.expiresAt <= :now")
    int deleteExpired(@Param("now") Instant now);
}
