package com.energyiq.core.simulation.ev;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.energyiq.core.simulation.ev.EvModels.EvLifecycleStatus;
import java.util.List;
import org.junit.jupiter.api.Test;

class EvStateMachineTest {

    @Test
    void acceptsAllCanonicalLifecycleTransitionsAndRejectsIllegalJumps() {
        assertThat(EvStateMachine.canTransition(EvLifecycleStatus.ARRIVING, EvLifecycleStatus.EN_ROUTE)).isTrue();
        assertThat(EvStateMachine.canTransition(EvLifecycleStatus.EN_ROUTE, EvLifecycleStatus.WAITING)).isTrue();
        assertThat(EvStateMachine.canTransition(EvLifecycleStatus.EN_ROUTE, EvLifecycleStatus.PARKING)).isTrue();
        assertThat(EvStateMachine.canTransition(EvLifecycleStatus.WAITING, EvLifecycleStatus.PARKING)).isTrue();
        assertThat(EvStateMachine.canTransition(EvLifecycleStatus.PARKING, EvLifecycleStatus.CHARGING)).isTrue();
        assertThat(EvStateMachine.canTransition(EvLifecycleStatus.PARKING, EvLifecycleStatus.CHARGE_COMPLETE)).isTrue();
        assertThat(EvStateMachine.canTransition(EvLifecycleStatus.CHARGING, EvLifecycleStatus.CHARGE_COMPLETE)).isTrue();
        assertThat(EvStateMachine.canTransition(EvLifecycleStatus.CHARGE_COMPLETE, EvLifecycleStatus.DEPARTING)).isTrue();
        assertThat(EvStateMachine.canTransition(EvLifecycleStatus.DEPARTING, EvLifecycleStatus.EXITED)).isTrue();

        // Illegal jumps
        List<EvLifecycleStatus[]> illegal = List.of(
                new EvLifecycleStatus[]{EvLifecycleStatus.ARRIVING, EvLifecycleStatus.CHARGING},
                new EvLifecycleStatus[]{EvLifecycleStatus.EN_ROUTE, EvLifecycleStatus.CHARGING},
                new EvLifecycleStatus[]{EvLifecycleStatus.WAITING, EvLifecycleStatus.CHARGING},
                new EvLifecycleStatus[]{EvLifecycleStatus.CHARGING, EvLifecycleStatus.DEPARTING},
                new EvLifecycleStatus[]{EvLifecycleStatus.CHARGE_COMPLETE, EvLifecycleStatus.CHARGING},
                new EvLifecycleStatus[]{EvLifecycleStatus.EXITED, EvLifecycleStatus.ARRIVING},
                new EvLifecycleStatus[]{EvLifecycleStatus.EXITED, EvLifecycleStatus.CHARGING}
        );
        for (EvLifecycleStatus[] pair : illegal) {
            assertThat(EvStateMachine.canTransition(pair[0], pair[1])).isFalse();
            assertThatThrownBy(() -> EvStateMachine.requireTransition("ev-test", pair[0], pair[1], true))
                    .isInstanceOf(IllegalStateException.class);
        }

        // Exclusive port requirement
        assertThatThrownBy(() -> EvStateMachine.requireTransition("ev-test", EvLifecycleStatus.EN_ROUTE, EvLifecycleStatus.PARKING, false))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> EvStateMachine.requireTransition("ev-test", EvLifecycleStatus.PARKING, EvLifecycleStatus.CHARGING, false))
                .isInstanceOf(IllegalStateException.class);
    }
}
