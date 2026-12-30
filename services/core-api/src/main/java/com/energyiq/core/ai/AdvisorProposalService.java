package com.energyiq.core.ai;

import com.energyiq.core.security.VisitorSessionAuthService;
import com.energyiq.core.simulation.CampusSimulationDtos.CampusSimulationResponse;
import com.energyiq.core.simulation.CampusSimulationDtos.UpdateCampusSimulationRequest;
import com.energyiq.core.simulation.CampusSimulationService;
import com.energyiq.core.simulation.LightingDemandCalculator.EffectiveMode;
import com.energyiq.core.simulation.SeasonalProfileCalculator;
import com.energyiq.core.simulation.SeasonalProfileCalculator.Season;
import com.energyiq.core.simulation.SeasonalProfileCalculator.WeatherCondition;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.server.ResponseStatusException;

/**
 * Authoritative server-managed lifecycle for Advisor-originated simulation action proposals.
 * Enforces ownership, allowlisted fields, payload SHA-256 integrity, TTL expiry, preconditions,
 * and atomic single-use transitions backed by PostgreSQL (H2 in unit tests).
 */
@Service
public class AdvisorProposalService {
    public static final String ALLOWED_ACTION_TYPE = "UPDATE_SIMULATION";
    private static final Duration PROPOSAL_TTL = Duration.ofMinutes(10);
    private static final Set<String> ALLOWED_FIELDS = Set.of(
            "season", "weatherCondition", "timeOfDayMinutes", "lightingMode"
    );

    private static final Logger log = LoggerFactory.getLogger(AdvisorProposalService.class);
    private final SecureRandom secureRandom = new SecureRandom();
    private final AdvisorProposalRepository repository;
    private final CampusSimulationService simulationService;
    private final VisitorSessionAuthService sessionAuthService;
    private final ObjectMapper objectMapper;

    public AdvisorProposalService(
            AdvisorProposalRepository repository,
            CampusSimulationService simulationService,
            VisitorSessionAuthService sessionAuthService,
            ObjectMapper objectMapper
    ) {
        this.repository = repository;
        this.simulationService = simulationService;
        this.sessionAuthService = sessionAuthService;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public Map<String, Object> registerProposalFromAdvisor(
            String sessionId,
            String sessionTokenHash,
            Map<String, Object> rawProposal
    ) {
        Object actionTypeObj = rawProposal.getOrDefault("actionType", ALLOWED_ACTION_TYPE);
        String actionType = String.valueOf(actionTypeObj);
        if (!ALLOWED_ACTION_TYPE.equals(actionType)) {
            log.warn("SECURITY_EVENT=PROPOSAL_UNSUPPORTED_ACTION action={}", actionType);
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported proposal action.");
        }

        Object rawPayloadObj = rawProposal.get("payload");
        if (!(rawPayloadObj instanceof Map<?, ?> rawMap) || rawMap.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Proposal payload is required.");
        }

        TreeMap<String, Object> canonical = canonicalizeAndValidate(rawMap);
        String canonicalJson = toJson(canonical);
        String payloadHash = VisitorSessionAuthService.sha256Hex(canonicalJson);

        CampusSimulationResponse current = simulationService.getCurrentState(sessionId);
        validateMergedSeasonWeather(canonical, current);
        long currentControlRev = simulationService.getControlRevision(sessionId);
        Instant now = Instant.now();
        Instant expiresAt = now.plus(PROPOSAL_TTL);
        String proposalId = "prop-" + randomHex(16);
        String summary = String.valueOf(rawProposal.getOrDefault(
                "summary", "Proposed campus scenario update. Requires explicit owner approval."));

        AdvisorProposalEntity entity = new AdvisorProposalEntity(
                proposalId,
                sessionId,
                sessionTokenHash,
                ALLOWED_ACTION_TYPE,
                canonicalJson,
                payloadHash,
                AdvisorProposalEntity.STATUS_PENDING,
                current.sequence(),
                current.season().name(),
                current.weatherCondition().name(),
                summary.length() > 490 ? summary.substring(0, 490) : summary,
                now,
                expiresAt
        );
        entity.setExpectedControlRevision(currentControlRev);
        repository.save(entity);
        return toClientDto(entity, canonical);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getProposal(String proposalId, String sessionId, String sessionToken) {
        String tokenHash = sessionAuthService.requireAuthorizedTokenHash(sessionId, sessionToken, "proposal_get");
        AdvisorProposalEntity entity = loadOwnedProposal(proposalId, sessionId, tokenHash);
        Map<String, Object> payload = fromJson(entity.getCanonicalPayload());
        return toClientDto(entity, payload);
    }

    @Transactional(noRollbackFor = ResponseStatusException.class)
    public Map<String, Object> approveProposal(
            String proposalId,
            String sessionId,
            String sessionToken,
            Map<String, Object> suppliedPayload,
            boolean strictSequence
    ) {
        String tokenHash = sessionAuthService.requireAuthorizedTokenHash(sessionId, sessionToken, "proposal_approve");
        AdvisorProposalEntity entity = loadOwnedProposal(proposalId, sessionId, tokenHash);
        Instant now = Instant.now();

        if (!AdvisorProposalEntity.STATUS_PENDING.equals(entity.getStatus())) {
            log.warn("SECURITY_EVENT=PROPOSAL_REPLAY_REJECTED id={} status={}", proposalId, entity.getStatus());
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "Proposal has already been processed (" + entity.getStatus() + ").");
        }

        if (!now.isBefore(entity.getExpiresAt())) {
            repository.markExpiredIfPending(proposalId, now);
            log.warn("SECURITY_EVENT=PROPOSAL_EXPIRED id={}", proposalId);
            throw new ResponseStatusException(HttpStatus.GONE, "Proposal has expired.");
        }

        // Verify payload integrity if client supplied a payload copy
        if (suppliedPayload != null && !suppliedPayload.isEmpty()) {
            try {
                TreeMap<String, Object> canonicalSupplied = canonicalizeAndValidate(suppliedPayload);
                String suppliedHash = VisitorSessionAuthService.sha256Hex(toJson(canonicalSupplied));
                if (!VisitorSessionAuthService.constantTimeEquals(entity.getPayloadSha256(), suppliedHash)) {
                    repository.markRejectedIfPending(proposalId, now, "Payload integrity mismatch.");
                    log.warn("SECURITY_EVENT=PROPOSAL_TAMPER_REJECTED id={}", proposalId);
                    throw new ResponseStatusException(
                            HttpStatus.UNPROCESSABLE_ENTITY, "Proposal payload does not match server record.");
                }
            } catch (ResponseStatusException ex) {
                repository.markRejectedIfPending(proposalId, now, "Invalid payload supplied during approval.");
                throw ex;
            }
        }

        // Check scenario freshness against meaningful control_revision (independent of 1 Hz EV sequence ticker).
        // strictSequence remains opt-in for callers that explicitly require exact telemetry sequence parity.
        CampusSimulationResponse current = simulationService.getCurrentState(sessionId);
        long currentControlRev = simulationService.getControlRevision(sessionId);
        if (entity.getExpectedControlRevision() != null
                && entity.getExpectedControlRevision().longValue() != currentControlRev) {
            log.warn("SECURITY_EVENT=PROPOSAL_REVISION_CONFLICT id={} expected={} actual={}",
                    proposalId, entity.getExpectedControlRevision(), currentControlRev);
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "Proposal is stale; campus controls changed since proposal creation.");
        }
        if (strictSequence && current.sequence() != entity.getExpectedSequence()) {
            repository.markRejectedIfPending(proposalId, now, "Simulation sequence precondition failed.");
            log.warn("SECURITY_EVENT=PROPOSAL_STALE_REJECTED id={}", proposalId);
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Proposal is stale; simulation state changed.");
        }
        if (entity.getExpectedSeason() != null && !entity.getExpectedSeason().equals(current.season().name())) {
            log.warn("SECURITY_EVENT=PROPOSAL_PRECONDITION_CONFLICT id={}", proposalId);
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "Proposal is stale; campus season changed since proposal creation.");
        }
        if (entity.getExpectedWeather() != null && !entity.getExpectedWeather().equals(current.weatherCondition().name())) {
            log.warn("SECURITY_EVENT=PROPOSAL_WEATHER_PRECONDITION_CONFLICT id={}", proposalId);
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "Proposal is stale; campus weather changed since proposal creation.");
        }

        // Validate compatibility on approval against live state BEFORE transitioning the proposal row.
        Map<String, Object> canonical = fromJson(entity.getCanonicalPayload());
        validateMergedSeasonWeather(canonical, current);

        // SYS-03 Option A: Transition proposal row AND persist authoritative visitor_simulation_controls
        // inside the SAME database transaction. If either fails, PostgreSQL rolls back both atomically.
        int updated = repository.transitionIfPendingAndUnexpired(
                proposalId,
                AdvisorProposalEntity.STATUS_APPLIED,
                now,
                now,
                "Approved and applied by authorized visitor session."
        );
        if (updated == 0) {
            log.warn("SECURITY_EVENT=PROPOSAL_CONCURRENT_REPLAY id={}", proposalId);
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "Proposal has already been processed or expired.");
        }

        UpdateCampusSimulationRequest simReq = toSimulationUpdateRequest(canonical);
        CampusSimulationService.PersistedControlCommit commit =
                simulationService.persistControlsInTransaction(sessionId, simReq);

        // Refresh derived in-memory SessionState ONLY after DB commit succeeds.
        // Even if the process exits before afterCommit runs, the next read detects db.controlRevision > mem.controlRevision
        // and re-hydrates directly from PostgreSQL—eliminating silent divergence.
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    simulationService.syncMemoryFromCommittedEntity(sessionId, commit.entity(), commit.scenarioChanged(), commit.envChanged());
                }
            });
        } else {
            simulationService.syncMemoryFromCommittedEntity(sessionId, commit.entity(), commit.scenarioChanged(), commit.envChanged());
        }
        CampusSimulationResponse updatedSim = simulationService.evaluateCommittedEntity(sessionId, commit.entity());

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("proposalId", proposalId);
        result.put("status", AdvisorProposalEntity.STATUS_APPLIED);
        result.put("decidedAt", now.toString());
        result.put("payload", canonical);
        result.put("simulation", updatedSim);
        return result;
    }

    @Transactional(noRollbackFor = ResponseStatusException.class)
    public Map<String, Object> dismissProposal(String proposalId, String sessionId, String sessionToken) {
        String tokenHash = sessionAuthService.requireAuthorizedTokenHash(sessionId, sessionToken, "proposal_dismiss");
        AdvisorProposalEntity entity = loadOwnedProposal(proposalId, sessionId, tokenHash);
        Instant now = Instant.now();

        if (!AdvisorProposalEntity.STATUS_PENDING.equals(entity.getStatus())) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "Proposal has already been processed (" + entity.getStatus() + ").");
        }
        if (!now.isBefore(entity.getExpiresAt())) {
            repository.markExpiredIfPending(proposalId, now);
            throw new ResponseStatusException(HttpStatus.GONE, "Proposal has expired.");
        }

        int updated = repository.transitionIfPendingAndUnexpired(
                proposalId,
                AdvisorProposalEntity.STATUS_DISMISSED,
                now,
                now,
                "Dismissed by authorized visitor session."
        );
        if (updated == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Proposal has already been processed.");
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("proposalId", proposalId);
        result.put("status", AdvisorProposalEntity.STATUS_DISMISSED);
        result.put("decidedAt", now.toString());
        return result;
    }

    private AdvisorProposalEntity loadOwnedProposal(String proposalId, String sessionId, String tokenHash) {
        AdvisorProposalEntity entity = repository.findById(proposalId).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Proposal not found."));
        boolean sameSession = VisitorSessionAuthService.constantTimeEquals(entity.getSessionId(), sessionId);
        boolean sameToken = VisitorSessionAuthService.constantTimeEquals(entity.getSessionTokenHash(), tokenHash);
        if (!sameSession || !sameToken) {
            log.warn("SECURITY_EVENT=PROPOSAL_CROSS_SESSION_REJECTED");
            // Non-disclosing response: do not reveal whether another visitor owns this ID
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Proposal not found.");
        }
        return entity;
    }

    private TreeMap<String, Object> canonicalizeAndValidate(Map<?, ?> rawMap) {
        TreeMap<String, Object> canonical = new TreeMap<>();
        for (Map.Entry<?, ?> entry : rawMap.entrySet()) {
            String key = String.valueOf(entry.getKey());
            if (!ALLOWED_FIELDS.contains(key)) {
                log.warn("SECURITY_EVENT=PROPOSAL_DISALLOWED_FIELD field={}", key);
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "Unsupported proposal field: " + key);
            }
            Object val = entry.getValue();
            switch (key) {
                case "season" -> canonical.put(key, Season.valueOf(String.valueOf(val).toUpperCase()).name());
                case "weatherCondition" ->
                        canonical.put(key, WeatherCondition.valueOf(String.valueOf(val).toUpperCase()).name());
                case "lightingMode" ->
                        canonical.put(key, EffectiveMode.valueOf(String.valueOf(val).toUpperCase()).name());
                case "timeOfDayMinutes" -> {
                    int mins = Integer.parseInt(String.valueOf(val));
                    if (mins < 0 || mins > 1439) {
                        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "timeOfDayMinutes out of range.");
                    }
                    canonical.put(key, mins);
                }
                default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported field.");
            }
        }
        return canonical;
    }

    private void validateMergedSeasonWeather(Map<String, ?> canonical, CampusSimulationResponse current) {
        Season effectiveSeason = canonical.containsKey("season")
                ? Season.valueOf(String.valueOf(canonical.get("season")))
                : current.season();
        WeatherCondition effectiveWeather = canonical.containsKey("weatherCondition")
                ? WeatherCondition.valueOf(String.valueOf(canonical.get("weatherCondition")))
                : current.weatherCondition();
        try {
            SeasonalProfileCalculator.validateSeasonWeather(effectiveSeason, effectiveWeather);
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, ex.getMessage());
        }
    }

    private UpdateCampusSimulationRequest toSimulationUpdateRequest(Map<String, Object> canonical) {
        Season season = canonical.containsKey("season")
                ? Season.valueOf(String.valueOf(canonical.get("season"))) : null;
        WeatherCondition weather = canonical.containsKey("weatherCondition")
                ? WeatherCondition.valueOf(String.valueOf(canonical.get("weatherCondition"))) : null;
        Integer timeOfDay = canonical.containsKey("timeOfDayMinutes")
                ? ((Number) canonical.get("timeOfDayMinutes")).intValue() : null;
        EffectiveMode lightingMode = canonical.containsKey("lightingMode")
                ? EffectiveMode.valueOf(String.valueOf(canonical.get("lightingMode"))) : null;
        return new UpdateCampusSimulationRequest(
                season, weather, timeOfDay, null, lightingMode, null, null, null
        );
    }

    private Map<String, Object> toClientDto(AdvisorProposalEntity e, Map<String, Object> payload) {
        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("proposalId", e.getProposalId());
        dto.put("actionType", e.getActionType());
        dto.put("requiresConfirmation", true);
        dto.put("mutatesState", false);
        dto.put("status", e.getStatus());
        dto.put("summary", e.getSummary());
        dto.put("payload", payload);
        dto.put("payloadSha256", e.getPayloadSha256());
        dto.put("expectedSequence", e.getExpectedSequence());
        dto.put("expectedControlRevision", e.getExpectedControlRevision());
        dto.put("createdAt", e.getCreatedAt().toString());
        dto.put("expiresAt", e.getExpiresAt().toString());
        dto.put("provenance", "OPTIMIZED_RECOMMENDATION");
        return dto;
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Failed to serialize proposal payload", ex);
        }
    }

    private Map<String, Object> fromJson(String json) {
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Failed to deserialize proposal payload", ex);
        }
    }

    private String randomHex(int numBytes) {
        byte[] bytes = new byte[numBytes];
        secureRandom.nextBytes(bytes);
        return HexFormat.of().formatHex(bytes);
    }
}
