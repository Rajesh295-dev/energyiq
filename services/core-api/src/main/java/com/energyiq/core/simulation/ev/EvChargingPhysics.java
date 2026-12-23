package com.energyiq.core.simulation.ev;

import com.energyiq.core.simulation.ev.EvModels.EvCurtailmentReason;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Pure physically consistent EV charging power allocation & battery SoC integration.
 * Enforces:
 * - 0.000 kW whenever vehicle is not CHARGING
 * - individual charger power limit, vehicle acceptance rate, CC-CV high-SoC taper (>80%)
 * - hub transformer capacity limit (350 kW / 220 kW) via deterministic proportional sharing
 * - campus grid import headroom limit (5,000 kW minus non-EV net import)
 * - battery SoC clamped strictly within [0%, targetSocPct] and [0%, 100%]
 */
public final class EvChargingPhysics {
    public static final BigDecimal ZERO_KW = BigDecimal.ZERO.setScale(3, RoundingMode.HALF_UP);
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final BigDecimal SECONDS_PER_HOUR = BigDecimal.valueOf(3600);

    private EvChargingPhysics() {}

    public record ChargingRequest(
            String vehicleId,
            String hubId,
            BigDecimal portMaxPowerKw,
            BigDecimal portEfficiency,
            BigDecimal vehicleMaxChargeRateKw,
            BigDecimal batteryCapacityKwh,
            BigDecimal currentSocPct,
            BigDecimal targetSocPct
    ) {}

    public record PowerAllocation(
            String vehicleId,
            BigDecimal allocatedPowerKw,
            EvCurtailmentReason curtailmentReason
    ) {}

    public record AllocationResult(
            Map<String, PowerAllocation> byVehicleId,
            Map<String, Boolean> hubCurtailed,
            boolean gridCurtailed,
            BigDecimal totalAllocatedKw
    ) {}

    public record ChargeStepResult(
            BigDecimal nextSocPct,
            BigDecimal storedEnergyDeltaKwh,
            BigDecimal effectiveGridEnergyKwh,
            boolean reachedTarget
    ) {}

    /**
     * Piecewise CC-CV taper: 1.00 up to 80% SoC, linearly tapering down to 0.25 at 100% SoC.
     */
    public static double ccCvTaperFactor(double socPct) {
        if (socPct <= 80.0) {
            return 1.0;
        }
        double frac = Math.min(1.0, (socPct - 80.0) / 20.0);
        return Math.max(0.25, 1.0 - 0.75 * frac);
    }

    public static AllocationResult allocatePower(
            List<ChargingRequest> requests,
            Map<String, BigDecimal> hubRatedLimitsKw,
            BigDecimal campusEvHeadroomKw
    ) {
        Map<String, BigDecimal> rawPower = new LinkedHashMap<>();
        Map<String, EvCurtailmentReason> reasons = new LinkedHashMap<>();
        Map<String, BigDecimal> hubRawTotals = new LinkedHashMap<>();
        Map<String, Boolean> hubCurtailed = new LinkedHashMap<>();

        for (String hubId : hubRatedLimitsKw.keySet()) {
            hubRawTotals.put(hubId, ZERO_KW);
            hubCurtailed.put(hubId, false);
        }

        // 1. Per-vehicle / per-port / CC-CV cap
        for (ChargingRequest req : requests) {
            if (req.currentSocPct().compareTo(req.targetSocPct()) >= 0) {
                rawPower.put(req.vehicleId(), ZERO_KW);
                reasons.put(req.vehicleId(), EvCurtailmentReason.NONE);
                continue;
            }
            double taper = ccCvTaperFactor(req.currentSocPct().doubleValue());
            BigDecimal taperCap = req.portMaxPowerKw().multiply(BigDecimal.valueOf(taper)).setScale(3, RoundingMode.HALF_UP);
            BigDecimal p = req.portMaxPowerKw();
            EvCurtailmentReason reason = EvCurtailmentReason.NONE;

            if (req.vehicleMaxChargeRateKw().compareTo(p) < 0) {
                p = req.vehicleMaxChargeRateKw();
                reason = EvCurtailmentReason.VEHICLE_LIMIT;
            }
            if (taperCap.compareTo(p) < 0) {
                p = taperCap;
                reason = EvCurtailmentReason.TAPER_HIGH_SOC;
            }
            p = p.max(BigDecimal.ZERO).setScale(3, RoundingMode.HALF_UP);
            rawPower.put(req.vehicleId(), p);
            reasons.put(req.vehicleId(), reason);
            hubRawTotals.merge(req.hubId(), p, BigDecimal::add);
        }

        // 2. Proportional hub transformer cap enforcement (strictly <= hubRatedLimitKw)
        Map<String, BigDecimal> afterHub = new LinkedHashMap<>();
        Map<String, BigDecimal> hubAccumulated = new LinkedHashMap<>();
        for (ChargingRequest req : requests) {
            BigDecimal hubCap = hubRatedLimitsKw.getOrDefault(req.hubId(), BigDecimal.valueOf(500)).setScale(3, RoundingMode.HALF_UP);
            BigDecimal hubRaw = hubRawTotals.getOrDefault(req.hubId(), ZERO_KW);
            BigDecimal p = rawPower.get(req.vehicleId());
            EvCurtailmentReason reason = reasons.get(req.vehicleId());
            if (hubRaw.compareTo(hubCap) > 0 && p.compareTo(BigDecimal.ZERO) > 0) {
                hubCurtailed.put(req.hubId(), true);
                double scale = hubCap.doubleValue() / hubRaw.doubleValue();
                p = p.multiply(BigDecimal.valueOf(scale)).setScale(3, RoundingMode.DOWN);
                reason = EvCurtailmentReason.HUB_CAPACITY_LIMIT;
                reasons.put(req.vehicleId(), reason);
            }
            BigDecimal soFar = hubAccumulated.getOrDefault(req.hubId(), ZERO_KW);
            if (soFar.add(p).compareTo(hubCap) > 0) {
                p = hubCap.subtract(soFar).max(BigDecimal.ZERO).setScale(3, RoundingMode.DOWN);
                hubCurtailed.put(req.hubId(), true);
                reasons.put(req.vehicleId(), EvCurtailmentReason.HUB_CAPACITY_LIMIT);
            }
            hubAccumulated.put(req.hubId(), soFar.add(p));
            afterHub.put(req.vehicleId(), p);
        }

        // 3. Campus grid import headroom enforcement (strictly <= campusEvHeadroomKw)
        BigDecimal headroom = campusEvHeadroomKw.max(BigDecimal.ZERO).setScale(3, RoundingMode.HALF_UP);
        BigDecimal totalAfterHub = afterHub.values().stream().reduce(ZERO_KW, BigDecimal::add);
        boolean gridCurtailed = totalAfterHub.compareTo(headroom) > 0;

        Map<String, PowerAllocation> result = new LinkedHashMap<>();
        BigDecimal grandTotal = ZERO_KW;
        for (ChargingRequest req : requests) {
            BigDecimal p = afterHub.get(req.vehicleId());
            EvCurtailmentReason reason = reasons.get(req.vehicleId());
            if (gridCurtailed && p.compareTo(BigDecimal.ZERO) > 0) {
                if (headroom.compareTo(BigDecimal.ZERO) <= 0 || totalAfterHub.compareTo(BigDecimal.ZERO) <= 0) {
                    p = ZERO_KW;
                } else {
                    double scale = headroom.doubleValue() / totalAfterHub.doubleValue();
                    p = p.multiply(BigDecimal.valueOf(scale)).setScale(3, RoundingMode.DOWN);
                }
                reason = EvCurtailmentReason.GRID_CAPACITY_LIMIT;
            }
            if (grandTotal.add(p).compareTo(headroom) > 0) {
                p = headroom.subtract(grandTotal).max(BigDecimal.ZERO).setScale(3, RoundingMode.DOWN);
                reason = EvCurtailmentReason.GRID_CAPACITY_LIMIT;
            }
            grandTotal = grandTotal.add(p);
            result.put(req.vehicleId(), new PowerAllocation(req.vehicleId(), p.setScale(3, RoundingMode.HALF_UP), reason));
        }

        return new AllocationResult(result, hubCurtailed, gridCurtailed, grandTotal.setScale(3, RoundingMode.HALF_UP));
    }

    /**
     * Integrate battery energy over elapsed seconds with efficiency and exact target-SoC clamping.
     */
    public static ChargeStepResult integrateStep(
            BigDecimal chargingPowerKw,
            BigDecimal efficiency,
            BigDecimal batteryCapacityKwh,
            BigDecimal currentSocPct,
            BigDecimal targetSocPct,
            double dtSeconds
    ) {
        if (dtSeconds <= 0.0 || chargingPowerKw.compareTo(BigDecimal.ZERO) <= 0
                || currentSocPct.compareTo(targetSocPct) >= 0) {
            boolean done = currentSocPct.compareTo(targetSocPct) >= 0;
            return new ChargeStepResult(
                    done ? targetSocPct.setScale(2, RoundingMode.HALF_UP) : currentSocPct.setScale(2, RoundingMode.HALF_UP),
                    BigDecimal.ZERO.setScale(4, RoundingMode.HALF_UP),
                    BigDecimal.ZERO.setScale(4, RoundingMode.HALF_UP),
                    done
            );
        }
        BigDecimal dtHours = BigDecimal.valueOf(dtSeconds).divide(SECONDS_PER_HOUR, 10, RoundingMode.HALF_UP);
        BigDecimal gridEnergyKwh = chargingPowerKw.multiply(dtHours);
        BigDecimal storedKwh = gridEnergyKwh.multiply(efficiency);
        BigDecimal remainingPct = targetSocPct.subtract(currentSocPct).max(BigDecimal.ZERO);
        BigDecimal maxStoredKwh = remainingPct.divide(HUNDRED, 10, RoundingMode.HALF_UP).multiply(batteryCapacityKwh);

        if (storedKwh.compareTo(maxStoredKwh) >= 0) {
            BigDecimal clampedGrid = efficiency.compareTo(BigDecimal.ZERO) > 0
                    ? maxStoredKwh.divide(efficiency, 4, RoundingMode.HALF_UP)
                    : BigDecimal.ZERO.setScale(4, RoundingMode.HALF_UP);
            return new ChargeStepResult(
                    targetSocPct.setScale(2, RoundingMode.HALF_UP),
                    maxStoredKwh.setScale(4, RoundingMode.HALF_UP),
                    clampedGrid,
                    true
            );
        }

        BigDecimal deltaPct = storedKwh.divide(batteryCapacityKwh, 10, RoundingMode.HALF_UP).multiply(HUNDRED);
        BigDecimal nextSoc = currentSocPct.add(deltaPct).min(targetSocPct).min(HUNDRED);
        boolean reached = targetSocPct.subtract(nextSoc).abs().compareTo(new BigDecimal("0.01")) <= 0;
        if (reached) {
            nextSoc = targetSocPct;
        }
        return new ChargeStepResult(
                nextSoc.setScale(2, RoundingMode.HALF_UP),
                storedKwh.setScale(4, RoundingMode.HALF_UP),
                gridEnergyKwh.setScale(4, RoundingMode.HALF_UP),
                reached
        );
    }
}
