package com.energyiq.core.campus;

import com.energyiq.core.common.Provenance;
import com.energyiq.core.common.UnitSystem;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;

@Entity
@Table(name = "energy_asset")
public class EnergyAssetEntity {
    @Id
    @Column(length = 64, nullable = false)
    private String id;

    @Column(name = "campus_id", length = 64, nullable = false)
    private String campusId;

    @Column(length = 120, nullable = false)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(length = 32, nullable = false)
    private AssetCategory category;

    @Column(length = 400, nullable = false)
    private String description;

    @Column(name = "schematic_x", precision = 6, scale = 2, nullable = false)
    private BigDecimal schematicX;

    @Column(name = "schematic_y", precision = 6, scale = 2, nullable = false)
    private BigDecimal schematicY;

    @Column(name = "rated_load_kw", precision = 10, scale = 2)
    private BigDecimal ratedLoadKw;

    @Column(name = "rated_generation_kw", precision = 10, scale = 2)
    private BigDecimal ratedGenerationKw;

    @Column(name = "energy_capacity_kwh", precision = 10, scale = 2)
    private BigDecimal energyCapacityKwh;

    @Column(name = "max_charge_kw", precision = 10, scale = 2)
    private BigDecimal maxChargeKw;

    @Column(name = "max_discharge_kw", precision = 10, scale = 2)
    private BigDecimal maxDischargeKw;

    @Column(name = "soc_min_pct", precision = 5, scale = 2)
    private BigDecimal socMinPct;

    @Column(name = "soc_max_pct", precision = 5, scale = 2)
    private BigDecimal socMaxPct;

    @Column(name = "initial_soc_pct", precision = 5, scale = 2)
    private BigDecimal initialSocPct;

    @Column(name = "round_trip_efficiency", precision = 4, scale = 3)
    private BigDecimal roundTripEfficiency;

    @Column(name = "charger_count")
    private Integer chargerCount;

    @Column(name = "flexible_load_ratio", precision = 4, scale = 3)
    private BigDecimal flexibleLoadRatio;

    @Column(name = "max_import_kw", precision = 10, scale = 2)
    private BigDecimal maxImportKw;

    @Column(name = "max_export_kw", precision = 10, scale = 2)
    private BigDecimal maxExportKw;

    @Enumerated(EnumType.STRING)
    @Column(length = 32, nullable = false)
    private Provenance provenance;

    @Enumerated(EnumType.STRING)
    @Column(name = "unit_system", length = 16, nullable = false)
    private UnitSystem unitSystem;

    protected EnergyAssetEntity() {}

    public String getId() { return id; }
    public String getCampusId() { return campusId; }
    public String getName() { return name; }
    public AssetCategory getCategory() { return category; }
    public String getDescription() { return description; }
    public BigDecimal getSchematicX() { return schematicX; }
    public BigDecimal getSchematicY() { return schematicY; }
    public BigDecimal getRatedLoadKw() { return ratedLoadKw; }
    public BigDecimal getRatedGenerationKw() { return ratedGenerationKw; }
    public BigDecimal getEnergyCapacityKwh() { return energyCapacityKwh; }
    public BigDecimal getMaxChargeKw() { return maxChargeKw; }
    public BigDecimal getMaxDischargeKw() { return maxDischargeKw; }
    public BigDecimal getSocMinPct() { return socMinPct; }
    public BigDecimal getSocMaxPct() { return socMaxPct; }
    public BigDecimal getInitialSocPct() { return initialSocPct; }
    public BigDecimal getRoundTripEfficiency() { return roundTripEfficiency; }
    public Integer getChargerCount() { return chargerCount; }
    public BigDecimal getFlexibleLoadRatio() { return flexibleLoadRatio; }
    public BigDecimal getMaxImportKw() { return maxImportKw; }
    public BigDecimal getMaxExportKw() { return maxExportKw; }
    public Provenance getProvenance() { return provenance; }
    public UnitSystem getUnitSystem() { return unitSystem; }
}
