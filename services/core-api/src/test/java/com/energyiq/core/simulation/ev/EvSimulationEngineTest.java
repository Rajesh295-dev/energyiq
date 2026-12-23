package com.energyiq.core.simulation.ev;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.energyiq.core.simulation.SeasonalProfileCalculator.Season;
import com.energyiq.core.simulation.ev.EvModels.EvFixtureId;
import com.energyiq.core.simulation.ev.EvModels.EvLifecycleStatus;
import com.energyiq.core.simulation.ev.EvModels.EvSimulationSnapshot;
import com.energyiq.core.simulation.ev.EvModels.EvVehicleState;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.HashSet;
import java.util.Set;
import org.junit.jupiter.api.Test;

class EvSimulationEngineTest {

    private final CampusRoadGraph graph = CampusRoadGraph.loadDefault();

    @Test
    void singleVehicleFixtureTraversesCompleteLifecycleWithExactPowerAndPortRelease() {
        Instant t = Instant.parse("2026-12-22T17:00:00Z");
        EvSimulationEngine engine = new EvSimulationEngine(graph, 4242L);
        EvSimulationSnapshot init = engine.initFixture(
                EvFixtureId.FULL_LIFECYCLE_SINGLE, 10.0, t, 0.8, 45.0, BigDecimal.ZERO, new BigDecimal("5000.000")
        );
        assertThat(init.isTestFixture()).isTrue();
        assertThat(init.totalPorts()).isEqualTo(26);
        assertThat(init.vehicles()).hasSize(1);
        assertThat(init.vehicles().get(0).status()).isEqualTo(EvLifecycleStatus.ARRIVING);
        assertThat(init.totalChargingKw().doubleValue()).isEqualTo(0.0);

        Set<EvLifecycleStatus> observed = new HashSet<>();
        observed.add(EvLifecycleStatus.ARRIVING);
        double maxChargingKw = 0.0;
        boolean sawOccupiedDuringCharge = false;
        boolean sawReleasedAfterComplete = false;

        for (int i = 0; i < 160; i++) {
            t = t.plusSeconds(2);
            EvSimulationSnapshot snap = engine.step(
                    2.0, t, 720, Season.SPRING, 0.8, 45.0, BigDecimal.ZERO, new BigDecimal("5000.000")
            );
            assertThat(snap.evEnergyBalanceErrorKw().doubleValue()).isEqualTo(0.0);
            if (!snap.vehicles().isEmpty()) {
                EvVehicleState v = snap.vehicles().get(0);
                observed.add(v.status());
                if (v.status() != EvLifecycleStatus.CHARGING) {
                    assertThat(v.chargingPowerKw().doubleValue()).isEqualTo(0.0);
                } else {
                    maxChargingKw = Math.max(maxChargingKw, v.chargingPowerKw().doubleValue());
                    sawOccupiedDuringCharge = snap.occupiedPorts() == 1 && v.assignedPortId() != null;
                }
                if (v.status() == EvLifecycleStatus.DEPARTING || v.status() == EvLifecycleStatus.EXITED) {
                    sawReleasedAfterComplete = snap.occupiedPorts() == 0 && snap.totalChargingKw().doubleValue() == 0.0;
                }
            }
        }

        assertThat(observed).contains(
                EvLifecycleStatus.ARRIVING,
                EvLifecycleStatus.EN_ROUTE,
                EvLifecycleStatus.PARKING,
                EvLifecycleStatus.CHARGING,
                EvLifecycleStatus.CHARGE_COMPLETE,
                EvLifecycleStatus.DEPARTING,
                EvLifecycleStatus.EXITED
        );
        assertThat(maxChargingKw).isGreaterThan(10.0);
        assertThat(sawOccupiedDuringCharge).isTrue();
        assertThat(sawReleasedAfterComplete).isTrue();

        // Verify illegal jump rejected on a fresh fixture vehicle
        engine.initFixture(EvFixtureId.FULL_LIFECYCLE_SINGLE, 1.0, t, 0.8, 45.0, BigDecimal.ZERO, new BigDecimal("5000.000"));
        assertThatThrownBy(() -> engine.attemptTransition("ev-demo-001", EvLifecycleStatus.CHARGING))
                .isInstanceOf(IllegalStateException.class);
        assertThat(engine.invalidTransitionCount()).isEqualTo(1L);
    }

    @Test
    void fullHubQueueEnforcesExclusivePortsZeroDoubleBookingAndDeterministicReplay() {
        Instant t0 = Instant.parse("2026-12-22T17:00:00Z");
        EvSimulationEngine e1 = new EvSimulationEngine(graph, 777L);
        EvSimulationEngine e2 = new EvSimulationEngine(graph, 777L);

        EvSimulationSnapshot s1 = e1.initFixture(
                EvFixtureId.FULL_HUB_QUEUE, 1.0, t0, 0.8, 45.0, BigDecimal.ZERO, new BigDecimal("5000.000")
        );
        EvSimulationSnapshot s2 = e2.initFixture(
                EvFixtureId.FULL_HUB_QUEUE, 1.0, t0, 0.8, 45.0, BigDecimal.ZERO, new BigDecimal("5000.000")
        );

        assertThat(s1.occupiedPorts()).isEqualTo(26);
        assertThat(s1.waitingCount()).isEqualTo(2);
        assertThat(s1.totalChargingKw()).isEqualTo(s2.totalChargingKw());
        assertThat(s1.vehicles().size()).isEqualTo(s2.vehicles().size());

        // Step arriving car to apron -> must enter WAITING (#3), never double-book a port
        for (int i = 0; i < 20; i++) {
            t0 = t0.plusSeconds(1);
            s1 = e1.step(1.0, t0, 720, Season.SPRING, 0.8, 45.0, BigDecimal.ZERO, new BigDecimal("5000.000"));
            s2 = e2.step(1.0, t0, 720, Season.SPRING, 0.8, 45.0, BigDecimal.ZERO, new BigDecimal("5000.000"));
        }

        Set<String> assignedPorts = new HashSet<>();
        for (EvVehicleState v : s1.vehicles()) {
            if (v.assignedPortId() != null) {
                assertThat(assignedPorts.add(v.assignedPortId()))
                        .as("Duplicate port assignment %s", v.assignedPortId())
                        .isTrue();
            }
        }
        assertThat(assignedPorts).hasSize(26);
        assertThat(s1.waitingCount()).isEqualTo(3);
        assertThat(s1.hubs().get(0).livePowerKw().doubleValue()).isLessThanOrEqualTo(350.0);
        assertThat(s1.hubs().get(1).livePowerKw().doubleValue()).isLessThanOrEqualTo(220.0);
        assertThat(s1.totalChargingKw()).isEqualTo(s2.totalChargingKw());
        assertThat(s1.vehicles().get(0).currentSocPct()).isEqualTo(s2.vehicles().get(0).currentSocPct());
    }
}
