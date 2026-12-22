package com.energyiq.core.lighting;

import com.energyiq.core.common.Provenance;
import com.energyiq.core.common.UnitSystem;
import java.math.BigDecimal;
import java.util.List;

public final class LightingDtos {
    private LightingDtos() {}

    public record LightingZoneDto(
            String id,
            String campusId,
            String assetId,
            String feederLinkId,
            String name,
            String zoneType,
            Integer fixtureCount,
            BigDecimal fixtureRatedW,
            BigDecimal ratedPowerKw,
            String defaultMode,
            BigDecimal defaultDimPct,
            BigDecimal egressMinPct,
            String scheduleProfile,
            boolean occupancyCoupled,
            boolean daylightResponsive,
            BigDecimal duskElevationDeg,
            BigDecimal weatherLuxThreshold,
            Provenance provenance
    ) {
        public static LightingZoneDto from(LightingZoneEntity e) {
            return new LightingZoneDto(
                    e.getId(), e.getCampusId(), e.getAssetId(), e.getFeederLinkId(),
                    e.getName(), e.getZoneType(), e.getFixtureCount(), e.getFixtureRatedW(),
                    e.getRatedPowerKw(), e.getDefaultMode(), e.getDefaultDimPct(),
                    e.getEgressMinPct(), e.getScheduleProfile(), e.isOccupancyCoupled(),
                    e.isDaylightResponsive(), e.getDuskElevationDeg(),
                    e.getWeatherLuxThreshold(), e.getProvenance()
            );
        }
    }

    public record LightingZoneListResponse(
            String schemaVersion,
            Provenance provenance,
            UnitSystem unitSystem,
            List<LightingZoneDto> zones,
            BigDecimal totalRatedPowerKw
    ) {}
}
