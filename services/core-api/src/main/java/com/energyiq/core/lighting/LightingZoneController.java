package com.energyiq.core.lighting;

import com.energyiq.core.lighting.LightingDtos.LightingZoneListResponse;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/lighting")
@Validated
public class LightingZoneController {
    private final LightingZoneQueryService queryService;

    public LightingZoneController(LightingZoneQueryService queryService) {
        this.queryService = queryService;
    }

    @GetMapping("/zones")
    public LightingZoneListResponse listZones(
            @RequestParam(required = false)
            @Size(min = 1, max = 64)
            @Pattern(regexp = "^[a-z0-9-]+$")
            String assetId,
            @RequestParam(required = false, defaultValue = "all")
            String scope
    ) {
        return queryService.listZones(assetId, scope);
    }
}
