package com.energyiq.core.campus;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DistributionLinkRepository extends JpaRepository<DistributionLinkEntity, String> {
    List<DistributionLinkEntity> findByCampusIdOrderByIdAsc(String campusId);
    List<DistributionLinkEntity> findByTargetAssetIdOrderByIdAsc(String targetAssetId);
    List<DistributionLinkEntity> findBySourceAssetIdOrderByIdAsc(String sourceAssetId);
}
