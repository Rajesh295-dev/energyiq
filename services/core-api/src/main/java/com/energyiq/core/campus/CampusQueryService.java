package com.energyiq.core.campus;

import com.energyiq.core.campus.CampusDtos.AssetDetailResponse;
import com.energyiq.core.campus.CampusDtos.AssetListResponse;
import com.energyiq.core.campus.CampusDtos.CampusResponse;
import com.energyiq.core.campus.CampusDtos.DistributionLinkDto;
import com.energyiq.core.campus.CampusDtos.EnergyAssetSummary;
import com.energyiq.core.campus.CampusDtos.LinkListResponse;
import com.energyiq.core.common.Provenance;
import com.energyiq.core.common.ResourceNotFoundException;
import com.energyiq.core.common.UnitSystem;
import com.energyiq.core.scenario.ScenarioDefinitionRepository;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class CampusQueryService {
    public static final String DEFAULT_CAMPUS_ID = "gautam-university";

    private final CampusRepository campusRepository;
    private final EnergyAssetRepository assetRepository;
    private final DistributionLinkRepository linkRepository;
    private final ScenarioDefinitionRepository scenarioRepository;
    private final String schemaVersion;

    public CampusQueryService(
            CampusRepository campusRepository,
            EnergyAssetRepository assetRepository,
            DistributionLinkRepository linkRepository,
            ScenarioDefinitionRepository scenarioRepository,
            @Value("${energyiq.schema-version:1.0.0}") String schemaVersion
    ) {
        this.campusRepository = campusRepository;
        this.assetRepository = assetRepository;
        this.linkRepository = linkRepository;
        this.scenarioRepository = scenarioRepository;
        this.schemaVersion = schemaVersion;
    }

    public CampusResponse getCampus() {
        CampusEntity campus = campusRepository.findById(DEFAULT_CAMPUS_ID)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "CAMPUS_NOT_FOUND", "Seeded campus '" + DEFAULT_CAMPUS_ID + "' was not found."));
        List<EnergyAssetEntity> assets = assetRepository.findByCampusIdOrderByCategoryAscIdAsc(DEFAULT_CAMPUS_ID);
        List<DistributionLinkEntity> links = linkRepository.findByCampusIdOrderByIdAsc(DEFAULT_CAMPUS_ID);
        long scenarioCount = scenarioRepository.countByCampusId(DEFAULT_CAMPUS_ID);

        Map<String, Integer> categoryCounts = new LinkedHashMap<>();
        for (AssetCategory cat : AssetCategory.values()) {
            categoryCounts.put(cat.name(), 0);
        }
        for (EnergyAssetEntity asset : assets) {
            categoryCounts.merge(asset.getCategory().name(), 1, Integer::sum);
        }

        return new CampusResponse(
                campus.getId(),
                campus.getName(),
                campus.isFictional(),
                campus.getProvenance(),
                campus.getTimezone(),
                campus.getCurrencyCode().trim(),
                campus.getCanvasWidth(),
                campus.getCanvasHeight(),
                campus.getSchemaVersion(),
                assets.size(),
                links.size(),
                Math.toIntExact(scenarioCount),
                categoryCounts
        );
    }

    public AssetListResponse listAssets(AssetCategory category) {
        List<EnergyAssetEntity> rows = category == null
                ? assetRepository.findByCampusIdOrderByCategoryAscIdAsc(DEFAULT_CAMPUS_ID)
                : assetRepository.findByCampusIdAndCategoryOrderByIdAsc(DEFAULT_CAMPUS_ID, category);
        return new AssetListResponse(
                schemaVersion,
                Provenance.SIMULATED,
                UnitSystem.SI,
                rows.stream().map(EnergyAssetSummary::from).toList()
        );
    }

    public AssetDetailResponse getAssetDetail(String assetId) {
        EnergyAssetEntity entity = assetRepository.findById(assetId)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "ASSET_NOT_FOUND", "Energy asset '" + assetId + "' was not found."));
        List<DistributionLinkDto> inbound = linkRepository.findByTargetAssetIdOrderByIdAsc(assetId)
                .stream().map(DistributionLinkDto::from).toList();
        List<DistributionLinkDto> outbound = linkRepository.findBySourceAssetIdOrderByIdAsc(assetId)
                .stream().map(DistributionLinkDto::from).toList();
        return new AssetDetailResponse(schemaVersion, EnergyAssetSummary.from(entity), inbound, outbound);
    }

    public LinkListResponse listLinks() {
        List<DistributionLinkDto> links = linkRepository.findByCampusIdOrderByIdAsc(DEFAULT_CAMPUS_ID)
                .stream().map(DistributionLinkDto::from).toList();
        return new LinkListResponse(schemaVersion, Provenance.SIMULATED, UnitSystem.SI, links);
    }
}
