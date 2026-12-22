package com.energyiq.core.campus;

import com.energyiq.core.campus.CampusDtos.AssetDetailResponse;
import com.energyiq.core.campus.CampusDtos.AssetListResponse;
import com.energyiq.core.campus.CampusDtos.CampusResponse;
import com.energyiq.core.campus.CampusDtos.LinkListResponse;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
@Validated
public class CampusController {
    private final CampusQueryService queryService;

    public CampusController(CampusQueryService queryService) {
        this.queryService = queryService;
    }

    @GetMapping("/campus")
    public CampusResponse getCampus() {
        return queryService.getCampus();
    }

    @GetMapping("/assets")
    public AssetListResponse listAssets(@RequestParam(required = false) AssetCategory category) {
        return queryService.listAssets(category);
    }

    @GetMapping("/assets/{assetId}")
    public AssetDetailResponse getAssetById(
            @PathVariable
            @Size(min = 1, max = 64)
            @Pattern(regexp = "^[a-z0-9-]+$")
            String assetId
    ) {
        return queryService.getAssetDetail(assetId);
    }

    @GetMapping("/links")
    public LinkListResponse listLinks() {
        return queryService.listLinks();
    }
}
