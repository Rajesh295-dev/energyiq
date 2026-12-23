package com.energyiq.core.simulation.ev;

import static org.assertj.core.api.Assertions.assertThat;

import com.energyiq.core.simulation.ev.CampusRoadGraph.SamplePose;
import java.util.HashSet;
import java.util.Set;
import org.junit.jupiter.api.Test;

class CampusRoadGraphTest {

    @Test
    void loadsTwentySixDistinctPortsAndSamplesAllRoutesContinuously() {
        CampusRoadGraph graph = CampusRoadGraph.loadDefault();
        assertThat(graph.totalPorts()).isEqualTo(26);
        assertThat(graph.requireHub("ev-west-hub").ports()).hasSize(16);
        assertThat(graph.requireHub("ev-south-hub").ports()).hasSize(10);

        // Ensure all 26 bay coordinates are distinct and non-overlapping
        Set<String> portIds = new HashSet<>();
        var allPorts = graph.hubs().values().stream().flatMap(h -> h.ports().stream()).toList();
        for (int i = 0; i < allPorts.size(); i++) {
            var a = allPorts.get(i);
            assertThat(portIds.add(a.portId())).isTrue();
            for (int j = i + 1; j < allPorts.size(); j++) {
                var b = allPorts.get(j);
                double dist = Math.hypot(a.bayX() - b.bayX(), a.bayZ() - b.bayZ());
                assertThat(dist).as("Ports %s and %s too close", a.portId(), b.portId()).isGreaterThanOrEqualTo(1.85);
            }
        }

        // Every route yields finite poses with no large jumps across segment joins (200 steps -> <= ~1.9m nominal even on 370m loop)
        for (String routeId : graph.routes().keySet()) {
            SamplePose prev = graph.sampleRoute(routeId, 0.0);
            for (int step = 1; step <= 200; step++) {
                SamplePose cur = graph.sampleRoute(routeId, step / 200.0);
                assertThat(Double.isFinite(cur.x()) && Double.isFinite(cur.z()) && Double.isFinite(cur.headingRad())).isTrue();
                double jump = Math.hypot(cur.x() - prev.x(), cur.z() - prev.z());
                assertThat(jump).as("Unexpected jump on route %s at step %d", routeId, step).isLessThan(3.0);
                prev = cur;
            }
        }

        // Verify entrance -> Hub A enters gate near x=0, z=61 on right-hand lane (+x offset heading -Z)
        SamplePose gateStart = graph.sampleRoute("entrance_to_ev_hub_a", 0.0);
        assertThat(gateStart.x()).isGreaterThan(1.5);
        assertThat(gateStart.z()).isCloseTo(61.0, org.assertj.core.data.Offset.offset(0.2));

        SamplePose hubAEnd = graph.sampleRoute("entrance_to_ev_hub_a", 1.0);
        assertThat(Math.hypot(hubAEnd.x() - (-22.5), hubAEnd.z() - 18.2)).isLessThan(0.5);

        SamplePose hubBEnd = graph.sampleRoute("entrance_to_ev_hub_b", 1.0);
        assertThat(Math.hypot(hubBEnd.x() - 31.8, hubBEnd.z() - 16.5)).isLessThan(0.5);

        // Print deterministic golden sample for TS cross-language parity verification
        SamplePose midA = graph.sampleRoute("entrance_to_ev_hub_a", 0.5);
        SamplePose midB = graph.sampleRoute("entrance_to_ev_hub_b", 0.5);
        System.out.printf("GOLDEN_PARITY hubA_0.5=(%.4f,%.4f) hubB_0.5=(%.4f,%.4f)%n", midA.x(), midA.z(), midB.x(), midB.z());
    }
}
