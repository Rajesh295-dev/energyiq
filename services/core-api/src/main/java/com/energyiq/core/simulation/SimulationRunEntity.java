package com.energyiq.core.simulation;

import com.energyiq.core.common.Provenance;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "simulation_run")
public class SimulationRunEntity {

    @Id
    @Column(name = "id", length = 64, nullable = false)
    private String id;

    @Column(name = "campus_id", length = 64, nullable = false)
    private String campusId;

    @Column(name = "scenario_id", length = 64, nullable = false)
    private String scenarioId;

    @Column(name = "random_seed", nullable = false)
    private Long randomSeed;

    @Column(name = "season", length = 16, nullable = false)
    private String season;

    @Column(name = "day_of_year", nullable = false)
    private Integer dayOfYear;

    @Column(name = "weather_condition", length = 24, nullable = false)
    private String weatherCondition;

    @Column(name = "time_of_day_minutes", nullable = false)
    private Integer timeOfDayMinutes;

    @Column(name = "campus_lighting_mode", length = 8, nullable = false)
    private String campusLightingMode;

    @Column(name = "campus_lighting_dim_pct", precision = 5, scale = 2, nullable = false)
    private java.math.BigDecimal campusLightingDimPct = java.math.BigDecimal.valueOf(100).setScale(2);

    @Column(name = "sequence", nullable = false)
    private Long sequence;

    @Column(name = "status", length = 16, nullable = false)
    private String status;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "provenance", length = 32, nullable = false)
    private Provenance provenance;

    protected SimulationRunEntity() {}

    public SimulationRunEntity(
            String id,
            String campusId,
            String scenarioId,
            Long randomSeed,
            String season,
            Integer dayOfYear,
            String weatherCondition,
            Integer timeOfDayMinutes,
            String campusLightingMode,
            Long sequence,
            String status,
            Instant updatedAt,
            Provenance provenance
    ) {
        this.id = id;
        this.campusId = campusId;
        this.scenarioId = scenarioId;
        this.randomSeed = randomSeed;
        this.season = season;
        this.dayOfYear = dayOfYear;
        this.weatherCondition = weatherCondition;
        this.timeOfDayMinutes = timeOfDayMinutes;
        this.campusLightingMode = campusLightingMode;
        this.sequence = sequence;
        this.status = status;
        this.updatedAt = updatedAt;
        this.provenance = provenance;
    }

    public String getId() { return id; }
    public String getCampusId() { return campusId; }
    public String getScenarioId() { return scenarioId; }
    public Long getRandomSeed() { return randomSeed; }
    public String getSeason() { return season; }
    public Integer getDayOfYear() { return dayOfYear; }
    public String getWeatherCondition() { return weatherCondition; }
    public Integer getTimeOfDayMinutes() { return timeOfDayMinutes; }
    public String getCampusLightingMode() { return campusLightingMode; }
    public java.math.BigDecimal getCampusLightingDimPct() { return campusLightingDimPct; }
    public Long getSequence() { return sequence; }
    public String getStatus() { return status; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Provenance getProvenance() { return provenance; }

    public void updateState(
            int dayOfYear,
            int timeOfDayMinutes,
            String campusLightingMode,
            long sequence,
            String status,
            Instant updatedAt
    ) {
        this.dayOfYear = dayOfYear;
        this.timeOfDayMinutes = timeOfDayMinutes;
        this.campusLightingMode = campusLightingMode;
        this.sequence = sequence;
        this.status = status;
        this.updatedAt = updatedAt;
    }

    public void updateCampusState(
            String season,
            int dayOfYear,
            String weatherCondition,
            int timeOfDayMinutes,
            String campusLightingMode,
            java.math.BigDecimal campusLightingDimPct,
            long sequence,
            String status,
            Instant updatedAt
    ) {
        this.season = season;
        this.dayOfYear = dayOfYear;
        this.weatherCondition = weatherCondition;
        this.timeOfDayMinutes = timeOfDayMinutes;
        this.campusLightingMode = campusLightingMode;
        this.campusLightingDimPct = campusLightingDimPct;
        this.sequence = sequence;
        this.status = status;
        this.updatedAt = updatedAt;
    }
}
