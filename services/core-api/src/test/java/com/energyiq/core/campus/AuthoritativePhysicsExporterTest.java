package com.energyiq.core.campus;

import static org.assertj.core.api.Assertions.assertThat;

import com.energyiq.core.lighting.LightingZoneEntity;
import com.energyiq.core.lighting.LightingZoneRepository;
import com.energyiq.core.simulation.LightingDemandCalculator;
import com.energyiq.core.simulation.LightingDemandCalculator.EffectiveMode;
import com.energyiq.core.simulation.LightingDemandCalculator.FullZoneEvaluationInput;
import com.energyiq.core.simulation.SeasonalProfileCalculator;
import com.energyiq.core.simulation.SeasonalProfileCalculator.EnvironmentalMetrics;
import com.energyiq.core.simulation.SeasonalProfileCalculator.Season;
import com.energyiq.core.simulation.SeasonalProfileCalculator.WeatherCondition;
import com.energyiq.core.simulation.SolarGeometryCalculator;
import com.energyiq.core.simulation.SolarGeometryCalculator.SolarPosition;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.BufferedWriter;
import java.io.OutputStreamWriter;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import java.util.stream.Collectors;
import java.util.zip.GZIPOutputStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestExecutionListeners;
import org.springframework.test.context.support.DependencyInjectionTestExecutionListener;

/**
 * Authoritative Java offline dataset & physics parity exporter (SYS-01 Hybrid architecture).
 * Uses ONLY isolated Flyway V1-V7 H2 PG-mode seed data (never Railway production DB).
 * Trigger explicitly with `-Denergyiq.export.v2=true`.
 */
@SpringBootTest
@ActiveProfiles("test")
@TestExecutionListeners(listeners = {DependencyInjectionTestExecutionListener.class})
@EnabledIfSystemProperty(named = "energyiq.export.v2", matches = "true")
class AuthoritativePhysicsExporterTest {
    private static final BigDecimal SOLAR_RATED_KW = new BigDecimal("1200.000");

    @Autowired private EnergyAssetRepository assetRepository;
    @Autowired private LightingZoneRepository zoneRepository;
    @Autowired private ObjectMapper objectMapper;

    private static Season resolveSeasonByDoy(int dayOfYear) {
        LocalDate d = LocalDate.ofYearDay(2026, dayOfYear);
        return SeasonalProfileCalculator.resolveSeasonForLocation(d, SolarGeometryCalculator.SYNTHETIC_LATITUDE_DEG);
    }

    private record StepLoads(
            double nonLightingDemandKw,
            double buildingLightingKw,
            double outdoorLightingKw,
            double evDemandKw,
            double totalDemandKw,
            double solarKw,
            double gridImportKw,
            double gridExportKw,
            double driftKw,
            EnvironmentalMetrics env,
            SolarPosition solar
    ) {}

    private StepLoads computeStep(
            List<EnergyAssetEntity> buildings,
            List<LightingZoneEntity> zones,
            Map<String, BigDecimal> buildingLightingRated,
            int dayOfYear,
            int minutes,
            Season season,
            WeatherCondition weather,
            double tempNoiseC,
            double demandNoiseFrac,
            double evNoiseFrac,
            double solarNoiseFrac
    ) {
        SolarPosition solar = SolarGeometryCalculator.compute(dayOfYear, minutes);
        EnvironmentalMetrics env = SeasonalProfileCalculator.computeEnvironment(
                season, weather, minutes, solar.elevationDeg()
        );
        double noisyTemp = env.outdoorTempC() + tempNoiseC;
        EnvironmentalMetrics noisyEnv = new EnvironmentalMetrics(
                noisyTemp,
                Math.max(0.75, Math.min(1.55, season.baseHvacFactor * (0.84 + Math.abs(noisyTemp - 19.5) * 0.013))),
                env.occupancyFactor(),
                env.weatherSolarAttenuation(),
                env.ambientLuxProxy(),
                env.activeTariffUsdPerKwh()
        );

        BigDecimal bldLighting = BigDecimal.ZERO;
        BigDecimal outdoorLighting = BigDecimal.ZERO;
        for (LightingZoneEntity z : zones) {
            var eval = LightingDemandCalculator.evaluateFullZone(new FullZoneEvaluationInput(
                    z.getId(),
                    z.getZoneType(),
                    z.getScheduleProfile(),
                    z.getRatedPowerKw(),
                    z.getEgressMinPct(),
                    6.0,
                    0.35,
                    EffectiveMode.AUTO,
                    BigDecimal.valueOf(100),
                    EffectiveMode.AUTO,
                    null,
                    minutes,
                    solar.elevationDeg(),
                    noisyEnv.ambientLuxProxy()
            ));
            if (z.getAssetId() != null) {
                bldLighting = bldLighting.add(eval.activePowerKw());
            } else {
                outdoorLighting = outdoorLighting.add(eval.activePowerKw());
            }
        }

        BigDecimal nonLighting = BigDecimal.ZERO;
        for (EnergyAssetEntity b : buildings) {
            BigDecimal ratedNonLight = b.getRatedLoadKw()
                    .subtract(buildingLightingRated.getOrDefault(b.getId(), BigDecimal.ZERO))
                    .max(BigDecimal.ZERO);
            BigDecimal load = SeasonalProfileCalculator.computeBuildingNonLightingKw(
                    b.getId(), ratedNonLight, minutes, noisyEnv
            );
            nonLighting = nonLighting.add(load);
        }

        double nl = Math.max(0.0, nonLighting.doubleValue() * (1.0 + demandNoiseFrac));
        double bl = bldLighting.doubleValue();
        double ol = outdoorLighting.doubleValue();
        double evA = SeasonalProfileCalculator.computeEvDemandKw("ev-west-hub", new BigDecimal("350.000"), minutes, season).doubleValue();
        double evB = SeasonalProfileCalculator.computeEvDemandKw("ev-east-hub", new BigDecimal("220.000"), minutes, season).doubleValue();
        double evTotal = Math.max(0.0, (evA + evB) * (1.0 + evNoiseFrac));
        double totalDemand = nl + bl + ol + evTotal;

        BigDecimal rawSolar = SeasonalProfileCalculator.computeSolarGenerationKw(
                SOLAR_RATED_KW, solar.elevationDeg(), weather, noisyTemp
        );
        double solarKw = solar.elevationDeg() <= 0.0
                ? 0.0
                : Math.max(0.0, Math.min(SOLAR_RATED_KW.doubleValue(), rawSolar.doubleValue() * (1.0 + solarNoiseFrac)));
        double gridImport = Math.max(0.0, totalDemand - solarKw);
        double gridExport = Math.max(0.0, solarKw - totalDemand);
        double drift = (totalDemand - solarKw) - (gridImport - gridExport);

        return new StepLoads(nl, bl, ol, evTotal, totalDemand, solarKw, gridImport, gridExport, drift, noisyEnv, solar);
    }

    @Test
    void exportAuthoritativeParityProfilesAndYearV2Dataset() throws Exception {
        Path repoRoot = Path.of("").toAbsolutePath().resolve("../..").normalize();
        List<EnergyAssetEntity> buildings = assetRepository.findAll().stream()
                .filter(a -> a.getRatedLoadKw() != null && a.getId().startsWith("bld-"))
                .sorted(java.util.Comparator.comparing(EnergyAssetEntity::getId))
                .toList();
        List<LightingZoneEntity> zones = zoneRepository.findAllByOrderByIdAsc();
        Map<String, BigDecimal> bldLightingRated = zones.stream()
                .filter(z -> z.getAssetId() != null)
                .collect(Collectors.groupingBy(
                        LightingZoneEntity::getAssetId,
                        Collectors.reducing(BigDecimal.ZERO, LightingZoneEntity::getRatedPowerKw, BigDecimal::add)
                ));
        assertThat(buildings).hasSize(8);
        assertThat(zones).hasSize(20);

        // 1. Golden cross-service parity fixture
        List<Map<String, Object>> parityCases = new ArrayList<>();
        int[] hours = {0, 6, 8, 12, 14, 18, 22};
        for (Season season : Season.values()) {
            List<WeatherCondition> weathers = season == Season.WINTER
                    ? List.of(WeatherCondition.CLEAR, WeatherCondition.PARTLY_CLOUDY, WeatherCondition.OVERCAST,
                            WeatherCondition.FOG, WeatherCondition.RAIN, WeatherCondition.SNOW)
                    : List.of(WeatherCondition.CLEAR, WeatherCondition.OVERCAST, WeatherCondition.RAIN);
            for (WeatherCondition w : weathers) {
                for (int h : hours) {
                    int mins = h * 60;
                    StepLoads s = computeStep(buildings, zones, bldLightingRated,
                            season.representativeDayOfYear, mins, season, w, 0.0, 0.0, 0.0, 0.0);
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("season", season.name());
                    row.put("weatherCondition", w.name());
                    row.put("dayOfYear", season.representativeDayOfYear);
                    row.put("timeOfDayMinutes", mins);
                    row.put("solarElevationDeg", s.solar().elevationDeg());
                    row.put("solarAzimuthDeg", s.solar().azimuthDeg());
                    row.put("outdoorTempC", round3(s.env().outdoorTempC()));
                    row.put("hvacLoadFactor", round3(s.env().hvacLoadFactor()));
                    row.put("weatherSolarAttenuation", round3(s.env().weatherSolarAttenuation()));
                    row.put("activeTariffUsdPerKwh", round3(s.env().activeTariffUsdPerKwh()));
                    row.put("nonLightingDemandKw", round3(s.nonLightingDemandKw()));
                    row.put("buildingLightingKw", round3(s.buildingLightingKw()));
                    row.put("outdoorLightingKw", round3(s.outdoorLightingKw()));
                    row.put("solarGenerationKw", round3(s.solarKw()));
                    row.put("evDemandKw", round3(s.evDemandKw()));
                    row.put("campusTotalDemandKw", round3(s.totalDemandKw()));
                    row.put("energyBalanceDriftKw", round3(s.driftKw()));
                    parityCases.add(row);
                }
            }
        }
        Map<String, Object> parityDoc = new LinkedHashMap<>();
        parityDoc.put("schemaVersion", "1.0.0");
        parityDoc.put("provenance", "SIMULATED");
        parityDoc.put("generatedBy", "AuthoritativePhysicsExporterTest (Java core-api + Flyway V1-V7)");
        parityDoc.put("tolerances", Map.of(
                "solarElevationDeg", 0.05,
                "solarAzimuthDeg", 0.05,
                "outdoorTempC", 0.02,
                "solarGenerationKw", 0.10,
                "activeTariffUsdPerKwh", 0.001,
                "energyBalanceDriftKw", 0.01
        ));
        parityDoc.put("cases", parityCases);
        objectMapper.writerWithDefaultPrettyPrinter().writeValue(
                repoRoot.resolve("contracts/data/campus-physics-parity-v1.json").toFile(),
                parityDoc
        );

        // 2. Authoritative 96-step (24h x 15m) deterministic profiles for Python online solver (zero duplicated building math!)
        Map<String, Object> profiles = new LinkedHashMap<>();
        for (Season season : Season.values()) {
            for (WeatherCondition w : WeatherCondition.values()) {
                if (w == WeatherCondition.SNOW && season != Season.WINTER) continue;
                List<Double> baseKw = new ArrayList<>(96);
                List<Double> solarKw = new ArrayList<>(96);
                List<Double> tempC = new ArrayList<>(96);
                List<Double> tariffs = new ArrayList<>(96);
                for (int step = 0; step < 96; step++) {
                    int mins = step * 15;
                    StepLoads s = computeStep(buildings, zones, bldLightingRated,
                            season.representativeDayOfYear, mins, season, w, 0.0, 0.0, 0.0, 0.0);
                    // baseDemandKw excludes EV (solver optimizes flexible EV Hub A & B separately!)
                    baseKw.add(round3(s.nonLightingDemandKw() + s.buildingLightingKw() + s.outdoorLightingKw()));
                    solarKw.add(round3(s.solarKw()));
                    tempC.add(round3(s.env().outdoorTempC()));
                    tariffs.add(round3(s.env().activeTariffUsdPerKwh()));
                }
                Map<String, Object> entry = new LinkedHashMap<>();
                entry.put("season", season.name());
                entry.put("weatherCondition", w.name());
                entry.put("dayOfYear", season.representativeDayOfYear);
                entry.put("timestepMinutes", 15);
                entry.put("baseDemandKw", baseKw);
                entry.put("solarKw", solarKw);
                entry.put("outdoorTempC", tempC);
                entry.put("javaTariffUsdPerKwh", tariffs);
                profiles.put(season.name() + "_" + w.name(), entry);
            }
        }
        Map<String, Object> profileDoc = new LinkedHashMap<>();
        profileDoc.put("schemaVersion", "1.0.0");
        profileDoc.put("provenance", "SIMULATED");
        profileDoc.put("generatedBy", "AuthoritativePhysicsExporterTest (Java core-api + Flyway V1-V7)");
        profileDoc.put("description", "Exact 96-step (24h x 15m) non-EV building+lighting base demand and solar PV profiles so ai-engine never duplicates Java building/lighting physics.");
        profileDoc.put("profiles", profiles);
        Path canonicalProfiles = repoRoot.resolve("contracts/data/campus-deterministic-profiles-v1.json");
        Path mirrorProfiles = repoRoot.resolve("services/ai-engine/app/data/campus-deterministic-profiles-v1.json");
        Files.createDirectories(mirrorProfiles.getParent());
        objectMapper.writerWithDefaultPrettyPrinter().writeValue(canonicalProfiles.toFile(), profileDoc);
        Files.copy(canonicalProfiles, mirrorProfiles, java.nio.file.StandardCopyOption.REPLACE_EXISTING);

        // 3. Reproducible 365-day, 15-minute (35,040 rows) authoritative campus dataset (seed=42)
        Path outDir = repoRoot.resolve("services/ai-engine/data/simulated");
        Files.createDirectories(outDir);
        Path csvGz = outDir.resolve("campus_year_v2.csv.gz");
        Random rng = new Random(42L);
        DateTimeFormatter fmt = DateTimeFormatter.ISO_OFFSET_DATE_TIME;
        LocalDateTime start = LocalDateTime.of(2026, 1, 1, 0, 0);
        double maxDrift = 0.0;
        int negSolar = 0;
        int nightSolar = 0;
        int rows = 0;

        WeatherCondition curWeather = WeatherCondition.CLEAR;
        try (BufferedWriter writer = new BufferedWriter(
                new OutputStreamWriter(new GZIPOutputStream(Files.newOutputStream(csvGz)), StandardCharsets.UTF_8))) {
            writer.write("timestamp,day_of_year,minute_of_day,dow,is_weekend,season,weather_condition,"
                    + "solar_elevation_deg,outdoor_temp_c,weather_solar_attenuation,"
                    + "non_lighting_kw,building_lighting_kw,outdoor_lighting_kw,ev_demand_kw,"
                    + "total_demand_kw,solar_kw,grid_import_kw,grid_export_kw,tariff_java_usd_per_kwh,provenance\n");

            for (int day = 0; day < 365; day++) {
                int doy = day + 1;
                Season season = resolveSeasonByDoy(doy);
                // Smooth realistic daily weather transition (Markov-style deterministic draw)
                double roll = rng.nextDouble();
                if (roll < 0.48) {
                    curWeather = WeatherCondition.CLEAR;
                } else if (roll < 0.68) {
                    curWeather = WeatherCondition.PARTLY_CLOUDY;
                } else if (roll < 0.80) {
                    curWeather = WeatherCondition.OVERCAST;
                } else if (roll < 0.86) {
                    curWeather = WeatherCondition.FOG;
                } else if (roll < 0.94 || season != Season.WINTER) {
                    curWeather = WeatherCondition.RAIN;
                } else {
                    curWeather = WeatherCondition.SNOW;
                }
                double dailyTempBias = rng.nextGaussian() * 2.2;
                double dailyDemandBias = rng.nextGaussian() * 0.02;

                for (int step = 0; step < 96; step++) {
                    int mins = step * 15;
                    LocalDateTime ldt = start.plusDays(day).plusMinutes(mins);
                    String ts = ldt.atOffset(ZoneOffset.UTC).format(fmt);
                    int dow = ldt.getDayOfWeek().getValue() - 1; // 0=Mon..6=Sun
                    int isWeekend = dow >= 5 ? 1 : 0;
                    double weekendScale = isWeekend == 1 ? -0.04 : 0.0;

                    double tempNoise = dailyTempBias + rng.nextGaussian() * 0.45;
                    double demandNoise = dailyDemandBias + weekendScale + rng.nextGaussian() * 0.018;
                    double evNoise = rng.nextGaussian() * 0.08;
                    double solarNoise = rng.nextGaussian() * 0.025;

                    StepLoads s = computeStep(
                            buildings, zones, bldLightingRated,
                            doy, mins, season, curWeather,
                            tempNoise, demandNoise, evNoise, solarNoise
                    );
                    maxDrift = Math.max(maxDrift, Math.abs(s.driftKw()));
                    if (s.solarKw() < 0.0) negSolar++;
                    if (s.solar().elevationDeg() <= 0.0 && s.solarKw() > 0.0) nightSolar++;

                    writer.write(String.format(Locale.ROOT,
                            "%s,%d,%d,%d,%d,%s,%s,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,SIMULATED\n",
                            ts, doy, mins, dow, isWeekend, season.name(), curWeather.name(),
                            s.solar().elevationDeg(), s.env().outdoorTempC(), s.env().weatherSolarAttenuation(),
                            s.nonLightingDemandKw(), s.buildingLightingKw(), s.outdoorLightingKw(), s.evDemandKw(),
                            s.totalDemandKw(), s.solarKw(), s.gridImportKw(), s.gridExportKw(),
                            s.env().activeTariffUsdPerKwh()
                    ));
                    rows++;
                }
            }
        }

        byte[] gzBytes = Files.readAllBytes(csvGz);
        String sha256 = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(gzBytes));
        Map<String, Object> manifest = new LinkedHashMap<>();
        manifest.put("datasetVersion", "campus_year_v2");
        manifest.put("provenance", "SIMULATED");
        manifest.put("generatedAt", Instant.now().toString());
        manifest.put("generatedBy", "AuthoritativePhysicsExporterTest (Java core-api + Flyway V1-V7 H2 PG-mode)");
        manifest.put("seed", 42);
        manifest.put("totalRows", rows);
        manifest.put("timestepMinutes", 15);
        manifest.put("buildingCount", buildings.size());
        manifest.put("lightingZoneCount", zones.size());
        manifest.put("nonLightingRatedKwSum", round3(buildings.stream()
                .mapToDouble(b -> b.getRatedLoadKw().subtract(bldLightingRated.getOrDefault(b.getId(), BigDecimal.ZERO)).doubleValue())
                .sum()));
        manifest.put("buildingLightingRatedKwSum", round3(bldLightingRated.values().stream().mapToDouble(BigDecimal::doubleValue).sum()));
        manifest.put("outdoorLightingRatedKwSum", round3(zones.stream().filter(z -> z.getAssetId() == null).mapToDouble(z -> z.getRatedPowerKw().doubleValue()).sum()));
        manifest.put("fileName", csvGz.getFileName().toString());
        manifest.put("fileBytes", gzBytes.length);
        manifest.put("datasetSha256", sha256);
        manifest.put("maxEnergyBalanceDriftKw", round3(maxDrift));
        manifest.put("negativeSolarCount", negSolar);
        manifest.put("nighttimeSolarNonzeroCount", nightSolar);
        manifest.put("tariffProfileId", "tariff-campus-java-v1");
        manifest.put("isVerifiedUtilityTariff", false);
        objectMapper.writerWithDefaultPrettyPrinter().writeValue(
                outDir.resolve("campus_year_v2_manifest.json").toFile(),
                manifest
        );
        assertThat(rows).isEqualTo(35040);
        assertThat(maxDrift).isLessThanOrEqualTo(0.01);
        assertThat(negSolar).isZero();
        assertThat(nightSolar).isZero();
    }

    private static double round3(double v) {
        return BigDecimal.valueOf(v).setScale(3, RoundingMode.HALF_UP).doubleValue();
    }
}
