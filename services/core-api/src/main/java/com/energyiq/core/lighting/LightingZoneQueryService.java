package com.energyiq.core.lighting;

import com.energyiq.core.common.Provenance;
import com.energyiq.core.common.UnitSystem;
import com.energyiq.core.lighting.LightingDtos.LightingZoneDto;
import com.energyiq.core.lighting.LightingDtos.LightingZoneListResponse;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class LightingZoneQueryService {
    public static final String SCHEMA_VERSION = "1.1.0";
    public static final List<String> VERTICAL_SLICE_ZONE_IDS = List.of(
            "lzn-eng-interior",
            "lzn-eng-exterior",
            "lzn-campus-streets",
            "lzn-campus-pathways"
    );

    private final LightingZoneRepository repository;

    public LightingZoneQueryService(LightingZoneRepository repository) {
        this.repository = repository;
    }

    public LightingZoneListResponse listZones(String assetId, String scope) {
        String normalizedScope = scope == null || scope.isBlank() ? "all" : scope;
        if (!"all".equals(normalizedScope) && !"vertical-slice".equals(normalizedScope)) {
            throw new IllegalArgumentException("scope must be 'all' or 'vertical-slice'.");
        }

        List<LightingZoneEntity> rows;
        if (assetId != null && !assetId.isBlank()) {
            rows = repository.findByAssetIdOrderByIdAsc(assetId);
        } else if ("vertical-slice".equals(normalizedScope)) {
            rows = repository.findByIdInOrderByIdAsc(VERTICAL_SLICE_ZONE_IDS);
        } else {
            rows = repository.findAllByOrderByIdAsc();
        }

        List<LightingZoneDto> dtos = rows.stream().map(LightingZoneDto::from).toList();
        BigDecimal total = dtos.stream()
                .map(LightingZoneDto::ratedPowerKw)
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(3, RoundingMode.HALF_UP);

        return new LightingZoneListResponse(SCHEMA_VERSION, Provenance.SIMULATED, UnitSystem.SI, dtos, total);
    }
}
