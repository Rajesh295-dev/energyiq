package com.energyiq.core.simulation;

import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Curated global city presets (spanning Northern/Southern hemispheres and DST zones)
 * plus zero-permission timezone-to-representative-coordinates fallback.
 * Precise visitor coordinates are never persisted or logged.
 */
public final class LocationCatalog {
    private LocationCatalog() {}

    public record CityPreset(
            String id,
            String label,
            String timezone,
            double latitudeDeg,
            double longitudeDeg
    ) {}

    public static final List<CityPreset> CITIES = List.of(
            new CityPreset("new-york", "New York, USA", "America/New_York", 40.7, -74.0),
            new CityPreset("san-francisco", "San Francisco, USA", "America/Los_Angeles", 37.8, -122.4),
            new CityPreset("toronto", "Toronto, Canada", "America/Toronto", 43.7, -79.4),
            new CityPreset("london", "London, UK", "Europe/London", 51.5, -0.1),
            new CityPreset("reykjavik", "Reykjavik, Iceland", "Atlantic/Reykjavik", 64.1, -21.9),
            new CityPreset("new-delhi", "New Delhi, India", "Asia/Kolkata", 28.6, 77.2),
            new CityPreset("tokyo", "Tokyo, Japan", "Asia/Tokyo", 35.7, 139.7),
            new CityPreset("singapore", "Singapore", "Asia/Singapore", 1.3, 103.8),
            new CityPreset("sydney", "Sydney, Australia", "Australia/Sydney", -33.9, 151.2),
            new CityPreset("sao-paulo", "Sao Paulo, Brazil", "America/Sao_Paulo", -23.6, -46.6)
    );

    private static final Map<String, CityPreset> BY_ID;
    static {
        var map = new java.util.LinkedHashMap<String, CityPreset>();
        for (CityPreset c : CITIES) {
            map.put(c.id(), c);
        }
        BY_ID = Map.copyOf(map);
    }

    public static Optional<CityPreset> findCity(String cityId) {
        if (cityId == null || cityId.isBlank()) return Optional.empty();
        return Optional.ofNullable(BY_ID.get(cityId.trim().toLowerCase()));
    }

    /**
     * Resolve safe approximate coordinates from an IANA timezone without requesting location permission.
     */
    public static CityPreset fallbackForZone(ZoneId zoneId) {
        String id = zoneId.getId();
        for (CityPreset c : CITIES) {
            if (c.timezone().equals(id)) {
                return c;
            }
        }
        // Broad regional & Southern-hemisphere heuristics so zero-permission seasons are accurate
        if (id.startsWith("Australia/") || id.startsWith("Pacific/Auckland")
                || id.startsWith("America/Buenos_Aires") || id.startsWith("America/Argentina/")
                || id.startsWith("America/Santiago") || id.startsWith("America/Sao_Paulo")
                || id.startsWith("Africa/Johannesburg") || id.startsWith("America/Montevideo")) {
            return new CityPreset("tz-south", id.replace('_', ' '), id, -33.9, 151.2);
        }
        if (id.startsWith("Europe/")) {
            return new CityPreset("tz-eu", id.replace('_', ' '), id, 50.1, 8.7);
        }
        if (id.startsWith("Asia/")) {
            return new CityPreset("tz-asia", id.replace('_', ' '), id, 31.2, 105.0);
        }
        if (id.startsWith("America/Los_Angeles") || id.startsWith("America/Vancouver")) {
            return new CityPreset("tz-west", id.replace('_', ' '), id, 37.8, -122.4);
        }
        if (id.startsWith("America/Chicago") || id.startsWith("America/Mexico_City")) {
            return new CityPreset("tz-central", id.replace('_', ' '), id, 41.9, -87.6);
        }
        if (id.startsWith("America/Denver") || id.startsWith("America/Phoenix")) {
            return new CityPreset("tz-mountain", id.replace('_', ' '), id, 39.7, -105.0);
        }
        return new CityPreset("tz-default", id.replace('_', ' '), id, SolarGeometryCalculator.SYNTHETIC_LATITUDE_DEG, -74.0);
    }

    public static ZoneId parseSafeZoneId(String rawTimezone) {
        if (rawTimezone == null || rawTimezone.isBlank()) {
            return ZoneId.of("America/New_York");
        }
        try {
            return ZoneId.of(rawTimezone.trim());
        } catch (RuntimeException ex) {
            throw new IllegalArgumentException("Invalid IANA timezone identifier: '" + rawTimezone + "'.");
        }
    }

    /** Round coordinates to 0.1 deg (~11 km) for visitor privacy & cache hit rate. */
    public static double roundApprox(double deg) {
        return Math.round(deg * 10.0) / 10.0;
    }
}
