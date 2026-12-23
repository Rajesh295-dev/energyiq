package com.energyiq.core.simulation.ev;

import com.energyiq.core.simulation.ev.EvModels.EvLifecycleStatus;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/**
 * Pure allow-list state machine validator for the 8-state EV lifecycle.
 * Any transition outside this graph throws IllegalStateException without mutating state.
 */
public final class EvStateMachine {
    private static final Map<EvLifecycleStatus, Set<EvLifecycleStatus>> ALLOWED = new EnumMap<>(EvLifecycleStatus.class);

    static {
        ALLOWED.put(EvLifecycleStatus.ARRIVING, EnumSet.of(EvLifecycleStatus.EN_ROUTE));
        ALLOWED.put(EvLifecycleStatus.EN_ROUTE, EnumSet.of(
                EvLifecycleStatus.EN_ROUTE,
                EvLifecycleStatus.WAITING,
                EvLifecycleStatus.PARKING
        ));
        ALLOWED.put(EvLifecycleStatus.WAITING, EnumSet.of(
                EvLifecycleStatus.PARKING,
                EvLifecycleStatus.DEPARTING
        ));
        ALLOWED.put(EvLifecycleStatus.PARKING, EnumSet.of(
                EvLifecycleStatus.CHARGING,
                EvLifecycleStatus.CHARGE_COMPLETE
        ));
        ALLOWED.put(EvLifecycleStatus.CHARGING, EnumSet.of(
                EvLifecycleStatus.CHARGE_COMPLETE
        ));
        ALLOWED.put(EvLifecycleStatus.CHARGE_COMPLETE, EnumSet.of(
                EvLifecycleStatus.DEPARTING
        ));
        ALLOWED.put(EvLifecycleStatus.DEPARTING, EnumSet.of(
                EvLifecycleStatus.EXITED
        ));
        ALLOWED.put(EvLifecycleStatus.EXITED, EnumSet.noneOf(EvLifecycleStatus.class));
    }

    private EvStateMachine() {}

    public static boolean canTransition(EvLifecycleStatus from, EvLifecycleStatus to) {
        if (from == null || to == null) {
            return false;
        }
        return ALLOWED.getOrDefault(from, Set.of()).contains(to);
    }

    public static EvLifecycleStatus requireTransition(
            String vehicleId,
            EvLifecycleStatus from,
            EvLifecycleStatus to,
            boolean hasExclusivePort
    ) {
        if (!canTransition(from, to)) {
            throw new IllegalStateException(
                    "Invalid EV lifecycle transition for '" + vehicleId + "': " + from + " -> " + to
            );
        }
        if ((to == EvLifecycleStatus.PARKING || to == EvLifecycleStatus.CHARGING) && !hasExclusivePort) {
            throw new IllegalStateException(
                    "EV lifecycle transition '" + from + " -> " + to + "' for '" + vehicleId
                            + "' requires an exclusive assigned charging port."
            );
        }
        return to;
    }

    public static Set<EvLifecycleStatus> allowedTargets(EvLifecycleStatus from) {
        if (from == null) {
            return Set.of();
        }
        return Set.copyOf(ALLOWED.getOrDefault(from, Set.of()));
    }
}
