package com.energyiq.core.simulation.ev;

import com.energyiq.core.common.Provenance;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/**
 * Pure domain records and enums for Phase 3A backend-authoritative EV movement and charging.
 * All physical values use explicit SI units (meters, m/s, kW, kWh, %, rad).
 */
public final class EvModels {
    private EvModels() {}

    public enum EvLifecycleStatus {
        ARRIVING,
        EN_ROUTE,
        WAITING,
        PARKING,
        CHARGING,
        CHARGE_COMPLETE,
        DEPARTING,
        EXITED
    }

    public enum EvVehicleCategory {
        COMPACT_EV("Compact EV", 58.0, 11.0, 45.0, 3.8),
        HATCHBACK("Hatchback EV", 64.0, 11.0, 48.0, 4.0),
        SEDAN("Sedan EV", 75.0, 11.5, 50.0, 4.3),
        SUV("SUV EV", 92.0, 19.2, 50.0, 4.6);

        public final String label;
        public final double batteryCapacityKwh;
        public final double maxAcChargeKw;
        public final double maxDcChargeKw;
        public final double lengthMeters;

        EvVehicleCategory(String label, double batteryCapacityKwh, double maxAcChargeKw, double maxDcChargeKw, double lengthMeters) {
            this.label = label;
            this.batteryCapacityKwh = batteryCapacityKwh;
            this.maxAcChargeKw = maxAcChargeKw;
            this.maxDcChargeKw = maxDcChargeKw;
            this.lengthMeters = lengthMeters;
        }
    }

    public enum EvCurtailmentReason {
        NONE,
        TAPER_HIGH_SOC,
        HUB_CAPACITY_LIMIT,
        GRID_CAPACITY_LIMIT,
        VEHICLE_LIMIT
    }

    public enum EvChargerTier {
        L2_AC,
        DC_FAST
    }

    public enum EvPortStatus {
        AVAILABLE,
        RESERVED,
        CHARGING,
        COMPLETE
    }

    public enum EvEventType {
        VEHICLE_ARRIVING,
        VEHICLE_EN_ROUTE,
        VEHICLE_QUEUED,
        VEHICLE_REASSIGNED,
        PORT_RESERVED,
        CHARGING_STARTED,
        CHARGING_CURTAILED,
        CHARGE_COMPLETE,
        PORT_RELEASED,
        VEHICLE_DEPARTING,
        VEHICLE_EXITED
    }

    public enum EvFixtureId {
        FULL_LIFECYCLE_SINGLE("full-lifecycle-single"),
        FULL_HUB_QUEUE("full-hub-queue"),
        GRID_HEADROOM_CLAMP("grid-headroom-clamp");

        public final String wireId;

        EvFixtureId(String wireId) {
            this.wireId = wireId;
        }

        public static EvFixtureId fromWireId(String raw) {
            if (raw == null) {
                throw new IllegalArgumentException("fixtureId is required.");
            }
            for (EvFixtureId id : values()) {
                if (id.wireId.equals(raw.trim())) {
                    return id;
                }
            }
            throw new IllegalArgumentException("Unknown EV fixtureId: '" + raw + "'.");
        }
    }

    public record EvChargingPort(
            String portId,
            String hubId,
            EvChargerTier chargerTier,
            BigDecimal maxPowerKw,
            BigDecimal efficiency,
            double bayX,
            double bayZ,
            double bayHeadingRad,
            EvPortStatus status,
            String occupyingVehicleId,
            BigDecimal deliveredPowerKw
    ) {}

    public record EvHubState(
            String hubId,
            String displayName,
            BigDecimal ratedPowerKw,
            int totalPorts,
            int occupiedPorts,
            int chargingPorts,
            int availablePorts,
            int waitingCount,
            BigDecimal livePowerKw,
            BigDecimal flexibleLoadRatio,
            boolean hubCurtailed,
            List<EvChargingPort> ports,
            List<String> queueVehicleIds
    ) {}

    public record EvVehicleState(
            String vehicleId,
            String displayLabel,
            EvVehicleCategory category,
            String modelName,
            String colorHex,
            EvLifecycleStatus status,
            double positionX,
            double positionZ,
            double headingRad,
            double speedMps,
            String routeId,
            double routeProgress,
            String destinationHubId,
            String assignedPortId,
            Integer queuePosition,
            BigDecimal batteryCapacityKwh,
            BigDecimal currentSocPct,
            BigDecimal targetSocPct,
            BigDecimal maxChargeRateKw,
            BigDecimal chargingPowerKw,
            BigDecimal energyDeliveredKwh,
            EvCurtailmentReason curtailmentReason,
            Instant arrivedAt,
            Instant chargingStartedAt,
            Instant chargingEndedAt,
            boolean headlightsOn,
            Provenance provenance
    ) {}

    public record EvSimulationEvent(
            String eventId,
            long sequence,
            EvEventType eventType,
            String vehicleId,
            String hubId,
            String portId,
            String summary,
            BigDecimal powerDeltaKw,
            Instant occurredAt,
            Provenance provenance
    ) {}

    public record EvScenarioFixture(
            boolean isTestFixture,
            String fixtureId,
            String label,
            double timeScale
    ) {
        public static final EvScenarioFixture NONE = new EvScenarioFixture(false, null, null, 1.0);
    }

    public record EvSimulationSnapshot(
            String schemaVersion,
            long seed,
            long sequence,
            Provenance provenance,
            String unitSystem,
            boolean isTestFixture,
            String fixtureId,
            String fixtureLabel,
            double timeScale,
            int totalPorts,
            int occupiedPorts,
            int chargingPorts,
            int waitingCount,
            BigDecimal totalChargingKw,
            int totalActiveVehicles,
            BigDecimal evEnergyBalanceErrorKw,
            List<EvHubState> hubs,
            List<EvVehicleState> vehicles,
            List<EvSimulationEvent> recentEvents
    ) {}
}
