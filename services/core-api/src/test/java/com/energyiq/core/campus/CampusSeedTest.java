package com.energyiq.core.campus;

import static org.assertj.core.api.Assertions.assertThat;

import com.energyiq.core.common.Provenance;
import com.energyiq.core.scenario.ScenarioDefinitionRepository;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

/**
 * Fast isolated seed & graph-invariant test running on H2 PostgreSQL-compatibility mode.
 * NOTE: Non-authoritative for PostgreSQL DDL/constraints; see PostgresMigrationIT for acceptance.
 */
@SpringBootTest
@ActiveProfiles("test")
class CampusSeedTest {

    @Autowired CampusRepository campusRepository;
    @Autowired EnergyAssetRepository assetRepository;
    @Autowired DistributionLinkRepository linkRepository;
    @Autowired ScenarioDefinitionRepository scenarioRepository;
    @Autowired Flyway flyway;

    @Test
    void seedsCanonicalGautamUniversityWithAllCategoriesAndConnectedGraph() {
        CampusEntity campus = campusRepository.findById(CampusQueryService.DEFAULT_CAMPUS_ID).orElseThrow();
        assertThat(campus.getName()).isEqualTo("Gautam University");
        assertThat(campus.isFictional()).isTrue();
        assertThat(campus.getProvenance()).isEqualTo(Provenance.SIMULATED);
        assertThat(campus.getCurrencyCode().trim()).isEqualTo("USD");

        List<EnergyAssetEntity> assets = assetRepository.findByCampusIdOrderByCategoryAscIdAsc(campus.getId());
        List<DistributionLinkEntity> links = linkRepository.findByCampusIdOrderByIdAsc(campus.getId());
        assertThat(assets).hasSize(14);
        assertThat(links).hasSize(14);
        assertThat(scenarioRepository.countByCampusId(campus.getId())).isEqualTo(7L);

        Set<AssetCategory> categories = EnumSet.noneOf(AssetCategory.class);
        Map<String, Set<String>> adj = new HashMap<>();
        for (EnergyAssetEntity asset : assets) {
            categories.add(asset.getCategory());
            assertThat(asset.getProvenance()).isEqualTo(Provenance.SIMULATED);
            adj.put(asset.getId(), new HashSet<>());
            if (asset.getCategory() == AssetCategory.BATTERY_STORAGE) {
                assertThat(asset.getSocMaxPct()).isGreaterThan(asset.getSocMinPct());
                assertThat(asset.getInitialSocPct()).isBetween(asset.getSocMinPct(), asset.getSocMaxPct());
            }
        }
        assertThat(categories).containsExactlyInAnyOrder(AssetCategory.values());

        for (DistributionLinkEntity link : links) {
            adj.get(link.getSourceAssetId()).add(link.getTargetAssetId());
            adj.get(link.getTargetAssetId()).add(link.getSourceAssetId());
        }
        Set<String> visited = new HashSet<>();
        Deque<String> queue = new ArrayDeque<>();
        queue.add("grid-main-substation");
        visited.add("grid-main-substation");
        while (!queue.isEmpty()) {
            String cur = queue.removeFirst();
            for (String next : adj.get(cur)) {
                if (visited.add(next)) {
                    queue.addLast(next);
                }
            }
        }
        assertThat(visited).hasSize(assets.size());
    }

    @Test
    void repeatMigrationIsIdempotent() {
        flyway.migrate();
        assertThat(campusRepository.count()).isEqualTo(1L);
        assertThat(assetRepository.count()).isEqualTo(14L);
        assertThat(linkRepository.count()).isEqualTo(14L);
        assertThat(scenarioRepository.count()).isEqualTo(7L);
    }
}
