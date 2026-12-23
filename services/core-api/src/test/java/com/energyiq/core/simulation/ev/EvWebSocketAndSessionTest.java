package com.energyiq.core.simulation.ev;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.math.BigDecimal;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class EvWebSocketAndSessionTest {

    @Autowired MockMvc mockMvc;
    @Autowired EvSessionTicker ticker;

    @Test
    void fixtureEndpointsIsolateSessionsAndRejectNonFixtureStepping() throws Exception {
        // Initialize full-lifecycle-single in session A only
        mockMvc.perform(post("/api/v1/simulation/ev/fixture")
                        .header("X-Session-Id", "sess-fix-alpha-01")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "fixtureId": "full-lifecycle-single", "seed": 999, "timeScale": 10 }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.evSimulation.isTestFixture", is(true)))
                .andExpect(jsonPath("$.evSimulation.fixtureLabel", is("SIMULATED TEST FIXTURE · ACCELERATED")))
                .andExpect(jsonPath("$.evSimulation.totalActiveVehicles", is(1)));

        // Session B remains in normal live mode (NOT test fixture)
        mockMvc.perform(get("/api/v1/simulation/ev")
                        .header("X-Session-Id", "sess-live-beta-02"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isTestFixture", is(false)))
                .andExpect(jsonPath("$.totalPorts", is(26)));

        // Stepping non-fixture session returns HTTP 400
        mockMvc.perform(post("/api/v1/simulation/ev/fixture/step")
                        .header("X-Session-Id", "sess-live-beta-02")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "dtSeconds": 5 }
                                """))
                .andExpect(status().isBadRequest());

        // Stepping fixture session advances cleanly
        mockMvc.perform(post("/api/v1/simulation/ev/fixture/step")
                        .header("X-Session-Id", "sess-fix-alpha-01")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "dtSeconds": 3 }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.evSimulation.vehicles[0].status", is("EN_ROUTE")));
    }

    @Test
    void idleZeroTickerStopsImmediatelyWhenLastClientDisconnectsAndMetricsStayLowCardinality() {
        ticker.ensureRunning("sess-ticker-test-1", id -> {});
        assertThat(ticker.activeTickerCount()).isGreaterThanOrEqualTo(1);
        ticker.stop("sess-ticker-test-1");
        assertThat(ticker.activeTickerCount()).isEqualTo(0);

        MeterRegistry registry = new SimpleMeterRegistry();
        EvTelemetryMetrics metrics = new EvTelemetryMetrics(registry);
        EvSimulationEngine engine = new EvSimulationEngine(CampusRoadGraph.loadDefault(), 101L);
        var snap = engine.initFixture(
                EvModels.EvFixtureId.FULL_HUB_QUEUE, 1.0, Instant.now(), 0.8, 45.0,
                BigDecimal.ZERO, new BigDecimal("5000.000")
        );
        metrics.recordSnapshot(snap);
        metrics.setActiveSessions(2);
        metrics.setWsConnections(1);
        metrics.setActiveTickers(1);

        assertThat(registry.find("energyiq_ev_active_sessions").gauge().value()).isEqualTo(2.0);
        assertThat(registry.find("energyiq_ev_ports").tag("hub", "ev-west-hub").tag("state", "CHARGING").gauge().value())
                .isEqualTo(16.0);
        assertThat(registry.find("energyiq_ev_queue_depth").tag("hub", "ev-west-hub").gauge().value())
                .isEqualTo(2.0);

        // Verify zero high-cardinality sessionId/vehicleId/portId tags anywhere
        for (var meter : registry.getMeters()) {
            assertThat(meter.getId().getTag("sessionId")).isNull();
            assertThat(meter.getId().getTag("vehicleId")).isNull();
            assertThat(meter.getId().getTag("portId")).isNull();
        }
    }
}
