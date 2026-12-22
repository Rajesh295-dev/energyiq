package com.energyiq.core.simulation;

import static org.assertj.core.api.Assertions.assertThat;

import com.energyiq.core.simulation.LightingDemandCalculator.ControlMode;
import com.energyiq.core.simulation.LightingDemandCalculator.EffectiveMode;
import com.energyiq.core.simulation.LightingDemandCalculator.TriggerReason;
import com.energyiq.core.simulation.LightingDemandCalculator.ZoneEvaluationInput;
import com.energyiq.core.simulation.LightingDemandCalculator.ZoneEvaluationResult;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;

class LightingDemandCalculatorTest {

    @Test
    void engineeringHallZeroDoubleCountingAndNonLightingInvariance() {
        BigDecimal ratedTotal = new BigDecimal("850.000");
        BigDecimal interior = new BigDecimal("136.000");
        BigDecimal exterior = new BigDecimal("17.000");
        BigDecimal nonLightingRated = ratedTotal.subtract(interior).subtract(exterior);
        assertThat(nonLightingRated).isEqualByComparingTo("697.000");

        BigDecimal baseAt22 = LightingDemandCalculator.computeEngineeringNonLightingKw(nonLightingRated, 22 * 60);
        assertThat(baseAt22).isBetween(BigDecimal.ZERO, nonLightingRated);

        ZoneEvaluationResult on = LightingDemandCalculator.evaluateZone(new ZoneEvaluationInput(
                "lzn-eng-interior", "INTERIOR", "ACADEMIC_ENG", interior, new BigDecimal("10.00"),
                6.0, ControlMode.ON, ControlMode.AUTO, 22 * 60, -25.0));
        ZoneEvaluationResult off = LightingDemandCalculator.evaluateZone(new ZoneEvaluationInput(
                "lzn-eng-interior", "INTERIOR", "ACADEMIC_ENG", interior, new BigDecimal("10.00"),
                6.0, ControlMode.OFF, ControlMode.AUTO, 22 * 60, -25.0));

        assertThat(on.activePowerKw()).isEqualByComparingTo("136.000");
        assertThat(off.activePowerKw()).isEqualByComparingTo("0.000");
        assertThat(on.activePowerKw().subtract(off.activePowerKw())).isEqualByComparingTo("136.000");
        assertThat(baseAt22.add(on.activePowerKw()).subtract(baseAt22.add(off.activePowerKw())))
                .isEqualByComparingTo("136.000");
    }

    @Test
    void autoModeHandlesDaylightHarvestingEgressAndDuskThresholds() {
        // Bright daytime occupied interior -> 65% dimmed (88.4 kW)
        ZoneEvaluationResult brightInterior = LightingDemandCalculator.evaluateZone(new ZoneEvaluationInput(
                "lzn-eng-interior", "INTERIOR", "ACADEMIC_ENG", new BigDecimal("136.000"), new BigDecimal("10.00"),
                6.0, ControlMode.AUTO, ControlMode.AUTO, 12 * 60, 58.0));
        assertThat(brightInterior.effectiveMode()).isEqualTo(EffectiveMode.DIM);
        assertThat(brightInterior.activeDimPct()).isEqualByComparingTo("65.00");
        assertThat(brightInterior.activePowerKw()).isEqualByComparingTo("88.400");
        assertThat(brightInterior.triggerReason()).isEqualTo(TriggerReason.OCCUPANCY_DAYLIGHT);

        // Closed night interior -> 10% safety egress floor (13.6 kW)
        ZoneEvaluationResult closedInterior = LightingDemandCalculator.evaluateZone(new ZoneEvaluationInput(
                "lzn-eng-interior", "INTERIOR", "ACADEMIC_ENG", new BigDecimal("136.000"), new BigDecimal("10.00"),
                6.0, ControlMode.AUTO, ControlMode.AUTO, 23 * 60, -30.0));
        assertThat(closedInterior.effectiveMode()).isEqualTo(EffectiveMode.DIM);
        assertThat(closedInterior.activeDimPct()).isEqualByComparingTo("10.00");
        assertThat(closedInterior.activePowerKw()).isEqualByComparingTo("13.600");
        assertThat(closedInterior.triggerReason()).isEqualTo(TriggerReason.OCCUPANCY_EGRESS);

        // Streetlights off in daylight, on at dusk, pathways dimmed overnight after 00:30
        ZoneEvaluationResult streetDay = LightingDemandCalculator.evaluateZone(new ZoneEvaluationInput(
                "lzn-campus-streets", "STREETLIGHT", "DUSK_TO_DAWN", new BigDecimal("24.000"), BigDecimal.ZERO,
                6.0, ControlMode.AUTO, ControlMode.AUTO, 12 * 60, 58.0));
        assertThat(streetDay.effectiveMode()).isEqualTo(EffectiveMode.OFF);
        assertThat(streetDay.activePowerKw()).isEqualByComparingTo("0.000");

        ZoneEvaluationResult pathLate = LightingDemandCalculator.evaluateZone(new ZoneEvaluationInput(
                "lzn-campus-pathways", "PATHWAY", "PATHWAY_DIM", new BigDecimal("9.600"), BigDecimal.ZERO,
                6.0, ControlMode.AUTO, ControlMode.AUTO, 120, -35.0));
        assertThat(pathLate.activeDimPct()).isEqualByComparingTo("65.00");
        assertThat(pathLate.activePowerKw()).isEqualByComparingTo("6.240");
    }

    @Test
    void manualZoneOverridePersistsAcrossSunriseAndOverridesCampusMode() {
        ZoneEvaluationResult forcedOnMidday = LightingDemandCalculator.evaluateZone(new ZoneEvaluationInput(
                "lzn-campus-streets", "STREETLIGHT", "DUSK_TO_DAWN", new BigDecimal("24.000"), BigDecimal.ZERO,
                6.0, ControlMode.AUTO, ControlMode.ON, 12 * 60, 60.0));
        assertThat(forcedOnMidday.isManualOverride()).isTrue();
        assertThat(forcedOnMidday.effectiveMode()).isEqualTo(EffectiveMode.ON);
        assertThat(forcedOnMidday.activePowerKw()).isEqualByComparingTo("24.000");

        ZoneEvaluationResult forcedOffNight = LightingDemandCalculator.evaluateZone(new ZoneEvaluationInput(
                "lzn-eng-exterior", "EXTERIOR", "DUSK_TO_DAWN", new BigDecimal("17.000"), BigDecimal.ZERO,
                6.0, ControlMode.ON, ControlMode.OFF, 22 * 60, -20.0));
        assertThat(forcedOffNight.isManualOverride()).isTrue();
        assertThat(forcedOffNight.effectiveMode()).isEqualTo(EffectiveMode.OFF);
        assertThat(forcedOffNight.activePowerKw()).isEqualByComparingTo("0.000");
    }
}
