package com.energyiq.core.simulation;

import com.energyiq.core.simulation.CampusSimulationDtos.CampusSimulationResponse;
import com.energyiq.core.simulation.CampusSimulationDtos.CityPresetDto;
import com.energyiq.core.simulation.CampusSimulationDtos.SyncEnvironmentRequest;
import com.energyiq.core.simulation.CampusSimulationDtos.UpdateCampusSimulationRequest;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/simulation/campus")
public class CampusSimulationController {
    private final CampusSimulationService service;

    public CampusSimulationController(CampusSimulationService service) {
        this.service = service;
    }

    @GetMapping
    public CampusSimulationResponse getCurrentState(
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId
    ) {
        return service.getCurrentState(sessionId);
    }

    @PutMapping
    public CampusSimulationResponse updateControls(
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId,
            @Valid @RequestBody UpdateCampusSimulationRequest request
    ) {
        return service.updateControls(sessionId, request);
    }

    @PostMapping("/sync")
    public CampusSimulationResponse syncEnvironment(
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId,
            @Valid @RequestBody(required = false) SyncEnvironmentRequest request
    ) {
        return service.syncEnvironment(sessionId, request);
    }

    @PostMapping("/reset")
    public CampusSimulationResponse resetState(
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId,
            @Valid @RequestBody(required = false) SyncEnvironmentRequest syncRequest
    ) {
        return service.resetState(sessionId, syncRequest);
    }

    @GetMapping("/cities")
    public List<CityPresetDto> listCities() {
        return LocationCatalog.CITIES.stream()
                .map(c -> new CityPresetDto(c.id(), c.label(), c.timezone(), c.latitudeDeg(), c.longitudeDeg()))
                .toList();
    }
}
