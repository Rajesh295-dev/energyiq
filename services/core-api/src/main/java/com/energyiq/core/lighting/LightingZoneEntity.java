package com.energyiq.core.lighting;

import com.energyiq.core.common.Provenance;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;

@Entity
@Table(name = "lighting_zone")
public class LightingZoneEntity {

    @Id
    @Column(name = "id", length = 64, nullable = false)
    private String id;

    @Column(name = "campus_id", length = 64, nullable = false)
    private String campusId;

    @Column(name = "asset_id", length = 64)
    private String assetId;

    @Column(name = "feeder_link_id", length = 64, nullable = false)
    private String feederLinkId;

    @Column(name = "name", length = 120, nullable = false)
    private String name;

    @Column(name = "zone_type", length = 24, nullable = false)
    private String zoneType;

    @Column(name = "fixture_count", nullable = false)
    private Integer fixtureCount;

    @Column(name = "fixture_rated_w", precision = 8, scale = 2, nullable = false)
    private BigDecimal fixtureRatedW;

    @Column(name = "rated_power_kw", precision = 10, scale = 3, nullable = false)
    private BigDecimal ratedPowerKw;

    @Column(name = "default_mode", length = 8, nullable = false)
    private String defaultMode;

    @Column(name = "default_dim_pct", precision = 5, scale = 2, nullable = false)
    private BigDecimal defaultDimPct;

    @Column(name = "egress_min_pct", precision = 5, scale = 2, nullable = false)
    private BigDecimal egressMinPct;

    @Column(name = "schedule_profile", length = 32, nullable = false)
    private String scheduleProfile;

    @Column(name = "occupancy_coupled", nullable = false)
    private boolean occupancyCoupled;

    @Column(name = "daylight_responsive", nullable = false)
    private boolean daylightResponsive;

    @Column(name = "dusk_elevation_deg", precision = 4, scale = 1, nullable = false)
    private BigDecimal duskElevationDeg;

    @Column(name = "weather_lux_threshold", precision = 6, scale = 2, nullable = false)
    private BigDecimal weatherLuxThreshold;

    @Enumerated(EnumType.STRING)
    @Column(name = "provenance", length = 32, nullable = false)
    private Provenance provenance;

    protected LightingZoneEntity() {}

    public String getId() { return id; }
    public String getCampusId() { return campusId; }
    public String getAssetId() { return assetId; }
    public String getFeederLinkId() { return feederLinkId; }
    public String getName() { return name; }
    public String getZoneType() { return zoneType; }
    public Integer getFixtureCount() { return fixtureCount; }
    public BigDecimal getFixtureRatedW() { return fixtureRatedW; }
    public BigDecimal getRatedPowerKw() { return ratedPowerKw; }
    public String getDefaultMode() { return defaultMode; }
    public BigDecimal getDefaultDimPct() { return defaultDimPct; }
    public BigDecimal getEgressMinPct() { return egressMinPct; }
    public String getScheduleProfile() { return scheduleProfile; }
    public boolean isOccupancyCoupled() { return occupancyCoupled; }
    public boolean isDaylightResponsive() { return daylightResponsive; }
    public BigDecimal getDuskElevationDeg() { return duskElevationDeg; }
    public BigDecimal getWeatherLuxThreshold() { return weatherLuxThreshold; }
    public Provenance getProvenance() { return provenance; }
}
