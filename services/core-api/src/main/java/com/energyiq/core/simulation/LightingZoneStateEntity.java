package com.energyiq.core.simulation;

import com.energyiq.core.common.Provenance;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "lighting_zone_state")
@IdClass(LightingZoneStateId.class)
public class LightingZoneStateEntity {

    @Id
    @Column(name = "run_id", length = 64, nullable = false)
    private String runId;

    @Id
    @Column(name = "zone_id", length = 64, nullable = false)
    private String zoneId;

    @Column(name = "override_mode", length = 8, nullable = false)
    private String overrideMode;

    @Column(name = "dim_override_pct", precision = 5, scale = 2)
    private BigDecimal dimOverridePct;

    @Column(name = "is_manual_override", nullable = false)
    private boolean isManualOverride;

    @Column(name = "effective_mode", length = 8, nullable = false)
    private String effectiveMode;

    @Column(name = "active_dim_pct", precision = 5, scale = 2, nullable = false)
    private BigDecimal activeDimPct;

    @Column(name = "active_power_kw", precision = 10, scale = 3, nullable = false)
    private BigDecimal activePowerKw;

    @Column(name = "trigger_reason", length = 32, nullable = false)
    private String triggerReason;

    @Column(name = "sequence", nullable = false)
    private Long sequence;

    @Column(name = "simulation_time_label", length = 5, nullable = false)
    private String simulationTimeLabel;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "provenance", length = 32, nullable = false)
    private Provenance provenance;

    protected LightingZoneStateEntity() {}

    public LightingZoneStateEntity(
            String runId,
            String zoneId,
            String overrideMode,
            boolean isManualOverride,
            String effectiveMode,
            BigDecimal activeDimPct,
            BigDecimal activePowerKw,
            String triggerReason,
            Long sequence,
            String simulationTimeLabel,
            Instant updatedAt,
            Provenance provenance
    ) {
        this.runId = runId;
        this.zoneId = zoneId;
        this.overrideMode = overrideMode;
        this.isManualOverride = isManualOverride;
        this.effectiveMode = effectiveMode;
        this.activeDimPct = activeDimPct;
        this.activePowerKw = activePowerKw;
        this.triggerReason = triggerReason;
        this.sequence = sequence;
        this.simulationTimeLabel = simulationTimeLabel;
        this.updatedAt = updatedAt;
        this.provenance = provenance;
    }

    public String getRunId() { return runId; }
    public String getZoneId() { return zoneId; }
    public String getOverrideMode() { return overrideMode; }
    public BigDecimal getDimOverridePct() { return dimOverridePct; }
    public boolean isManualOverride() { return isManualOverride; }
    public String getEffectiveMode() { return effectiveMode; }
    public BigDecimal getActiveDimPct() { return activeDimPct; }
    public BigDecimal getActivePowerKw() { return activePowerKw; }
    public String getTriggerReason() { return triggerReason; }
    public Long getSequence() { return sequence; }
    public String getSimulationTimeLabel() { return simulationTimeLabel; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Provenance getProvenance() { return provenance; }

    public void applyEvaluation(
            String overrideMode,
            boolean isManualOverride,
            String effectiveMode,
            BigDecimal activeDimPct,
            BigDecimal activePowerKw,
            String triggerReason,
            long sequence,
            String simulationTimeLabel,
            Instant updatedAt
    ) {
        this.overrideMode = overrideMode;
        this.isManualOverride = isManualOverride;
        this.effectiveMode = effectiveMode;
        this.activeDimPct = activeDimPct;
        this.activePowerKw = activePowerKw;
        this.triggerReason = triggerReason;
        this.sequence = sequence;
        this.simulationTimeLabel = simulationTimeLabel;
        this.updatedAt = updatedAt;
    }

    public void applyFullEvaluation(
            String overrideMode,
            BigDecimal dimOverridePct,
            boolean isManualOverride,
            String effectiveMode,
            BigDecimal activeDimPct,
            BigDecimal activePowerKw,
            String triggerReason,
            long sequence,
            String simulationTimeLabel,
            Instant updatedAt
    ) {
        this.overrideMode = overrideMode;
        this.dimOverridePct = dimOverridePct;
        this.isManualOverride = isManualOverride;
        this.effectiveMode = effectiveMode;
        this.activeDimPct = activeDimPct;
        this.activePowerKw = activePowerKw;
        this.triggerReason = triggerReason;
        this.sequence = sequence;
        this.simulationTimeLabel = simulationTimeLabel;
        this.updatedAt = updatedAt;
    }
}
