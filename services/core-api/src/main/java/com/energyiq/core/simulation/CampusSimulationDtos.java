package com.energyiq.core.simulation;

import com.energyiq.core.campus.AssetCategory;
import com.energyiq.core.common.Provenance;
import com.energyiq.core.common.UnitSystem;
import com.energyiq.core.simulation.LightingDemandCalculator.EffectiveMode;
import com.energyiq.core.simulation.LightingDemandCalculator.TriggerReason;
import com.energyiq.core.simulation.SeasonalProfileCalculator.Season;
import com.energyiq.core.simulation.SeasonalProfileCalculator.WeatherCondition;
import com.energyiq.core.simulation.SolarGeometryCalculator.DaylightBand;
import com.energyiq.core.simulation.ev.EvModels.EvSimulationSnapshot;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

public final class CampusSimulationDtos {
    private CampusSimulationDtos() {}

    public record ZoneOverridePatch(
            @NotNull EffectiveMode mode,
            @DecimalMin("0.0") @DecimalMax("100.0") BigDecimal dimPct
    ) {}

    public record UpdateCampusSimulationRequest(
            Season season,
            WeatherCondition weatherCondition,
            @Min(0) @Max(1439) Integer timeOfDayMinutes,
            @Min(1) @Max(366) Integer dayOfYear,
            EffectiveMode campusLightingMode,
            @DecimalMin("0.0") @DecimalMax("100.0") BigDecimal campusLightingDimPct,
            Boolean clearZoneOverrides,
            Map<String, @Valid ZoneOverridePatch> zoneOverrides
    ) {}

    public record CampusBuildingStateDto(
            String assetId,
            String name,
            AssetCategory category,
            BigDecimal ratedLoadKw,
            BigDecimal nonLightingRatedKw,
            BigDecimal nonLightingDemandKw,
            BigDecimal interiorLightingKw,
            BigDecimal exteriorLightingKw,
            BigDecimal totalDemandKw,
            BigDecimal doubleCountErrorKw,
            String interiorZoneId,
            String exteriorZoneId,
            List<String> feederLinkIds,
            Provenance provenance
    ) {}

    public record CampusEnergyAssetStateDto(
            String assetId,
            String name,
            AssetCategory category,
            String ratedCapacityLabel,
            BigDecimal currentPowerKw,
            String detailNote,
            List<String> feederLinkIds,
            Provenance provenance
    ) {}

    public record CampusZoneStateDto(
            String zoneId,
            String assetId,
            String name,
            String zoneType,
            String feederLinkId,
            Integer fixtureCount,
            BigDecimal fixtureRatedW,
            BigDecimal ratedPowerKw,
            EffectiveMode overrideMode,
            BigDecimal dimOverridePct,
            boolean isManualOverride,
            EffectiveMode effectiveMode,
            BigDecimal activeDimPct,
            BigDecimal activePowerKw,
            TriggerReason triggerReason,
            Provenance provenance
    ) {}

    public record SyncEnvironmentRequest(
            String timezone,
            String cityId,
            @DecimalMin("-90.0") @DecimalMax("90.0") Double latitudeDeg,
            @DecimalMin("-180.0") @DecimalMax("180.0") Double longitudeDeg,
            String locationLabel,
            Boolean useLiveWeather,
            String referenceInstantIso
    ) {}

    public record CityPresetDto(
            String id,
            String label,
            String timezone,
            double latitudeDeg,
            double longitudeDeg
    ) {}

    public record CampusSimulationResponse(
            String schemaVersion,
            String runId,
            long sequence,
            Provenance provenance,
            UnitSystem unitSystem,
            boolean isFictionalCampus,
            double latitudeDeg,
            double longitudeDeg,
            String timezone,
            String timezoneAbbr,
            String localDateLabel,
            boolean dstActive,
            String hemisphere,
            String locationLabel,
            String simulationMode,
            String weatherSource,
            String weatherObservedAt,
            String weatherMessage,
            boolean hasExternalWeather,
            boolean weatherStale,
            Double cloudCoverPct,
            Double precipitationMm,
            Integer wmoCode,
            Season season,
            WeatherCondition weatherCondition,
            int dayOfYear,
            int timeOfDayMinutes,
            String timeLabel,
            int sunriseMinutes,
            int sunsetMinutes,
            double daylightDurationHours,
            double solarElevationDeg,
            double solarAzimuthDeg,
            double ambientLuxProxy,
            boolean isDaylight,
            DaylightBand daylightBand,
            double outdoorTempC,
            double occupancyFactor,
            double hvacLoadFactor,
            double weatherSolarAttenuation,
            double activeTariffUsdPerKwh,
            BigDecimal estimatedHourlyCostUsd,
            EffectiveMode campusLightingMode,
            BigDecimal campusLightingDimPct,
            BigDecimal campusRatedNonCoincidentKw,
            BigDecimal campusNonLightingKw,
            BigDecimal campusBuildingLightingKw,
            BigDecimal campusOutdoorLightingKw,
            BigDecimal campusTotalLightingKw,
            BigDecimal evChargingKw,
            BigDecimal campusTotalDemandKw,
            BigDecimal solarGenerationKw,
            BigDecimal netGridImportKw,
            BigDecimal netGridExportKw,
            BigDecimal gridImportCapacityKw,
            BigDecimal gridCapacityMarginKw,
            BigDecimal campusDoubleCountErrorKw,
            List<CampusBuildingStateDto> buildings,
            List<CampusEnergyAssetStateDto> energyAssets,
            List<CampusZoneStateDto> zones,
            EvSimulationSnapshot evSimulation,
            List<String> assumptions
    ) {}
}
