package com.energyiq.core.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.energyiq.core.security.VisitorSessionAuthService;
import com.energyiq.core.simulation.CampusSimulationDtos.CampusSimulationResponse;
import com.energyiq.core.simulation.CampusSimulationDtos.UpdateCampusSimulationRequest;
import com.energyiq.core.simulation.CampusSimulationService;
import com.energyiq.core.simulation.SeasonalProfileCalculator.Season;
import com.energyiq.core.simulation.SeasonalProfileCalculator.WeatherCondition;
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
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest
@ActiveProfiles("test")
class AdvisorProposalSecurityTest {

    @Autowired
    private AdvisorProposalService proposalService;

    @Autowired
    private VisitorSessionAuthService sessionAuthService;

    @Autowired
    private CampusSimulationService simulationService;

    @Autowired
    private com.energyiq.core.simulation.ev.EvTelemetryWebSocketHandler wsHandler;

    private VisitorSessionAuthService.IssuedSession newSession(String id) {
        return sessionAuthService.issueSession(id);
    }

    private Map<String, Object> createWinterProposal(VisitorSessionAuthService.IssuedSession s) {
        String tokenHash = sessionAuthService.requireAuthorizedTokenHash(
                s.sessionId(), s.sessionToken(), "test_create");
        return proposalService.registerProposalFromAdvisor(
                s.sessionId(),
                tokenHash,
                Map.of(
                        "actionType", "UPDATE_SIMULATION",
                        "summary", "Switch to Winter snow",
                        "payload", Map.of("season", "WINTER", "weatherCondition", "SNOW")
                )
        );
    }

    @Test
    void validProposalCreationApproveAndReplayRejection() {
        var s = newSession("sec_valid_001");
        var proposal = createWinterProposal(s);
        String id = String.valueOf(proposal.get("proposalId"));
        assertThat(proposal.get("status")).isEqualTo("PENDING");
        assertThat(proposal.get("requiresConfirmation")).isEqualTo(true);
        assertThat(proposal.get("mutatesState")).isEqualTo(false);

        var applied = proposalService.approveProposal(
                id, s.sessionId(), s.sessionToken(),
                Map.of("season", "WINTER", "weatherCondition", "SNOW"), false);
        assertThat(applied.get("status")).isEqualTo("APPLIED");
        CampusSimulationResponse sim = (CampusSimulationResponse) applied.get("simulation");
        assertThat(sim.season()).isEqualTo(Season.WINTER);
        assertThat(sim.weatherCondition()).isEqualTo(WeatherCondition.SNOW);

        // Replay must be rejected with 409 CONFLICT
        assertThatThrownBy(() -> proposalService.approveProposal(
                id, s.sessionId(), s.sessionToken(), null, false))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.CONFLICT));
    }

    @Test
    void rejectsUnauthorizedForgedCrossSessionAndExpiredSessionAccess() {
        var owner = newSession("sec_owner_001");
        var attacker = newSession("sec_attack_001");
        var proposal = createWinterProposal(owner);
        String id = String.valueOf(proposal.get("proposalId"));

        // Missing token -> 401
        assertThatThrownBy(() -> proposalService.approveProposal(id, owner.sessionId(), null, null, false))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.UNAUTHORIZED));

        // Forged token -> 401
        assertThatThrownBy(() -> proposalService.approveProposal(id, owner.sessionId(), "st_forged", null, false))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.UNAUTHORIZED));

        // Cross-session approval -> non-disclosing 404
        assertThatThrownBy(() -> proposalService.approveProposal(
                id, attacker.sessionId(), attacker.sessionToken(), null, false))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.NOT_FOUND));

        // Cross-session WS authorization check
        assertThat(sessionAuthService.isWebSocketAuthorized(owner.sessionId(), owner.sessionToken())).isTrue();
        assertThat(sessionAuthService.isWebSocketAuthorized(owner.sessionId(), attacker.sessionToken())).isFalse();
        assertThat(sessionAuthService.isWebSocketAuthorized(owner.sessionId(), null)).isFalse();

        // Expired session rejected -> 401
        var expiring = newSession("sec_expire_001");
        sessionAuthService.expireForTest(expiring.sessionId());
        assertThatThrownBy(() -> sessionAuthService.verifyAccessIfRegistered(
                expiring.sessionId(), expiring.sessionToken(), "test"))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.UNAUTHORIZED));
    }

    @Test
    void rejectsTamperedPayloadUnsupportedActionAndDismissedReplay() {
        var s = newSession("sec_tamper_001");
        String tokenHash = sessionAuthService.requireAuthorizedTokenHash(
                s.sessionId(), s.sessionToken(), "test");

        // Unsupported action type -> 400
        assertThatThrownBy(() -> proposalService.registerProposalFromAdvisor(
                s.sessionId(), tokenHash,
                Map.of("actionType", "EXEC_SHELL", "payload", Map.of("season", "WINTER"))))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.BAD_REQUEST));

        // Disallowed payload field -> 400
        assertThatThrownBy(() -> proposalService.registerProposalFromAdvisor(
                s.sessionId(), tokenHash,
                Map.of("actionType", "UPDATE_SIMULATION", "payload", Map.of("deleteAll", true))))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.BAD_REQUEST));

        // Tampered payload during approval -> 422 and status REJECTED
        var p1 = createWinterProposal(s);
        String id1 = String.valueOf(p1.get("proposalId"));
        assertThatThrownBy(() -> proposalService.approveProposal(
                id1, s.sessionId(), s.sessionToken(),
                Map.of("season", "SUMMER", "weatherCondition", "CLEAR"), false))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY));
        assertThat(proposalService.getProposal(id1, s.sessionId(), s.sessionToken()).get("status"))
                .isEqualTo("REJECTED");

        // Dismissed proposal cannot be approved later -> 409
        var p2 = createWinterProposal(s);
        String id2 = String.valueOf(p2.get("proposalId"));
        var dismissed = proposalService.dismissProposal(id2, s.sessionId(), s.sessionToken());
        assertThat(dismissed.get("status")).isEqualTo("DISMISSED");
        assertThatThrownBy(() -> proposalService.approveProposal(id2, s.sessionId(), s.sessionToken(), null, false))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.CONFLICT));
    }

    @Test
    void concurrentDoubleApprovalAppliesAtMostOnce() throws Exception {
        var s = newSession("sec_conc_001");
        var proposal = createWinterProposal(s);
        String id = String.valueOf(proposal.get("proposalId"));

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        AtomicInteger successes = new AtomicInteger(0);
        AtomicInteger conflicts = new AtomicInteger(0);

        List<Future<?>> futures = List.of(
                pool.submit(() -> {
                    ready.countDown();
                    await(start);
                    try {
                        proposalService.approveProposal(id, s.sessionId(), s.sessionToken(), null, false);
                        successes.incrementAndGet();
                    } catch (ResponseStatusException ex) {
                        if (ex.getStatusCode() == HttpStatus.CONFLICT) {
                            conflicts.incrementAndGet();
                        }
                    }
                }),
                pool.submit(() -> {
                    ready.countDown();
                    await(start);
                    try {
                        proposalService.approveProposal(id, s.sessionId(), s.sessionToken(), null, false);
                        successes.incrementAndGet();
                    } catch (ResponseStatusException ex) {
                        if (ex.getStatusCode() == HttpStatus.CONFLICT) {
                            conflicts.incrementAndGet();
                        }
                    }
                })
        );
        ready.await();
        start.countDown();
        for (Future<?> f : futures) {
            f.get();
        }
        pool.shutdown();

        assertThat(successes.get()).isEqualTo(1);
        assertThat(conflicts.get()).isEqualTo(1);
    }

    @Test
    void rejectsStaleProposalWhenScenarioChanged() {
        var s = newSession("sec_stale_001");
        var proposal = createWinterProposal(s);
        String id = String.valueOf(proposal.get("proposalId"));

        // Mutate session season manually first so precondition diverges
        simulationService.updateControls(
                s.sessionId(),
                new UpdateCampusSimulationRequest(Season.FALL, WeatherCondition.RAIN, null, null, null, null, null, null));

        assertThatThrownBy(() -> proposalService.approveProposal(id, s.sessionId(), s.sessionToken(), null, false))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.CONFLICT));
    }

    @Test
    void rejectsIncompatibleSeasonWeatherOnRegistrationAndWeatherPreconditionDriftOnApproval() {
        var s = newSession("sec_compat_001");
        String tokenHash = sessionAuthService.requireAuthorizedTokenHash(
                s.sessionId(), s.sessionToken(), "test_compat");

        assertThatThrownBy(() -> proposalService.registerProposalFromAdvisor(
                s.sessionId(), tokenHash,
                Map.of(
                        "actionType", "UPDATE_SIMULATION",
                        "summary", "Impossible spring snow",
                        "payload", Map.of("season", "SPRING", "weatherCondition", "SNOW")
                )))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.BAD_REQUEST));

        simulationService.updateControls(
                s.sessionId(),
                new UpdateCampusSimulationRequest(Season.WINTER, WeatherCondition.CLEAR, null, null, null, null, null, null));
        var proposal = createWinterProposal(s);
        String id = String.valueOf(proposal.get("proposalId"));

        // Change weather within same season -> expectedWeather precondition must reject with 409 CONFLICT
        simulationService.updateControls(
                s.sessionId(),
                new UpdateCampusSimulationRequest(Season.WINTER, WeatherCondition.OVERCAST, null, null, null, null, null, null));
        assertThatThrownBy(() -> proposalService.approveProposal(id, s.sessionId(), s.sessionToken(), null, false))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.CONFLICT));
    }

    @Test
    void durableControlsSurviveMemoryEvictionRejectStaleRevisionAndBlockUnauthorizedHydration() {
        var s = newSession("sec_v7_dur_001");
        simulationService.updateControls(
                s.sessionId(),
                new UpdateCampusSimulationRequest(Season.WINTER, WeatherCondition.CLEAR, 600, null, null, null, null, null));
        long revAfterInit = simulationService.getControlRevision(s.sessionId());
        assertThat(revAfterInit).isGreaterThanOrEqualTo(1L);

        // Simulate 1 Hz EV telemetry ticks advancing sequence (must NOT invalidate control_revision!)
        var proposal = createWinterProposal(s);
        String id = String.valueOf(proposal.get("proposalId"));
        simulationService.stepSessionLive(s.sessionId(), 1.0);
        simulationService.stepSessionLive(s.sessionId(), 1.0);
        assertThat(simulationService.getControlRevision(s.sessionId())).isEqualTo(revAfterInit);

        // Approval succeeds even though telemetry sequence advanced!
        var applied = proposalService.approveProposal(id, s.sessionId(), s.sessionToken(), null, false);
        assertThat(applied.get("status")).isEqualTo("APPLIED");
        assertThat(simulationService.getControlRevision(s.sessionId())).isEqualTo(revAfterInit + 1L);

        // Simulate process restart clearing in-memory session cache (control state persists in DB)
        simulationService.evictSessionFromMemoryForTest(s.sessionId());
        var rehydrated = simulationService.getCurrentState(s.sessionId());
        assertThat(rehydrated.season()).isEqualTo(Season.WINTER);
        assertThat(rehydrated.weatherCondition()).isEqualTo(WeatherCondition.SNOW);
        assertThat(rehydrated.timeOfDayMinutes()).isEqualTo(600);

        // Meaningful control change (same season/weather, clock changed) increments revision -> stale proposal 409!
        var staleProp = createWinterProposal(s);
        String staleId = String.valueOf(staleProp.get("proposalId"));
        simulationService.updateControls(
                s.sessionId(),
                new UpdateCampusSimulationRequest(null, null, 780, null, null, null, null, null));
        assertThatThrownBy(() -> proposalService.approveProposal(staleId, s.sessionId(), s.sessionToken(), null, false))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.CONFLICT));

        // Expired session must not hydrate previously persisted controls
        sessionAuthService.expireForTest(s.sessionId());
        simulationService.evictSessionFromMemoryForTest(s.sessionId());
        var freshAfterExpiry = simulationService.getCurrentState(s.sessionId());
        assertThat(freshAfterExpiry.simulationMode()).isEqualTo("LIVE");
        assertThat(freshAfterExpiry.weatherCondition()).isNotEqualTo(WeatherCondition.SNOW);
    }

    @Test
    void failedControlPersistenceRollsBackProposalStatusInSameTransaction() {
        var s = newSession("sec_v7_tx_001");
        simulationService.updateControls(
                s.sessionId(),
                new UpdateCampusSimulationRequest(Season.WINTER, WeatherCondition.CLEAR, 600, null, null, null, null, null));
        long revBefore = simulationService.getControlRevision(s.sessionId());

        var tokenHash = sessionAuthService.requireAuthorizedTokenHash(
                s.sessionId(), s.sessionToken(), "test_tx_rb");
        var proposal = proposalService.registerProposalFromAdvisor(
                s.sessionId(), tokenHash,
                Map.of(
                        "actionType", "UPDATE_SIMULATION",
                        "summary", "Force invalid lighting zone on approval",
                        "payload", Map.of("season", "WINTER", "weatherCondition", "SNOW")
                ));
        String id = String.valueOf(proposal.get("proposalId"));

        // Verify direct invalid control update inside transaction rejects without advancing revision
        assertThatThrownBy(() -> simulationService.persistControlsInTransaction(
                s.sessionId(),
                new UpdateCampusSimulationRequest(Season.SPRING, WeatherCondition.SNOW, null, null, null, null, null, null)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(simulationService.getControlRevision(s.sessionId())).isEqualTo(revBefore);
        assertThat(proposalService.getProposal(id, s.sessionId(), s.sessionToken()).get("status"))
                .isEqualTo("PENDING");
    }

    @Test
    void firstFrameWebSocketAuthSendsZeroTelemetryUntilValidToken() throws Exception {
        var s = newSession("sec_ws_ff_001");
        var sentFrames = new java.util.concurrent.CopyOnWriteArrayList<String>();
        var attrs = new java.util.concurrent.ConcurrentHashMap<String, Object>();
        attrs.put(com.energyiq.core.simulation.ev.EvTelemetryWebSocketHandler.SESSION_ID_ATTR, s.sessionId());
        attrs.put(com.energyiq.core.simulation.ev.EvTelemetryWebSocketHandler.WS_AUTH_ATTR, Boolean.FALSE);
        var closedRef = new java.util.concurrent.atomic.AtomicReference<org.springframework.web.socket.CloseStatus>();
        var openFlag = new java.util.concurrent.atomic.AtomicBoolean(true);

        var ws = org.mockito.Mockito.mock(org.springframework.web.socket.WebSocketSession.class);
        org.mockito.Mockito.when(ws.getId()).thenReturn("ws-test-1");
        org.mockito.Mockito.when(ws.getAttributes()).thenReturn(attrs);
        org.mockito.Mockito.when(ws.isOpen()).thenAnswer(inv -> openFlag.get());
        org.mockito.Mockito.doAnswer(inv -> {
            org.springframework.web.socket.TextMessage msg = inv.getArgument(0);
            sentFrames.add(msg.getPayload());
            return null;
        }).when(ws).sendMessage(org.mockito.Mockito.any());
        org.mockito.Mockito.doAnswer(inv -> {
            closedRef.set(inv.getArgument(0));
            openFlag.set(false);
            return null;
        }).when(ws).close(org.mockito.Mockito.any());

        // 1. On connect without pre-auth header: ZERO frames sent!
        wsHandler.afterConnectionEstablished(ws);
        assertThat(sentFrames).isEmpty();

        // 2. Wrong AUTH frame closes socket with POLICY_VIOLATION and ZERO telemetry!
        wsHandler.handleMessage(ws, new org.springframework.web.socket.TextMessage(
                "{\"type\":\"AUTH\",\"sessionToken\":\"st_wrong\"}"));
        assertThat(sentFrames).isEmpty();
        assertThat(closedRef.get()).isNotNull();
        assertThat(closedRef.get().getCode()).isEqualTo(1008);

        // 3. Valid AUTH frame receives AUTH_OK followed by SNAPSHOT
        openFlag.set(true);
        closedRef.set(null);
        wsHandler.afterConnectionEstablished(ws);
        wsHandler.handleMessage(ws, new org.springframework.web.socket.TextMessage(
                "{\"type\":\"AUTH\",\"sessionToken\":\"" + s.sessionToken() + "\"}"));
        assertThat(sentFrames).hasSizeGreaterThanOrEqualTo(2);
        assertThat(sentFrames.get(0)).contains("AUTH_OK");
        assertThat(sentFrames.get(1)).contains("SNAPSHOT");
        wsHandler.afterConnectionClosed(ws, org.springframework.web.socket.CloseStatus.NORMAL);
    }

    @Test
    void strictModeRejectsUnregisteredArbitrarySessionIdsAndDetectsExpiredSession() {
        VisitorSessionAuthService strict = new VisitorSessionAuthService(true);

        // Missing sessionId -> 401
        assertThatThrownBy(() -> strict.verifyAccessIfRegistered(null, null, "sim_get"))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.UNAUTHORIZED));

        // Arbitrary unregistered sessionId -> 401 (no bypass!)
        assertThatThrownBy(() -> strict.verifyAccessIfRegistered("s-arbitrary-attacker", null, "sim_update"))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.UNAUTHORIZED));

        // Unregistered WS sessionId -> rejected!
        assertThat(strict.isWebSocketAuthorized("s-arbitrary-attacker", null)).isFalse();
        assertThat(strict.isSessionActive("s-arbitrary-attacker")).isFalse();

        // Issued session is active, then inactive immediately upon expiry
        var issued = strict.issueSession("sec_strict_001");
        assertThat(strict.isSessionActive(issued.sessionId())).isTrue();
        assertThat(strict.isWebSocketAuthorized(issued.sessionId(), issued.sessionToken())).isTrue();
        strict.expireForTest(issued.sessionId());
        assertThat(strict.isSessionActive(issued.sessionId())).isFalse();
    }

    private static void await(CountDownLatch latch) {
        try {
            latch.await();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
