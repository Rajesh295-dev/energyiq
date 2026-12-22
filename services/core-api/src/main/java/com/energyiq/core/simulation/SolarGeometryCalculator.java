package com.energyiq.core.simulation;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;

/**
 * Pure deterministic solar geometry calculator for fictional Gautam University.
 * Uses synthetic mid-latitude 40.0 deg N in local solar time (explicitly SIMULATED).
 */
public final class SolarGeometryCalculator {
    public static final double SYNTHETIC_LATITUDE_DEG = 40.0;
    private static final double REFRACTION_ALTITUDE_DEG = -0.833;

    private SolarGeometryCalculator() {}

    public enum DaylightBand {
        NIGHT,
        DAWN,
        DAY,
        SUNSET
    }

    public record SolarPosition(
            int dayOfYear,
            int timeOfDayMinutes,
            double latitudeDeg,
            double declinationDeg,
            double elevationDeg,
            double azimuthDeg,
            int sunriseMinutes,
            int sunsetMinutes,
            boolean isDaylight,
            DaylightBand daylightBand
    ) {
        public double daylightDurationHours() {
            return (sunsetMinutes - sunriseMinutes) / 60.0;
        }
    }

    public static SolarPosition compute(int dayOfYear, int timeOfDayMinutes) {
        if (dayOfYear < 1 || dayOfYear > 366) {
            throw new IllegalArgumentException("dayOfYear must be between 1 and 366.");
        }
        if (timeOfDayMinutes < 0 || timeOfDayMinutes > 1439) {
            throw new IllegalArgumentException("timeOfDayMinutes must be between 0 and 1439.");
        }

        double latRad = Math.toRadians(SYNTHETIC_LATITUDE_DEG);
        double declinationDeg = 23.44 * Math.sin(2.0 * Math.PI * (dayOfYear - 81) / 365.0);
        double declRad = Math.toRadians(declinationDeg);

        // Sunrise / sunset hour angle with standard -0.833 deg atmospheric refraction correction
        double cosOmega = (Math.sin(Math.toRadians(REFRACTION_ALTITUDE_DEG))
                - Math.sin(latRad) * Math.sin(declRad))
                / (Math.cos(latRad) * Math.cos(declRad));
        cosOmega = Math.max(-1.0, Math.min(1.0, cosOmega));
        double halfDayMinutes = Math.toDegrees(Math.acos(cosOmega)) * 4.0;
        int sunriseMinutes = clampMinutes((int) Math.round(720.0 - halfDayMinutes));
        int sunsetMinutes = clampMinutes((int) Math.round(720.0 + halfDayMinutes));

        // Instantaneous hour angle (0 deg at solar noon, negative AM, positive PM)
        double hourAngleDeg = (timeOfDayMinutes / 60.0 - 12.0) * 15.0;
        double hourAngleRad = Math.toRadians(hourAngleDeg);

        double sinElevation = Math.sin(latRad) * Math.sin(declRad)
                + Math.cos(latRad) * Math.cos(declRad) * Math.cos(hourAngleRad);
        sinElevation = Math.max(-1.0, Math.min(1.0, sinElevation));
        double elevationDeg = Math.toDegrees(Math.asin(sinElevation));

        // Azimuth clockwise from North: 0=N, 90=E, 180=S, 270=W
        double y = -Math.cos(declRad) * Math.sin(hourAngleRad);
        double x = Math.sin(declRad) * Math.cos(latRad)
                - Math.cos(declRad) * Math.sin(latRad) * Math.cos(hourAngleRad);
        double azimuthDeg = Math.toDegrees(Math.atan2(y, x));
        if (azimuthDeg < 0.0) {
            azimuthDeg += 360.0;
        }

        boolean isDaylight = elevationDeg > 0.0;
        DaylightBand band;
        if (elevationDeg < -6.0) {
            band = DaylightBand.NIGHT;
        } else if (elevationDeg <= 8.0) {
            band = timeOfDayMinutes < 720 ? DaylightBand.DAWN : DaylightBand.SUNSET;
        } else {
            band = DaylightBand.DAY;
        }

        return new SolarPosition(
                dayOfYear,
                timeOfDayMinutes,
                SYNTHETIC_LATITUDE_DEG,
                round2(declinationDeg),
                round2(elevationDeg),
                round2(azimuthDeg),
                sunriseMinutes,
                sunsetMinutes,
                isDaylight,
                band
        );
    }

    /**
     * Geographic, DST-aware solar geometry for any visitor latitude/longitude and IANA timezone.
     * Uses NOAA simplified Equation of Time so sunrise/sunset, elevation, and Southern Hemisphere
     * north-pointing solar noon azimuth accurately reflect the visitor's real sky.
     */
    public static SolarPosition computeAtLocation(
            int dayOfYear,
            int timeOfDayMinutes,
            double latitudeDeg,
            double longitudeDeg,
            ZoneId zoneId,
            Instant referenceInstant
    ) {
        if (dayOfYear < 1 || dayOfYear > 366) {
            throw new IllegalArgumentException("dayOfYear must be between 1 and 366.");
        }
        if (timeOfDayMinutes < 0 || timeOfDayMinutes > 1439) {
            throw new IllegalArgumentException("timeOfDayMinutes must be between 0 and 1439.");
        }
        double lat = Math.max(-89.0, Math.min(89.0, latitudeDeg));
        double lon = Math.max(-180.0, Math.min(180.0, longitudeDeg));
        double latRad = Math.toRadians(lat);

        double declinationDeg = 23.44 * Math.sin(2.0 * Math.PI * (dayOfYear - 81) / 365.0);
        double declRad = Math.toRadians(declinationDeg);

        // Equation of Time (minutes) & timezone meridian offset (handles DST automatically)
        double bRad = 2.0 * Math.PI * (dayOfYear - 81) / 365.0;
        double eotMin = 9.87 * Math.sin(2.0 * bRad) - 7.53 * Math.cos(bRad) - 1.5 * Math.sin(bRad);
        ZonedDateTime zdt = ZonedDateTime.ofInstant(referenceInstant, zoneId);
        double tzOffsetMin = zdt.getOffset().getTotalSeconds() / 60.0;
        double solarOffsetMin = eotMin + 4.0 * lon - tzOffsetMin;
        double solarNoonMin = 720.0 - solarOffsetMin;

        double cosOmega = (Math.sin(Math.toRadians(REFRACTION_ALTITUDE_DEG))
                - Math.sin(latRad) * Math.sin(declRad))
                / (Math.cos(latRad) * Math.cos(declRad));
        cosOmega = Math.max(-1.0, Math.min(1.0, cosOmega));
        double halfDayMinutes = Math.toDegrees(Math.acos(cosOmega)) * 4.0;
        int sunriseMinutes = clampMinutes((int) Math.round(solarNoonMin - halfDayMinutes));
        int sunsetMinutes = clampMinutes((int) Math.round(solarNoonMin + halfDayMinutes));

        double trueSolarMinutes = timeOfDayMinutes + solarOffsetMin;
        double hourAngleDeg = (trueSolarMinutes / 4.0) - 180.0;
        double hourAngleRad = Math.toRadians(hourAngleDeg);

        double sinElevation = Math.sin(latRad) * Math.sin(declRad)
                + Math.cos(latRad) * Math.cos(declRad) * Math.cos(hourAngleRad);
        sinElevation = Math.max(-1.0, Math.min(1.0, sinElevation));
        double elevationDeg = Math.toDegrees(Math.asin(sinElevation));

        double y = -Math.cos(declRad) * Math.sin(hourAngleRad);
        double x = Math.sin(declRad) * Math.cos(latRad)
                - Math.cos(declRad) * Math.sin(latRad) * Math.cos(hourAngleRad);
        double azimuthDeg = Math.toDegrees(Math.atan2(y, x));
        if (azimuthDeg < 0.0) {
            azimuthDeg += 360.0;
        }

        boolean isDaylight = elevationDeg > 0.0;
        DaylightBand band;
        if (elevationDeg < -6.0) {
            band = DaylightBand.NIGHT;
        } else if (elevationDeg <= 8.0) {
            band = timeOfDayMinutes < Math.round(solarNoonMin) ? DaylightBand.DAWN : DaylightBand.SUNSET;
        } else {
            band = DaylightBand.DAY;
        }

        return new SolarPosition(
                dayOfYear,
                timeOfDayMinutes,
                round2(lat),
                round2(declinationDeg),
                round2(elevationDeg),
                round2(azimuthDeg),
                sunriseMinutes,
                sunsetMinutes,
                isDaylight,
                band
        );
    }

    public static String formatClock(int timeOfDayMinutes) {
        int clamped = clampMinutes(timeOfDayMinutes);
        int hours = clamped / 60;
        int minutes = clamped % 60;
        return String.format("%02d:%02d", hours, minutes);
    }

    private static int clampMinutes(int m) {
        return Math.max(0, Math.min(1439, m));
    }

    private static double round2(double value) {
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }
}
