package com.energyiq.core.simulation.ev;

import static org.assertj.core.api.Assertions.assertThat;

import com.energyiq.core.simulation.ev.EvChargingPhysics.ChargingRequest;
import com.energyiq.core.simulation.ev.EvModels.EvCurtailmentReason;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class EvChargingPhysicsTest {

    @Test
    void enforcesEnergyConservationEfficiencyTaperAndTargetClamp() {
        var res = EvChargingPhysics.integrateStep(
                new BigDecimal("11.000"),
                new BigDecimal("0.920"),
                new BigDecimal("75.00"),
                new BigDecimal("50.00"),
                new BigDecimal("80.00"),
                3600.0
        );
        // 11.0 kW * 1 h * 0.92 = 10.12 kWh stored -> +13.493% SoC
        assertThat(res.storedEnergyDeltaKwh().doubleValue()).isCloseTo(10.12, org.assertj.core.data.Offset.offset(0.01));
        assertThat(res.nextSocPct().doubleValue()).isCloseTo(63.49, org.assertj.core.data.Offset.offset(0.02));
        assertThat(res.reachedTarget()).isFalse();

        // Clamp precisely at target SoC (never overshoot)
        var clamped = EvChargingPhysics.integrateStep(
                new BigDecimal("50.000"),
                new BigDecimal("0.900"),
                new BigDecimal("75.00"),
                new BigDecimal("79.00"),
                new BigDecimal("80.00"),
                600.0
        );
        assertThat(clamped.nextSocPct().doubleValue()).isEqualTo(80.00);
        assertThat(clamped.storedEnergyDeltaKwh().doubleValue()).isCloseTo(0.75, org.assertj.core.data.Offset.offset(0.01));
        assertThat(clamped.reachedTarget()).isTrue();

        // CC-CV taper above 80%
        assertThat(EvChargingPhysics.ccCvTaperFactor(50.0)).isEqualTo(1.0);
        assertThat(EvChargingPhysics.ccCvTaperFactor(90.0)).isLessThan(0.7);
        assertThat(EvChargingPhysics.ccCvTaperFactor(100.0)).isEqualTo(0.25);
    }

    @Test
    void enforcesHubTransformerCapsAndCampusGridHeadroomCurtailment() {
        List<ChargingRequest> requests = new ArrayList<>();
        // 20 vehicles requesting 19.2 kW = 384 kW (> 350 kW Hub A cap)
        for (int i = 0; i < 20; i++) {
            requests.add(new ChargingRequest(
                    "ev-" + i,
                    "ev-west-hub",
                    new BigDecimal("19.200"),
                    new BigDecimal("0.920"),
                    new BigDecimal("19.200"),
                    new BigDecimal("92.00"),
                    new BigDecimal("40.00"),
                    new BigDecimal("80.00")
            ));
        }

        var hubCapped = EvChargingPhysics.allocatePower(
                requests,
                Map.of("ev-west-hub", new BigDecimal("350.000")),
                new BigDecimal("2000.000")
        );
        assertThat(hubCapped.hubCurtailed().get("ev-west-hub")).isTrue();
        assertThat(hubCapped.gridCurtailed()).isFalse();
        assertThat(hubCapped.totalAllocatedKw().doubleValue()).isLessThanOrEqualTo(350.000);
        assertThat(hubCapped.byVehicleId().get("ev-0").curtailmentReason()).isEqualTo(EvCurtailmentReason.HUB_CAPACITY_LIMIT);

        // Tight campus grid headroom (100 kW left) curtails further strictly <= 100 kW
        var gridCapped = EvChargingPhysics.allocatePower(
                requests,
                Map.of("ev-west-hub", new BigDecimal("350.000")),
                new BigDecimal("100.000")
        );
        assertThat(gridCapped.gridCurtailed()).isTrue();
        assertThat(gridCapped.totalAllocatedKw().doubleValue()).isLessThanOrEqualTo(100.000);
        assertThat(gridCapped.byVehicleId().get("ev-0").curtailmentReason()).isEqualTo(EvCurtailmentReason.GRID_CAPACITY_LIMIT);
    }
}
