package com.energyiq.core.simulation;

import com.energyiq.core.campus.EnergyAssetEntity;
import com.energyiq.core.campus.EnergyAssetRepository;
import com.energyiq.core.common.Provenance;
import com.energyiq.core.common.ResourceNotFoundException;
import com.energyiq.core.common.UnitSystem;
import com.energyiq.core.lighting.LightingZoneEntity;
import com.energyiq.core.lighting.LightingZoneQueryService;
import com.energyiq.core.lighting.LightingZoneRepository;
import com.energyiq.core.simulation.LightingDemandCalculator.ControlMode;
import com.energyiq.core.simulation.LightingDemandCalculator.ZoneEvaluationInput;
import com.energyiq.core.simulation.LightingDemandCalculator.ZoneEvaluationResult;
import com.energyiq.core.simulation.SimulationDtos.LightingZoneStateDto;
import com.energyiq.core.simulation.SimulationDtos.UpdateLightingControlRequest;
import com.energyiq.core.simulation.SimulationDtos.VerticalSliceLightingResponse;
import com.energyiq.core.simulation.SolarGeometryCalculator.SolarPosition;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SimulationLightingService {
    public static final String SCHEMA_VERSION = "1.1.0";
    public static final String VERTICAL_SLICE_RUN_ID = "phase2a-vertical-slice";
    public static final String ENG_BUILDING_ID = "bld-engineering";
    public static final int DEFAULT_DAY_OF_YEAR = 110;
    public static final int DEFAULT_TIME_MINUTES = 600; // 10:00 AM Spring Clear

    private static final Set<String> SLICE_ZONE_SET = Set.copyOf(LightingZoneQueryService.VERTICAL_SLICE_ZONE_IDS);
    private static final List<String> ASSUMPTIONS = List.of(
            "Gautam University is fictional; solar geometry uses synthetic 40.0 deg N local solar time (America/New_York).",
            "Raman Engineering Hall lighting (136.0 kW interior + 17.0 kW exterior = 153.0 kW) is carved out of its 850.0 kW rated load (697.0 kW non-lighting base, 0.0 kW double-counting).",
            "200 W fixtures represent synthetic equivalent LED luminaire banks; non-lighting load follows a deterministic weekday occupancy curve independent of lighting toggles.",
            "Outdoor vertical-slice zones (Campus Avenue Streetlights 24.0 kW + Pedestrian Pathway Bollards 9.6 kW) contribute independently to slice demand."
    );

    private final SimulationRunRepository runRepository;
    private final LightingZoneRepository zoneRepository;
    private final LightingZoneStateRepository stateRepository;
    private final EnergyAssetRepository assetRepository;

    public SimulationLightingService(
            SimulationRunRepository runRepository,
            LightingZoneRepository zoneRepository,
            LightingZoneStateRepository stateRepository,
            EnergyAssetRepository assetRepository
    ) {
        this.runRepository = runRepository;
        this.zoneRepository = zoneRepository;
        this.stateRepository = stateRepository;
        this.assetRepository = assetRepository;
    }

    @Transactional
    public VerticalSliceLightingResponse getCurrentState() {
        SimulationRunEntity run = getOrCreateRun();
        List<LightingZoneEntity> zones = loadSliceZones();
        Map<String, ControlMode> overrides = loadOverrides(run.getId());
        return evaluateAndPersist(run, zones, overrides, false, false);
    }

    @Transactional
    public VerticalSliceLightingResponse updateControls(UpdateLightingControlRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Request body is required.");
        }
        if (request.zoneOverrides() != null) {
            for (Map.Entry<String, ControlMode> entry : request.zoneOverrides().entrySet()) {
                if (!SLICE_ZONE_SET.contains(entry.getKey())) {
                    throw new IllegalArgumentException(
                            "Zone '" + entry.getKey() + "' is not part of the Phase 2A vertical slice."
                    );
                }
                if (entry.getValue() == null) {
                    throw new IllegalArgumentException("Override mode must not be null for zone '" + entry.getKey() + "'.");
                }
            }
        }

        SimulationRunEntity run = getOrCreateRun();
        int nextDay = request.dayOfYear() != null ? request.dayOfYear() : run.getDayOfYear();
        int nextMinutes = request.timeOfDayMinutes() != null ? request.timeOfDayMinutes() : run.getTimeOfDayMinutes();
        ControlMode nextCampusMode = request.campusLightingMode() != null
                ? request.campusLightingMode()
                : ControlMode.valueOf(run.getCampusLightingMode());

        Map<String, ControlMode> overrides = loadOverrides(run.getId());
        if (request.zoneOverrides() != null) {
            overrides.putAll(request.zoneOverrides());
        }

        run.updateState(
                nextDay,
                nextMinutes,
                nextCampusMode.name(),
                run.getSequence() + 1L,
                "PAUSED",
                Instant.now()
        );
        runRepository.save(run);

        return evaluateAndPersist(run, loadSliceZones(), overrides, true, true);
    }

    @Transactional
    public VerticalSliceLightingResponse resetState() {
        SimulationRunEntity run = getOrCreateRun();
        run.updateState(
                DEFAULT_DAY_OF_YEAR,
                DEFAULT_TIME_MINUTES,
                ControlMode.AUTO.name(),
                run.getSequence() + 1L,
                "RESET",
                Instant.now()
        );
        runRepository.save(run);

        Map<String, ControlMode> cleared = new HashMap<>();
        for (String zoneId : LightingZoneQueryService.VERTICAL_SLICE_ZONE_IDS) {
            cleared.put(zoneId, ControlMode.AUTO);
        }
        return evaluateAndPersist(run, loadSliceZones(), cleared, true, true);
    }

    private SimulationRunEntity getOrCreateRun() {
        return runRepository.findById(VERTICAL_SLICE_RUN_ID).orElseGet(() -> runRepository.save(
                new SimulationRunEntity(
                        VERTICAL_SLICE_RUN_ID,
                        "gautam-university",
                        "normal-weekday",
                        1001L,
                        "SPRING",
                        DEFAULT_DAY_OF_YEAR,
                        "CLEAR",
                        DEFAULT_TIME_MINUTES,
                        ControlMode.AUTO.name(),
                        0L,
                        "PAUSED",
                        Instant.now(),
                        Provenance.SIMULATED
                )
        ));
    }

    private List<LightingZoneEntity> loadSliceZones() {
        List<LightingZoneEntity> zones = zoneRepository.findByIdInOrderByIdAsc(
                LightingZoneQueryService.VERTICAL_SLICE_ZONE_IDS
        );
        if (zones.size() != LightingZoneQueryService.VERTICAL_SLICE_ZONE_IDS.size()) {
            throw new ResourceNotFoundException("LIGHTING_SLICE_INCOMPLETE", "Vertical-slice lighting zones are missing.");
        }
        return zones;
    }

    private Map<String, ControlMode> loadOverrides(String runId) {
        Map<String, ControlMode> map = new HashMap<>();
        for (LightingZoneStateEntity entity : stateRepository.findByRunIdOrderByZoneIdAsc(runId)) {
            map.put(entity.getZoneId(), ControlMode.valueOf(entity.getOverrideMode()));
        }
        return map;
    }

    private VerticalSliceLightingResponse evaluateAndPersist(
            SimulationRunEntity run,
            List<LightingZoneEntity> zones,
            Map<String, ControlMode> overrides,
            boolean forcePersist,
            boolean bumpTimestamp
    ) {
        SolarPosition solar = SolarGeometryCalculator.compute(run.getDayOfYear(), run.getTimeOfDayMinutes());
        String timeLabel = SolarGeometryCalculator.formatClock(run.getTimeOfDayMinutes());
        ControlMode campusMode = ControlMode.valueOf(run.getCampusLightingMode());
        Instant now = bumpTimestamp ? Instant.now() : run.getUpdatedAt();

        Map<String, LightingZoneStateEntity> existingByZone = new HashMap<>();
        for (LightingZoneStateEntity e : stateRepository.findByRunIdOrderByZoneIdAsc(run.getId())) {
            existingByZone.put(e.getZoneId(), e);
        }

        BigDecimal bldInteriorRated = BigDecimal.ZERO;
        BigDecimal bldExteriorRated = BigDecimal.ZERO;
        BigDecimal bldInteriorActive = BigDecimal.ZERO;
        BigDecimal bldExteriorActive = BigDecimal.ZERO;
        BigDecimal outdoorRated = BigDecimal.ZERO;
        BigDecimal outdoorActive = BigDecimal.ZERO;

        List<LightingZoneStateDto> zoneDtos = new java.util.ArrayList<>(zones.size());
        for (LightingZoneEntity z : zones) {
            ControlMode override = overrides.getOrDefault(z.getId(), ControlMode.AUTO);
            ZoneEvaluationResult eval = LightingDemandCalculator.evaluateZone(new ZoneEvaluationInput(
                    z.getId(),
                    z.getZoneType(),
                    z.getScheduleProfile(),
                    z.getRatedPowerKw(),
                    z.getEgressMinPct(),
                    z.getDuskElevationDeg().doubleValue(),
                    campusMode,
                    override,
                    run.getTimeOfDayMinutes(),
                    solar.elevationDeg()
            ));

            LightingZoneStateEntity state = existingByZone.get(z.getId());
            if (state == null) {
                state = new LightingZoneStateEntity(
                        run.getId(), z.getId(), eval.overrideMode().name(), eval.isManualOverride(),
                        eval.effectiveMode().name(), eval.activeDimPct(), eval.activePowerKw(),
                        eval.triggerReason().name(), run.getSequence(), timeLabel, now, Provenance.SIMULATED
                );
                stateRepository.save(state);
            } else if (forcePersist) {
                state.applyEvaluation(
                        eval.overrideMode().name(), eval.isManualOverride(),
                        eval.effectiveMode().name(), eval.activeDimPct(), eval.activePowerKw(),
                        eval.triggerReason().name(), run.getSequence(), timeLabel, now
                );
                stateRepository.save(state);
            }

            if (ENG_BUILDING_ID.equals(z.getAssetId())) {
                if ("INTERIOR".equals(z.getZoneType())) {
                    bldInteriorRated = bldInteriorRated.add(z.getRatedPowerKw());
                    bldInteriorActive = bldInteriorActive.add(eval.activePowerKw());
                } else {
                    bldExteriorRated = bldExteriorRated.add(z.getRatedPowerKw());
                    bldExteriorActive = bldExteriorActive.add(eval.activePowerKw());
                }
            } else {
                outdoorRated = outdoorRated.add(z.getRatedPowerKw());
                outdoorActive = outdoorActive.add(eval.activePowerKw());
            }

            zoneDtos.add(new LightingZoneStateDto(
                    z.getId(),
                    z.getAssetId(),
                    z.getName(),
                    z.getZoneType(),
                    z.getFeederLinkId(),
                    z.getFixtureCount(),
                    z.getFixtureRatedW(),
                    z.getRatedPowerKw(),
                    eval.overrideMode(),
                    eval.isManualOverride(),
                    eval.effectiveMode(),
                    eval.activeDimPct(),
                    eval.activePowerKw(),
                    eval.triggerReason(),
                    Provenance.SIMULATED
            ));
        }

        EnergyAssetEntity engHall = assetRepository.findById(ENG_BUILDING_ID)
                .orElseThrow(() -> new ResourceNotFoundException("ASSET_NOT_FOUND", "Asset bld-engineering missing."));
        BigDecimal buildingRatedKw = engHall.getRatedLoadKw().setScale(3, RoundingMode.HALF_UP);
        BigDecimal carvedLightingKw = bldInteriorRated.add(bldExteriorRated).setScale(3, RoundingMode.HALF_UP);
        BigDecimal nonLightingRatedKw = buildingRatedKw.subtract(carvedLightingKw).setScale(3, RoundingMode.HALF_UP);
        BigDecimal simNonLightingKw = LightingDemandCalculator.computeEngineeringNonLightingKw(
                nonLightingRatedKw, run.getTimeOfDayMinutes()
        );
        BigDecimal buildingTotalKw = simNonLightingKw
                .add(bldInteriorActive)
                .add(bldExteriorActive)
                .setScale(3, RoundingMode.HALF_UP);
        BigDecimal doubleCountErr = nonLightingRatedKw
                .add(carvedLightingKw)
                .subtract(buildingRatedKw)
                .abs()
                .setScale(3, RoundingMode.HALF_UP);
        BigDecimal sliceTotalKw = buildingTotalKw.add(outdoorActive).setScale(3, RoundingMode.HALF_UP);

        return new VerticalSliceLightingResponse(
                SCHEMA_VERSION,
                run.getId(),
                run.getSequence(),
                Provenance.SIMULATED,
                UnitSystem.SI,
                true,
                solar.latitudeDeg(),
                "America/New_York",
                run.getDayOfYear(),
                run.getSeason(),
                run.getTimeOfDayMinutes(),
                timeLabel,
                solar.elevationDeg(),
                solar.azimuthDeg(),
                solar.sunriseMinutes(),
                solar.sunsetMinutes(),
                solar.isDaylight(),
                solar.daylightBand(),
                campusMode,
                ENG_BUILDING_ID,
                buildingRatedKw,
                nonLightingRatedKw,
                simNonLightingKw,
                bldInteriorActive.setScale(3, RoundingMode.HALF_UP),
                bldExteriorActive.setScale(3, RoundingMode.HALF_UP),
                buildingTotalKw,
                doubleCountErr,
                outdoorRated.setScale(3, RoundingMode.HALF_UP),
                outdoorActive.setScale(3, RoundingMode.HALF_UP),
                sliceTotalKw,
                zoneDtos,
                ASSUMPTIONS
        );
    }
}
