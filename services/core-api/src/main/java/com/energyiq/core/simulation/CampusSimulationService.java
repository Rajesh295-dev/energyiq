package com.energyiq.core.simulation;

import com.energyiq.core.campus.AssetCategory;
import com.energyiq.core.campus.DistributionLinkEntity;
import com.energyiq.core.campus.DistributionLinkRepository;
import com.energyiq.core.campus.EnergyAssetEntity;
import com.energyiq.core.campus.EnergyAssetRepository;
import com.energyiq.core.common.Provenance;
import com.energyiq.core.common.UnitSystem;
import com.energyiq.core.lighting.LightingZoneEntity;
import com.energyiq.core.lighting.LightingZoneRepository;
import com.energyiq.core.security.VisitorSessionAuthService;
import com.energyiq.core.simulation.CampusSimulationDtos.CampusBuildingStateDto;
import com.energyiq.core.simulation.CampusSimulationDtos.CampusEnergyAssetStateDto;
import com.energyiq.core.simulation.CampusSimulationDtos.CampusSimulationResponse;
import com.energyiq.core.simulation.CampusSimulationDtos.CampusZoneStateDto;
import com.energyiq.core.simulation.CampusSimulationDtos.SyncEnvironmentRequest;
import com.energyiq.core.simulation.CampusSimulationDtos.UpdateCampusSimulationRequest;
import com.energyiq.core.simulation.CampusSimulationDtos.ZoneOverridePatch;
import com.energyiq.core.simulation.LightingDemandCalculator.EffectiveMode;
import com.energyiq.core.simulation.LightingDemandCalculator.FullZoneEvaluationInput;
import com.energyiq.core.simulation.LightingDemandCalculator.FullZoneEvaluationResult;
import com.energyiq.core.simulation.LocationCatalog.CityPreset;
import com.energyiq.core.simulation.SeasonalProfileCalculator.EnvironmentalMetrics;
import com.energyiq.core.simulation.SeasonalProfileCalculator.Season;
import com.energyiq.core.simulation.SeasonalProfileCalculator.WeatherCondition;
import com.energyiq.core.simulation.SolarGeometryCalculator.SolarPosition;
import com.energyiq.core.simulation.WeatherProxyService.WeatherObservation;
import com.energyiq.core.simulation.ev.CampusRoadGraph;
import com.energyiq.core.simulation.ev.EvModels.EvFixtureId;
import com.energyiq.core.simulation.ev.EvModels.EvHubState;
import com.energyiq.core.simulation.ev.EvModels.EvLifecycleStatus;
import com.energyiq.core.simulation.ev.EvModels.EvPortStatus;
import com.energyiq.core.simulation.ev.EvModels.EvSimulationSnapshot;
import com.energyiq.core.simulation.ev.EvSimulationDtos.EvFixtureRequest;
import com.energyiq.core.simulation.ev.EvSimulationDtos.EvFixtureStepRequest;
import com.energyiq.core.simulation.ev.EvSimulationEngine;
import com.energyiq.core.simulation.ev.EvTelemetryMetrics;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CampusSimulationService {
    public static final String SCHEMA_VERSION = "1.5.0";
    public static final String FULL_CAMPUS_RUN_ID = "phase2bc-full-campus";
    public static final long DEFAULT_SEED = 1001L;
    public static final Season DEFAULT_SEASON = Season.SPRING;
    public static final WeatherCondition DEFAULT_WEATHER = WeatherCondition.CLEAR;
    public static final int DEFAULT_TIME_MINUTES = 720;

    private static final Pattern SESSION_ID_PATTERN = Pattern.compile("^[a-zA-Z0-9_-]{8,64}$");
    private static final int MAX_SESSIONS = 1024;
    private static final Duration SESSION_TTL = Duration.ofHours(2);
    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ISO_LOCAL_DATE;

    private static final Set<AssetCategory> BUILDING_CATEGORIES = Set.of(
            AssetCategory.ACADEMIC,
            AssetCategory.RESEARCH,
            AssetCategory.LIBRARY,
            AssetCategory.ADMINISTRATIVE,
            AssetCategory.RESIDENCE,
            AssetCategory.RECREATION
    );

    private static final List<String> ASSUMPTIONS = List.of(
            "Gautam University is fictional; campus energy loads, lighting kW, PV output, EV charging, and tariffs are SIMULATED.",
            "Location-aware sync adapts solar geometry, hemisphere season, and local clock to the visitor's IANA timezone (DST-aware) or selected city.",
            "External weather (when enabled and reachable) comes from Open-Meteo (CC BY 4.0) using ~11 km rounded coordinates; precise coordinates are never stored or logged.",
            "Non-coincident rated peak across 8 buildings (4,350.0 kW), 2 EV hubs / 26 ports (570.0 kW: 16 at 350 kW, 10 at 220 kW), and 4 outdoor zones (55.44 kW) is 4,975.44 kW <= 5,000.00 kW utility limit (0.0 kW double-counting).",
            "Campus EV demand equals the exact sum of active CHARGING vehicles (legacy synthetic EV load removed). Stationary battery bess-central-01 remains at seeded 50% SoC (0.0 kW dispatch)."
    );

    private static final class ZoneOverride {
        EffectiveMode mode = EffectiveMode.AUTO;
        BigDecimal dimPct = null;

        ZoneOverride(EffectiveMode mode, BigDecimal dimPct) {
            this.mode = mode;
            this.dimPct = dimPct;
        }
    }

    private static final class SessionState {
        final String sessionId;
        String timezone = "America/New_York";
        double latitudeDeg = SolarGeometryCalculator.SYNTHETIC_LATITUDE_DEG;
        double longitudeDeg = -74.0;
        String locationLabel = "New York, USA";
        String simulationMode = "LIVE";
        Season season = DEFAULT_SEASON;
        int dayOfYear = DEFAULT_SEASON.representativeDayOfYear;
        LocalDate localDate = LocalDate.now(ZoneId.of("America/New_York"));
        WeatherCondition weather = DEFAULT_WEATHER;
        int timeOfDayMinutes = DEFAULT_TIME_MINUTES;
        EffectiveMode campusLightingMode = EffectiveMode.AUTO;
        BigDecimal campusLightingDimPct = BigDecimal.valueOf(100).setScale(2, RoundingMode.HALF_UP);
        Double observedTempC = null;
        Double observedCloudCoverPct = null;
        Double observedPrecipitationMm = null;
        Integer observedWmoCode = null;
        boolean weatherStale = false;
        boolean externalObservedWeather = false;
        String weatherSource = WeatherProxyService.SOURCE_FALLBACK;
        Instant weatherObservedAt = null;
        String weatherMessage = "Using deterministic seasonal simulation.";
        Instant referenceInstant = Instant.now();
        long sequence = 0L;
        long controlRevision = 0L;
        Instant lastTouched = Instant.now();
        final Map<String, ZoneOverride> overrides = new HashMap<>();
        final Deque<DemandHistorySample> demandHistory = new ArrayDeque<>();
        int lastRecordedHourBucket = -1;
        LocalDate lastRecordedLocalDate = null;
        String historyInvalidatedReason = "INSUFFICIENT_CAUSAL_HISTORY";
        EvSimulationEngine evEngine;
        Instant evSimTime = Instant.now();
        volatile EvSimulationSnapshot lastEvSnapshot;
        volatile double lastDemandKw = 0.0;
        volatile double lastSolarKw = 0.0;
        volatile double lastGridImportKw = 0.0;
        volatile double lastReconciliationErrKw = 0.0;

        SessionState(String sessionId) {
            this.sessionId = sessionId;
        }
    }

    public record DemandHistorySample(String timestampIso, double demandKw) {}

    public record AdvisorForecastContext(
            String simulatedLocalDate,
            String timezone,
            int timeOfDayMinutes,
            List<Double> recentDemandKw,
            List<String> recentDemandTimestamps,
            int historyTimestepMinutes,
            String historyInvalidatedReason
    ) {}

    public record PersistedControlCommit(
            VisitorSimulationControlEntity entity,
            boolean scenarioChanged,
            boolean envChanged
    ) {}

    private static final int MAX_CAUSAL_HISTORY_HOURS = 168;
    private static final TypeReference<Map<String, ZoneOverridePatch>> OVERRIDE_MAP_TYPE = new TypeReference<>() {};

    private final SimulationRunRepository runRepository;
    private final LightingZoneRepository zoneRepository;
    private final LightingZoneStateRepository stateRepository;
    private final EnergyAssetRepository assetRepository;
    private final DistributionLinkRepository linkRepository;
    private final WeatherProxyService weatherProxyService;
    private final EvTelemetryMetrics evMetrics;
    private final VisitorSimulationControlRepository controlRepository;
    private final VisitorSessionAuthService sessionAuthService;
    private final ObjectMapper objectMapper;
    private final CampusRoadGraph roadGraph = CampusRoadGraph.loadDefault();
    private final ConcurrentHashMap<String, SessionState> sessions = new ConcurrentHashMap<>();

    public CampusSimulationService(
            SimulationRunRepository runRepository,
            LightingZoneRepository zoneRepository,
            LightingZoneStateRepository stateRepository,
            EnergyAssetRepository assetRepository,
            DistributionLinkRepository linkRepository,
            WeatherProxyService weatherProxyService,
            EvTelemetryMetrics evMetrics,
            VisitorSimulationControlRepository controlRepository,
            VisitorSessionAuthService sessionAuthService,
            ObjectMapper objectMapper
    ) {
        this.runRepository = runRepository;
        this.zoneRepository = zoneRepository;
        this.stateRepository = stateRepository;
        this.assetRepository = assetRepository;
        this.linkRepository = linkRepository;
        this.weatherProxyService = weatherProxyService;
        this.evMetrics = evMetrics;
        this.controlRepository = controlRepository;
        this.sessionAuthService = sessionAuthService;
        this.objectMapper = objectMapper;
    }

    public static String normalizeSessionId(String rawSessionId) {
        if (rawSessionId == null || rawSessionId.isBlank()) {
            return null;
        }
        String trimmed = rawSessionId.trim();
        if (!SESSION_ID_PATTERN.matcher(trimmed).matches()) {
            throw new IllegalArgumentException("Invalid X-Session-Id header format.");
        }
        return trimmed;
    }

    // --- Legacy DB-backed singleton API (preserves V1-V4 PG IT & acceptance scripts 100%) ---

    @Transactional
    public CampusSimulationResponse getCurrentState() {
        return getCurrentState(null);
    }

    @Transactional
    public CampusSimulationResponse getCurrentState(String rawSessionId) {
        String sessionId = normalizeSessionId(rawSessionId);
        if (sessionId == null) {
            SimulationRunEntity run = getOrCreateRun();
            return evaluateAndPersistDbSingleton(run, null, false, false, false);
        }
        SessionState state = getOrCreateSession(sessionId);
        synchronized (state) {
            hydrateFromAuthoritativeDbIfNeeded(state);
            state.lastTouched = Instant.now();
            return evaluateSession(state);
        }
    }

    @Transactional(readOnly = true)
    public long getControlRevision(String rawSessionId) {
        String sessionId = normalizeSessionId(rawSessionId);
        if (sessionId == null) {
            return getOrCreateRun().getSequence();
        }
        return controlRepository.findById(sessionId)
                .filter(e -> e.getExpiresAt().isAfter(Instant.now()))
                .map(VisitorSimulationControlEntity::getControlRevision)
                .orElse(0L);
    }

    /**
     * Authoritative SYS-03 Option A DB persistence executed inside the caller's PostgreSQL transaction
     * (e.g., atomically with AdvisorProposalService's PENDING -> APPLIED transition).
     */
    @Transactional
    public PersistedControlCommit persistControlsInTransaction(
            String rawSessionId,
            UpdateCampusSimulationRequest request
    ) {
        String sessionId = normalizeSessionId(rawSessionId);
        if (sessionId == null) {
            throw new IllegalArgumentException("X-Session-Id is required for persisted visitor controls.");
        }
        SessionState mem = getOrCreateSession(sessionId);
        synchronized (mem) {
            hydrateFromAuthoritativeDbIfNeeded(mem);
        }
        VisitorSimulationControlEntity current = controlRepository.findById(sessionId)
                .filter(e -> e.getExpiresAt().isAfter(Instant.now()))
                .orElseGet(() -> buildEntityFromMemory(mem));

        Season curSeason = Season.valueOf(current.getSeason());
        WeatherCondition curWeather = WeatherCondition.valueOf(current.getWeatherCondition());
        int curDay = current.getDayOfYear();
        int curMinutes = current.getTimeOfDayMinutes();
        EffectiveMode curLighting = EffectiveMode.valueOf(current.getCampusLightingMode());
        BigDecimal curDim = current.getCampusLightingDimPct();
        Map<String, ZoneOverridePatch> overrides = parseOverridesJson(current.getZoneOverridesJson());

        Season nextSeason = request.season() != null ? request.season() : curSeason;
        int nextDay = request.dayOfYear() != null
                ? request.dayOfYear()
                : (request.season() != null ? nextSeason.representativeDayOfYear : curDay);
        WeatherCondition nextWeather = request.weatherCondition() != null ? request.weatherCondition() : curWeather;
        if (nextWeather == WeatherCondition.SNOW && nextSeason != Season.WINTER) {
            if (request.weatherCondition() == WeatherCondition.SNOW) {
                throw new IllegalArgumentException("Weather condition SNOW is restricted to WINTER.");
            }
            nextWeather = WeatherCondition.OVERCAST;
        }
        SeasonalProfileCalculator.validateSeasonWeather(nextSeason, nextWeather);

        List<LightingZoneEntity> allZones = zoneRepository.findAllByOrderByIdAsc();
        validateZoneOverrides(allZones, request.zoneOverrides());

        int nextMinutes = request.timeOfDayMinutes() != null ? request.timeOfDayMinutes() : curMinutes;
        EffectiveMode nextLighting = request.campusLightingMode() != null ? request.campusLightingMode() : curLighting;
        BigDecimal nextDim = request.campusLightingDimPct() != null
                ? request.campusLightingDimPct().setScale(2, RoundingMode.HALF_UP)
                : curDim;
        if (Boolean.TRUE.equals(request.clearZoneOverrides())) {
            overrides.clear();
        }
        if (request.zoneOverrides() != null) {
            for (Map.Entry<String, ZoneOverridePatch> e : request.zoneOverrides().entrySet()) {
                EffectiveMode m = e.getValue().mode();
                BigDecimal d = m == EffectiveMode.DIM
                        ? (e.getValue().dimPct() != null ? e.getValue().dimPct() : BigDecimal.valueOf(50))
                        : null;
                overrides.put(e.getKey(), new ZoneOverridePatch(m, d));
            }
        }
        boolean scenarioChanged = nextSeason != curSeason || nextWeather != curWeather || nextMinutes != curMinutes;
        boolean envChanged = request.season() != null || request.weatherCondition() != null
                || request.timeOfDayMinutes() != null || request.dayOfYear() != null;

        Instant now = Instant.now();
        long nextRevision = current.getControlRevision() + 1L;
        String tokenHash = sessionAuthService.getRegisteredTokenHash(sessionId);
        Instant expiresAt = sessionAuthService.getSessionExpiresAtOrDefault(sessionId);
        current.applySnapshot(
                tokenHash != null ? tokenHash : current.getSessionTokenHash(),
                nextRevision,
                current.getTimezone(),
                current.getLatitudeDeg(),
                current.getLongitudeDeg(),
                current.getLocationLabel(),
                "EXPLORE",
                nextSeason.name(),
                nextDay,
                current.getLocalDate(),
                nextWeather.name(),
                nextMinutes,
                nextLighting.name(),
                nextDim,
                serializeOverridesJson(overrides),
                expiresAt,
                now
        );
        VisitorSimulationControlEntity saved = controlRepository.saveAndFlush(current);
        return new PersistedControlCommit(saved, scenarioChanged, envChanged);
    }

    public void syncMemoryFromCommittedEntity(
            String sessionId,
            VisitorSimulationControlEntity committed,
            boolean scenarioChanged,
            boolean envChanged
    ) {
        SessionState state = getOrCreateSession(sessionId);
        synchronized (state) {
            boolean clearsWeather = envChanged || scenarioChanged;
            applyEntityToMemory(state, committed, clearsWeather);
            if (envChanged) {
                reinitSessionEvFleet(state);
            }
            if (scenarioChanged) {
                invalidateDemandHistory(state, "SCENARIO_CHANGED");
            }
            state.sequence += 1L;
            state.lastTouched = Instant.now();
            CampusSimulationResponse evaluated = evaluateSession(state);
            if (scenarioChanged) {
                evMetrics.recordScenarioTransition(
                        state.simulationMode,
                        state.season.name(),
                        state.weather.name(),
                        state.timeOfDayMinutes,
                        evaluated.campusTotalDemandKw().doubleValue(),
                        evaluated.solarGenerationKw().doubleValue(),
                        evaluated.netGridImportKw().doubleValue()
                );
            }
        }
    }

    public CampusSimulationResponse evaluateCommittedEntity(String sessionId, VisitorSimulationControlEntity committed) {
        SessionState state = getOrCreateSession(sessionId);
        synchronized (state) {
            if (state.controlRevision < committed.getControlRevision()) {
                applyEntityToMemory(state, committed, true);
            }
            return evaluateSession(state);
        }
    }

    public AdvisorForecastContext getAdvisorForecastContext(String rawSessionId) {
        String sessionId = normalizeSessionId(rawSessionId);
        if (sessionId == null) {
            return new AdvisorForecastContext(
                    LocalDate.now(ZoneId.of("America/New_York")).toString(),
                    "America/New_York",
                    DEFAULT_TIME_MINUTES,
                    List.of(),
                    List.of(),
                    60,
                    "INSUFFICIENT_CAUSAL_HISTORY"
            );
        }
        SessionState state = getOrCreateSession(sessionId);
        synchronized (state) {
            hydrateFromAuthoritativeDbIfNeeded(state);
            List<Double> values = new ArrayList<>(state.demandHistory.size());
            List<String> timestamps = new ArrayList<>(state.demandHistory.size());
            for (DemandHistorySample sample : state.demandHistory) {
                values.add(sample.demandKw());
                timestamps.add(sample.timestampIso());
            }
            return new AdvisorForecastContext(
                    state.localDate.toString(),
                    state.timezone,
                    state.timeOfDayMinutes,
                    values,
                    timestamps,
                    60,
                    values.size() < 24 ? state.historyInvalidatedReason : null
            );
        }
    }

    @Transactional
    public int cleanupExpiredPersistedControls() {
        return controlRepository.deleteExpired(Instant.now());
    }

    /** Test helper simulating a core-api process restart by clearing only transient in-memory state. */
    public void evictSessionFromMemoryForTest(String sessionId) {
        sessions.remove(sessionId);
    }

    @Transactional
    public CampusSimulationResponse updateControls(UpdateCampusSimulationRequest request) {
        return updateControls(null, request);
    }

    @Transactional
    public CampusSimulationResponse updateControls(String rawSessionId, UpdateCampusSimulationRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Request body is required.");
        }
        String sessionId = normalizeSessionId(rawSessionId);
        if (sessionId == null) {
            return updateDbSingleton(request);
        }
        SessionState state = getOrCreateSession(sessionId);
        synchronized (state) {
            hydrateFromAuthoritativeDbIfNeeded(state);
            Season nextSeason = request.season() != null ? request.season() : state.season;
            int nextDay = request.dayOfYear() != null
                    ? request.dayOfYear()
                    : (request.season() != null ? nextSeason.representativeDayOfYear : state.dayOfYear);
            WeatherCondition nextWeather = request.weatherCondition() != null
                    ? request.weatherCondition()
                    : state.weather;

            if (nextWeather == WeatherCondition.SNOW && nextSeason != Season.WINTER) {
                if (request.weatherCondition() == WeatherCondition.SNOW) {
                    throw new IllegalArgumentException("Weather condition SNOW is restricted to WINTER.");
                }
                nextWeather = WeatherCondition.OVERCAST;
            }
            SeasonalProfileCalculator.validateSeasonWeather(nextSeason, nextWeather);

            List<LightingZoneEntity> allZones = zoneRepository.findAllByOrderByIdAsc();
            validateZoneOverrides(allZones, request.zoneOverrides());

            if (request.weatherCondition() != null || request.season() != null) {
                // Manual season/weather selection exits external observation into deterministic Explore mode
                state.observedTempC = null;
                state.observedCloudCoverPct = null;
                state.observedPrecipitationMm = null;
                state.observedWmoCode = null;
                state.weatherStale = false;
                state.externalObservedWeather = false;
                state.weatherSource = WeatherProxyService.SOURCE_MANUAL;
                state.weatherMessage = "Manual explore scenario active (deterministic simulated weather).";
            }
            boolean timeJump = request.timeOfDayMinutes() != null
                    && Math.abs(request.timeOfDayMinutes() - state.timeOfDayMinutes) > 60;
            boolean scenarioChanged = nextSeason != state.season
                    || nextWeather != state.weather
                    || (request.timeOfDayMinutes() != null && !request.timeOfDayMinutes().equals(state.timeOfDayMinutes));
            boolean envChanged = request.season() != null || request.weatherCondition() != null
                    || request.timeOfDayMinutes() != null || request.dayOfYear() != null;
            boolean invalidateHistory = nextSeason != state.season || nextWeather != state.weather || timeJump;
            state.season = nextSeason;
            state.dayOfYear = nextDay;
            state.weather = nextWeather;
            if (request.timeOfDayMinutes() != null) {
                state.timeOfDayMinutes = request.timeOfDayMinutes();
            }
            if (request.campusLightingMode() != null) {
                state.campusLightingMode = request.campusLightingMode();
            }
            if (request.campusLightingDimPct() != null) {
                state.campusLightingDimPct = request.campusLightingDimPct().setScale(2, RoundingMode.HALF_UP);
            }
            if (Boolean.TRUE.equals(request.clearZoneOverrides())) {
                state.overrides.clear();
            }
            if (request.zoneOverrides() != null) {
                for (Map.Entry<String, ZoneOverridePatch> e : request.zoneOverrides().entrySet()) {
                    EffectiveMode m = e.getValue().mode();
                    BigDecimal d = m == EffectiveMode.DIM
                            ? (e.getValue().dimPct() != null ? e.getValue().dimPct() : BigDecimal.valueOf(50))
                            : null;
                    state.overrides.put(e.getKey(), new ZoneOverride(m, d));
                }
            }
            if (envChanged) {
                // Reproducibly re-initialize fleet for the new scenario hour/season/weather
                reinitSessionEvFleet(state);
            }
            if (invalidateHistory) {
                invalidateDemandHistory(state, "SCENARIO_CHANGED");
            }
            state.simulationMode = "EXPLORE";
            state.controlRevision += 1L;
            state.sequence += 1L;
            state.lastTouched = Instant.now();
            persistAuthoritativeControls(state);
            CampusSimulationResponse evaluated = evaluateSession(state);
            if (scenarioChanged) {
                evMetrics.recordScenarioTransition(
                        state.simulationMode,
                        state.season.name(),
                        state.weather.name(),
                        state.timeOfDayMinutes,
                        evaluated.campusTotalDemandKw().doubleValue(),
                        evaluated.solarGenerationKw().doubleValue(),
                        evaluated.netGridImportKw().doubleValue()
                );
            }
            return evaluated;
        }
    }

    @Transactional
    public CampusSimulationResponse resetState() {
        return resetState(null, null);
    }

    @Transactional
    public CampusSimulationResponse resetState(String rawSessionId, SyncEnvironmentRequest syncRequest) {
        String sessionId = normalizeSessionId(rawSessionId);
        if (sessionId == null) {
            SimulationRunEntity run = getOrCreateRun();
            run.updateCampusState(
                    DEFAULT_SEASON.name(),
                    DEFAULT_SEASON.representativeDayOfYear,
                    DEFAULT_WEATHER.name(),
                    DEFAULT_TIME_MINUTES,
                    EffectiveMode.AUTO.name(),
                    BigDecimal.valueOf(100).setScale(2, RoundingMode.HALF_UP),
                    run.getSequence() + 1L,
                    "RESET",
                    Instant.now()
            );
            runRepository.save(run);
            return evaluateAndPersistDbSingleton(run, null, true, true, true);
        }
        return syncEnvironment(sessionId, syncRequest != null ? syncRequest : new SyncEnvironmentRequest(null, null, null, null, null, true, null));
    }

    @Transactional
    public CampusSimulationResponse syncEnvironment(String rawSessionId, SyncEnvironmentRequest request) {
        String sessionId = normalizeSessionId(rawSessionId);
        if (sessionId == null) {
            throw new IllegalArgumentException("X-Session-Id header is required for visitor environment sync.");
        }
        SyncEnvironmentRequest req = request != null
                ? request
                : new SyncEnvironmentRequest(null, null, null, null, null, true, null);

        ZoneId zoneId;
        double lat;
        double lon;
        String label;

        if (req.cityId() != null && !req.cityId().isBlank()) {
            CityPreset city = LocationCatalog.findCity(req.cityId())
                    .orElseThrow(() -> new IllegalArgumentException("Unknown city preset: '" + req.cityId() + "'."));
            zoneId = ZoneId.of(city.timezone());
            lat = city.latitudeDeg();
            lon = city.longitudeDeg();
            label = city.label();
        } else if (req.latitudeDeg() != null && req.longitudeDeg() != null) {
            zoneId = LocationCatalog.parseSafeZoneId(req.timezone());
            lat = LocationCatalog.roundApprox(req.latitudeDeg());
            lon = LocationCatalog.roundApprox(req.longitudeDeg());
            label = (req.locationLabel() != null && !req.locationLabel().isBlank())
                    ? req.locationLabel().trim()
                    : String.format(Locale.ROOT, "Approx. %.1f°, %.1f°", lat, lon);
        } else {
            zoneId = LocationCatalog.parseSafeZoneId(req.timezone());
            CityPreset tzFallback = LocationCatalog.fallbackForZone(zoneId);
            lat = tzFallback.latitudeDeg();
            lon = tzFallback.longitudeDeg();
            label = tzFallback.label();
        }

        Instant refInstant;
        if (req.referenceInstantIso() != null && !req.referenceInstantIso().isBlank()) {
            try {
                refInstant = Instant.parse(req.referenceInstantIso().trim());
            } catch (RuntimeException ex) {
                throw new IllegalArgumentException("Invalid referenceInstantIso timestamp.");
            }
        } else {
            refInstant = Instant.now();
        }

        ZonedDateTime localNow = ZonedDateTime.ofInstant(refInstant, zoneId);
        int localMinutes = localNow.getHour() * 60 + localNow.getMinute();
        int dayOfYear = localNow.getDayOfYear();
        Season season = SeasonalProfileCalculator.resolveSeasonForLocation(localNow.toLocalDate(), lat);

        boolean wantWeather = req.useLiveWeather() == null || req.useLiveWeather();
        WeatherObservation obs = wantWeather
                ? weatherProxyService.fetchCurrentWeather(lat, lon)
                : new WeatherObservation(false, false, WeatherProxyService.SOURCE_FALLBACK, null, null, null, null, null, refInstant,
                        "Using deterministic seasonal weather (live weather disabled for request).");

        WeatherCondition nextWeather = obs.available() && obs.condition() != null
                ? obs.condition()
                : DEFAULT_WEATHER;
        // Avoid physically impossible SNOW in warm temperatures if not winter
        if (nextWeather == WeatherCondition.SNOW && season != Season.WINTER
                && (obs.temperatureC() == null || obs.temperatureC() > 2.5)) {
            nextWeather = WeatherCondition.RAIN;
        }

        SessionState state = getOrCreateSession(sessionId);
        synchronized (state) {
            String previousMode = state.simulationMode;
            String oldTz = state.timezone;
            Season oldSeason = state.season;
            int oldMins = state.timeOfDayMinutes;
            state.timezone = zoneId.getId();
            state.latitudeDeg = lat;
            state.longitudeDeg = lon;
            state.locationLabel = label;
            state.localDate = localNow.toLocalDate();
            state.dayOfYear = dayOfYear;
            state.timeOfDayMinutes = localMinutes;
            state.season = season;
            state.weather = nextWeather;
            state.observedTempC = obs.available() ? obs.temperatureC() : null;
            state.observedCloudCoverPct = obs.available() ? obs.cloudCoverPct() : null;
            state.observedPrecipitationMm = obs.available() ? obs.precipitationMm() : null;
            state.observedWmoCode = obs.available() ? obs.wmoCode() : null;
            state.weatherStale = obs.stale();
            state.externalObservedWeather = obs.available();
            state.weatherSource = obs.source();
            state.weatherObservedAt = obs.observedAt();
            state.weatherMessage = obs.message();
            state.referenceInstant = refInstant;
            state.campusLightingMode = EffectiveMode.AUTO;
            state.campusLightingDimPct = BigDecimal.valueOf(100).setScale(2, RoundingMode.HALF_UP);
            state.overrides.clear();
            state.simulationMode = "LIVE";
            // Re-init EV fleet only when first created, returning from fixture/explore, or jumping time/location >2 min
            boolean shouldReinitEv = state.evEngine == null
                    || state.evEngine.fixture().isTestFixture()
                    || !oldTz.equals(state.timezone)
                    || oldSeason != state.season
                    || Math.abs(oldMins - state.timeOfDayMinutes) > 2;
            if (shouldReinitEv) {
                state.evSimTime = refInstant;
                reinitSessionEvFleet(state);
                invalidateDemandHistory(state, "ENVIRONMENT_SYNCED");
            }
            state.controlRevision += 1L;
            state.sequence += 1L;
            state.lastTouched = Instant.now();
            persistAuthoritativeControls(state);
            CampusSimulationResponse evaluated = evaluateSession(state);
            if ("EXPLORE".equals(previousMode)) {
                evMetrics.recordScenarioTransition(
                        state.simulationMode,
                        state.season.name(),
                        state.weather.name(),
                        state.timeOfDayMinutes,
                        evaluated.campusTotalDemandKw().doubleValue(),
                        evaluated.solarGenerationKw().doubleValue(),
                        evaluated.netGridImportKw().doubleValue()
                );
            }
            return evaluated;
        }
    }

    // --- Phase 3A EV snapshot, live tick, and isolated deterministic test fixtures ---

    @Transactional(readOnly = true)
    public EvSimulationSnapshot getEvSimulation(String rawSessionId) {
        return getCurrentState(rawSessionId).evSimulation();
    }

    @Transactional(readOnly = true)
    public CampusSimulationResponse stepSessionLive(String rawSessionId, double dtSeconds) {
        String sessionId = normalizeSessionId(rawSessionId);
        if (sessionId == null) {
            throw new IllegalArgumentException("X-Session-Id is required for live session ticking.");
        }
        long startNanos = System.nanoTime();
        SessionState state = getOrCreateSession(sessionId);
        synchronized (state) {
            if (state.evEngine == null) {
                reinitSessionEvFleet(state);
            }
            if (state.evEngine.fixture().isTestFixture()) {
                // Fixtures advance exclusively via explicit /fixture/step (never mutated by live 1 Hz ticker)
                return evaluateSession(state);
            }
            state.evSimTime = state.evSimTime.plusMillis(Math.round(dtSeconds * 1000.0));
            state.lastTouched = Instant.now();
            state.sequence += 1L;
            CampusSimulationResponse resp = evaluateSessionWithEvStep(state, dtSeconds);
            evMetrics.recordSimulationTickNanos(System.nanoTime() - startNanos);
            evMetrics.incrementArrivals(state.evEngine.lastStepArrivals());
            evMetrics.incrementDepartures(state.evEngine.lastStepDepartures());
            return resp;
        }
    }

    @Transactional(readOnly = true)
    public CampusSimulationResponse initEvFixture(String rawSessionId, EvFixtureRequest request) {
        String sessionId = normalizeSessionId(rawSessionId);
        if (sessionId == null) {
            throw new IllegalArgumentException("X-Session-Id header is required for EV test fixtures.");
        }
        EvFixtureId fixtureId = EvFixtureId.fromWireId(request.fixtureId());
        long fixtureSeed = request.seed() != null ? request.seed() : DEFAULT_SEED;
        SessionState state = getOrCreateSession(sessionId);
        synchronized (state) {
            state.evSimTime = state.referenceInstant;
            state.evEngine = new EvSimulationEngine(roadGraph, fixtureSeed);
            state.evEngine.initFixture(
                    fixtureId,
                    request.timeScale(),
                    state.evSimTime,
                    0.8,
                    45.0,
                    BigDecimal.ZERO,
                    new BigDecimal("5000.000")
            );
            invalidateDemandHistory(state, "FIXTURE_MODE");
            state.sequence += 1L;
            state.lastTouched = Instant.now();
            return evaluateSessionWithEvRefresh(state, true);
        }
    }

    @Transactional(readOnly = true)
    public CampusSimulationResponse stepEvFixture(String rawSessionId, EvFixtureStepRequest request) {
        String sessionId = normalizeSessionId(rawSessionId);
        if (sessionId == null) {
            throw new IllegalArgumentException("X-Session-Id header is required for EV test fixture stepping.");
        }
        SessionState state = getOrCreateSession(sessionId);
        synchronized (state) {
            if (state.evEngine == null || !state.evEngine.fixture().isTestFixture()) {
                throw new IllegalArgumentException("Session is not in deterministic EV test fixture mode.");
            }
            state.evSimTime = state.evSimTime.plusMillis(Math.round(request.dtSeconds() * 1000.0));
            state.sequence += 1L;
            state.lastTouched = Instant.now();
            return evaluateSessionWithEvStep(state, request.dtSeconds());
        }
    }

    private CampusSimulationResponse updateDbSingleton(UpdateCampusSimulationRequest request) {
        SimulationRunEntity run = getOrCreateRun();
        Season nextSeason = request.season() != null ? request.season() : Season.valueOf(run.getSeason());
        int nextDay = request.dayOfYear() != null
                ? request.dayOfYear()
                : (request.season() != null ? nextSeason.representativeDayOfYear : run.getDayOfYear());
        WeatherCondition nextWeather = request.weatherCondition() != null
                ? request.weatherCondition()
                : WeatherCondition.valueOf(run.getWeatherCondition());

        if (nextWeather == WeatherCondition.SNOW && nextSeason != Season.WINTER) {
            if (request.weatherCondition() == WeatherCondition.SNOW) {
                throw new IllegalArgumentException("Weather condition SNOW is restricted to WINTER.");
            }
            nextWeather = WeatherCondition.OVERCAST;
        }
        SeasonalProfileCalculator.validateSeasonWeather(nextSeason, nextWeather);

        int nextMinutes = request.timeOfDayMinutes() != null ? request.timeOfDayMinutes() : run.getTimeOfDayMinutes();
        EffectiveMode nextCampusMode = request.campusLightingMode() != null
                ? request.campusLightingMode()
                : EffectiveMode.valueOf(run.getCampusLightingMode());
        BigDecimal nextCampusDim = request.campusLightingDimPct() != null
                ? request.campusLightingDimPct().setScale(2, RoundingMode.HALF_UP)
                : run.getCampusLightingDimPct();

        List<LightingZoneEntity> allZones = zoneRepository.findAllByOrderByIdAsc();
        validateZoneOverrides(allZones, request.zoneOverrides());

        boolean clearOverrides = Boolean.TRUE.equals(request.clearZoneOverrides());
        run.updateCampusState(
                nextSeason.name(),
                nextDay,
                nextWeather.name(),
                nextMinutes,
                nextCampusMode.name(),
                nextCampusDim,
                run.getSequence() + 1L,
                "PAUSED",
                Instant.now()
        );
        runRepository.save(run);
        return evaluateAndPersistDbSingleton(run, request.zoneOverrides(), clearOverrides, true, true);
    }

    private void validateZoneOverrides(List<LightingZoneEntity> allZones, Map<String, ZoneOverridePatch> overrides) {
        if (overrides == null) return;
        Set<String> validIds = allZones.stream().map(LightingZoneEntity::getId).collect(Collectors.toSet());
        for (Map.Entry<String, ZoneOverridePatch> entry : overrides.entrySet()) {
            if (!validIds.contains(entry.getKey())) {
                throw new IllegalArgumentException("Unknown lighting zone id: '" + entry.getKey() + "'.");
            }
            if (entry.getValue() == null || entry.getValue().mode() == null) {
                throw new IllegalArgumentException("Override mode must not be null for zone '" + entry.getKey() + "'.");
            }
        }
    }

    private SessionState getOrCreateSession(String sessionId) {
        evictExpiredSessions();
        return sessions.computeIfAbsent(sessionId, id -> {
            SessionState fresh = new SessionState(id);
            ZoneId defaultZone = ZoneId.of("America/New_York");
            ZonedDateTime now = ZonedDateTime.now(defaultZone);
            fresh.timezone = defaultZone.getId();
            fresh.localDate = now.toLocalDate();
            fresh.dayOfYear = now.getDayOfYear();
            fresh.timeOfDayMinutes = now.getHour() * 60 + now.getMinute();
            fresh.season = SeasonalProfileCalculator.resolveSeasonForLocation(now.toLocalDate(), fresh.latitudeDeg);
            fresh.referenceInstant = now.toInstant();
            fresh.evSimTime = now.toInstant();
            reinitSessionEvFleet(fresh);
            hydrateFromAuthoritativeDbIfNeeded(fresh);
            evMetrics.setActiveSessions(sessions.size());
            return fresh;
        });
    }

    private void hydrateFromAuthoritativeDbIfNeeded(SessionState state) {
        var opt = controlRepository.findById(state.sessionId);
        if (opt.isEmpty()) {
            return;
        }
        VisitorSimulationControlEntity db = opt.get();
        Instant now = Instant.now();
        if (!db.getExpiresAt().isAfter(now)) {
            // Never allow expired persisted controls to re-enter active memory
            controlRepository.deleteById(state.sessionId);
            return;
        }
        String currentTokenHash = sessionAuthService.getRegisteredTokenHash(state.sessionId);
        if (db.getSessionTokenHash() != null
                && (currentTokenHash == null
                        || !VisitorSessionAuthService.constantTimeEquals(db.getSessionTokenHash(), currentTokenHash))) {
            // Unauthorized or rotated session must not inherit previously persisted controls
            return;
        }
        if (db.getControlRevision() > state.controlRevision) {
            applyEntityToMemory(state, db, false);
            reinitSessionEvFleet(state);
        }
    }

    private void persistAuthoritativeControls(SessionState state) {
        VisitorSimulationControlEntity entity = controlRepository.findById(state.sessionId)
                .orElseGet(() -> buildEntityFromMemory(state));
        String tokenHash = sessionAuthService.getRegisteredTokenHash(state.sessionId);
        Instant expiresAt = sessionAuthService.getSessionExpiresAtOrDefault(state.sessionId);
        entity.applySnapshot(
                tokenHash != null ? tokenHash : entity.getSessionTokenHash(),
                state.controlRevision,
                state.timezone,
                state.latitudeDeg,
                state.longitudeDeg,
                state.locationLabel,
                state.simulationMode,
                state.season.name(),
                state.dayOfYear,
                state.localDate,
                state.weather.name(),
                state.timeOfDayMinutes,
                state.campusLightingMode.name(),
                state.campusLightingDimPct,
                serializeOverridesJson(toOverridePatchMap(state.overrides)),
                expiresAt,
                Instant.now()
        );
        controlRepository.save(entity);
    }

    private VisitorSimulationControlEntity buildEntityFromMemory(SessionState state) {
        String tokenHash = sessionAuthService.getRegisteredTokenHash(state.sessionId);
        Instant expiresAt = sessionAuthService.getSessionExpiresAtOrDefault(state.sessionId);
        return new VisitorSimulationControlEntity(
                state.sessionId,
                tokenHash,
                state.controlRevision,
                state.timezone,
                state.latitudeDeg,
                state.longitudeDeg,
                state.locationLabel,
                state.simulationMode,
                state.season.name(),
                state.dayOfYear,
                state.localDate,
                state.weather.name(),
                state.timeOfDayMinutes,
                state.campusLightingMode.name(),
                state.campusLightingDimPct,
                serializeOverridesJson(toOverridePatchMap(state.overrides)),
                expiresAt,
                Instant.now()
        );
    }

    private void applyEntityToMemory(
            SessionState state,
            VisitorSimulationControlEntity db,
            boolean clearExternalWeather
    ) {
        state.controlRevision = db.getControlRevision();
        state.timezone = db.getTimezone();
        state.latitudeDeg = db.getLatitudeDeg();
        state.longitudeDeg = db.getLongitudeDeg();
        state.locationLabel = db.getLocationLabel();
        state.simulationMode = db.getSimulationMode();
        state.season = Season.valueOf(db.getSeason());
        state.dayOfYear = db.getDayOfYear();
        state.localDate = db.getLocalDate();
        state.weather = WeatherCondition.valueOf(db.getWeatherCondition());
        state.timeOfDayMinutes = db.getTimeOfDayMinutes();
        state.campusLightingMode = EffectiveMode.valueOf(db.getCampusLightingMode());
        state.campusLightingDimPct = db.getCampusLightingDimPct().setScale(2, RoundingMode.HALF_UP);
        state.overrides.clear();
        for (Map.Entry<String, ZoneOverridePatch> e : parseOverridesJson(db.getZoneOverridesJson()).entrySet()) {
            state.overrides.put(e.getKey(), new ZoneOverride(e.getValue().mode(), e.getValue().dimPct()));
        }
        if (clearExternalWeather) {
            state.observedTempC = null;
            state.observedCloudCoverPct = null;
            state.observedPrecipitationMm = null;
            state.observedWmoCode = null;
            state.weatherStale = false;
            state.externalObservedWeather = false;
            state.weatherSource = WeatherProxyService.SOURCE_MANUAL;
            state.weatherMessage = "Manual explore scenario active (deterministic simulated weather).";
        }
    }

    private void invalidateDemandHistory(SessionState state, String reason) {
        state.demandHistory.clear();
        state.lastRecordedHourBucket = -1;
        state.lastRecordedLocalDate = null;
        state.historyInvalidatedReason = reason;
    }

    private void recordCausalDemandSampleIfNewHour(SessionState state, double demandKw) {
        if (state.evEngine != null && state.evEngine.fixture().isTestFixture()) {
            return;
        }
        int hourBucket = state.timeOfDayMinutes / 60;
        if (state.lastRecordedHourBucket == hourBucket && state.localDate.equals(state.lastRecordedLocalDate)) {
            return;
        }
        ZonedDateTime simZdt = state.localDate
                .atTime(hourBucket, 0)
                .atZone(ZoneId.of(state.timezone));
        state.demandHistory.addLast(new DemandHistorySample(simZdt.toOffsetDateTime().toString(), roundDemand(demandKw)));
        while (state.demandHistory.size() > MAX_CAUSAL_HISTORY_HOURS) {
            state.demandHistory.removeFirst();
        }
        state.lastRecordedHourBucket = hourBucket;
        state.lastRecordedLocalDate = state.localDate;
        if (state.demandHistory.size() >= 24) {
            state.historyInvalidatedReason = null;
        }
    }

    private static double roundDemand(double v) {
        return BigDecimal.valueOf(v).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }

    private Map<String, ZoneOverridePatch> toOverridePatchMap(Map<String, ZoneOverride> overrides) {
        Map<String, ZoneOverridePatch> out = new LinkedHashMap<>();
        overrides.forEach((k, v) -> out.put(k, new ZoneOverridePatch(v.mode, v.dimPct)));
        return out;
    }

    private String serializeOverridesJson(Map<String, ZoneOverridePatch> overrides) {
        try {
            return objectMapper.writeValueAsString(overrides);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Failed to serialize zone overrides", ex);
        }
    }

    private Map<String, ZoneOverridePatch> parseOverridesJson(String json) {
        if (json == null || json.isBlank()) {
            return new LinkedHashMap<>();
        }
        try {
            return new LinkedHashMap<>(objectMapper.readValue(json, OVERRIDE_MAP_TYPE));
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Failed to parse persisted zone overrides", ex);
        }
    }

    private void reinitSessionEvFleet(SessionState state) {
        long derivedSeed = EvSimulationEngine.deriveSeed(
                DEFAULT_SEED, state.dayOfYear, state.timeOfDayMinutes / 15, state.season
        );
        state.evEngine = new EvSimulationEngine(roadGraph, derivedSeed);
        ZoneId zoneId = ZoneId.of(state.timezone);
        SolarPosition solar = SolarGeometryCalculator.computeAtLocation(
                state.dayOfYear, state.timeOfDayMinutes, state.latitudeDeg, state.longitudeDeg, zoneId, state.referenceInstant
        );
        EnvironmentalMetrics env = SeasonalProfileCalculator.computeEnvironmentWithObservations(
                state.season, state.weather, state.timeOfDayMinutes, solar.elevationDeg(),
                state.observedTempC, state.observedCloudCoverPct, state.observedPrecipitationMm, state.externalObservedWeather
        );
        state.evEngine.initLiveFleet(
                state.evSimTime, state.timeOfDayMinutes, state.season,
                env.ambientLuxProxy(), solar.elevationDeg(),
                BigDecimal.ZERO, new BigDecimal("5000.000")
        );
    }

    private void evictExpiredSessions() {
        if (sessions.size() < MAX_SESSIONS / 2) return;
        Instant cutoff = Instant.now().minus(SESSION_TTL);
        Iterator<Map.Entry<String, SessionState>> it = sessions.entrySet().iterator();
        while (it.hasNext()) {
            if (it.next().getValue().lastTouched.isBefore(cutoff)) {
                it.remove();
            }
        }
        if (sessions.size() >= MAX_SESSIONS) {
            sessions.clear();
        }
        evMetrics.setActiveSessions(sessions.size());
        publishGlobalAggregateMetrics();
    }

    private SimulationRunEntity getOrCreateRun() {
        return runRepository.findById(FULL_CAMPUS_RUN_ID).orElseGet(() -> {
            SimulationRunEntity entity = new SimulationRunEntity(
                    FULL_CAMPUS_RUN_ID,
                    "gautam-university",
                    "normal-weekday",
                    1001L,
                    DEFAULT_SEASON.name(),
                    DEFAULT_SEASON.representativeDayOfYear,
                    DEFAULT_WEATHER.name(),
                    DEFAULT_TIME_MINUTES,
                    EffectiveMode.AUTO.name(),
                    0L,
                    "PAUSED",
                    Instant.now(),
                    Provenance.SIMULATED
            );
            return runRepository.save(entity);
        });
    }

    private CampusSimulationResponse evaluateSession(SessionState s) {
        return evaluateSessionInternal(s, null, false);
    }

    private CampusSimulationResponse evaluateSessionWithEvStep(SessionState s, double dtSeconds) {
        return evaluateSessionInternal(s, dtSeconds, false);
    }

    private CampusSimulationResponse evaluateSessionWithEvRefresh(SessionState s, boolean refreshOnly) {
        return evaluateSessionInternal(s, null, refreshOnly);
    }

    private CampusSimulationResponse evaluateSessionInternal(SessionState s, Double stepDtSeconds, boolean forceRefresh) {
        ZoneId zoneId = ZoneId.of(s.timezone);
        ZonedDateTime zdt = ZonedDateTime.ofInstant(s.referenceInstant, zoneId);
        boolean dstActive = zoneId.getRules().isDaylightSavings(s.referenceInstant);
        String tzAbbr = zoneId.getDisplayName(TextStyle.SHORT, Locale.ENGLISH);

        SolarPosition solar = SolarGeometryCalculator.computeAtLocation(
                s.dayOfYear, s.timeOfDayMinutes, s.latitudeDeg, s.longitudeDeg, zoneId, s.referenceInstant
        );
        EnvironmentalMetrics env = SeasonalProfileCalculator.computeEnvironmentWithObservations(
                s.season, s.weather, s.timeOfDayMinutes, solar.elevationDeg(),
                s.observedTempC, s.observedCloudCoverPct, s.observedPrecipitationMm, s.externalObservedWeather
        );
        if (s.evEngine == null) {
            reinitSessionEvFleet(s);
        }

        CampusSimulationResponse response = buildSnapshot(
                "session:" + s.sessionId,
                s.sequence,
                s.latitudeDeg,
                s.longitudeDeg,
                s.timezone,
                tzAbbr,
                DATE_FMT.format(zdt.toLocalDate()),
                dstActive,
                s.latitudeDeg >= 0.0 ? "NORTH" : "SOUTH",
                s.locationLabel,
                s.simulationMode,
                s.weatherSource,
                s.weatherObservedAt != null ? s.weatherObservedAt.toString() : null,
                s.weatherMessage,
                s.externalObservedWeather,
                s.weatherStale,
                s.observedCloudCoverPct,
                s.observedPrecipitationMm,
                s.observedWmoCode,
                s.season,
                s.weather,
                s.dayOfYear,
                s.timeOfDayMinutes,
                s.campusLightingMode,
                s.campusLightingDimPct,
                solar,
                env,
                s.overrides,
                null,
                false,
                false,
                s.evEngine,
                stepDtSeconds,
                forceRefresh,
                s.evSimTime != null ? s.evSimTime : s.referenceInstant
        );
        s.lastEvSnapshot = response.evSimulation();
        s.lastDemandKw = response.campusTotalDemandKw().doubleValue();
        s.lastSolarKw = response.solarGenerationKw().doubleValue();
        s.lastGridImportKw = response.netGridImportKw().doubleValue();
        s.lastReconciliationErrKw = response.campusDoubleCountErrorKw().doubleValue();
        recordCausalDemandSampleIfNewHour(s, s.lastDemandKw);
        publishGlobalAggregateMetrics();
        return response;
    }

    private void publishGlobalAggregateMetrics() {
        Map<EvLifecycleStatus, Integer> statusTotals = new EnumMap<>(EvLifecycleStatus.class);
        Map<String, Integer> queueTotals = new HashMap<>();
        Map<String, Double> powerTotals = new HashMap<>();
        Map<String, Integer> portTotals = new HashMap<>();
        double totalDemand = 0.0;
        double totalSolar = 0.0;
        double totalGrid = 0.0;
        double maxRecon = 0.0;

        for (SessionState session : sessions.values()) {
            totalDemand += session.lastDemandKw;
            totalSolar += session.lastSolarKw;
            totalGrid += session.lastGridImportKw;
            maxRecon = Math.max(maxRecon, session.lastReconciliationErrKw);
            EvSimulationSnapshot snap = session.lastEvSnapshot;
            if (snap == null) {
                continue;
            }
            snap.vehicles().forEach(v -> statusTotals.merge(v.status(), 1, Integer::sum));
            snap.hubs().forEach(hub -> {
                queueTotals.merge(hub.hubId(), hub.waitingCount(), Integer::sum);
                powerTotals.merge(hub.hubId(), hub.livePowerKw().doubleValue(), Double::sum);
                hub.ports().forEach(port -> {
                    String key = hub.hubId() + "|" + port.status().name();
                    portTotals.merge(key, 1, Integer::sum);
                });
            });
        }

        evMetrics.setActiveSessions(sessions.size());
        evMetrics.recordGlobalAggregate(
                statusTotals, queueTotals, powerTotals, portTotals,
                totalDemand, totalSolar, totalGrid, maxRecon
        );
    }

    private CampusSimulationResponse evaluateAndPersistDbSingleton(
            SimulationRunEntity run,
            Map<String, ZoneOverridePatch> patchOverrides,
            boolean clearExistingOverrides,
            boolean forcePersist,
            boolean bumpTimestamp
    ) {
        Season season = Season.valueOf(run.getSeason());
        WeatherCondition weather = WeatherCondition.valueOf(run.getWeatherCondition());
        SolarPosition solar = SolarGeometryCalculator.compute(run.getDayOfYear(), run.getTimeOfDayMinutes());
        EnvironmentalMetrics env = SeasonalProfileCalculator.computeEnvironment(
                season, weather, run.getTimeOfDayMinutes(), solar.elevationDeg()
        );
        Instant now = bumpTimestamp ? Instant.now() : run.getUpdatedAt();

        Map<String, LightingZoneStateEntity> existingByZone = new HashMap<>();
        for (LightingZoneStateEntity st : stateRepository.findByRunIdOrderByZoneIdAsc(run.getId())) {
            existingByZone.put(st.getZoneId(), st);
        }
        Map<String, ZoneOverride> effectiveOverrides = new HashMap<>();
        List<LightingZoneEntity> allZones = zoneRepository.findAllByOrderByIdAsc();
        for (LightingZoneEntity z : allZones) {
            LightingZoneStateEntity existing = existingByZone.get(z.getId());
            EffectiveMode ovMode = clearExistingOverrides
                    ? EffectiveMode.AUTO
                    : (existing != null ? EffectiveMode.valueOf(existing.getOverrideMode()) : EffectiveMode.AUTO);
            BigDecimal ovDim = clearExistingOverrides ? null : (existing != null ? existing.getDimOverridePct() : null);
            if (patchOverrides != null && patchOverrides.containsKey(z.getId())) {
                ZoneOverridePatch patch = patchOverrides.get(z.getId());
                ovMode = patch.mode();
                ovDim = ovMode == EffectiveMode.DIM
                        ? (patch.dimPct() != null ? patch.dimPct() : BigDecimal.valueOf(50))
                        : null;
            }
            effectiveOverrides.put(z.getId(), new ZoneOverride(ovMode, ovDim));
        }

        long derivedSeed = EvSimulationEngine.deriveSeed(
                run.getRandomSeed(), run.getDayOfYear(), run.getTimeOfDayMinutes() / 15, season
        );
        EvSimulationEngine legacyEngine = new EvSimulationEngine(roadGraph, derivedSeed);
        legacyEngine.initLiveFleet(
                now, run.getTimeOfDayMinutes(), season,
                env.ambientLuxProxy(), solar.elevationDeg(),
                BigDecimal.ZERO, new BigDecimal("5000.000")
        );

        return buildSnapshot(
                run.getId(),
                run.getSequence(),
                solar.latitudeDeg(),
                -74.0,
                "America/New_York",
                "EST",
                null,
                false,
                "NORTH",
                "Gautam University (Default)",
                "EXPLORE",
                WeatherProxyService.SOURCE_MANUAL,
                null,
                "Persistent database singleton simulation (legacy V2–V5 compatibility endpoint).",
                false,
                false,
                null,
                null,
                null,
                season,
                weather,
                run.getDayOfYear(),
                run.getTimeOfDayMinutes(),
                EffectiveMode.valueOf(run.getCampusLightingMode()),
                run.getCampusLightingDimPct(),
                solar,
                env,
                effectiveOverrides,
                existingByZone,
                forcePersist,
                true,
                legacyEngine,
                null,
                true,
                now
        );
    }

    @SuppressWarnings("ParameterNumber")
    private CampusSimulationResponse buildSnapshot(
            String runId,
            long sequence,
            double latDeg,
            double lonDeg,
            String timezone,
            String tzAbbr,
            String localDateLabel,
            boolean dstActive,
            String hemisphere,
            String locationLabel,
            String simulationMode,
            String weatherSource,
            String weatherObservedAt,
            String weatherMessage,
            boolean hasExternalWeather,
            boolean weatherStale,
            Double cloudCoverPct,
            Double precipitationMm,
            Integer wmoCode,
            Season season,
            WeatherCondition weather,
            int dayOfYear,
            int timeOfDayMinutes,
            EffectiveMode campusMode,
            BigDecimal campusDim,
            SolarPosition solar,
            EnvironmentalMetrics env,
            Map<String, ZoneOverride> overrides,
            Map<String, LightingZoneStateEntity> dbStatesToPersist,
            boolean forcePersist,
            boolean persistToDb,
            EvSimulationEngine evEngine,
            Double evStepDtSeconds,
            boolean evForceRefresh,
            Instant timestamp
    ) {
        String timeLabel = SolarGeometryCalculator.formatClock(timeOfDayMinutes);
        List<LightingZoneEntity> allZones = zoneRepository.findAllByOrderByIdAsc();
        List<EnergyAssetEntity> allAssets = assetRepository.findByCampusIdOrderByCategoryAscIdAsc("gautam-university");
        List<DistributionLinkEntity> allLinks = linkRepository.findByCampusIdOrderByIdAsc("gautam-university");

        Map<String, List<String>> linksByAsset = new HashMap<>();
        for (DistributionLinkEntity lnk : allLinks) {
            linksByAsset.computeIfAbsent(lnk.getSourceAssetId(), k -> new ArrayList<>()).add(lnk.getId());
            linksByAsset.computeIfAbsent(lnk.getTargetAssetId(), k -> new ArrayList<>()).add(lnk.getId());
        }

        BigDecimal buildingLightingTotal = BigDecimal.ZERO;
        BigDecimal outdoorLightingTotal = BigDecimal.ZERO;
        BigDecimal outdoorRatedTotal = BigDecimal.ZERO;
        Map<String, CampusZoneStateDto> zoneDtoById = new HashMap<>();
        List<CampusZoneStateDto> zoneDtos = new ArrayList<>(allZones.size());

        for (LightingZoneEntity z : allZones) {
            ZoneOverride ov = overrides.get(z.getId());
            EffectiveMode ovMode = ov != null ? ov.mode : EffectiveMode.AUTO;
            BigDecimal ovDim = ov != null ? ov.dimPct : null;

            FullZoneEvaluationResult eval = LightingDemandCalculator.evaluateFullZone(new FullZoneEvaluationInput(
                    z.getId(), z.getZoneType(), z.getScheduleProfile(), z.getRatedPowerKw(), z.getEgressMinPct(),
                    z.getDuskElevationDeg().doubleValue(), z.getWeatherLuxThreshold().doubleValue(),
                    campusMode, campusDim, ovMode, ovDim,
                    timeOfDayMinutes, solar.elevationDeg(), env.ambientLuxProxy()
            ));

            if (persistToDb && dbStatesToPersist != null) {
                LightingZoneStateEntity existing = dbStatesToPersist.get(z.getId());
                if (existing == null) {
                    existing = new LightingZoneStateEntity(
                            runId, z.getId(), eval.overrideMode().name(), eval.isManualOverride(),
                            eval.effectiveMode().name(), eval.activeDimPct(), eval.activePowerKw(),
                            eval.triggerReason().name(), sequence, timeLabel, timestamp, Provenance.SIMULATED
                    );
                    existing.applyFullEvaluation(
                            eval.overrideMode().name(), eval.dimOverridePct(), eval.isManualOverride(),
                            eval.effectiveMode().name(), eval.activeDimPct(), eval.activePowerKw(),
                            eval.triggerReason().name(), sequence, timeLabel, timestamp
                    );
                    stateRepository.save(existing);
                } else if (forcePersist) {
                    existing.applyFullEvaluation(
                            eval.overrideMode().name(), eval.dimOverridePct(), eval.isManualOverride(),
                            eval.effectiveMode().name(), eval.activeDimPct(), eval.activePowerKw(),
                            eval.triggerReason().name(), sequence, timeLabel, timestamp
                    );
                    stateRepository.save(existing);
                }
            }

            if (z.getAssetId() != null) {
                buildingLightingTotal = buildingLightingTotal.add(eval.activePowerKw());
            } else {
                outdoorLightingTotal = outdoorLightingTotal.add(eval.activePowerKw());
                outdoorRatedTotal = outdoorRatedTotal.add(z.getRatedPowerKw());
            }

            CampusZoneStateDto dto = new CampusZoneStateDto(
                    z.getId(), z.getAssetId(), z.getName(), z.getZoneType(), z.getFeederLinkId(),
                    z.getFixtureCount(), z.getFixtureRatedW(), z.getRatedPowerKw(),
                    eval.overrideMode(), eval.dimOverridePct(), eval.isManualOverride(),
                    eval.effectiveMode(), eval.activeDimPct(), eval.activePowerKw(),
                    eval.triggerReason(), Provenance.SIMULATED
            );
            zoneDtos.add(dto);
            zoneDtoById.put(z.getId(), dto);
        }

        Map<String, List<LightingZoneEntity>> zonesByAsset = allZones.stream()
                .filter(z -> z.getAssetId() != null)
                .collect(Collectors.groupingBy(LightingZoneEntity::getAssetId));

        BigDecimal buildingsRatedTotal = BigDecimal.ZERO;
        BigDecimal buildingsNonLightingTotal = BigDecimal.ZERO;
        BigDecimal campusDoubleCountErr = BigDecimal.ZERO;
        BigDecimal evRatedTotal = BigDecimal.ZERO;
        BigDecimal evActiveTotal = BigDecimal.ZERO;
        BigDecimal solarActiveTotal = BigDecimal.ZERO;
        BigDecimal gridImportCap = new BigDecimal("5000.000");

        List<CampusBuildingStateDto> buildingDtos = new ArrayList<>();
        List<CampusEnergyAssetStateDto> energyDtos = new ArrayList<>();

        // First compute building loads, solar PV, and grid limit so EV allocation enforces exact campus headroom
        List<EnergyAssetEntity> evAssets = new ArrayList<>();
        for (EnergyAssetEntity asset : allAssets) {
            List<String> feeders = linksByAsset.getOrDefault(asset.getId(), List.of()).stream().sorted().toList();
            if (BUILDING_CATEGORIES.contains(asset.getCategory())) {
                List<LightingZoneEntity> bZones = zonesByAsset.getOrDefault(asset.getId(), List.of());
                LightingZoneEntity intZone = bZones.stream().filter(z -> "INTERIOR".equals(z.getZoneType())).findFirst().orElse(null);
                LightingZoneEntity extZone = bZones.stream().filter(z -> "EXTERIOR".equals(z.getZoneType())).findFirst().orElse(null);
                BigDecimal intRated = intZone != null ? intZone.getRatedPowerKw() : BigDecimal.ZERO;
                BigDecimal extRated = extZone != null ? extZone.getRatedPowerKw() : BigDecimal.ZERO;
                BigDecimal intActive = intZone != null ? zoneDtoById.get(intZone.getId()).activePowerKw() : BigDecimal.ZERO;
                BigDecimal extActive = extZone != null ? zoneDtoById.get(extZone.getId()).activePowerKw() : BigDecimal.ZERO;

                BigDecimal rated = asset.getRatedLoadKw().setScale(3, RoundingMode.HALF_UP);
                BigDecimal nonLightRated = rated.subtract(intRated).subtract(extRated).setScale(3, RoundingMode.HALF_UP);
                BigDecimal nonLightActive = SeasonalProfileCalculator.computeBuildingNonLightingKw(
                        asset.getId(), nonLightRated, timeOfDayMinutes, env
                );
                BigDecimal bldTotal = nonLightActive.add(intActive).add(extActive).setScale(3, RoundingMode.HALF_UP);
                BigDecimal bldErr = nonLightRated.add(intRated).add(extRated).subtract(rated).abs().setScale(3, RoundingMode.HALF_UP);

                buildingsRatedTotal = buildingsRatedTotal.add(rated);
                buildingsNonLightingTotal = buildingsNonLightingTotal.add(nonLightActive);
                campusDoubleCountErr = campusDoubleCountErr.add(bldErr);

                buildingDtos.add(new CampusBuildingStateDto(
                        asset.getId(), asset.getName(), asset.getCategory(),
                        rated, nonLightRated, nonLightActive,
                        intActive, extActive, bldTotal, bldErr,
                        intZone != null ? intZone.getId() : "",
                        extZone != null ? extZone.getId() : "",
                        feeders, Provenance.SIMULATED
                ));
            } else if (asset.getCategory() == AssetCategory.SOLAR_PV) {
                BigDecimal pvKw = SeasonalProfileCalculator.computeSolarGenerationKw(
                        asset.getRatedGenerationKw(), solar.elevationDeg(), weather, env.outdoorTempC(), env.weatherSolarAttenuation()
                );
                solarActiveTotal = solarActiveTotal.add(pvKw);
                energyDtos.add(new CampusEnergyAssetStateDto(
                        asset.getId(), asset.getName(), asset.getCategory(),
                        asset.getRatedGenerationKw().setScale(0, RoundingMode.HALF_UP) + " kW PV",
                        pvKw,
                        "Attenuation " + Math.round(env.weatherSolarAttenuation() * 100) + "% (" + weather.name() + ")",
                        feeders, Provenance.SIMULATED
                ));
            } else if (asset.getCategory() == AssetCategory.EV_CHARGING) {
                evAssets.add(asset);
            } else if (asset.getCategory() == AssetCategory.BATTERY_STORAGE) {
                energyDtos.add(new CampusEnergyAssetStateDto(
                        asset.getId(), asset.getName(), asset.getCategory(),
                        asset.getEnergyCapacityKwh().setScale(0, RoundingMode.HALF_UP) + " kWh / "
                                + asset.getMaxDischargeKw().setScale(0, RoundingMode.HALF_UP) + " kW",
                        BigDecimal.ZERO.setScale(3, RoundingMode.HALF_UP),
                        "Initial SoC " + asset.getInitialSocPct().setScale(0, RoundingMode.HALF_UP)
                                + "% (stationary in live twin; dispatch modeled in optimizer)",
                        feeders, Provenance.SIMULATED
                ));
            } else if (asset.getCategory() == AssetCategory.UTILITY_GRID) {
                gridImportCap = asset.getMaxImportKw().setScale(3, RoundingMode.HALF_UP);
            }
        }

        // Compute non-EV net grid import so EV power allocation enforces exact <= 5,000 kW grid headroom
        BigDecimal nonEvDemandKw = buildingsNonLightingTotal.add(buildingLightingTotal).add(outdoorLightingTotal);
        BigDecimal nonEvNetImportKw = nonEvDemandKw.subtract(solarActiveTotal).max(BigDecimal.ZERO);

        EvSimulationSnapshot evSnapshot;
        if (evStepDtSeconds != null) {
            evSnapshot = evEngine.step(
                    evStepDtSeconds, timestamp, timeOfDayMinutes, season,
                    env.ambientLuxProxy(), solar.elevationDeg(), nonEvNetImportKw, gridImportCap
            );
        } else if (evForceRefresh || evEngine.snapshot() == null) {
            evSnapshot = evEngine.refreshPowerOnly(
                    timestamp, env.ambientLuxProxy(), solar.elevationDeg(), nonEvNetImportKw, gridImportCap
            );
        } else {
            evSnapshot = evEngine.refreshPowerOnly(
                    timestamp, env.ambientLuxProxy(), solar.elevationDeg(), nonEvNetImportKw, gridImportCap
            );
        }
        if (sessions.isEmpty()) {
            evMetrics.recordSnapshot(evSnapshot);
        }

        Map<String, EvHubState> hubById = evSnapshot.hubs().stream()
                .collect(Collectors.toMap(EvHubState::hubId, h -> h));
        for (EnergyAssetEntity asset : evAssets) {
            List<String> feeders = linksByAsset.getOrDefault(asset.getId(), List.of()).stream().sorted().toList();
            EvHubState hub = hubById.get(asset.getId());
            BigDecimal evKw = hub != null ? hub.livePowerKw() : BigDecimal.ZERO.setScale(3, RoundingMode.HALF_UP);
            evRatedTotal = evRatedTotal.add(asset.getRatedLoadKw());
            evActiveTotal = evActiveTotal.add(evKw);
            String note = hub != null
                    ? hub.occupiedPorts() + "/" + hub.totalPorts() + " occupied, "
                            + hub.chargingPorts() + " charging, " + hub.waitingCount() + " waiting · Flex "
                            + Math.round(asset.getFlexibleLoadRatio().doubleValue() * 100) + "%"
                    : "Flexible share " + Math.round(asset.getFlexibleLoadRatio().doubleValue() * 100) + "%";
            energyDtos.add(new CampusEnergyAssetStateDto(
                    asset.getId(), asset.getName(), asset.getCategory(),
                    asset.getRatedLoadKw().setScale(0, RoundingMode.HALF_UP) + " kW / " + asset.getChargerCount() + " ports",
                    evKw,
                    note,
                    feeders, Provenance.SIMULATED
            ));
        }

        BigDecimal campusNonLightingKw = buildingsNonLightingTotal.add(evActiveTotal).setScale(3, RoundingMode.HALF_UP);
        BigDecimal campusTotalLightingKw = buildingLightingTotal.add(outdoorLightingTotal).setScale(3, RoundingMode.HALF_UP);
        BigDecimal campusTotalDemandKw = campusNonLightingKw.add(campusTotalLightingKw).setScale(3, RoundingMode.HALF_UP);
        BigDecimal solarKw = solarActiveTotal.setScale(3, RoundingMode.HALF_UP);
        BigDecimal netImportKw = campusTotalDemandKw.subtract(solarKw).max(BigDecimal.ZERO).setScale(3, RoundingMode.HALF_UP);
        BigDecimal netExportKw = solarKw.subtract(campusTotalDemandKw).max(BigDecimal.ZERO).setScale(3, RoundingMode.HALF_UP);
        BigDecimal marginKw = gridImportCap.subtract(netImportKw).setScale(3, RoundingMode.HALF_UP);
        BigDecimal hourlyCostUsd = netImportKw
                .multiply(BigDecimal.valueOf(env.activeTariffUsdPerKwh()))
                .setScale(2, RoundingMode.HALF_UP);
        BigDecimal ratedNonCoincidentKw = buildingsRatedTotal
                .add(evRatedTotal)
                .add(outdoorRatedTotal)
                .setScale(3, RoundingMode.HALF_UP);

        energyDtos.add(new CampusEnergyAssetStateDto(
                "grid-main-substation", "Main Utility Substation", AssetCategory.UTILITY_GRID,
                gridImportCap.setScale(0, RoundingMode.HALF_UP) + " kW import limit",
                netImportKw,
                "Headroom " + marginKw.setScale(1, RoundingMode.HALF_UP) + " kW at current load",
                linksByAsset.getOrDefault("grid-main-substation", List.of()).stream().sorted().toList(),
                Provenance.SIMULATED
        ));

        return new CampusSimulationResponse(
                SCHEMA_VERSION,
                runId,
                sequence,
                Provenance.SIMULATED,
                UnitSystem.SI,
                true,
                latDeg,
                lonDeg,
                timezone,
                tzAbbr,
                localDateLabel,
                dstActive,
                hemisphere,
                locationLabel,
                simulationMode,
                weatherSource,
                weatherObservedAt,
                weatherMessage,
                hasExternalWeather,
                weatherStale,
                cloudCoverPct,
                precipitationMm,
                wmoCode,
                season,
                weather,
                dayOfYear,
                timeOfDayMinutes,
                timeLabel,
                solar.sunriseMinutes(),
                solar.sunsetMinutes(),
                BigDecimal.valueOf(solar.daylightDurationHours()).setScale(2, RoundingMode.HALF_UP).doubleValue(),
                solar.elevationDeg(),
                solar.azimuthDeg(),
                env.ambientLuxProxy(),
                solar.isDaylight(),
                solar.daylightBand(),
                env.outdoorTempC(),
                env.occupancyFactor(),
                env.hvacLoadFactor(),
                env.weatherSolarAttenuation(),
                env.activeTariffUsdPerKwh(),
                hourlyCostUsd,
                campusMode,
                campusDim,
                ratedNonCoincidentKw,
                campusNonLightingKw,
                buildingLightingTotal.setScale(3, RoundingMode.HALF_UP),
                outdoorLightingTotal.setScale(3, RoundingMode.HALF_UP),
                campusTotalLightingKw,
                evActiveTotal.setScale(3, RoundingMode.HALF_UP),
                campusTotalDemandKw,
                solarKw,
                netImportKw,
                netExportKw,
                gridImportCap,
                marginKw,
                campusDoubleCountErr.setScale(3, RoundingMode.HALF_UP),
                buildingDtos,
                energyDtos,
                zoneDtos,
                evSnapshot,
                ASSUMPTIONS
        );
    }
}
