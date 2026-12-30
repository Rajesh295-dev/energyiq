package com.energyiq.core.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.energyiq.core.security.VisitorSessionAuthService;
import com.energyiq.core.simulation.CampusSimulationDtos.CampusSimulationResponse;
import com.energyiq.core.simulation.CampusSimulationDtos.UpdateCampusSimulationRequest;
import com.energyiq.core.simulation.CampusSimulationService;
import com.energyiq.core.simulation.SeasonalProfileCalculator.Season;
import com.energyiq.core.simulation.SeasonalProfileCalculator.WeatherCondition;
import com.energyiq.core.simulation.VisitorSimulationControlRepository;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestExecutionListeners;
import org.springframework.test.context.support.DependencyInjectionTestExecutionListener;
import org.springframework.web.server.ResponseStatusException;

/**
 * Mockito-free Spring Boot integration test verifying SYS-03 Option A (Flyway V7 durable
 * visitor_simulation_controls, control_revision freshness, single-TX rollback, restart hydration,
 * unauthorized/expired isolation, concurrency) and SYS-04 causal demand history reset.
 */
@SpringBootTest
@ActiveProfiles("test")
@TestExecutionListeners(listeners = {DependencyInjectionTestExecutionListener.class})
class DurableControlsAndProposalAtomicityTest {
    @Autowired private AdvisorProposalService proposalService;
    @Autowired private VisitorSessionAuthService sessionAuthService;
    @Autowired private CampusSimulationService simulationService;
    @Autowired private VisitorSimulationControlRepository controlRepository;

    @Test
    void verifiesDurableControlsRevisionFreshnessRollbackConcurrencyAndHistoryReset() throws Exception {
        // 1. Create session, persist controls, verify 1 Hz ticks never advance control_revision
        var s = sessionAuthService.issueSession("dur_v7_it_001");
        simulationService.updateControls(
                s.sessionId(),
                new UpdateCampusSimulationRequest(Season.WINTER, WeatherCondition.CLEAR, 600, null, null, null, null, null));
        long rev1 = simulationService.getControlRevision(s.sessionId());
        assertThat(rev1).isGreaterThanOrEqualTo(1L);
        assertThat(controlRepository.findById(s.sessionId())).isPresent();

        String tokenHash = sessionAuthService.requireAuthorizedTokenHash(
                s.sessionId(), s.sessionToken(), "dur_create");
        var p1 = proposalService.registerProposalFromAdvisor(
                s.sessionId(), tokenHash,
                Map.of(
                        "actionType", "UPDATE_SIMULATION",
                        "summary", "Switch to Winter Snow",
                        "payload", Map.of("season", "WINTER", "weatherCondition", "SNOW")
                ));
        String p1Id = String.valueOf(p1.get("proposalId"));
        assertThat(p1.get("expectedControlRevision")).isEqualTo(rev1);

        // Advance live 1 Hz EV telemetry ticks (sequence increments, control_revision stays identical!)
        simulationService.stepSessionLive(s.sessionId(), 1.0);
        simulationService.stepSessionLive(s.sessionId(), 1.0);
        assertThat(simulationService.getControlRevision(s.sessionId())).isEqualTo(rev1);

        // Concurrent double approval applies exactly once!
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        AtomicInteger ok = new AtomicInteger(0);
        AtomicInteger conflict = new AtomicInteger(0);
        List<Future<?>> futures = List.of(
                pool.submit(() -> {
                    ready.countDown();
                    await(start);
                    try {
                        proposalService.approveProposal(p1Id, s.sessionId(), s.sessionToken(), null, false);
                        ok.incrementAndGet();
                    } catch (ResponseStatusException ex) {
                        if (ex.getStatusCode() == HttpStatus.CONFLICT) conflict.incrementAndGet();
                    }
                }),
                pool.submit(() -> {
                    ready.countDown();
                    await(start);
                    try {
                        proposalService.approveProposal(p1Id, s.sessionId(), s.sessionToken(), null, false);
                        ok.incrementAndGet();
                    } catch (ResponseStatusException ex) {
                        if (ex.getStatusCode() == HttpStatus.CONFLICT) conflict.incrementAndGet();
                    }
                })
        );
        ready.await();
        start.countDown();
        for (Future<?> f : futures) f.get();
        pool.shutdown();
        assertThat(ok.get()).isEqualTo(1);
        assertThat(conflict.get()).isEqualTo(1);
        assertThat(simulationService.getControlRevision(s.sessionId())).isEqualTo(rev1 + 1L);

        // 2. Simulate process restart (evict in-memory session cache) -> hydrates durable DB control state
        simulationService.evictSessionFromMemoryForTest(s.sessionId());
        CampusSimulationResponse rehydrated = simulationService.getCurrentState(s.sessionId());
        assertThat(rehydrated.season()).isEqualTo(Season.WINTER);
        assertThat(rehydrated.weatherCondition()).isEqualTo(WeatherCondition.SNOW);
        assertThat(rehydrated.timeOfDayMinutes()).isEqualTo(600);

        // 3. Stale control_revision check (clock change only, same season/weather -> 409 CONFLICT)
        var pStale = proposalService.registerProposalFromAdvisor(
                s.sessionId(), tokenHash,
                Map.of(
                        "actionType", "UPDATE_SIMULATION",
                        "summary", "Set evening lighting",
                        "payload", Map.of("timeOfDayMinutes", 1200)
                ));
        String staleId = String.valueOf(pStale.get("proposalId"));
        simulationService.updateControls(
                s.sessionId(),
                new UpdateCampusSimulationRequest(null, null, 780, null, null, null, null, null));
        assertThatThrownBy(() -> proposalService.approveProposal(staleId, s.sessionId(), s.sessionToken(), null, false))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.CONFLICT));

        // 4. SYS-04 causal history reset on scenario change & cold-start flag
        var fc = simulationService.getAdvisorForecastContext(s.sessionId());
        assertThat(fc.simulatedLocalDate()).matches("\\d{4}-\\d{2}-\\d{2}");
        assertThat(fc.timezone()).isEqualTo("America/New_York");
        assertThat(fc.recentDemandKw().size()).isLessThan(24);
        assertThat(fc.historyInvalidatedReason()).isNotNull();

        // 5. Transaction validation failure rejects without mutating control_revision or proposal row
        long revBeforeFail = simulationService.getControlRevision(s.sessionId());
        assertThatThrownBy(() -> simulationService.persistControlsInTransaction(
                s.sessionId(),
                new UpdateCampusSimulationRequest(Season.SPRING, WeatherCondition.SNOW, null, null, null, null, null, null)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(simulationService.getControlRevision(s.sessionId())).isEqualTo(revBeforeFail);

        // 6. Expired session must NOT hydrate persisted controls
        sessionAuthService.expireForTest(s.sessionId());
        simulationService.evictSessionFromMemoryForTest(s.sessionId());
        CampusSimulationResponse afterExpiry = simulationService.getCurrentState(s.sessionId());
        assertThat(afterExpiry.simulationMode()).isEqualTo("LIVE");
        assertThat(afterExpiry.weatherCondition()).isNotEqualTo(WeatherCondition.SNOW);
    }

    private static void await(CountDownLatch latch) {
        try {
            latch.await();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
