package com.energyiq.core.scenario;

import com.energyiq.core.common.Provenance;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;

@Entity
@Table(name = "scenario_definition")
public class ScenarioDefinitionEntity {
    @Id
    @Column(length = 64, nullable = false)
    private String id;

    @Column(name = "campus_id", length = 64, nullable = false)
    private String campusId;

    @Column(length = 120, nullable = false)
    private String name;

    @Column(length = 400, nullable = false)
    private String description;

    @Column(name = "random_seed", nullable = false)
    private long randomSeed;

    @Column(name = "timestep_minutes", nullable = false)
    private int timestepMinutes;

    @Column(name = "horizon_hours", nullable = false)
    private int horizonHours;

    @Column(name = "load_multiplier", precision = 5, scale = 3, nullable = false)
    private BigDecimal loadMultiplier;

    @Column(name = "solar_multiplier", precision = 5, scale = 3, nullable = false)
    private BigDecimal solarMultiplier;

    @Column(name = "ev_multiplier", precision = 5, scale = 3, nullable = false)
    private BigDecimal evMultiplier;

    @Column(name = "tariff_multiplier", precision = 5, scale = 3, nullable = false)
    private BigDecimal tariffMultiplier;

    @Column(name = "optimization_enabled", nullable = false)
    private boolean optimizationEnabled;

    @Enumerated(EnumType.STRING)
    @Column(length = 32, nullable = false)
    private Provenance provenance;

    protected ScenarioDefinitionEntity() {}

    public String getId() { return id; }
    public String getCampusId() { return campusId; }
    public String getName() { return name; }
    public String getDescription() { return description; }
    public long getRandomSeed() { return randomSeed; }
    public int getTimestepMinutes() { return timestepMinutes; }
    public int getHorizonHours() { return horizonHours; }
    public BigDecimal getLoadMultiplier() { return loadMultiplier; }
    public BigDecimal getSolarMultiplier() { return solarMultiplier; }
    public BigDecimal getEvMultiplier() { return evMultiplier; }
    public BigDecimal getTariffMultiplier() { return tariffMultiplier; }
    public boolean isOptimizationEnabled() { return optimizationEnabled; }
    public Provenance getProvenance() { return provenance; }
}
