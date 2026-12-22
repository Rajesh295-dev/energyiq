package com.energyiq.core.campus;

import com.energyiq.core.common.Provenance;
import com.energyiq.core.common.UnitSystem;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

public final class CampusDtos {
    private CampusDtos() {}

    public record CampusResponse(
            String id,
            String name,
            boolean isFictional,
            Provenance provenance,
            String timezone,
            String currencyCode,
            int canvasWidth,
            int canvasHeight,
            String schemaVersion,
            int assetCount,
            int linkCount,
            int scenarioCount,
            Map<String, Integer> categoryCounts
    ) {}

    public record EnergyAssetSummary(
            String id,
            String campusId,
            String name,
            AssetCategory category,
            String description,
            BigDecimal schematicX,
            BigDecimal schematicY,
            BigDecimal ratedLoadKw,
            BigDecimal ratedGenerationKw,
            BigDecimal energyCapacityKwh,
            BigDecimal maxChargeKw,
            BigDecimal maxDischargeKw,
            BigDecimal socMinPct,
            BigDecimal socMaxPct,
            BigDecimal initialSocPct,
            BigDecimal roundTripEfficiency,
            Integer chargerCount,
            BigDecimal flexibleLoadRatio,
            BigDecimal maxImportKw,
            BigDecimal maxExportKw,
            Provenance provenance,
            UnitSystem unitSystem
    ) {
        public static EnergyAssetSummary from(EnergyAssetEntity e) {
            return new EnergyAssetSummary(
                    e.getId(), e.getCampusId(), e.getName(), e.getCategory(), e.getDescription(),
                    e.getSchematicX(), e.getSchematicY(), e.getRatedLoadKw(), e.getRatedGenerationKw(),
                    e.getEnergyCapacityKwh(), e.getMaxChargeKw(), e.getMaxDischargeKw(),
                    e.getSocMinPct(), e.getSocMaxPct(), e.getInitialSocPct(), e.getRoundTripEfficiency(),
                    e.getChargerCount(), e.getFlexibleLoadRatio(), e.getMaxImportKw(), e.getMaxExportKw(),
                    e.getProvenance(), e.getUnitSystem()
            );
        }
    }

    public record DistributionLinkDto(
            String id,
            String campusId,
            String sourceAssetId,
            String targetAssetId,
            LinkTier tier,
            BigDecimal capacityKw,
            BigDecimal lineLossFactor,
            Provenance provenance
    ) {
        public static DistributionLinkDto from(DistributionLinkEntity e) {
            return new DistributionLinkDto(
                    e.getId(), e.getCampusId(), e.getSourceAssetId(), e.getTargetAssetId(),
                    e.getTier(), e.getCapacityKw(), e.getLineLossFactor(), e.getProvenance()
            );
        }
    }

    public record AssetListResponse(
            String schemaVersion,
            Provenance provenance,
            UnitSystem unitSystem,
            List<EnergyAssetSummary> assets
    ) {}

    public record AssetDetailResponse(
            String schemaVersion,
            EnergyAssetSummary asset,
            List<DistributionLinkDto> inboundLinks,
            List<DistributionLinkDto> outboundLinks
    ) {}

    public record LinkListResponse(
            String schemaVersion,
            Provenance provenance,
            UnitSystem unitSystem,
            List<DistributionLinkDto> links
    ) {}
}
