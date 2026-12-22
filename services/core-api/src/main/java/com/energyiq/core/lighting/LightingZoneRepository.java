package com.energyiq.core.lighting;

import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface LightingZoneRepository extends JpaRepository<LightingZoneEntity, String> {
    List<LightingZoneEntity> findAllByOrderByIdAsc();
    List<LightingZoneEntity> findByAssetIdOrderByIdAsc(String assetId);
    List<LightingZoneEntity> findByIdInOrderByIdAsc(Collection<String> ids);
}
