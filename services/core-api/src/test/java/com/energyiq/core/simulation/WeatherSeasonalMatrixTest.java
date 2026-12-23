package com.energyiq.core.simulation;

import static org.assertj.core.api.Assertions.assertThat;

import com.energyiq.core.simulation.CampusSimulationDtos.CampusBuildingStateDto;
import com.energyiq.core.simulation.CampusSimulationDtos.CampusSimulationResponse;
import com.energyiq.core.simulation.CampusSimulationDtos.UpdateCampusSimulationRequest;
import com.energyiq.core.simulation.LightingDemandCalculator.EffectiveMode;
import com.energyiq.core.simulation.SeasonalProfileCalculator.EnvironmentalMetrics;
import com.energyiq.core.simulation.SeasonalProfileCalculator.Season;
import com.energyiq.core.simulation.SeasonalProfileCalculator.WeatherCondition;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest
@ActiveProfiles("test")
class WeatherSeasonalMatrixTest {

    @Autowired CampusSimulationService simulationService;

    @Test
    void printControlledFourSeasonWeatherMatrixWithDeterministicEv() {
        int[] times = {0, 480, 720, 1080};
        String[] labels = {"00:00", "08:00", "12:00", "18:00"};

        System.out.println("SEASON|TIME|WEATHER|TEMP_C|HVAC_FACTOR|BASE_KW|HVAC_DELTA_KW|LIGHT_KW|EV_KW|SOLAR_KW|BESS_KW|TOTAL_DEMAND_KW|GRID_IMPORT_KW");
        for (Season season : Season.values()) {
            for (int ti = 0; ti < times.length; ti++) {
                int mins = times[ti];
                for (WeatherCondition weather : WeatherCondition.values()) {
                    if (weather == WeatherCondition.SNOW && season != Season.WINTER) {
                        continue;
                    }
                    String sid = "matrix-" + season.name() + "-" + mins + "-" + weather.name();
                    CampusSimulationResponse res = simulationService.updateControls(
                            sid,
                            new UpdateCampusSimulationRequest(
                                    season,
                                    weather,
                                    mins,
                                    season.representativeDayOfYear,
                                    EffectiveMode.AUTO,
                                    null,
                                    true,
                                    null
                            )
                    );

                    EnvironmentalMetrics neutralEnv = new EnvironmentalMetrics(
                            19.5, 1.0, res.occupancyFactor(), res.weatherSolarAttenuation(), res.ambientLuxProxy(), res.activeTariffUsdPerKwh()
                    );
                    double baseKw = 0.0;
                    double actualNonLightKw = 0.0;
                    for (CampusBuildingStateDto b : res.buildings()) {
                        baseKw += SeasonalProfileCalculator.computeBuildingNonLightingKw(
                                b.assetId(), b.nonLightingRatedKw(), mins, neutralEnv
                        ).doubleValue();
                        actualNonLightKw += b.nonLightingDemandKw().doubleValue();
                    }
                    double hvacDeltaKw = actualNonLightKw - baseKw;
                    double bessKw = res.energyAssets().stream()
                            .filter(a -> "bess-central-01".equals(a.assetId()))
                            .mapToDouble(a -> a.currentPowerKw().doubleValue())
                            .findFirst()
                            .orElse(0.0);

                    System.out.printf(
                            "%s|%s|%s|%.2f|%.3f|%.1f|%.1f|%.1f|%.1f|%.1f|%.1f|%.1f|%.1f%n",
                            season.name(), labels[ti], weather.name(),
                            res.outdoorTempC(), res.hvacLoadFactor(),
                            baseKw, hvacDeltaKw,
                            res.campusTotalLightingKw().doubleValue(),
                            res.evChargingKw().doubleValue(),
                            res.solarGenerationKw().doubleValue(),
                            bessKw,
                            res.campusTotalDemandKw().doubleValue(),
                            res.netGridImportKw().doubleValue()
                    );
                    assertThat(res.campusDoubleCountErrorKw().compareTo(BigDecimal.ZERO)).isEqualTo(0);
                    assertThat(res.netGridImportKw().doubleValue()).isLessThanOrEqualTo(res.gridImportCapacityKw().doubleValue());
                }
            }
        }

        // Regression check: Winter weather conditions must maintain distinct outdoor temps, HVAC response,
        // non-saturated nighttime/morning demand, and 0.0 kW solar at 00:00 and 18:00.
        for (int mins : new int[]{0, 480, 720, 1080}) {
            CampusSimulationResponse clear = evalIsolated("reg-w-clr-" + mins, Season.WINTER, WeatherCondition.CLEAR, mins);
            CampusSimulationResponse fog = evalIsolated("reg-w-fog-" + mins, Season.WINTER, WeatherCondition.FOG, mins);
            CampusSimulationResponse rain = evalIsolated("reg-w-rain-" + mins, Season.WINTER, WeatherCondition.RAIN, mins);
            CampusSimulationResponse snow = evalIsolated("reg-w-snow-" + mins, Season.WINTER, WeatherCondition.SNOW, mins);

            assertThat(clear.outdoorTempC()).isGreaterThan(fog.outdoorTempC());
            assertThat(fog.outdoorTempC()).isGreaterThan(rain.outdoorTempC());
            assertThat(rain.outdoorTempC()).isGreaterThan(snow.outdoorTempC());

            assertThat(snow.hvacLoadFactor()).isGreaterThan(rain.hvacLoadFactor());
            assertThat(rain.hvacLoadFactor()).isGreaterThan(fog.hvacLoadFactor());
            assertThat(fog.hvacLoadFactor()).isGreaterThan(clear.hvacLoadFactor());

            assertThat(snow.netGridImportKw().doubleValue()).isGreaterThan(rain.netGridImportKw().doubleValue());
            assertThat(rain.netGridImportKw().doubleValue()).isGreaterThan(fog.netGridImportKw().doubleValue());
            assertThat(fog.netGridImportKw().doubleValue()).isGreaterThan(clear.netGridImportKw().doubleValue());

            if (mins == 0 || mins == 1080) {
                assertThat(clear.solarGenerationKw().doubleValue()).isEqualTo(0.0);
                assertThat(snow.solarGenerationKw().doubleValue()).isEqualTo(0.0);
            } else {
                assertThat(clear.solarGenerationKw().doubleValue()).isGreaterThan(snow.solarGenerationKw().doubleValue());
            }
        }
    }

    private CampusSimulationResponse evalIsolated(String sid, Season s, WeatherCondition w, int mins) {
        return simulationService.updateControls(
                sid,
                new UpdateCampusSimulationRequest(s, w, mins, s.representativeDayOfYear, EffectiveMode.AUTO, null, true, null)
        );
    }
}
