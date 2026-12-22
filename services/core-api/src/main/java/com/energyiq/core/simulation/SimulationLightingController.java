package com.energyiq.core.simulation;

import com.energyiq.core.simulation.SimulationDtos.UpdateLightingControlRequest;
import com.energyiq.core.simulation.SimulationDtos.VerticalSliceLightingResponse;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/simulation/lighting")
public class SimulationLightingController {
    private final SimulationLightingService service;

    public SimulationLightingController(SimulationLightingService service) {
        this.service = service;
    }

    @GetMapping
    public VerticalSliceLightingResponse getCurrentState() {
        return service.getCurrentState();
    }

    @PutMapping
    public VerticalSliceLightingResponse updateControls(@Valid @RequestBody UpdateLightingControlRequest request) {
        return service.updateControls(request);
    }

    @PostMapping("/reset")
    public VerticalSliceLightingResponse resetState() {
        return service.resetState();
    }
}
