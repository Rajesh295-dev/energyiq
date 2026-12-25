package com.energyiq.core.simulation;

import com.energyiq.core.config.OriginAuthProperties;
import com.energyiq.core.simulation.CampusSimulationDtos.CampusSimulationResponse;
import com.energyiq.core.simulation.CampusSimulationDtos.CityPresetDto;
import com.energyiq.core.simulation.CampusSimulationDtos.SyncEnvironmentRequest;
import com.energyiq.core.simulation.CampusSimulationDtos.UpdateCampusSimulationRequest;
import com.energyiq.core.simulation.ev.EvModels.EvSimulationSnapshot;
import com.energyiq.core.simulation.ev.EvSimulationDtos.EvFixtureRequest;
import com.energyiq.core.simulation.ev.EvSimulationDtos.EvFixtureStepRequest;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/simulation")
public class CampusSimulationController {
    private final CampusSimulationService service;
    private final OriginAuthProperties originAuthProperties;

    public CampusSimulationController(CampusSimulationService service, OriginAuthProperties originAuthProperties) {
        this.service = service;
        this.originAuthProperties = originAuthProperties;
    }

    @GetMapping("/campus")
    public CampusSimulationResponse getCurrentState(
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId
    ) {
        return service.getCurrentState(sessionId);
    }

    @PutMapping("/campus")
    public CampusSimulationResponse updateControls(
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId,
            @Valid @RequestBody UpdateCampusSimulationRequest request
    ) {
        return service.updateControls(sessionId, request);
    }

    @PostMapping("/campus/sync")
    public CampusSimulationResponse syncEnvironment(
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId,
            @Valid @RequestBody(required = false) SyncEnvironmentRequest request
    ) {
        return service.syncEnvironment(sessionId, request);
    }

    @PostMapping("/campus/reset")
    public CampusSimulationResponse resetState(
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId,
            @Valid @RequestBody(required = false) SyncEnvironmentRequest syncRequest
    ) {
        return service.resetState(sessionId, syncRequest);
    }

    @GetMapping("/campus/cities")
    public List<CityPresetDto> listCities() {
        return LocationCatalog.CITIES.stream()
                .map(c -> new CityPresetDto(c.id(), c.label(), c.timezone(), c.latitudeDeg(), c.longitudeDeg()))
                .toList();
    }

    @GetMapping("/ev")
    public EvSimulationSnapshot getEvSimulation(
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId
    ) {
        return service.getEvSimulation(sessionId);
    }

    @PostMapping("/ev/fixture")
    public CampusSimulationResponse initEvFixture(
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId,
            @Valid @RequestBody EvFixtureRequest request
    ) {
        if (!originAuthProperties.isEvFixturesEnabled()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "EV fixture endpoints are disabled in cloud staging.");
        }
        return service.initEvFixture(sessionId, request);
    }

    @PostMapping("/ev/fixture/step")
    public CampusSimulationResponse stepEvFixture(
            @RequestHeader(value = "X-Session-Id", required = false) String sessionId,
            @Valid @RequestBody EvFixtureStepRequest request
    ) {
        if (!originAuthProperties.isEvFixturesEnabled()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "EV fixture endpoints are disabled in cloud staging.");
        }
        return service.stepEvFixture(sessionId, request);
    }
}
