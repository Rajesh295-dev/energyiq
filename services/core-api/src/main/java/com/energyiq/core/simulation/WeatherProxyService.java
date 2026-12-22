package com.energyiq.core.simulation;

import com.energyiq.core.simulation.SeasonalProfileCalculator.WeatherCondition;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.Iterator;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Lightweight, zero-dependency, privacy-preserving Open-Meteo weather proxy (CC BY 4.0).
 *
 * - Fetches current temperature_2m (°C), weather_code (WMO), cloud_cover (%), and precipitation (mm).
 * - Rounds coordinates to 0.1 deg (~11 km) before outbound fetch & cache keying; never logs/stores precise coords.
 * - Bounded in-memory TTL cache (max 256 entries, 15-minute TTL). No background polling threads.
 * - Marks cached-past-TTL observations as stale=true instead of pretending stale data is live.
 */
@Service
public class WeatherProxyService {
    private static final Logger LOG = LoggerFactory.getLogger(WeatherProxyService.class);
    private static final int MAX_CACHE_ENTRIES = 256;

    public static final String SOURCE_OPEN_METEO = "EXTERNAL_OPEN_METEO";
    public static final String SOURCE_FALLBACK = "SIMULATED_FALLBACK";
    public static final String SOURCE_MANUAL = "MANUAL_SCENARIO";
    public static final String ATTRIBUTION = "Weather data by Open-Meteo.com (CC BY 4.0)";

    public record WeatherObservation(
            boolean available,
            boolean stale,
            String source,
            WeatherCondition condition,
            Double temperatureC,
            Double cloudCoverPct,
            Double precipitationMm,
            Integer wmoCode,
            Instant observedAt,
            String message
    ) {}

    private record CacheEntry(WeatherObservation observation, Instant expiresAt) {}

    private final boolean enabled;
    private final String baseUrl;
    private final Duration connectTimeout;
    private final Duration requestTimeout;
    private final Duration cacheTtl;
    private final HttpClient httpClient;
    private final ObjectMapper objectMapper;
    private final ConcurrentHashMap<String, CacheEntry> cache = new ConcurrentHashMap<>();

    public WeatherProxyService(
            @Value("${energyiq.weather.enabled:true}") boolean enabled,
            @Value("${energyiq.weather.base-url:https://api.open-meteo.com/v1/forecast}") String baseUrl,
            @Value("${energyiq.weather.connect-timeout-ms:2500}") long connectTimeoutMs,
            @Value("${energyiq.weather.read-timeout-ms:3500}") long readTimeoutMs,
            @Value("${energyiq.weather.cache-ttl-seconds:900}") long cacheTtlSeconds,
            ObjectMapper objectMapper
    ) {
        this.enabled = enabled;
        this.baseUrl = baseUrl;
        this.connectTimeout = Duration.ofMillis(Math.max(250, connectTimeoutMs));
        this.requestTimeout = Duration.ofMillis(Math.max(250, readTimeoutMs));
        this.cacheTtl = Duration.ofSeconds(Math.max(30, cacheTtlSeconds));
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(this.connectTimeout)
                .build();
    }

    public WeatherObservation fetchCurrentWeather(double rawLatDeg, double rawLonDeg) {
        if (!enabled) {
            return new WeatherObservation(
                    false,
                    false,
                    SOURCE_FALLBACK,
                    null,
                    null,
                    null,
                    null,
                    null,
                    Instant.now(),
                    "External weather disabled; using deterministic seasonal simulation."
            );
        }
        double lat = LocationCatalog.roundApprox(Math.max(-90.0, Math.min(90.0, rawLatDeg)));
        double lon = LocationCatalog.roundApprox(Math.max(-180.0, Math.min(180.0, rawLonDeg)));
        String key = String.format(Locale.ROOT, "%.1f,%.1f", lat, lon);
        Instant now = Instant.now();

        CacheEntry cached = cache.get(key);
        if (cached != null && now.isBefore(cached.expiresAt())) {
            return cached.observation();
        }

        evictExpiredOrOverflow(now);
        String url = String.format(
                Locale.ROOT,
                "%s?latitude=%.1f&longitude=%.1f&current=temperature_2m,weather_code,cloud_cover,precipitation",
                baseUrl,
                lat,
                lon
        );
        try {
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .timeout(requestTimeout)
                    .header("Accept", "application/json")
                    .GET()
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200) {
                LOG.warn("Weather provider returned HTTP {}; falling back.", resp.statusCode());
                return staleOrFallback(cached, now, "Weather provider unavailable (HTTP " + resp.statusCode() + ").");
            }
            JsonNode root = objectMapper.readTree(resp.body());
            JsonNode current = root.path("current");
            if (current.isMissingNode() || !current.has("temperature_2m") || !current.has("weather_code")) {
                return staleOrFallback(cached, now, "Weather response missing current conditions.");
            }
            double tempC = Math.round(current.get("temperature_2m").asDouble() * 10.0) / 10.0;
            int wmoCode = current.get("weather_code").asInt();
            Double cloudCoverPct = current.has("cloud_cover") && !current.get("cloud_cover").isNull()
                    ? Math.max(0.0, Math.min(100.0, Math.round(current.get("cloud_cover").asDouble() * 10.0) / 10.0))
                    : null;
            Double precipitationMm = current.has("precipitation") && !current.get("precipitation").isNull()
                    ? Math.max(0.0, Math.round(current.get("precipitation").asDouble() * 100.0) / 100.0)
                    : null;

            WeatherCondition mapped = mapWmoCode(wmoCode, cloudCoverPct);
            String detail = String.format(
                    Locale.ROOT,
                    "Open-Meteo live (WMO %d%s%s) · %s",
                    wmoCode,
                    cloudCoverPct != null ? String.format(Locale.ROOT, ", %.0f%% cloud", cloudCoverPct) : "",
                    precipitationMm != null ? String.format(Locale.ROOT, ", %.1f mm precip", precipitationMm) : "",
                    ATTRIBUTION
            );
            WeatherObservation obs = new WeatherObservation(
                    true,
                    false,
                    SOURCE_OPEN_METEO,
                    mapped,
                    tempC,
                    cloudCoverPct,
                    precipitationMm,
                    wmoCode,
                    now,
                    detail
            );
            cache.put(key, new CacheEntry(obs, now.plus(cacheTtl)));
            return obs;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            return staleOrFallback(cached, now, "Weather lookup interrupted; using fallback.");
        } catch (Exception ex) {
            LOG.warn("Weather lookup failed ({}); using fallback.", ex.getClass().getSimpleName());
            return staleOrFallback(cached, now, "Weather service unreachable; using fallback.");
        }
    }

    /**
     * Map WMO 4677 weather interpretation code + cloud cover (%) accurately:
     * - Code 0 ("Clear sky") -> CLEAR
     * - Code 1 ("Mainly clear") -> CLEAR when cloudCover < 45% (prevents Sunny days showing "Cloudy"!), else PARTLY_CLOUDY
     * - Code 2 ("Partly cloudy") -> PARTLY_CLOUDY
     * - Code 3 ("Overcast") -> OVERCAST
     * - Code 45/48 ("Fog") -> FOG
     * - Code 71-77/85-86 -> SNOW
     * - Code 51-67/80-82/95-99 -> RAIN
     */
    static WeatherCondition mapWmoCode(int code, Double cloudCoverPct) {
        if (code == 0) return WeatherCondition.CLEAR;
        if (code == 1) {
            return (cloudCoverPct == null || cloudCoverPct < 45.0)
                    ? WeatherCondition.CLEAR
                    : WeatherCondition.PARTLY_CLOUDY;
        }
        if (code == 2) return WeatherCondition.PARTLY_CLOUDY;
        if (code == 3) return WeatherCondition.OVERCAST;
        if (code == 45 || code == 48) return WeatherCondition.FOG;
        if ((code >= 71 && code <= 77) || code == 85 || code == 86) return WeatherCondition.SNOW;
        if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || (code >= 95 && code <= 99)) {
            return WeatherCondition.RAIN;
        }
        return WeatherCondition.PARTLY_CLOUDY;
    }

    static WeatherCondition mapWmoCode(int code) {
        return mapWmoCode(code, null);
    }

    private WeatherObservation staleOrFallback(CacheEntry previous, Instant now, String msg) {
        if (previous != null && previous.observation().available()) {
            WeatherObservation prev = previous.observation();
            return new WeatherObservation(
                    true,
                    true,
                    prev.source(),
                    prev.condition(),
                    prev.temperatureC(),
                    prev.cloudCoverPct(),
                    prev.precipitationMm(),
                    prev.wmoCode(),
                    prev.observedAt(),
                    "Stale cached weather (" + msg + ")"
            );
        }
        return new WeatherObservation(false, false, SOURCE_FALLBACK, null, null, null, null, null, now, msg + " Using simulated seasonal weather.");
    }

    private void evictExpiredOrOverflow(Instant now) {
        if (cache.size() < MAX_CACHE_ENTRIES) {
            return;
        }
        Iterator<Map.Entry<String, CacheEntry>> it = cache.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<String, CacheEntry> e = it.next();
            if (!now.isBefore(e.getValue().expiresAt())) {
                it.remove();
            }
        }
        if (cache.size() >= MAX_CACHE_ENTRIES) {
            cache.clear();
        }
    }
}
