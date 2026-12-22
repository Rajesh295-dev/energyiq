package com.energyiq.core.simulation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.energyiq.core.simulation.SolarGeometryCalculator.DaylightBand;
import com.energyiq.core.simulation.SolarGeometryCalculator.SolarPosition;
import org.junit.jupiter.api.Test;

class SolarGeometryCalculatorTest {

    @Test
    void summerHasAtLeastFiveHoursMoreDaylightThanWinter() {
        SolarPosition summer = SolarGeometryCalculator.compute(172, 720);
        SolarPosition winter = SolarGeometryCalculator.compute(355, 720);

        assertThat(summer.daylightDurationHours()).isBetween(14.7, 15.3);
        assertThat(winter.daylightDurationHours()).isBetween(9.0, 9.6);
        assertThat(summer.daylightDurationHours() - winter.daylightDurationHours())
                .isGreaterThanOrEqualTo(5.0);
        assertThat(summer.elevationDeg()).isGreaterThan(winter.elevationDeg());
    }

    @Test
    void springMiddayAndNightProduceDistinctBandsAndDeterministicAngles() {
        SolarPosition day = SolarGeometryCalculator.compute(110, 720);
        SolarPosition dayRepeat = SolarGeometryCalculator.compute(110, 720);
        SolarPosition night = SolarGeometryCalculator.compute(110, 22 * 60);
        SolarPosition dawn = SolarGeometryCalculator.compute(110, 5 * 60 + 25);
        SolarPosition sunset = SolarGeometryCalculator.compute(110, 18 * 60 + 35);

        assertThat(day).isEqualTo(dayRepeat);
        assertThat(day.daylightDurationHours()).isBetween(13.0, 13.5);
        assertThat(day.daylightBand()).isEqualTo(DaylightBand.DAY);
        assertThat(day.isDaylight()).isTrue();
        assertThat(day.azimuthDeg()).isCloseTo(180.0, org.assertj.core.data.Offset.offset(1.0));

        assertThat(night.daylightBand()).isEqualTo(DaylightBand.NIGHT);
        assertThat(night.isDaylight()).isFalse();
        assertThat(night.elevationDeg()).isLessThan(-6.0);

        assertThat(dawn.daylightBand()).isEqualTo(DaylightBand.DAWN);
        assertThat(sunset.daylightBand()).isEqualTo(DaylightBand.SUNSET);
    }

    @Test
    void rejectsOutOfRangeInputs() {
        assertThatThrownBy(() -> SolarGeometryCalculator.compute(0, 600))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> SolarGeometryCalculator.compute(110, 1440))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
