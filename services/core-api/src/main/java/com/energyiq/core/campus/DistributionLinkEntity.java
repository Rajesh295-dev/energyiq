package com.energyiq.core.campus;

import com.energyiq.core.common.Provenance;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;

@Entity
@Table(name = "distribution_link")
public class DistributionLinkEntity {
    @Id
    @Column(length = 64, nullable = false)
    private String id;

    @Column(name = "campus_id", length = 64, nullable = false)
    private String campusId;

    @Column(name = "source_asset_id", length = 64, nullable = false)
    private String sourceAssetId;

    @Column(name = "target_asset_id", length = 64, nullable = false)
    private String targetAssetId;

    @Enumerated(EnumType.STRING)
    @Column(length = 32, nullable = false)
    private LinkTier tier;

    @Column(name = "capacity_kw", precision = 10, scale = 2, nullable = false)
    private BigDecimal capacityKw;

    @Column(name = "line_loss_factor", precision = 5, scale = 4, nullable = false)
    private BigDecimal lineLossFactor;

    @Enumerated(EnumType.STRING)
    @Column(length = 32, nullable = false)
    private Provenance provenance;

    protected DistributionLinkEntity() {}

    public String getId() { return id; }
    public String getCampusId() { return campusId; }
    public String getSourceAssetId() { return sourceAssetId; }
    public String getTargetAssetId() { return targetAssetId; }
    public LinkTier getTier() { return tier; }
    public BigDecimal getCapacityKw() { return capacityKw; }
    public BigDecimal getLineLossFactor() { return lineLossFactor; }
    public Provenance getProvenance() { return provenance; }
}
