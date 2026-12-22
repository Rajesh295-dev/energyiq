package com.energyiq.core.campus;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface EnergyAssetRepository extends JpaRepository<EnergyAssetEntity, String> {
    List<EnergyAssetEntity> findByCampusIdOrderByCategoryAscIdAsc(String campusId);
    List<EnergyAssetEntity> findByCampusIdAndCategoryOrderByIdAsc(String campusId, AssetCategory category);
}
