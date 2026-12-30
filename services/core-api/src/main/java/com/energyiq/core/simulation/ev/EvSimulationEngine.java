package com.energyiq.core.simulation.ev;

import com.energyiq.core.common.Provenance;
import com.energyiq.core.simulation.SeasonalProfileCalculator.Season;
import com.energyiq.core.simulation.ev.CampusRoadGraph.HubSpec;
import com.energyiq.core.simulation.ev.CampusRoadGraph.PortSpec;
import com.energyiq.core.simulation.ev.CampusRoadGraph.SamplePose;
import com.energyiq.core.simulation.ev.EvChargingPhysics.AllocationResult;
import com.energyiq.core.simulation.ev.EvChargingPhysics.ChargeStepResult;
import com.energyiq.core.simulation.ev.EvChargingPhysics.ChargingRequest;
import com.energyiq.core.simulation.ev.EvChargingPhysics.PowerAllocation;
import com.energyiq.core.simulation.ev.EvModels.EvChargerTier;
import com.energyiq.core.simulation.ev.EvModels.EvChargingPort;
import com.energyiq.core.simulation.ev.EvModels.EvCurtailmentReason;
import com.energyiq.core.simulation.ev.EvModels.EvEventType;
import com.energyiq.core.simulation.ev.EvModels.EvFixtureId;
import com.energyiq.core.simulation.ev.EvModels.EvHubState;
import com.energyiq.core.simulation.ev.EvModels.EvLifecycleStatus;
import com.energyiq.core.simulation.ev.EvModels.EvPortStatus;
import com.energyiq.core.simulation.ev.EvModels.EvScenarioFixture;
import com.energyiq.core.simulation.ev.EvModels.EvSimulationEvent;
import com.energyiq.core.simulation.ev.EvModels.EvSimulationSnapshot;
import com.energyiq.core.simulation.ev.EvModels.EvVehicleCategory;
import com.energyiq.core.simulation.ev.EvModels.EvVehicleState;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;

/**
 * Pure deterministic, backend-authoritative EV movement and 26-port charging simulation engine.
 * - Zero Spring / DB / wall-clock calls (explicit Instant and dtSeconds passed in).
 * - Enforces exclusive port reservation, FIFO waiting queues, hub caps (350/220 kW),
 *   campus grid import headroom (<= 5,000 kW), zero ghost kW, and 8-state transition allow-list.
 */
public final class EvSimulationEngine {
    public static final String SCHEMA_VERSION = "1.0.0";
    public static final String HUB_A_ID = "ev-west-hub";
    public static final String HUB_B_ID = "ev-south-hub";
    public static final int MAX_ACTIVE_VEHICLES = 40;
    public static final int MAX_EVENTS = 40;
    private static final double MIN_HEADWAY_METERS = 6.5;
    private static final double MAX_ACCEL_MPS2 = 2.2;
    private static final double MAX_DECEL_MPS2 = 2.8;
    private static final double ARRIVING_DURATION_LIVE_S = 2.0;
    private static final double PARKING_DURATION_LIVE_S = 6.0;
    private static final double PARKING_DURATION_FIXTURE_S = 4.0;
    private static final double UNPLUG_GRACE_LIVE_S = 20.0;
    private static final double UNPLUG_GRACE_FIXTURE_S = 3.0;
    private static final double UNPARK_DURATION_LIVE_S = 5.0;
    private static final double UNPARK_DURATION_FIXTURE_S = 3.0;
    private static final double EXITED_RETENTION_S = 10.0;

    private static final String[] COLORS = {
            "#2f4f6f", "#dce3e8", "#3e6253", "#64707a", "#8a99a4", "#b8afa2", "#2d3b45", "#5a7284"
    };
    private static final Map<EvVehicleCategory, String[]> MODELS = Map.of(
            EvVehicleCategory.COMPACT_EV, new String[]{"Leafline Compact 58", "Breeze City 58"},
            EvVehicleCategory.HATCHBACK, new String[]{"VoltHatch 64", "Metro EV 64"},
            EvVehicleCategory.SEDAN, new String[]{"Meridian Sedan 75", "Horizon S75"},
            EvVehicleCategory.SUV, new String[]{"Ridgeway SUV 92", "Summit E92"}
    );

    private static final class MutablePort {
        final PortSpec spec;
        EvPortStatus status = EvPortStatus.AVAILABLE;
        String occupyingVehicleId = null;
        BigDecimal deliveredPowerKw = EvChargingPhysics.ZERO_KW;

        MutablePort(PortSpec spec) {
            this.spec = spec;
        }
    }

    private static final class MutableHub {
        final HubSpec spec;
        final Map<String, MutablePort> ports = new LinkedHashMap<>();
        final List<String> queue = new ArrayList<>();
        boolean curtailed = false;

        MutableHub(HubSpec spec) {
            this.spec = spec;
            for (PortSpec p : spec.ports()) {
                ports.put(p.portId(), new MutablePort(p));
            }
        }
    }

    private static final class MutableVehicle {
        final String vehicleId;
        final String displayLabel;
        final EvVehicleCategory category;
        final String modelName;
        final String colorHex;
        final BigDecimal batteryCapacityKwh;
        final BigDecimal maxChargeRateAcKw;
        final BigDecimal maxChargeRateDcKw;
        final Instant arrivedAt;

        EvLifecycleStatus status;
        double positionX;
        double positionZ;
        double headingRad;
        double speedMps;
        String routeId;
        double routeProgress;
        String destinationHubId;
        String assignedPortId;
        Integer queuePosition;
        BigDecimal currentSocPct;
        BigDecimal targetSocPct;
        BigDecimal chargingPowerKw = EvChargingPhysics.ZERO_KW;
        BigDecimal energyDeliveredKwh = BigDecimal.ZERO.setScale(4, RoundingMode.HALF_UP);
        EvCurtailmentReason curtailmentReason = EvCurtailmentReason.NONE;
        Instant chargingStartedAt;
        Instant chargingEndedAt;
        boolean headlightsOn;
        boolean reassignedOnce;
        boolean prefersDc;

        // Smooth transition timers/anchors (pure deterministic simulation state)
        double stateTimerS = 0.0;
        double fromX;
        double fromZ;
        double fromHeading;
        boolean unparking = false;
        boolean notifiedCurtail = false;

        MutableVehicle(
                String vehicleId,
                String displayLabel,
                EvVehicleCategory category,
                String modelName,
                String colorHex,
                Instant arrivedAt,
                EvLifecycleStatus status,
                String routeId,
                String destinationHubId,
                BigDecimal currentSocPct,
                BigDecimal targetSocPct,
                boolean prefersDc
        ) {
            this.vehicleId = vehicleId;
            this.displayLabel = displayLabel;
            this.category = category;
            this.modelName = modelName;
            this.colorHex = colorHex;
            this.batteryCapacityKwh = BigDecimal.valueOf(category.batteryCapacityKwh).setScale(2, RoundingMode.HALF_UP);
            this.maxChargeRateAcKw = BigDecimal.valueOf(category.maxAcChargeKw).setScale(3, RoundingMode.HALF_UP);
            this.maxChargeRateDcKw = BigDecimal.valueOf(category.maxDcChargeKw).setScale(3, RoundingMode.HALF_UP);
            this.arrivedAt = arrivedAt;
            this.status = status;
            this.routeId = routeId;
            this.destinationHubId = destinationHubId;
            this.currentSocPct = currentSocPct.setScale(2, RoundingMode.HALF_UP);
            this.targetSocPct = targetSocPct.setScale(2, RoundingMode.HALF_UP);
            this.prefersDc = prefersDc;
        }

        BigDecimal maxChargeRateFor(MutablePort port) {
            if (port != null && port.spec.chargerTier() == EvChargerTier.DC_FAST) {
                return maxChargeRateDcKw;
            }
            return maxChargeRateAcKw;
        }
    }

    private final CampusRoadGraph roadGraph;
    private final long seed;
    private final Random rng;
    private final Map<String, MutableHub> hubs = new LinkedHashMap<>();
    private final Map<String, MutableVehicle> vehicles = new LinkedHashMap<>();
    private final Deque<EvSimulationEvent> events = new ArrayDeque<>();
    private EvScenarioFixture fixture = EvScenarioFixture.NONE;
    private long sequence = 0L;
    private int nextVehicleNumber = 101;
    private int eventCounter = 0;
    private double arrivalAccumulatorA = 0.0;
    private double arrivalAccumulatorB = 0.0;
    private long invalidTransitionCount = 0L;
    private BigDecimal lastEnergyBalanceErrorKw = EvChargingPhysics.ZERO_KW;
    private EvSimulationSnapshot lastSnapshot;
    private int lastStepArrivals = 0;
    private int lastStepDepartures = 0;

    public EvSimulationEngine(CampusRoadGraph roadGraph, long seed) {
        this.roadGraph = roadGraph;
        this.seed = seed;
        this.rng = new Random(seed);
        for (HubSpec hubSpec : roadGraph.hubs().values()) {
            hubs.put(hubSpec.hubId(), new MutableHub(hubSpec));
        }
    }

    public static long deriveSeed(long baseSeed, int dayOfYear, int minuteBucket, Season season) {
        long s = baseSeed * 31L + dayOfYear * 97L + minuteBucket * 17L + season.ordinal() * 131L;
        return s == 0L ? 1001L : s;
    }

    public EvScenarioFixture fixture() {
        return fixture;
    }

    public int lastStepArrivals() {
        return lastStepArrivals;
    }

    public int lastStepDepartures() {
        return lastStepDepartures;
    }

    public long invalidTransitionCount() {
        return invalidTransitionCount;
    }

    public EvSimulationSnapshot snapshot() {
        return lastSnapshot;
    }

    /**
     * Initialize a live visitor fleet deterministically with varied valid lifecycle states
     * so campus activity is immediately observable while keeping charging durations realistic.
     */
    public EvSimulationSnapshot initLiveFleet(
            Instant now,
            int timeOfDayMinutes,
            Season season,
            double ambientLuxProxy,
            double solarElevationDeg,
            BigDecimal nonEvNetImportKw,
            BigDecimal gridImportCapKw
    ) {
        resetInternal();
        fixture = EvScenarioFixture.NONE;
        boolean dark = isDark(ambientLuxProxy, solarElevationDeg);
        double hour = timeOfDayMinutes / 60.0;

        // Time-of-day realistic occupancy matching commuter Hub A and residential Hub B
        int hubATarget = computeInitialHubCount(HUB_A_ID, hour, season);
        int hubBTarget = computeInitialHubCount(HUB_B_ID, hour, season);

        spawnInitialChargingCluster(HUB_A_ID, hubATarget, now, dark);
        spawnInitialChargingCluster(HUB_B_ID, hubBTarget, now, dark);

        // One vehicle completing charge so visitors see realistic unplugging/release
        if (hasAvailablePort(HUB_A_ID)) {
            MutableVehicle done = spawnParkedVehicle(HUB_A_ID, now.minusSeconds(3600), 80.0, 80.0, dark, EvLifecycleStatus.CHARGE_COMPLETE);
            done.chargingStartedAt = now.minusSeconds(3580);
            done.chargingEndedAt = now.minusSeconds(8);
            done.energyDeliveredKwh = new BigDecimal("18.4000");
            MutablePort port = getPort(HUB_A_ID, done.assignedPortId);
            port.status = EvPortStatus.COMPLETE;
            emitEvent(EvEventType.CHARGE_COMPLETE, done, HUB_A_ID, port.spec.portId(),
                    done.displayLabel + " finished charging at " + port.spec.portId(), EvChargingPhysics.ZERO_KW, now);
        }

        // Moving vehicles immediately visible along campus roads (entrance -> hubs & hub -> exit)
        spawnEnRouteVehicle(HUB_A_ID, 0.34, now.minusSeconds(18), dark, false);
        spawnEnRouteVehicle(HUB_B_ID, 0.56, now.minusSeconds(24), dark, false);
        spawnArrivingVehicle(HUB_A_ID, now, dark);
        spawnDepartingVehicle(HUB_B_ID, 0.42, now.minusSeconds(3650), dark);

        return rebuildSnapshot(now, nonEvNetImportKw, gridImportCapKw);
    }

    /**
     * Initialize a separately labeled deterministic test fixture inside this isolated session.
     */
    public EvSimulationSnapshot initFixture(
            EvFixtureId fixtureId,
            Double requestedTimeScale,
            Instant now,
            double ambientLuxProxy,
            double solarElevationDeg,
            BigDecimal nonEvNetImportKw,
            BigDecimal gridImportCapKw
    ) {
        resetInternal();
        double scale = requestedTimeScale != null ? Math.max(1.0, Math.min(600.0, requestedTimeScale)) : 1.0;
        fixture = new EvScenarioFixture(true, fixtureId.wireId, "SIMULATED TEST FIXTURE · ACCELERATED", scale);
        boolean dark = isDark(ambientLuxProxy, solarElevationDeg);

        switch (fixtureId) {
            case FULL_LIFECYCLE_SINGLE -> {
                // Single deterministic vehicle ev-demo-001 entering gate -> DC fast bay eva-15 (78% -> 80% realistic ~120s) -> exit
                MutableVehicle demo = new MutableVehicle(
                        "ev-demo-001",
                        "EV-DEMO",
                        EvVehicleCategory.SEDAN,
                        "Meridian Sedan 75",
                        "#2f4f6f",
                        now,
                        EvLifecycleStatus.ARRIVING,
                        roadGraph.requireHub(HUB_A_ID).arrivalRouteId(),
                        HUB_A_ID,
                        new BigDecimal("78.00"),
                        new BigDecimal("80.00"),
                        true
                );
                SamplePose start = roadGraph.sampleRoute(demo.routeId, 0.0);
                demo.positionX = start.x();
                demo.positionZ = start.z();
                demo.headingRad = start.headingRad();
                demo.headlightsOn = dark;
                vehicles.put(demo.vehicleId, demo);
                emitEvent(EvEventType.VEHICLE_ARRIVING, demo, HUB_A_ID, null,
                        "EV-DEMO arriving at main gate (fixture)", EvChargingPhysics.ZERO_KW, now);
            }
            case FULL_HUB_QUEUE -> {
                // Fill all 26/26 ports (16 Hub A + 10 Hub B), place 2 waiting in Hub A FIFO queue + 1 arriving
                spawnInitialChargingCluster(HUB_A_ID, 16, now, dark);
                spawnInitialChargingCluster(HUB_B_ID, 10, now, dark);
                for (int i = 0; i < 2; i++) {
                    MutableVehicle waiting = createRandomVehicle(HUB_A_ID, now.minusSeconds(20 - i * 5L), dark, false);
                    waiting.status = EvLifecycleStatus.WAITING;
                    enqueue(HUB_A_ID, waiting);
                    vehicles.put(waiting.vehicleId, waiting);
                    emitEvent(EvEventType.VEHICLE_QUEUED, waiting, HUB_A_ID, null,
                            waiting.displayLabel + " queued #" + waiting.queuePosition + " at EV Hub A",
                            EvChargingPhysics.ZERO_KW, now);
                }
                spawnEnRouteVehicle(HUB_A_ID, 0.58, now.minusSeconds(10), dark, false);
            }
            case GRID_HEADROOM_CLAMP -> {
                // Place DC fast + L2 fleet across both hubs to exercise campus grid headroom curtailment
                spawnInitialChargingCluster(HUB_A_ID, 16, now, dark);
                spawnInitialChargingCluster(HUB_B_ID, 10, now, dark);
            }
        }
        return rebuildSnapshot(now, nonEvNetImportKw, gridImportCapKw);
    }

    /**
     * Advance simulation by elapsed dtSeconds (1.0s live tick; bounded 1..600s in fixture stepping).
     */
    public EvSimulationSnapshot step(
            double dtSeconds,
            Instant now,
            int timeOfDayMinutes,
            Season season,
            double ambientLuxProxy,
            double solarElevationDeg,
            BigDecimal nonEvNetImportKw,
            BigDecimal gridImportCapKw
    ) {
        if (dtSeconds <= 0.0 || !Double.isFinite(dtSeconds)) {
            lastStepArrivals = 0;
            lastStepDepartures = 0;
            return rebuildSnapshot(now, nonEvNetImportKw, gridImportCapKw);
        }
        lastStepArrivals = 0;
        lastStepDepartures = 0;
        boolean dark = isDark(ambientLuxProxy, solarElevationDeg);
        boolean isFixture = fixture.isTestFixture();
        double parkDur = isFixture ? PARKING_DURATION_FIXTURE_S : PARKING_DURATION_LIVE_S;
        double unplugDur = isFixture ? UNPLUG_GRACE_FIXTURE_S : UNPLUG_GRACE_LIVE_S;
        double unparkDur = isFixture ? UNPARK_DURATION_FIXTURE_S : UNPARK_DURATION_LIVE_S;

        // 1. Live mode time-of-day arrivals (disabled in fixtures for clean deterministic replay)
        if (!isFixture) {
            double hour = timeOfDayMinutes / 60.0;
            double rateA = arrivalRatePerSecond(HUB_A_ID, hour, season);
            double rateB = arrivalRatePerSecond(HUB_B_ID, hour, season);
            arrivalAccumulatorA += rateA * dtSeconds;
            arrivalAccumulatorB += rateB * dtSeconds;

            long movingCount = vehicles.values().stream()
                    .filter(v -> v.status == EvLifecycleStatus.ARRIVING || v.status == EvLifecycleStatus.EN_ROUTE || v.status == EvLifecycleStatus.DEPARTING)
                    .count();
            if (movingCount < 2 && vehicles.size() < MAX_ACTIVE_VEHICLES - 4) {
                if (hasPortOrQueueSpace(HUB_A_ID) && rateA >= rateB) {
                    arrivalAccumulatorA = Math.max(arrivalAccumulatorA, 1.0);
                } else if (hasPortOrQueueSpace(HUB_B_ID)) {
                    arrivalAccumulatorB = Math.max(arrivalAccumulatorB, 1.0);
                }
            }
            if (arrivalAccumulatorA >= 1.0 && vehicles.size() < MAX_ACTIVE_VEHICLES && hasPortOrQueueSpace(HUB_A_ID)) {
                arrivalAccumulatorA -= 1.0;
                spawnArrivingVehicle(HUB_A_ID, now, dark);
            }
            if (arrivalAccumulatorB >= 1.0 && vehicles.size() < MAX_ACTIVE_VEHICLES && hasPortOrQueueSpace(HUB_B_ID)) {
                arrivalAccumulatorB -= 1.0;
                spawnArrivingVehicle(HUB_B_ID, now, dark);
            }
        }

        // 2. Movement & lifecycle transitions (deterministic insertion order)
        List<MutableVehicle> snapshotList = new ArrayList<>(vehicles.values());
        for (MutableVehicle v : snapshotList) {
            v.headlightsOn = dark && v.status != EvLifecycleStatus.EXITED;
            switch (v.status) {
                case ARRIVING -> {
                    v.stateTimerS += dtSeconds;
                    if (v.stateTimerS >= (isFixture ? 1.0 : ARRIVING_DURATION_LIVE_S)) {
                        transition(v, EvLifecycleStatus.EN_ROUTE, false);
                        v.stateTimerS = 0.0;
                        double remainingDt = Math.max(0.0, dtSeconds - (isFixture ? 1.0 : 0.0));
                        advanceOnRoute(v, remainingDt);
                        emitEvent(EvEventType.VEHICLE_EN_ROUTE, v, v.destinationHubId, null,
                                v.displayLabel + " heading to " + hubDisplayName(v.destinationHubId),
                                EvChargingPhysics.ZERO_KW, now);
                    }
                }
                case EN_ROUTE -> {
                    advanceOnRoute(v, dtSeconds);
                    // Opportunistic reassignment near junction if preferred hub is full & alternate has open port
                    if (!isFixture && !v.reassignedOnce && v.routeProgress <= 0.25 && !hasAvailablePort(v.destinationHubId)) {
                        String alt = alternateHubId(v.destinationHubId);
                        if (hasAvailablePort(alt)) {
                            v.destinationHubId = alt;
                            v.routeId = roadGraph.requireHub(alt).arrivalRouteId();
                            v.reassignedOnce = true;
                            emitEvent(EvEventType.VEHICLE_REASSIGNED, v, alt, null,
                                    v.displayLabel + " redirected to " + hubDisplayName(alt),
                                    EvChargingPhysics.ZERO_KW, now);
                        }
                    }
                    if (!hasAvailablePort(v.destinationHubId)) {
                        MutableHub destHub = hubs.get(v.destinationHubId);
                        if (destHub.queue.size() < destHub.spec.maxQueueSize()) {
                            double nextQueueProgress = destHub.spec.queueRouteProgresses().get(
                                    Math.min(destHub.queue.size(), destHub.spec.queueRouteProgresses().size() - 1)
                            );
                            if (v.routeProgress >= nextQueueProgress - 0.015) {
                                handleApronArrival(v, now, isFixture);
                                break;
                            }
                        }
                    }
                    if (v.routeProgress >= 0.999) {
                        handleApronArrival(v, now, isFixture);
                    }
                }
                case WAITING -> {
                    v.speedMps = 0.0;
                    v.chargingPowerKw = EvChargingPhysics.ZERO_KW;
                    v.curtailmentReason = EvCurtailmentReason.NONE;
                }
                case PARKING -> {
                    v.chargingPowerKw = EvChargingPhysics.ZERO_KW;
                    v.stateTimerS += dtSeconds;
                    MutablePort port = getPort(v.destinationHubId, v.assignedPortId);
                    double prevX = v.positionX;
                    double prevZ = v.positionZ;
                    double alpha = Math.min(1.0, v.stateTimerS / parkDur);
                    double smooth = alpha * alpha * (3.0 - 2.0 * alpha);
                    v.positionX = v.fromX + (port.spec.bayX() - v.fromX) * smooth;
                    v.positionZ = v.fromZ + (port.spec.bayZ() - v.fromZ) * smooth;
                    v.headingRad = CampusRoadGraph.lerpAngle(v.fromHeading, port.spec.bayHeadingRad(), smooth);
                    v.speedMps = alpha >= 1.0 ? 0.0 : Math.hypot(v.positionX - prevX, v.positionZ - prevZ) / Math.max(dtSeconds, 0.001);
                    if (alpha >= 1.0) {
                        v.stateTimerS = 0.0;
                        if (v.currentSocPct.compareTo(v.targetSocPct) < 0) {
                            transition(v, EvLifecycleStatus.CHARGING, true);
                            v.chargingStartedAt = now;
                            port.status = EvPortStatus.CHARGING;
                            emitEvent(EvEventType.CHARGING_STARTED, v, v.destinationHubId, port.spec.portId(),
                                    v.displayLabel + " charging at " + port.spec.portId(),
                                    null, now);
                        } else {
                            transition(v, EvLifecycleStatus.CHARGE_COMPLETE, true);
                            v.chargingEndedAt = now;
                            port.status = EvPortStatus.COMPLETE;
                            emitEvent(EvEventType.CHARGE_COMPLETE, v, v.destinationHubId, port.spec.portId(),
                                    v.displayLabel + " already at target SoC (" + port.spec.portId() + ")",
                                    EvChargingPhysics.ZERO_KW, now);
                        }
                    }
                }
                case CHARGING -> {
                    // Energy integration handled after collective power allocation in step 3
                    v.speedMps = 0.0;
                }
                case CHARGE_COMPLETE -> {
                    v.speedMps = 0.0;
                    v.chargingPowerKw = EvChargingPhysics.ZERO_KW;
                    v.stateTimerS += dtSeconds;
                    if (v.stateTimerS >= unplugDur) {
                        MutablePort released = releasePort(v);
                        emitEvent(EvEventType.PORT_RELEASED, v, v.destinationHubId,
                                released != null ? released.spec.portId() : null,
                                v.displayLabel + " released " + (released != null ? released.spec.portId() : "port"),
                                EvChargingPhysics.ZERO_KW, now);
                        beginDepartureFromBay(v, now);
                    }
                }
                case DEPARTING -> {
                    if (v.unparking) {
                        v.stateTimerS += dtSeconds;
                        SamplePose exitStart = roadGraph.sampleRoute(v.routeId, 0.0);
                        double prevX = v.positionX;
                        double prevZ = v.positionZ;
                        double alpha = Math.min(1.0, v.stateTimerS / unparkDur);
                        double smooth = alpha * alpha * (3.0 - 2.0 * alpha);
                        v.positionX = v.fromX + (exitStart.x() - v.fromX) * smooth;
                        v.positionZ = v.fromZ + (exitStart.z() - v.fromZ) * smooth;
                        v.headingRad = CampusRoadGraph.lerpAngle(v.fromHeading, exitStart.headingRad(), smooth);
                        v.speedMps = Math.hypot(v.positionX - prevX, v.positionZ - prevZ) / Math.max(dtSeconds, 0.001);
                        if (alpha >= 1.0) {
                            v.unparking = false;
                            v.stateTimerS = 0.0;
                        }
                    } else {
                        advanceOnRoute(v, dtSeconds);
                        if (v.routeProgress >= 0.999) {
                            transition(v, EvLifecycleStatus.EXITED, false);
                            v.speedMps = 0.0;
                            v.stateTimerS = 0.0;
                            v.headlightsOn = false;
                            emitEvent(EvEventType.VEHICLE_EXITED, v, v.destinationHubId, null,
                                    v.displayLabel + " exited campus gate",
                                    EvChargingPhysics.ZERO_KW, now);
                            lastStepDepartures++;
                        }
                    }
                }
                case EXITED -> {
                    v.stateTimerS += dtSeconds;
                    v.chargingPowerKw = EvChargingPhysics.ZERO_KW;
                }
            }
        }

        // 3. Promote FIFO queue heads into newly released ports
        for (MutableHub hub : hubs.values()) {
            while (!hub.queue.isEmpty() && hasAvailablePort(hub.spec.hubId())) {
                String nextId = hub.queue.remove(0);
                MutableVehicle promoted = vehicles.get(nextId);
                if (promoted == null || promoted.status != EvLifecycleStatus.WAITING) {
                    continue;
                }
                promoted.queuePosition = null;
                MutablePort port = reserveFreePort(hub.spec.hubId(), promoted);
                promoted.fromX = promoted.positionX;
                promoted.fromZ = promoted.positionZ;
                promoted.fromHeading = promoted.headingRad;
                promoted.stateTimerS = 0.0;
                transition(promoted, EvLifecycleStatus.PARKING, true);
                emitEvent(EvEventType.PORT_RESERVED, promoted, hub.spec.hubId(), port.spec.portId(),
                        promoted.displayLabel + " moved from queue to " + port.spec.portId(),
                        EvChargingPhysics.ZERO_KW, now);
            }
            reindexQueue(hub);
        }

        // 4. Prune expired EXITED vehicles (keeping events in bounded ring buffer)
        vehicles.entrySet().removeIf(e ->
                e.getValue().status == EvLifecycleStatus.EXITED && e.getValue().stateTimerS >= EXITED_RETENTION_S
        );

        // 5. Collective charging power allocation & battery energy integration
        allocateAndIntegrateCharging(dtSeconds, now, nonEvNetImportKw, gridImportCapKw);

        return rebuildSnapshot(now, nonEvNetImportKw, gridImportCapKw);
    }

    /**
     * Recompute power allocation instantaneously (e.g., when campus lighting spike reduces grid headroom)
     * without advancing vehicle positions or battery SoC.
     */
    public EvSimulationSnapshot refreshPowerOnly(
            Instant now,
            double ambientLuxProxy,
            double solarElevationDeg,
            BigDecimal nonEvNetImportKw,
            BigDecimal gridImportCapKw
    ) {
        boolean dark = isDark(ambientLuxProxy, solarElevationDeg);
        for (MutableVehicle v : vehicles.values()) {
            v.headlightsOn = dark && v.status != EvLifecycleStatus.EXITED;
        }
        return rebuildSnapshot(now, nonEvNetImportKw, gridImportCapKw);
    }

    /**
     * Explicit allow-list hook used by negative unit tests to prove invalid transitions cannot succeed.
     */
    public void attemptTransition(String vehicleId, EvLifecycleStatus target) {
        MutableVehicle v = vehicles.get(vehicleId);
        if (v == null) {
            throw new IllegalArgumentException("Unknown vehicleId: " + vehicleId);
        }
        try {
            transition(v, target, v.assignedPortId != null);
        } catch (IllegalStateException ex) {
            invalidTransitionCount += 1L;
            throw ex;
        }
    }

    private void allocateAndIntegrateCharging(
            double dtSeconds,
            Instant now,
            BigDecimal nonEvNetImportKw,
            BigDecimal gridImportCapKw
    ) {
        AllocationResult alloc = computeAllocation(nonEvNetImportKw, gridImportCapKw);
        for (MutableHub hub : hubs.values()) {
            hub.curtailed = Boolean.TRUE.equals(alloc.hubCurtailed().get(hub.spec.hubId()));
            for (MutablePort port : hub.ports.values()) {
                port.deliveredPowerKw = EvChargingPhysics.ZERO_KW;
            }
        }
        for (MutableVehicle v : vehicles.values()) {
            if (v.status != EvLifecycleStatus.CHARGING) {
                v.chargingPowerKw = EvChargingPhysics.ZERO_KW;
                v.curtailmentReason = EvCurtailmentReason.NONE;
                continue;
            }
            PowerAllocation pa = alloc.byVehicleId().get(v.vehicleId);
            MutablePort port = getPort(v.destinationHubId, v.assignedPortId);
            BigDecimal powerKw = pa != null ? pa.allocatedPowerKw() : EvChargingPhysics.ZERO_KW;
            EvCurtailmentReason reason = pa != null ? pa.curtailmentReason() : EvCurtailmentReason.NONE;
            v.chargingPowerKw = powerKw;
            v.curtailmentReason = reason;
            port.deliveredPowerKw = powerKw;

            if ((reason == EvCurtailmentReason.HUB_CAPACITY_LIMIT || reason == EvCurtailmentReason.GRID_CAPACITY_LIMIT)
                    && !v.notifiedCurtail) {
                v.notifiedCurtail = true;
                emitEvent(EvEventType.CHARGING_CURTAILED, v, v.destinationHubId, port.spec.portId(),
                        v.displayLabel + " curtailed (" + reason.name() + ")", powerKw, now);
            } else if (reason == EvCurtailmentReason.NONE || reason == EvCurtailmentReason.VEHICLE_LIMIT) {
                v.notifiedCurtail = false;
            }

            ChargeStepResult stepRes = EvChargingPhysics.integrateStep(
                    powerKw, port.spec.efficiency(), v.batteryCapacityKwh, v.currentSocPct, v.targetSocPct, dtSeconds
            );
            v.currentSocPct = stepRes.nextSocPct();
            v.energyDeliveredKwh = v.energyDeliveredKwh.add(stepRes.storedEnergyDeltaKwh()).setScale(4, RoundingMode.HALF_UP);
            if (stepRes.reachedTarget()) {
                BigDecimal dropKw = v.chargingPowerKw.negate();
                v.chargingPowerKw = EvChargingPhysics.ZERO_KW;
                v.curtailmentReason = EvCurtailmentReason.NONE;
                v.chargingEndedAt = now;
                v.stateTimerS = 0.0;
                port.deliveredPowerKw = EvChargingPhysics.ZERO_KW;
                port.status = EvPortStatus.COMPLETE;
                transition(v, EvLifecycleStatus.CHARGE_COMPLETE, true);
                emitEvent(EvEventType.CHARGE_COMPLETE, v, v.destinationHubId, port.spec.portId(),
                        v.displayLabel + " reached " + v.targetSocPct.setScale(0, RoundingMode.HALF_UP) + "% at " + port.spec.portId(),
                        dropKw, now);
            }
        }
    }

    private AllocationResult computeAllocation(BigDecimal nonEvNetImportKw, BigDecimal gridImportCapKw) {
        List<ChargingRequest> requests = new ArrayList<>();
        for (MutableVehicle v : vehicles.values()) {
            if (v.status == EvLifecycleStatus.CHARGING && v.assignedPortId != null) {
                MutablePort port = getPort(v.destinationHubId, v.assignedPortId);
                requests.add(new ChargingRequest(
                        v.vehicleId,
                        v.destinationHubId,
                        port.spec.maxPowerKw(),
                        port.spec.efficiency(),
                        v.maxChargeRateFor(port),
                        v.batteryCapacityKwh,
                        v.currentSocPct,
                        v.targetSocPct
                ));
            }
        }
        Map<String, BigDecimal> hubLimits = new LinkedHashMap<>();
        for (MutableHub hub : hubs.values()) {
            hubLimits.put(hub.spec.hubId(), hub.spec.ratedPowerKw());
        }
        BigDecimal headroom = gridImportCapKw.subtract(nonEvNetImportKw.max(BigDecimal.ZERO)).max(BigDecimal.ZERO);
        return EvChargingPhysics.allocatePower(requests, hubLimits, headroom);
    }

    private EvSimulationSnapshot rebuildSnapshot(Instant now, BigDecimal nonEvNetImportKw, BigDecimal gridImportCapKw) {
        AllocationResult alloc = computeAllocation(nonEvNetImportKw, gridImportCapKw);
        for (MutableHub hub : hubs.values()) {
            hub.curtailed = Boolean.TRUE.equals(alloc.hubCurtailed().get(hub.spec.hubId()));
            for (MutablePort port : hub.ports.values()) {
                port.deliveredPowerKw = EvChargingPhysics.ZERO_KW;
            }
        }
        BigDecimal vehiclePowerSum = EvChargingPhysics.ZERO_KW;
        for (MutableVehicle v : vehicles.values()) {
            if (v.status == EvLifecycleStatus.CHARGING && v.assignedPortId != null) {
                PowerAllocation pa = alloc.byVehicleId().get(v.vehicleId);
                BigDecimal kw = pa != null ? pa.allocatedPowerKw() : EvChargingPhysics.ZERO_KW;
                v.chargingPowerKw = kw;
                v.curtailmentReason = pa != null ? pa.curtailmentReason() : EvCurtailmentReason.NONE;
                MutablePort port = getPort(v.destinationHubId, v.assignedPortId);
                port.deliveredPowerKw = kw;
                vehiclePowerSum = vehiclePowerSum.add(kw);
            } else {
                v.chargingPowerKw = EvChargingPhysics.ZERO_KW;
            }
        }

        List<EvHubState> hubStates = new ArrayList<>();
        BigDecimal hubPowerSum = EvChargingPhysics.ZERO_KW;
        int totalPorts = 0;
        int totalOccupied = 0;
        int totalCharging = 0;
        int totalWaiting = 0;
        for (MutableHub hub : hubs.values()) {
            List<EvChargingPort> portDtos = new ArrayList<>();
            int occ = 0;
            int chg = 0;
            BigDecimal hKw = EvChargingPhysics.ZERO_KW;
            for (MutablePort p : hub.ports.values()) {
                if (p.occupyingVehicleId != null) {
                    occ += 1;
                }
                if (p.status == EvPortStatus.CHARGING) {
                    chg += 1;
                }
                hKw = hKw.add(p.deliveredPowerKw);
                portDtos.add(new EvChargingPort(
                        p.spec.portId(),
                        hub.spec.hubId(),
                        p.spec.chargerTier(),
                        p.spec.maxPowerKw().setScale(3, RoundingMode.HALF_UP),
                        p.spec.efficiency().setScale(3, RoundingMode.HALF_UP),
                        round3(p.spec.bayX()),
                        round3(p.spec.bayZ()),
                        round4(p.spec.bayHeadingRad()),
                        p.status,
                        p.occupyingVehicleId,
                        p.deliveredPowerKw.setScale(3, RoundingMode.HALF_UP)
                ));
            }
            int tot = hub.ports.size();
            totalPorts += tot;
            totalOccupied += occ;
            totalCharging += chg;
            totalWaiting += hub.queue.size();
            hubPowerSum = hubPowerSum.add(hKw);
            hubStates.add(new EvHubState(
                    hub.spec.hubId(),
                    hub.spec.displayName(),
                    hub.spec.ratedPowerKw().setScale(3, RoundingMode.HALF_UP),
                    tot,
                    occ,
                    chg,
                    tot - occ,
                    hub.queue.size(),
                    hKw.setScale(3, RoundingMode.HALF_UP),
                    hub.spec.flexibleLoadRatio().setScale(3, RoundingMode.HALF_UP),
                    hub.curtailed,
                    portDtos,
                    List.copyOf(hub.queue)
            ));
        }

        List<EvVehicleState> vehicleDtos = new ArrayList<>(vehicles.size());
        for (MutableVehicle v : vehicles.values()) {
            vehicleDtos.add(new EvVehicleState(
                    v.vehicleId,
                    v.displayLabel,
                    v.category,
                    v.modelName,
                    v.colorHex,
                    v.status,
                    round3(v.positionX),
                    round3(v.positionZ),
                    round4(v.headingRad),
                    round2(v.speedMps),
                    v.routeId,
                    round4(v.routeProgress),
                    v.destinationHubId,
                    v.assignedPortId,
                    v.queuePosition,
                    v.batteryCapacityKwh,
                    v.currentSocPct,
                    v.targetSocPct,
                    v.assignedPortId != null ? v.maxChargeRateFor(getPort(v.destinationHubId, v.assignedPortId)) : v.maxChargeRateAcKw,
                    v.chargingPowerKw.setScale(3, RoundingMode.HALF_UP),
                    v.energyDeliveredKwh,
                    v.curtailmentReason,
                    v.arrivedAt,
                    v.chargingStartedAt,
                    v.chargingEndedAt,
                    v.headlightsOn,
                    Provenance.SIMULATED
            ));
        }

        lastEnergyBalanceErrorKw = hubPowerSum.subtract(vehiclePowerSum).abs().setScale(3, RoundingMode.HALF_UP);
        sequence += 1L;
        lastSnapshot = new EvSimulationSnapshot(
                SCHEMA_VERSION,
                seed,
                sequence,
                Provenance.SIMULATED,
                "SI",
                fixture.isTestFixture(),
                fixture.fixtureId(),
                fixture.label(),
                fixture.timeScale(),
                totalPorts,
                totalOccupied,
                totalCharging,
                totalWaiting,
                hubPowerSum.setScale(3, RoundingMode.HALF_UP),
                vehicleDtos.size(),
                lastEnergyBalanceErrorKw,
                hubStates,
                vehicleDtos,
                List.copyOf(events)
        );
        return lastSnapshot;
    }

    private void handleApronArrival(MutableVehicle v, Instant now, boolean isFixture) {
        MutableHub hub = hubs.get(v.destinationHubId);
        if (hasAvailablePort(hub.spec.hubId())) {
            MutablePort port = reserveFreePort(hub.spec.hubId(), v);
            v.fromX = v.positionX;
            v.fromZ = v.positionZ;
            v.fromHeading = v.headingRad;
            v.stateTimerS = 0.0;
            transition(v, EvLifecycleStatus.PARKING, true);
            emitEvent(EvEventType.PORT_RESERVED, v, hub.spec.hubId(), port.spec.portId(),
                    v.displayLabel + " reserved " + port.spec.portId() + " (" + hub.spec.displayName() + ")",
                    EvChargingPhysics.ZERO_KW, now);
            return;
        }
        if (hub.queue.size() < hub.spec.maxQueueSize()) {
            enqueue(hub.spec.hubId(), v);
            transition(v, EvLifecycleStatus.WAITING, false);
            v.speedMps = 0.0;
            emitEvent(EvEventType.VEHICLE_QUEUED, v, hub.spec.hubId(), null,
                    v.displayLabel + " waiting (#" + v.queuePosition + ") at " + hub.spec.displayName(),
                    EvChargingPhysics.ZERO_KW, now);
            return;
        }
        // Hub and queue full: depart cleanly via exit route (never overlap)
        if (!isFixture) {
            v.routeId = hub.spec.exitRouteId();
            v.routeProgress = 0.0;
            v.unparking = false;
            transition(v, EvLifecycleStatus.DEPARTING, false);
            emitEvent(EvEventType.VEHICLE_DEPARTING, v, hub.spec.hubId(), null,
                    v.displayLabel + " bypassed full " + hub.spec.displayName(),
                    EvChargingPhysics.ZERO_KW, now);
        } else {
            transition(v, EvLifecycleStatus.WAITING, false);
            v.speedMps = 0.0;
        }
    }

    private void beginDepartureFromBay(MutableVehicle v, Instant now) {
        MutableHub hub = hubs.get(v.destinationHubId);
        v.fromX = v.positionX;
        v.fromZ = v.positionZ;
        v.fromHeading = v.headingRad;
        v.routeId = hub.spec.exitRouteId();
        v.routeProgress = 0.0;
        v.unparking = true;
        v.stateTimerS = 0.0;
        transition(v, EvLifecycleStatus.DEPARTING, false);
        emitEvent(EvEventType.VEHICLE_DEPARTING, v, hub.spec.hubId(), null,
                v.displayLabel + " departing " + hub.spec.displayName(),
                EvChargingPhysics.ZERO_KW, now);
    }

    private void advanceOnRoute(MutableVehicle v, double dtSeconds) {
        double totalLen = roadGraph.requireRoute(v.routeId).totalLengthMeters();
        SamplePose currentPose = roadGraph.sampleRoute(v.routeId, v.routeProgress);
        double desiredSpeed = Math.min(8.2, currentPose.speedLimitMps());

        // Curvature-aware cornering speed cap: look ~4.5m ahead so turns slow naturally
        if (totalLen > 1.0) {
            double lookAheadFrac = Math.min(1.0, v.routeProgress + 4.5 / totalLen);
            SamplePose aheadPose = roadGraph.sampleRoute(v.routeId, lookAheadFrac);
            double turnAngleRad = Math.abs(CampusRoadGraph.wrapAngle(aheadPose.headingRad() - currentPose.headingRad()));
            if (turnAngleRad > 0.35) {
                desiredSpeed = Math.min(desiredSpeed, Math.max(3.2, 6.2 - turnAngleRad * 2.2));
            }
            // Gentle arrival deceleration when entering EV hub apron (EN_ROUTE only; exit clears cleanly)
            double distToEndM = (1.0 - v.routeProgress) * totalLen;
            if (v.status == EvLifecycleStatus.EN_ROUTE && distToEndM < 10.0) {
                desiredSpeed = Math.min(desiredSpeed, Math.max(1.8, Math.sqrt(Math.max(0.0, 2.0 * MAX_DECEL_MPS2 * distToEndM * 0.6))));
            }
        }

        // Cross-route world-space same-lane headway avoidance (prevents overlap on shared approach/exit lanes)
        double fwdX = Math.sin(currentPose.headingRad());
        double fwdZ = Math.cos(currentPose.headingRad());
        double rightX = -fwdZ;
        double rightZ = fwdX;
        double minGap = Double.POSITIVE_INFINITY;
        for (MutableVehicle other : vehicles.values()) {
            if (other == v) continue;
            if (other.status != EvLifecycleStatus.EN_ROUTE && other.status != EvLifecycleStatus.WAITING && other.status != EvLifecycleStatus.DEPARTING && other.status != EvLifecycleStatus.ARRIVING) {
                continue;
            }
            if (other.unparking) continue;
            double headingDiff = Math.abs(CampusRoadGraph.wrapAngle(other.headingRad - currentPose.headingRad()));
            if (headingDiff > Math.toRadians(45.0)) continue;
            double dx = other.positionX - currentPose.x();
            double dz = other.positionZ - currentPose.z();
            double longitudinal = dx * fwdX + dz * fwdZ;
            double lateral = Math.abs(dx * rightX + dz * rightZ);
            if (longitudinal > 0.25 && lateral < 1.85 && longitudinal < minGap) {
                minGap = longitudinal;
            }
        }
        if (minGap < MIN_HEADWAY_METERS) {
            desiredSpeed = 0.0;
        } else if (minGap < MIN_HEADWAY_METERS * 2.1) {
            desiredSpeed = Math.min(desiredSpeed, desiredSpeed * (minGap - MIN_HEADWAY_METERS) / (MIN_HEADWAY_METERS * 1.1));
        }

        // Smooth deterministic longitudinal acceleration & braking (no 0 <-> 8 m/s step jumps)
        double nextSpeed;
        if (desiredSpeed > v.speedMps) {
            nextSpeed = Math.min(desiredSpeed, v.speedMps + MAX_ACCEL_MPS2 * dtSeconds);
        } else {
            nextSpeed = Math.max(desiredSpeed, v.speedMps - MAX_DECEL_MPS2 * dtSeconds);
        }
        if (minGap < MIN_HEADWAY_METERS && nextSpeed > 0.0) {
            nextSpeed = 0.0;
        }

        double avgSpeed = 0.5 * (v.speedMps + nextSpeed);
        double deltaProgress = totalLen > 0.0 ? (avgSpeed * dtSeconds) / totalLen : 1.0;
        v.routeProgress = Math.min(1.0, v.routeProgress + deltaProgress);
        v.speedMps = nextSpeed;
        SamplePose nextPose = roadGraph.sampleRoute(v.routeId, v.routeProgress);
        v.positionX = nextPose.x();
        v.positionZ = nextPose.z();
        v.headingRad = nextPose.headingRad();
    }

    private void transition(MutableVehicle v, EvLifecycleStatus target, boolean hasExclusivePort) {
        v.status = EvStateMachine.requireTransition(v.vehicleId, v.status, target, hasExclusivePort);
    }

    private MutablePort reserveFreePort(String hubId, MutableVehicle v) {
        MutableHub hub = hubs.get(hubId);
        // First pass: match DC preference when available
        if (v.prefersDc) {
            for (MutablePort p : hub.ports.values()) {
                if (p.occupyingVehicleId == null && p.spec.chargerTier() == EvChargerTier.DC_FAST) {
                    p.occupyingVehicleId = v.vehicleId;
                    p.status = EvPortStatus.RESERVED;
                    v.assignedPortId = p.spec.portId();
                    return p;
                }
            }
        }
        // Second pass: prefer L2_AC for normal vehicles
        for (MutablePort p : hub.ports.values()) {
            if (p.occupyingVehicleId == null && p.spec.chargerTier() == EvChargerTier.L2_AC) {
                p.occupyingVehicleId = v.vehicleId;
                p.status = EvPortStatus.RESERVED;
                v.assignedPortId = p.spec.portId();
                return p;
            }
        }
        // Fallback: any available port
        for (MutablePort p : hub.ports.values()) {
            if (p.occupyingVehicleId == null) {
                p.occupyingVehicleId = v.vehicleId;
                p.status = EvPortStatus.RESERVED;
                v.assignedPortId = p.spec.portId();
                return p;
            }
        }
        throw new IllegalStateException("No free charging port at hub '" + hubId + "' for vehicle '" + v.vehicleId + "'");
    }

    private MutablePort releasePort(MutableVehicle v) {
        if (v.assignedPortId == null) {
            return null;
        }
        MutablePort port = getPort(v.destinationHubId, v.assignedPortId);
        port.occupyingVehicleId = null;
        port.status = EvPortStatus.AVAILABLE;
        port.deliveredPowerKw = EvChargingPhysics.ZERO_KW;
        v.assignedPortId = null;
        return port;
    }

    private void enqueue(String hubId, MutableVehicle v) {
        MutableHub hub = hubs.get(hubId);
        hub.queue.add(v.vehicleId);
        reindexQueue(hub);
    }

    private void reindexQueue(MutableHub hub) {
        for (int i = 0; i < hub.queue.size(); i++) {
            MutableVehicle qv = vehicles.get(hub.queue.get(i));
            if (qv == null) continue;
            qv.queuePosition = i + 1;
            double qp = hub.spec.queueRouteProgresses().get(Math.min(i, hub.spec.queueRouteProgresses().size() - 1));
            qv.routeId = hub.spec.arrivalRouteId();
            qv.routeProgress = qp;
            SamplePose pose = roadGraph.sampleRoute(qv.routeId, qp);
            qv.positionX = pose.x();
            qv.positionZ = pose.z();
            qv.headingRad = pose.headingRad();
        }
    }

    private boolean hasAvailablePort(String hubId) {
        return hubs.get(hubId).ports.values().stream().anyMatch(p -> p.occupyingVehicleId == null);
    }

    private boolean hasPortOrQueueSpace(String hubId) {
        MutableHub h = hubs.get(hubId);
        return hasAvailablePort(hubId) || h.queue.size() < h.spec.maxQueueSize();
    }

    private MutablePort getPort(String hubId, String portId) {
        MutablePort port = hubs.get(hubId).ports.get(portId);
        if (port == null) {
            throw new IllegalStateException("Unknown port '" + portId + "' at hub '" + hubId + "'");
        }
        return port;
    }

    private void spawnInitialChargingCluster(String hubId, int count, Instant now, boolean dark) {
        MutableHub hub = hubs.get(hubId);
        int actual = Math.min(count, hub.ports.size());
        for (int i = 0; i < actual; i++) {
            double startSoc = 28.0 + rng.nextInt(38);
            double targetSoc = 80.0 + (rng.nextInt(3) * 5.0);
            MutableVehicle v = spawnParkedVehicle(hubId, now.minusSeconds(600L + rng.nextInt(2400)), startSoc, targetSoc, dark, EvLifecycleStatus.CHARGING);
            v.chargingStartedAt = now.minusSeconds(300L + rng.nextInt(1500));
            v.energyDeliveredKwh = BigDecimal.valueOf(3.5 + rng.nextDouble() * 14.0).setScale(4, RoundingMode.HALF_UP);
            MutablePort port = getPort(hubId, v.assignedPortId);
            port.status = EvPortStatus.CHARGING;
            emitEvent(EvEventType.CHARGING_STARTED, v, hubId, port.spec.portId(),
                    v.displayLabel + " charging at " + port.spec.portId(), null, v.chargingStartedAt);
        }
    }

    private MutableVehicle spawnParkedVehicle(
            String hubId,
            Instant arrivedAt,
            double currentSoc,
            double targetSoc,
            boolean dark,
            EvLifecycleStatus status
    ) {
        MutableVehicle v = createRandomVehicle(hubId, arrivedAt, dark, rng.nextDouble() < 0.25);
        v.currentSocPct = BigDecimal.valueOf(currentSoc).setScale(2, RoundingMode.HALF_UP);
        v.targetSocPct = BigDecimal.valueOf(Math.max(currentSoc, targetSoc)).setScale(2, RoundingMode.HALF_UP);
        MutablePort port = reserveFreePort(hubId, v);
        v.status = status;
        v.positionX = port.spec.bayX();
        v.positionZ = port.spec.bayZ();
        v.headingRad = port.spec.bayHeadingRad();
        v.speedMps = 0.0;
        vehicles.put(v.vehicleId, v);
        return v;
    }

    private void spawnArrivingVehicle(String hubId, Instant now, boolean dark) {
        MutableVehicle v = createRandomVehicle(hubId, now, dark, rng.nextDouble() < 0.25);
        SamplePose pose = roadGraph.sampleRoute(v.routeId, 0.0);
        v.positionX = pose.x();
        v.positionZ = pose.z();
        v.headingRad = pose.headingRad();
        v.status = EvLifecycleStatus.ARRIVING;
        vehicles.put(v.vehicleId, v);
        emitEvent(EvEventType.VEHICLE_ARRIVING, v, hubId, null,
                v.displayLabel + " arriving at main gate", EvChargingPhysics.ZERO_KW, now);
        lastStepArrivals++;
    }

    private void spawnEnRouteVehicle(String hubId, double progress, Instant arrivedAt, boolean dark, boolean prefersDc) {
        MutableVehicle v = createRandomVehicle(hubId, arrivedAt, dark, prefersDc);
        v.routeProgress = progress;
        SamplePose pose = roadGraph.sampleRoute(v.routeId, progress);
        v.positionX = pose.x();
        v.positionZ = pose.z();
        v.headingRad = pose.headingRad();
        v.speedMps = Math.min(7.5, pose.speedLimitMps());
        v.status = EvLifecycleStatus.EN_ROUTE;
        vehicles.put(v.vehicleId, v);
        emitEvent(EvEventType.VEHICLE_EN_ROUTE, v, hubId, null,
                v.displayLabel + " en route to " + hubDisplayName(hubId), EvChargingPhysics.ZERO_KW, arrivedAt);
    }

    private void spawnDepartingVehicle(String hubId, double progress, Instant arrivedAt, boolean dark) {
        HubSpec hub = roadGraph.requireHub(hubId);
        MutableVehicle v = createRandomVehicle(hubId, arrivedAt, dark, false);
        v.routeId = hub.exitRouteId();
        v.routeProgress = progress;
        v.currentSocPct = BigDecimal.valueOf(80.0).setScale(2, RoundingMode.HALF_UP);
        v.targetSocPct = BigDecimal.valueOf(80.0).setScale(2, RoundingMode.HALF_UP);
        SamplePose pose = roadGraph.sampleRoute(v.routeId, progress);
        v.positionX = pose.x();
        v.positionZ = pose.z();
        v.headingRad = pose.headingRad();
        v.speedMps = Math.min(7.5, pose.speedLimitMps());
        v.status = EvLifecycleStatus.DEPARTING;
        vehicles.put(v.vehicleId, v);
        emitEvent(EvEventType.VEHICLE_DEPARTING, v, hubId, null,
                v.displayLabel + " exiting via campus gate", EvChargingPhysics.ZERO_KW, arrivedAt.plusSeconds(3600));
    }

    private MutableVehicle createRandomVehicle(String hubId, Instant arrivedAt, boolean dark, boolean prefersDc) {
        int num = nextVehicleNumber++;
        EvVehicleCategory[] cats = EvVehicleCategory.values();
        EvVehicleCategory cat = cats[rng.nextInt(cats.length)];
        String[] modelChoices = MODELS.get(cat);
        String model = modelChoices[rng.nextInt(modelChoices.length)];
        String color = COLORS[rng.nextInt(COLORS.length)];
        double soc = 24.0 + rng.nextInt(42);
        double target = 80.0 + (rng.nextInt(3) * 5.0);
        MutableVehicle v = new MutableVehicle(
                "ev-" + num,
                "EV-" + num,
                cat,
                model,
                color,
                arrivedAt,
                EvLifecycleStatus.ARRIVING,
                roadGraph.requireHub(hubId).arrivalRouteId(),
                hubId,
                BigDecimal.valueOf(soc),
                BigDecimal.valueOf(target),
                prefersDc
        );
        v.headlightsOn = dark;
        return v;
    }

    private void emitEvent(
            EvEventType type,
            MutableVehicle v,
            String hubId,
            String portId,
            String summary,
            BigDecimal powerDeltaKw,
            Instant occurredAt
    ) {
        eventCounter += 1;
        String clipped = summary.length() > 140 ? summary.substring(0, 140) : summary;
        events.addFirst(new EvSimulationEvent(
                String.format(Locale.ROOT, "evt-%d-%d", sequence, eventCounter),
                sequence,
                type,
                v.vehicleId,
                hubId,
                portId,
                clipped,
                powerDeltaKw,
                occurredAt,
                Provenance.SIMULATED
        ));
        while (events.size() > MAX_EVENTS) {
            events.removeLast();
        }
    }

    private void resetInternal() {
        vehicles.clear();
        events.clear();
        arrivalAccumulatorA = 0.0;
        arrivalAccumulatorB = 0.0;
        nextVehicleNumber = 101;
        eventCounter = 0;
        sequence = 0L;
        for (MutableHub hub : hubs.values()) {
            hub.queue.clear();
            hub.curtailed = false;
            for (MutablePort p : hub.ports.values()) {
                p.status = EvPortStatus.AVAILABLE;
                p.occupyingVehicleId = null;
                p.deliveredPowerKw = EvChargingPhysics.ZERO_KW;
            }
        }
    }

    private static int computeInitialHubCount(String hubId, double hour, Season season) {
        double seasonScale = season == Season.WINTER ? 1.12 : season == Season.SUMMER ? 0.85 : 1.0;
        if (HUB_A_ID.equals(hubId)) {
            double base = (hour >= 8.0 && hour <= 17.5) ? 7.5 + 3.5 * Math.sin(Math.PI * (hour - 8.0) / 9.5) : 2.2;
            return Math.max(1, Math.min(14, (int) Math.round(base * seasonScale)));
        }
        double base = (hour >= 17.5 || hour < 2.0) ? 6.5 : (hour >= 2.0 && hour < 7.0 ? 4.0 : 2.5);
        return Math.max(1, Math.min(9, (int) Math.round(base * seasonScale)));
    }

    private static double arrivalRatePerSecond(String hubId, double hour, Season season) {
        double seasonMult = season == Season.WINTER ? 1.08 : season == Season.SUMMER ? 0.84 : 1.0;
        if (HUB_A_ID.equals(hubId)) {
            double base = (hour >= 7.5 && hour <= 17.5) ? 0.0028 : 0.0005;
            return base * seasonMult;
        }
        double base = (hour >= 17.0 || hour < 1.5) ? 0.0024 : 0.0006;
        return base * seasonMult;
    }

    private static String alternateHubId(String hubId) {
        return HUB_A_ID.equals(hubId) ? HUB_B_ID : HUB_A_ID;
    }

    private static String hubDisplayName(String hubId) {
        return HUB_A_ID.equals(hubId) ? "EV Hub A" : "EV Hub B";
    }

    private static boolean isDark(double ambientLuxProxy, double solarElevationDeg) {
        return ambientLuxProxy < 0.30 || solarElevationDeg <= 6.0;
    }

    private static double round2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    private static double round3(double v) {
        return Math.round(v * 1000.0) / 1000.0;
    }

    private static double round4(double v) {
        return Math.round(v * 10000.0) / 10000.0;
    }
}
