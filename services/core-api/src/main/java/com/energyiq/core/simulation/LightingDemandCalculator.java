package com.energyiq.core.simulation;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * Pure deterministic Phase 2A lighting demand calculator.
 * Enforces zero double-counting: building non-lighting base load is strictly independent
 * of lighting zone switching (AUTO / ON / OFF).
 */
public final class LightingDemandCalculator {
    private LightingDemandCalculator() {}

    public enum ControlMode {
        AUTO,
        ON,
        OFF
    }

    public enum EffectiveMode {
        AUTO,
        ON,
        OFF,
        DIM
    }

    public enum TriggerReason {
        DAYLIGHT_SUFFICIENT,
        DUSK_SCHEDULE,
        WEATHER_LOW_LUX,
        OCCUPANCY_DAYLIGHT,
        OCCUPANCY_EGRESS,
        MANUAL_ON,
        MANUAL_OFF,
        MANUAL_DIM
    }

    public record ZoneEvaluationInput(
            String zoneId,
            String zoneType,
            String scheduleProfile,
            BigDecimal ratedPowerKw,
            BigDecimal egressMinPct,
            double duskElevationDeg,
            ControlMode campusMode,
            ControlMode zoneOverride,
            int timeOfDayMinutes,
            double solarElevationDeg
    ) {}

    public record ZoneEvaluationResult(
            ControlMode overrideMode,
            boolean isManualOverride,
            EffectiveMode effectiveMode,
            BigDecimal activeDimPct,
            BigDecimal activePowerKw,
            TriggerReason triggerReason
    ) {}

    public static ZoneEvaluationResult evaluateZone(ZoneEvaluationInput in) {
        // Precedence: explicit per-zone override (ON/OFF) > campus mode (ON/OFF) > AUTO schedule
        boolean hasZoneOverride = in.zoneOverride() != null && in.zoneOverride() != ControlMode.AUTO;
        ControlMode resolvedMode = hasZoneOverride ? in.zoneOverride() : in.campusMode();
        boolean isManual = resolvedMode != ControlMode.AUTO;

        if (resolvedMode == ControlMode.ON) {
            return build(in.zoneOverride(), isManual, EffectiveMode.ON, bd(100), in.ratedPowerKw(), TriggerReason.MANUAL_ON);
        }
        if (resolvedMode == ControlMode.OFF) {
            return build(in.zoneOverride(), isManual, EffectiveMode.OFF, bd(0), in.ratedPowerKw(), TriggerReason.MANUAL_OFF);
        }

        // AUTO schedule evaluation
        if ("INTERIOR".equals(in.zoneType())) {
            boolean occupied = isBuildingOccupied(in.scheduleProfile(), in.timeOfDayMinutes());
            if (!occupied) {
                BigDecimal egress = in.egressMinPct().setScale(2, RoundingMode.HALF_UP);
                EffectiveMode eff = egress.compareTo(BigDecimal.ZERO) > 0
                        ? EffectiveMode.DIM
                        : EffectiveMode.OFF;
                return build(ControlMode.AUTO, false, eff, egress, in.ratedPowerKw(), TriggerReason.OCCUPANCY_EGRESS);
            }
            if (in.solarElevationDeg() > 12.0) {
                // Daylight harvesting reduces interior lighting draw during bright clear daytime
                return build(ControlMode.AUTO, false, EffectiveMode.DIM, bd(65), in.ratedPowerKw(), TriggerReason.OCCUPANCY_DAYLIGHT);
            }
            return build(ControlMode.AUTO, false, EffectiveMode.ON, bd(100), in.ratedPowerKw(), TriggerReason.DUSK_SCHEDULE);
        }

        // Outdoor / Exterior zones respond to solar elevation <= duskElevationDeg (6.0 deg civil twilight)
        if (in.solarElevationDeg() > in.duskElevationDeg()) {
            return build(ControlMode.AUTO, false, EffectiveMode.OFF, bd(0), in.ratedPowerKw(), TriggerReason.DAYLIGHT_SUFFICIENT);
        }

        if ("PATHWAY_DIM".equals(in.scheduleProfile())
                && in.timeOfDayMinutes() >= 30
                && in.timeOfDayMinutes() < 330) {
            return build(ControlMode.AUTO, false, EffectiveMode.DIM, bd(65), in.ratedPowerKw(), TriggerReason.DUSK_SCHEDULE);
        }

        return build(ControlMode.AUTO, false, EffectiveMode.ON, bd(100), in.ratedPowerKw(), TriggerReason.DUSK_SCHEDULE);
    }

    /**
     * Deterministic weekday non-lighting occupancy factor in [0.35, 1.00] for bld-engineering.
     * Strictly independent of lighting modes so toggling lights never alters non-lighting demand.
     */
    public static BigDecimal computeEngineeringNonLightingKw(BigDecimal nonLightingRatedKw, int timeOfDayMinutes) {
        double hour = timeOfDayMinutes / 60.0;
        double factor;
        if (hour < 6.0 || hour >= 22.0) {
            factor = 0.38;
        } else if (hour < 9.0) {
            factor = 0.38 + ((hour - 6.0) / 3.0) * 0.48;
        } else if (hour < 17.0) {
            factor = 0.86 + 0.14 * Math.sin(Math.PI * (hour - 9.0) / 8.0);
        } else {
            factor = 0.86 - ((hour - 17.0) / 5.0) * 0.44;
        }
        return nonLightingRatedKw
                .multiply(BigDecimal.valueOf(factor))
                .setScale(3, RoundingMode.HALF_UP);
    }

    public record FullZoneEvaluationInput(
            String zoneId,
            String zoneType,
            String scheduleProfile,
            BigDecimal ratedPowerKw,
            BigDecimal egressMinPct,
            double duskElevationDeg,
            double weatherLuxThreshold,
            EffectiveMode campusMode,
            BigDecimal campusDimPct,
            EffectiveMode zoneOverrideMode,
            BigDecimal zoneDimOverridePct,
            int timeOfDayMinutes,
            double solarElevationDeg,
            double ambientLuxProxy
    ) {}

    public record FullZoneEvaluationResult(
            EffectiveMode overrideMode,
            BigDecimal dimOverridePct,
            boolean isManualOverride,
            EffectiveMode effectiveMode,
            BigDecimal activeDimPct,
            BigDecimal activePowerKw,
            TriggerReason triggerReason
    ) {}

    /**
     * Full-campus Phase 2B+2C evaluation supporting AUTO/ON/OFF/DIM, weather-driven low-lux
     * activation, seasonal twilight shifts, and independent per-zone overrides.
     */
    public static FullZoneEvaluationResult evaluateFullZone(FullZoneEvaluationInput in) {
        EffectiveMode zoneMode = in.zoneOverrideMode() != null ? in.zoneOverrideMode() : EffectiveMode.AUTO;
        boolean hasZoneOverride = zoneMode != EffectiveMode.AUTO;
        EffectiveMode resolvedMode = hasZoneOverride ? zoneMode : in.campusMode();
        boolean isManual = resolvedMode != EffectiveMode.AUTO;

        if (resolvedMode == EffectiveMode.ON) {
            return buildFull(zoneMode, hasZoneOverride ? in.zoneDimOverridePct() : null, isManual,
                    EffectiveMode.ON, bd(100), in.ratedPowerKw(), TriggerReason.MANUAL_ON);
        }
        if (resolvedMode == EffectiveMode.OFF) {
            return buildFull(zoneMode, hasZoneOverride ? in.zoneDimOverridePct() : null, isManual,
                    EffectiveMode.OFF, bd(0), in.ratedPowerKw(), TriggerReason.MANUAL_OFF);
        }
        if (resolvedMode == EffectiveMode.DIM) {
            BigDecimal target = hasZoneOverride
                    ? (in.zoneDimOverridePct() != null ? in.zoneDimOverridePct() : bd(50))
                    : (in.campusDimPct() != null ? in.campusDimPct() : bd(50));
            BigDecimal clamped = clampDim(target);
            return buildFull(zoneMode, clamped, isManual,
                    EffectiveMode.DIM, clamped, in.ratedPowerKw(), TriggerReason.MANUAL_DIM);
        }

        // AUTO evaluation
        boolean lowLuxWeather = in.solarElevationDeg() > in.duskElevationDeg()
                && in.ambientLuxProxy() < in.weatherLuxThreshold();
        if ("INTERIOR".equals(in.zoneType())) {
            boolean occupied = isBuildingOccupied(in.scheduleProfile(), in.timeOfDayMinutes());
            if (!occupied) {
                BigDecimal egress = clampDim(in.egressMinPct());
                EffectiveMode eff = egress.compareTo(BigDecimal.ZERO) > 0 ? EffectiveMode.DIM : EffectiveMode.OFF;
                return buildFull(EffectiveMode.AUTO, null, false, eff, egress, in.ratedPowerKw(), TriggerReason.OCCUPANCY_EGRESS);
            }
            if (lowLuxWeather) {
                return buildFull(EffectiveMode.AUTO, null, false, EffectiveMode.ON, bd(100), in.ratedPowerKw(), TriggerReason.WEATHER_LOW_LUX);
            }
            if (in.solarElevationDeg() > 12.0 && in.ambientLuxProxy() >= in.weatherLuxThreshold()) {
                return buildFull(EffectiveMode.AUTO, null, false, EffectiveMode.DIM, bd(65), in.ratedPowerKw(), TriggerReason.OCCUPANCY_DAYLIGHT);
            }
            return buildFull(EffectiveMode.AUTO, null, false, EffectiveMode.ON, bd(100), in.ratedPowerKw(), TriggerReason.DUSK_SCHEDULE);
        }

        // Exterior & separately metered outdoor zones
        if (in.solarElevationDeg() > in.duskElevationDeg() && !lowLuxWeather) {
            return buildFull(EffectiveMode.AUTO, null, false, EffectiveMode.OFF, bd(0), in.ratedPowerKw(), TriggerReason.DAYLIGHT_SUFFICIENT);
        }
        if (lowLuxWeather) {
            return buildFull(EffectiveMode.AUTO, null, false, EffectiveMode.ON, bd(100), in.ratedPowerKw(), TriggerReason.WEATHER_LOW_LUX);
        }
        if ("PATHWAY_DIM".equals(in.scheduleProfile()) && in.timeOfDayMinutes() >= 30 && in.timeOfDayMinutes() < 330) {
            return buildFull(EffectiveMode.AUTO, null, false, EffectiveMode.DIM, bd(65), in.ratedPowerKw(), TriggerReason.DUSK_SCHEDULE);
        }
        if ("PARKING_DIM".equals(in.scheduleProfile()) && in.timeOfDayMinutes() >= 30 && in.timeOfDayMinutes() < 330) {
            return buildFull(EffectiveMode.AUTO, null, false, EffectiveMode.DIM, bd(50), in.ratedPowerKw(), TriggerReason.DUSK_SCHEDULE);
        }
        if ("COURTYARD_DIM".equals(in.scheduleProfile()) && (in.timeOfDayMinutes() >= 1380 || in.timeOfDayMinutes() < 330)) {
            return buildFull(EffectiveMode.AUTO, null, false, EffectiveMode.DIM, bd(40), in.ratedPowerKw(), TriggerReason.DUSK_SCHEDULE);
        }
        return buildFull(EffectiveMode.AUTO, null, false, EffectiveMode.ON, bd(100), in.ratedPowerKw(), TriggerReason.DUSK_SCHEDULE);
    }

    private static boolean isBuildingOccupied(String scheduleProfile, int timeOfDayMinutes) {
        return switch (scheduleProfile) {
            case "ACADEMIC_ENG" -> timeOfDayMinutes >= 420 && timeOfDayMinutes < 1320; // 07:00-22:00
            case "ACADEMIC_SCI" -> timeOfDayMinutes >= 420 && timeOfDayMinutes < 1260; // 07:00-21:00
            case "RESEARCH_LAB" -> timeOfDayMinutes >= 360 && timeOfDayMinutes < 1380; // 06:00-23:00
            case "LIBRARY_EXTENDED" -> timeOfDayMinutes >= 480;                        // 08:00-24:00
            case "ADMIN_OFFICE" -> timeOfDayMinutes >= 450 && timeOfDayMinutes < 1110; // 07:30-18:30
            case "SPORTS_CENTER" -> timeOfDayMinutes >= 360 && timeOfDayMinutes < 1380; // 06:00-23:00
            case "RESIDENCE" -> (timeOfDayMinutes >= 360 && timeOfDayMinutes < 540)
                    || (timeOfDayMinutes >= 1020 && timeOfDayMinutes < 1410);
            default -> false;
        };
    }

    private static FullZoneEvaluationResult buildFull(
            EffectiveMode override,
            BigDecimal dimOverride,
            boolean isManual,
            EffectiveMode effective,
            BigDecimal dimPct,
            BigDecimal ratedPowerKw,
            TriggerReason reason
    ) {
        BigDecimal clamped = clampDim(dimPct);
        BigDecimal activeKw = ratedPowerKw.multiply(clamped)
                .divide(BigDecimal.valueOf(100), 3, RoundingMode.HALF_UP);
        return new FullZoneEvaluationResult(override, dimOverride, isManual, effective, clamped, activeKw, reason);
    }

    private static BigDecimal clampDim(BigDecimal v) {
        if (v.compareTo(BigDecimal.ZERO) < 0) return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        if (v.compareTo(BigDecimal.valueOf(100)) > 0) return bd(100);
        return v.setScale(2, RoundingMode.HALF_UP);
    }

    private static ZoneEvaluationResult build(
            ControlMode override,
            boolean isManual,
            EffectiveMode effective,
            BigDecimal dimPct,
            BigDecimal ratedPowerKw,
            TriggerReason reason
    ) {
        BigDecimal clampedDim = dimPct.setScale(2, RoundingMode.HALF_UP);
        BigDecimal activeKw = ratedPowerKw
                .multiply(clampedDim)
                .divide(BigDecimal.valueOf(100), 3, RoundingMode.HALF_UP);
        return new ZoneEvaluationResult(override, isManual, effective, clampedDim, activeKw, reason);
    }

    private static BigDecimal bd(int value) {
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP);
    }
}
