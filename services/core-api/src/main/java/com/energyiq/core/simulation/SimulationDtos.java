package com.energyiq.core.simulation;

import com.energyiq.core.common.Provenance;
import com.energyiq.core.common.UnitSystem;
import com.energyiq.core.simulation.LightingDemandCalculator.ControlMode;
import com.energyiq.core.simulation.LightingDemandCalculator.EffectiveMode;
import com.energyiq.core.simulation.LightingDemandCalculator.TriggerReason;
import com.energyiq.core.simulation.SolarGeometryCalculator.DaylightBand;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

public final class SimulationDtos {
    private SimulationDtos() {}

    public record UpdateLightingControlRequest(
            @Min(0) @Max(1439) Integer timeOfDayMinutes,
            @Min(1) @Max(366) Integer dayOfYear,
            ControlMode campusLightingMode,
            Map<String, ControlMode> zoneOverrides
    ) {}

    public record LightingZoneStateDto(
            String zoneId,
            String assetId,
            String name,
            String zoneType,
            String feederLinkId,
            Integer fixtureCount,
            BigDecimal fixtureRatedW,
            BigDecimal ratedPowerKw,
            ControlMode overrideMode,
            boolean isManualOverride,
            EffectiveMode effectiveMode,
            BigDecimal activeDimPct,
            BigDecimal activePowerKw,
            TriggerReason triggerReason,
            Provenance provenance
    ) {}

    public record VerticalSliceLightingResponse(
            String schemaVersion,
            String runId,
            long sequence,
            Provenance provenance,
            UnitSystem unitSystem,
            boolean isFictionalCampus,
            double latitudeDeg,
            String timezone,
            int dayOfYear,
            String season,
            int timeOfDayMinutes,
            String timeLabel,
            double solarElevationDeg,
            double solarAzimuthDeg,
            int sunriseMinutes,
            int sunsetMinutes,
            boolean isDaylight,
            DaylightBand daylightBand,
            ControlMode campusLightingMode,
            String buildingId,
            BigDecimal buildingRatedLoadKw,
            BigDecimal buildingNonLightingRatedKw,
            BigDecimal buildingSimulatedNonLightingKw,
            BigDecimal buildingInteriorLightingKw,
            BigDecimal buildingExteriorLightingKw,
            BigDecimal buildingTotalDemandKw,
            BigDecimal buildingLightingDoubleCountErrorKw,
            BigDecimal outdoorSliceRatedKw,
            BigDecimal outdoorSliceLightingKw,
            BigDecimal sliceTotalDemandKw,
            List<LightingZoneStateDto> zones,
            List<String> assumptions
    ) {}
}
