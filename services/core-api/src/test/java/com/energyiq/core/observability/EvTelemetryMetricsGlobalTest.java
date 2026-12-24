package com.energyiq.core.observability;

import static org.assertj.core.api.Assertions.assertThat;

import com.energyiq.core.simulation.ev.EvModels.EvLifecycleStatus;
import com.energyiq.core.simulation.ev.EvTelemetryMetrics;
import io.micrometer.prometheusmetrics.PrometheusConfig;
import io.micrometer.prometheusmetrics.PrometheusMeterRegistry;
import java.util.EnumMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

class EvTelemetryMetricsGlobalTest {

    @Test
    void publishesGlobalAggregateMetricsAndTickHistogramsWithZeroHighCardinalityTags() {
        PrometheusMeterRegistry registry = new PrometheusMeterRegistry(PrometheusConfig.DEFAULT);
        EvTelemetryMetrics metrics = new EvTelemetryMetrics(registry);

        Map<EvLifecycleStatus, Integer> byStatus = new EnumMap<>(EvLifecycleStatus.class);
        byStatus.put(EvLifecycleStatus.CHARGING, 5);
        byStatus.put(EvLifecycleStatus.EN_ROUTE, 3);

        metrics.setActiveSessions(2);
        metrics.incrementArrivals(2);
        metrics.incrementDepartures(1);
        metrics.recordSimulationTickNanos(12_500_000L);
        metrics.recordGlobalAggregate(
                byStatus,
                Map.of("ev-west-hub", 1, "ev-south-hub", 0),
                Map.of("ev-west-hub", 142.5, "ev-south-hub", 44.0),
                Map.of("ev-west-hub|CHARGING", 4, "ev-west-hub|AVAILABLE", 12, "ev-south-hub|CHARGING", 1, "ev-south-hub|AVAILABLE", 9),
                4200.5,
                610.2,
                3590.3,
                0.0
        );

        String scrape = registry.scrape();
        assertThat(scrape).contains("energyiq_ev_active_sessions 2.0");
        assertThat(scrape).contains("energyiq_ev_arrivals_total 2.0");
        assertThat(scrape).contains("energyiq_ev_departures_total 1.0");
        assertThat(scrape).contains("energyiq_campus_demand_kw{scope=\"global_aggregate\"} 4200.5");
        assertThat(scrape).contains("energyiq_campus_solar_kw{scope=\"global_aggregate\"} 610.2");
        assertThat(scrape).contains("energyiq_campus_grid_import_kw{scope=\"global_aggregate\"} 3590.3");
        assertThat(scrape).contains("energyiq_simulation_tick_duration_seconds_count 1");
        assertThat(scrape).doesNotContain("sessionId=");
        assertThat(scrape).doesNotContain("vehicleId=");
        assertThat(scrape).doesNotContain("portId=");
    }
}
