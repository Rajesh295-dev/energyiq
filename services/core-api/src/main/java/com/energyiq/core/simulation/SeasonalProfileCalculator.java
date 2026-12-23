package com.energyiq.core.simulation;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;

/**
 * Pure deterministic synthetic seasonal, weather, temperature, occupancy, HVAC, solar PV,
 * EV demand, and TOU tariff calculator for fictional Gautam University (40.0 deg N, SIMULATED).
 * Zero arbitrary frontend multipliers or hardcoded campus totals.
 */
public final class SeasonalProfileCalculator {
    private SeasonalProfileCalculator() {}

    public enum Season {
        SPRING(110, 8.0, 19.0, 0.95, 1.00, 1.00),
        SUMMER(172, 19.0, 33.0, 1.18, 0.78, 1.10),
        FALL(266, 10.0, 21.0, 0.98, 1.05, 1.00),
        WINTER(355, -4.0, 5.0, 1.14, 0.96, 1.05);

        public final int representativeDayOfYear;
        public final double tempLowC;
        public final double tempHighC;
        public final double baseHvacFactor;
        public final double academicOccupancyFactor;
        public final double tariffSeasonFactor;

        Season(int day, double lowC, double highC, double hvac, double occ, double tariff) {
            this.representativeDayOfYear = day;
            this.tempLowC = lowC;
            this.tempHighC = highC;
            this.baseHvacFactor = hvac;
            this.academicOccupancyFactor = occ;
            this.tariffSeasonFactor = tariff;
        }
    }

    public enum WeatherCondition {
        CLEAR(1.00, 0.0),
        PARTLY_CLOUDY(0.72, -1.0),
        OVERCAST(0.30, -2.2),
        FOG(0.42, -1.6),
        RAIN(0.20, -3.0),
        SNOW(0.18, -3.5);

        public final double solarAttenuation;
        public final double tempOffsetC;

        WeatherCondition(double solarAttenuation, double tempOffsetC) {
            this.solarAttenuation = solarAttenuation;
            this.tempOffsetC = tempOffsetC;
        }
    }

    public record EnvironmentalMetrics(
            double outdoorTempC,
            double hvacLoadFactor,
            double occupancyFactor,
            double weatherSolarAttenuation,
            double ambientLuxProxy,
            double activeTariffUsdPerKwh
    ) {}

    public static void validateSeasonWeather(Season season, WeatherCondition weather) {
        if (weather == WeatherCondition.SNOW && season != Season.WINTER) {
            throw new IllegalArgumentException(
                    "Weather condition SNOW is restricted to WINTER for physical consistency."
            );
        }
    }

    /**
     * Hemisphere-aware meteorological season resolver (inverted 6 months in Southern Hemisphere).
     */
    public static Season resolveSeasonForLocation(LocalDate localDate, double latitudeDeg) {
        int month = localDate.getMonthValue();
        Season north = switch (month) {
            case 3, 4, 5 -> Season.SPRING;
            case 6, 7, 8 -> Season.SUMMER;
            case 9, 10, 11 -> Season.FALL;
            default -> Season.WINTER;
        };
        if (latitudeDeg >= 0.0) {
            return north;
        }
        return switch (north) {
            case SPRING -> Season.FALL;
            case SUMMER -> Season.WINTER;
            case FALL -> Season.SPRING;
            case WINTER -> Season.SUMMER;
        };
    }

    public static EnvironmentalMetrics computeEnvironment(
            Season season,
            WeatherCondition weather,
            int timeOfDayMinutes,
            double solarElevationDeg
    ) {
        return computeEnvironmentWithTemp(season, weather, timeOfDayMinutes, solarElevationDeg, null, false);
    }

    public static EnvironmentalMetrics computeEnvironmentWithTemp(
            Season season,
            WeatherCondition weather,
            int timeOfDayMinutes,
            double solarElevationDeg,
            Double observedOutdoorTempC,
            boolean externalObservedWeather
    ) {
        return computeEnvironmentWithObservations(
                season, weather, timeOfDayMinutes, solarElevationDeg,
                observedOutdoorTempC, null, null, externalObservedWeather
        );
    }

    public static EnvironmentalMetrics computeEnvironmentWithObservations(
            Season season,
            WeatherCondition weather,
            int timeOfDayMinutes,
            double solarElevationDeg,
            Double observedOutdoorTempC,
            Double observedCloudCoverPct,
            Double observedPrecipitationMm,
            boolean externalObservedWeather
    ) {
        if (!externalObservedWeather || (weather == WeatherCondition.SNOW && (observedOutdoorTempC == null || observedOutdoorTempC > 2.5))) {
            validateSeasonWeather(season, weather);
        }
        double hour = timeOfDayMinutes / 60.0;
        double tempWave = 0.5 - 0.5 * Math.cos(2.0 * Math.PI * ((hour - 5.0) / 24.0));
        double outdoorTempC = observedOutdoorTempC != null
                ? observedOutdoorTempC
                : season.tempLowC + (season.tempHighC - season.tempLowC) * tempWave + weather.tempOffsetC;

        // Heating/cooling response relative to 19.5 C neutral balance point.
        // Wide ceiling (1.55) prevents Winter temperatures (< -1.9 C) from saturating flat across weathers.
        double deltaC = Math.abs(outdoorTempC - 19.5);
        double hvacFactor = Math.max(0.75, Math.min(1.55, season.baseHvacFactor * (0.84 + deltaC * 0.013)));

        // Continuous solar attenuation using real Open-Meteo cloud cover & precipitation when available
        double attenuation = weather.solarAttenuation;
        if (observedCloudCoverPct != null) {
            double cloudFrac = Math.max(0.0, Math.min(1.0, observedCloudCoverPct / 100.0));
            attenuation = Math.max(0.18, 1.0 - 0.72 * cloudFrac);
            if (weather == WeatherCondition.FOG) {
                attenuation = Math.min(attenuation, 0.48);
            }
            if (observedPrecipitationMm != null && observedPrecipitationMm > 0.1) {
                double precipDrop = Math.min(0.35, observedPrecipitationMm * 0.06);
                attenuation = Math.max(0.12, attenuation - precipDrop);
            }
        }

        double clearSkyFactor = solarElevationDeg <= 0.0
                ? 0.0
                : Math.sin(Math.toRadians(Math.min(90.0, solarElevationDeg)));
        double ambientLuxProxy = Math.max(0.0, Math.min(1.0, clearSkyFactor * attenuation));

        // Synthetic Time-of-Use tariff (USD/kWh): Off-Peak 22-07 ($0.09), Mid ($0.15), Peak 14-20 ($0.26)
        double baseTariff;
        if (hour >= 14.0 && hour < 20.0) {
            baseTariff = 0.26;
        } else if (hour >= 7.0 && hour < 22.0) {
            baseTariff = 0.15;
        } else {
            baseTariff = 0.09;
        }
        double tariff = baseTariff * season.tariffSeasonFactor;

        return new EnvironmentalMetrics(
                round2(outdoorTempC),
                round3(hvacFactor),
                round3(season.academicOccupancyFactor),
                round2(attenuation),
                round3(ambientLuxProxy),
                round3(tariff)
        );
    }

    public static BigDecimal computeBuildingNonLightingKw(
            String assetId,
            BigDecimal nonLightingRatedKw,
            int timeOfDayMinutes,
            EnvironmentalMetrics env
    ) {
        double hour = timeOfDayMinutes / 60.0;
        double shape = switch (assetId) {
            case "bld-research-lab" -> (hour >= 6.0 && hour < 22.0) ? 0.82 : 0.56;
            case "bld-library" -> (hour >= 8.0 && hour < 23.0) ? 0.78 : (hour >= 23.0 ? 0.42 : 0.28);
            case "bld-admin" -> (hour >= 7.5 && hour < 18.0) ? 0.76 : 0.26;
            case "bld-north-residence", "bld-south-residence" -> {
                if (hour >= 6.0 && hour < 9.5) yield 0.74;
                if (hour >= 17.0 && hour < 23.0) yield 0.86;
                if (hour >= 9.5 && hour < 17.0) yield 0.42;
                yield 0.34;
            }
            case "bld-sports-center" -> {
                if (hour >= 6.0 && hour < 9.0) yield 0.68;
                if (hour >= 16.0 && hour < 22.0) yield 0.88;
                if (hour >= 9.0 && hour < 16.0) yield 0.54;
                yield 0.22;
            }
            default -> {
                // Academic halls (Engineering, Science)
                if (hour < 6.0 || hour >= 22.0) yield 0.32;
                else if (hour < 9.0) yield 0.32 + ((hour - 6.0) / 3.0) * 0.42;
                else if (hour < 17.0) yield 0.74 + 0.12 * Math.sin(Math.PI * (hour - 9.0) / 8.0);
                else yield 0.74 - ((hour - 17.0) / 5.0) * 0.38;
            }
        };

        double occLoad;
        if ("bld-north-residence".equals(assetId) || "bld-south-residence".equals(assetId)) {
            // Residences stay occupied year-round (smaller summer dip)
            occLoad = shape * (0.94 + 0.06 * env.occupancyFactor());
        } else {
            occLoad = shape * (0.45 + 0.55 * env.occupancyFactor());
        }
        // Decompose non-lighting demand into occupancy plug/process share (62%) and temperature-driven
        // HVAC thermal share (38%) so cold-weather heating responds smoothly without clamping at 100%.
        double loadRatio = 0.62 * occLoad + 0.38 * (env.hvacLoadFactor() / 1.55);
        // Strictly bounded within [0.10, 1.00] so building peak never exceeds ratedLoadKw
        double bounded = Math.max(0.10, Math.min(1.0, loadRatio));
        return nonLightingRatedKw.multiply(BigDecimal.valueOf(bounded)).setScale(3, RoundingMode.HALF_UP);
    }

    public static BigDecimal computeSolarGenerationKw(
            BigDecimal ratedGenerationKw,
            double solarElevationDeg,
            WeatherCondition weather,
            double outdoorTempC
    ) {
        return computeSolarGenerationKw(ratedGenerationKw, solarElevationDeg, weather, outdoorTempC, weather.solarAttenuation);
    }

    public static BigDecimal computeSolarGenerationKw(
            BigDecimal ratedGenerationKw,
            double solarElevationDeg,
            WeatherCondition weather,
            double outdoorTempC,
            double effectiveSolarAttenuation
    ) {
        if (solarElevationDeg <= 0.0) {
            return BigDecimal.ZERO.setScale(3, RoundingMode.HALF_UP);
        }
        double sinElev = Math.sin(Math.toRadians(Math.min(90.0, solarElevationDeg)));
        double tempFactor = Math.max(0.86, Math.min(1.06, 1.0 - (outdoorTempC - 25.0) * 0.0035));
        double outputRatio = Math.max(0.0, Math.min(1.0, sinElev * effectiveSolarAttenuation * tempFactor * 0.92));
        return ratedGenerationKw.multiply(BigDecimal.valueOf(outputRatio)).setScale(3, RoundingMode.HALF_UP);
    }

    public static BigDecimal computeEvDemandKw(
            String assetId,
            BigDecimal ratedLoadKw,
            int timeOfDayMinutes,
            Season season
    ) {
        double hour = timeOfDayMinutes / 60.0;
        double shape;
        if ("ev-west-hub".equals(assetId)) {
            // Commuter daytime charging peak 08:30-16:30
            if (hour >= 8.0 && hour <= 17.5) {
                shape = 0.28 + 0.52 * Math.sin(Math.PI * (hour - 8.0) / 9.5);
            } else {
                shape = 0.06;
            }
        } else {
            // Residential overnight/evening charging peak 18:00-01:00
            if (hour >= 17.5 || hour < 2.0) {
                shape = 0.62;
            } else if (hour >= 2.0 && hour < 6.5) {
                shape = 0.34;
            } else {
                shape = 0.14;
            }
        }
        // Cold winter charging slightly elevates demand; summer term slightly lowers commuter volume
        double seasonFactor = season == Season.WINTER ? 1.08 : season == Season.SUMMER ? 0.84 : 1.00;
        double bounded = Math.max(0.0, Math.min(1.0, shape * seasonFactor));
        return ratedLoadKw.multiply(BigDecimal.valueOf(bounded)).setScale(3, RoundingMode.HALF_UP);
    }

    private static double round2(double v) {
        return BigDecimal.valueOf(v).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }

    private static double round3(double v) {
        return BigDecimal.valueOf(v).setScale(3, RoundingMode.HALF_UP).doubleValue();
    }
}
