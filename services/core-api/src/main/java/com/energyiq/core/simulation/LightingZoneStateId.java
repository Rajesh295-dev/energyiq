package com.energyiq.core.simulation;

import java.io.Serializable;
import java.util.Objects;

public class LightingZoneStateId implements Serializable {
    private String runId;
    private String zoneId;

    protected LightingZoneStateId() {}

    public LightingZoneStateId(String runId, String zoneId) {
        this.runId = runId;
        this.zoneId = zoneId;
    }

    public String getRunId() { return runId; }
    public String getZoneId() { return zoneId; }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof LightingZoneStateId that)) return false;
        return Objects.equals(runId, that.runId) && Objects.equals(zoneId, that.zoneId);
    }

    @Override
    public int hashCode() {
        return Objects.hash(runId, zoneId);
    }
}
