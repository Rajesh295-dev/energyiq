package com.energyiq.core.simulation;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

/**
 * Authoritative PostgreSQL-backed visitor simulation control state (SYS-03 Option A).
 * Intentionally stores ONLY control fields and a monotonic control_revision—never 1 Hz EV positions.
 */
@Entity
@Table(name = "visitor_simulation_controls")
public class VisitorSimulationControlEntity {
    @Id
    @Column(name = "session_id", nullable = false, length = 128)
    private String sessionId;

    @Column(name = "session_token_hash", length = 64)
    private String sessionTokenHash;

    @Column(name = "control_revision", nullable = false)
    private long controlRevision;

    @Column(name = "timezone", nullable = false, length = 64)
    private String timezone;

    @Column(name = "latitude_deg", nullable = false)
    private double latitudeDeg;

    @Column(name = "longitude_deg", nullable = false)
    private double longitudeDeg;

    @Column(name = "location_label", nullable = false, length = 160)
    private String locationLabel;

    @Column(name = "simulation_mode", nullable = false, length = 16)
    private String simulationMode;

    @Column(name = "season", nullable = false, length = 16)
    private String season;

    @Column(name = "day_of_year", nullable = false)
    private int dayOfYear;

    @Column(name = "local_date", nullable = false)
    private LocalDate localDate;

    @Column(name = "weather_condition", nullable = false, length = 24)
    private String weatherCondition;

    @Column(name = "time_of_day_minutes", nullable = false)
    private int timeOfDayMinutes;

    @Column(name = "campus_lighting_mode", nullable = false, length = 16)
    private String campusLightingMode;

    @Column(name = "campus_lighting_dim_pct", nullable = false, precision = 5, scale = 2)
    private BigDecimal campusLightingDimPct;

    @Column(name = "zone_overrides_json", nullable = false, columnDefinition = "TEXT")
    private String zoneOverridesJson;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected VisitorSimulationControlEntity() {}

    public VisitorSimulationControlEntity(
            String sessionId,
            String sessionTokenHash,
            long controlRevision,
            String timezone,
            double latitudeDeg,
            double longitudeDeg,
            String locationLabel,
            String simulationMode,
            String season,
            int dayOfYear,
            LocalDate localDate,
            String weatherCondition,
            int timeOfDayMinutes,
            String campusLightingMode,
            BigDecimal campusLightingDimPct,
            String zoneOverridesJson,
            Instant expiresAt,
            Instant updatedAt
    ) {
        this.sessionId = sessionId;
        this.sessionTokenHash = sessionTokenHash;
        this.controlRevision = controlRevision;
        this.timezone = timezone;
        this.latitudeDeg = latitudeDeg;
        this.longitudeDeg = longitudeDeg;
        this.locationLabel = locationLabel;
        this.simulationMode = simulationMode;
        this.season = season;
        this.dayOfYear = dayOfYear;
        this.localDate = localDate;
        this.weatherCondition = weatherCondition;
        this.timeOfDayMinutes = timeOfDayMinutes;
        this.campusLightingMode = campusLightingMode;
        this.campusLightingDimPct = campusLightingDimPct;
        this.zoneOverridesJson = zoneOverridesJson;
        this.expiresAt = expiresAt;
        this.updatedAt = updatedAt;
    }

    public String getSessionId() { return sessionId; }
    public String getSessionTokenHash() { return sessionTokenHash; }
    public long getControlRevision() { return controlRevision; }
    public String getTimezone() { return timezone; }
    public double getLatitudeDeg() { return latitudeDeg; }
    public double getLongitudeDeg() { return longitudeDeg; }
    public String getLocationLabel() { return locationLabel; }
    public String getSimulationMode() { return simulationMode; }
    public String getSeason() { return season; }
    public int getDayOfYear() { return dayOfYear; }
    public LocalDate getLocalDate() { return localDate; }
    public String getWeatherCondition() { return weatherCondition; }
    public int getTimeOfDayMinutes() { return timeOfDayMinutes; }
    public String getCampusLightingMode() { return campusLightingMode; }
    public BigDecimal getCampusLightingDimPct() { return campusLightingDimPct; }
    public String getZoneOverridesJson() { return zoneOverridesJson; }
    public Instant getExpiresAt() { return expiresAt; }
    public Instant getUpdatedAt() { return updatedAt; }

    public void applySnapshot(
            String sessionTokenHash,
            long controlRevision,
            String timezone,
            double latitudeDeg,
            double longitudeDeg,
            String locationLabel,
            String simulationMode,
            String season,
            int dayOfYear,
            LocalDate localDate,
            String weatherCondition,
            int timeOfDayMinutes,
            String campusLightingMode,
            BigDecimal campusLightingDimPct,
            String zoneOverridesJson,
            Instant expiresAt,
            Instant updatedAt
    ) {
        this.sessionTokenHash = sessionTokenHash;
        this.controlRevision = controlRevision;
        this.timezone = timezone;
        this.latitudeDeg = latitudeDeg;
        this.longitudeDeg = longitudeDeg;
        this.locationLabel = locationLabel;
        this.simulationMode = simulationMode;
        this.season = season;
        this.dayOfYear = dayOfYear;
        this.localDate = localDate;
        this.weatherCondition = weatherCondition;
        this.timeOfDayMinutes = timeOfDayMinutes;
        this.campusLightingMode = campusLightingMode;
        this.campusLightingDimPct = campusLightingDimPct;
        this.zoneOverridesJson = zoneOverridesJson;
        this.expiresAt = expiresAt;
        this.updatedAt = updatedAt;
    }
}
