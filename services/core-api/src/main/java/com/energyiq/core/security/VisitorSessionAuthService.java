package com.energyiq.core.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HexFormat;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

/**
 * Issues and validates opaque CSPRNG visitor session credentials distinct from public X-Session-Id.
 * Only SHA-256 hashes of session tokens are retained in memory; raw tokens are never logged.
 */
@Service
public class VisitorSessionAuthService {
    public static final String SESSION_ID_HEADER = "X-Session-Id";
    public static final String SESSION_TOKEN_HEADER = "X-Session-Token";
    private static final Duration SESSION_TTL = Duration.ofHours(2);
    private static final int MAX_ACTIVE_SESSIONS = 500;
    private static final int MAX_SESSION_ISSUES_PER_MINUTE = 30;
    private static final Pattern SESSION_ID_PATTERN = Pattern.compile("^[a-zA-Z0-9_-]{8,64}$");

    private static final Logger log = LoggerFactory.getLogger(VisitorSessionAuthService.class);
    private final SecureRandom secureRandom = new SecureRandom();
    private final Map<String, SessionRecord> sessions = new ConcurrentHashMap<>();
    private final Deque<Instant> recentIssues = new ArrayDeque<>();
    private final boolean requireSessionToken;

    @Autowired
    public VisitorSessionAuthService(
            @Value("${energyiq.security.require-session-token:true}") boolean requireSessionToken
    ) {
        this.requireSessionToken = requireSessionToken;
    }

    public boolean isRequireSessionToken() {
        return requireSessionToken;
    }

    public record IssuedSession(String sessionId, String sessionToken, Instant expiresAt) {}

    private record SessionRecord(String tokenHash, Instant createdAt, Instant expiresAt) {
        boolean isExpired(Instant now) {
            return !now.isBefore(expiresAt);
        }
    }

    public synchronized IssuedSession issueSession(String requestedSessionId) {
        Instant admissionTime = Instant.now();
        evictExpired(admissionTime);
        Instant windowStart = admissionTime.minusSeconds(60);
        while (!recentIssues.isEmpty() && !recentIssues.peekFirst().isAfter(windowStart)) {
            recentIssues.removeFirst();
        }
        if (recentIssues.size() >= MAX_SESSION_ISSUES_PER_MINUTE) {
            throw new ResponseStatusException(
                    HttpStatus.TOO_MANY_REQUESTS, "Visitor session issuance rate limit reached.");
        }
        if (sessions.size() >= MAX_ACTIVE_SESSIONS) {
            log.warn("SECURITY_EVENT=SESSION_CAPACITY_LIMIT active={}", sessions.size());
            throw new ResponseStatusException(
                    HttpStatus.TOO_MANY_REQUESTS, "Active visitor session limit reached.");
        }
        String sessionId = (requestedSessionId != null && SESSION_ID_PATTERN.matcher(requestedSessionId).matches())
                ? requestedSessionId
                : "sess_" + randomHex(12);

        // Do not allow re-issuing credentials over an active registered session
        SessionRecord existing = sessions.get(sessionId);
        if (existing != null && !existing.isExpired(Instant.now())) {
            log.warn("SECURITY_EVENT=SESSION_ID_COLLISION_REJECTED");
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "Session identifier is already registered.");
        }

        String rawToken = "st_" + randomHex(32);
        Instant now = Instant.now();
        Instant expiresAt = now.plus(SESSION_TTL);
        sessions.put(sessionId, new SessionRecord(sha256Hex(rawToken), now, expiresAt));
        recentIssues.addLast(now);
        return new IssuedSession(sessionId, rawToken, expiresAt);
    }

    /**
     * Validates session ownership. When requireSessionToken=true (default runtime mode),
     * unregistered/arbitrary X-Session-Id values and missing/wrong/expired tokens are rejected.
     */
    public synchronized void verifyAccessIfRegistered(String sessionId, String sessionToken, String context) {
        if (sessionId == null || sessionId.isBlank()) {
            if (requireSessionToken) {
                log.warn("SECURITY_EVENT=SESSION_ID_MISSING context={}", context);
                throw new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED, "Authorized session credential is required.");
            }
            return;
        }
        SessionRecord record = sessions.get(sessionId);
        if (record == null) {
            if (requireSessionToken) {
                log.warn("SECURITY_EVENT=SESSION_UNREGISTERED_REJECTED context={}", context);
                throw new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED, "Invalid or expired session credential.");
            }
            return;
        }
        Instant now = Instant.now();
        if (record.isExpired(now)) {
            sessions.remove(sessionId);
            log.warn("SECURITY_EVENT=SESSION_EXPIRED context={}", context);
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED, "Session credential has expired.");
        }
        if (sessionToken == null || sessionToken.isBlank() || !constantTimeEquals(record.tokenHash(), sha256Hex(sessionToken))) {
            log.warn("SECURITY_EVENT=SESSION_AUTH_REJECTED context={}", context);
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED, "Invalid or missing session credential.");
        }
        // Slide expiration on valid authenticated activity
        sessions.put(sessionId, new SessionRecord(record.tokenHash(), record.createdAt(), now.plus(SESSION_TTL)));
    }

    /**
     * Strict check used by proposal creation, approval, dismissal, and read endpoints:
     * requires a registered, unexpired sessionId AND matching X-Session-Token.
     */
    public synchronized String requireAuthorizedTokenHash(String sessionId, String sessionToken, String context) {
        if (sessionId == null || sessionId.isBlank() || sessionToken == null || sessionToken.isBlank()) {
            log.warn("SECURITY_EVENT=SESSION_CREDENTIAL_MISSING context={}", context);
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED, "Authorized session credential is required.");
        }
        SessionRecord record = sessions.get(sessionId);
        Instant now = Instant.now();
        if (record == null || record.isExpired(now)) {
            if (record != null) {
                sessions.remove(sessionId);
            }
            log.warn("SECURITY_EVENT=SESSION_NOT_AUTHORIZED context={}", context);
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED, "Invalid or expired session credential.");
        }
        String presentedHash = sha256Hex(sessionToken);
        if (!constantTimeEquals(record.tokenHash(), presentedHash)) {
            log.warn("SECURITY_EVENT=SESSION_TOKEN_MISMATCH context={}", context);
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED, "Invalid or expired session credential.");
        }
        sessions.put(sessionId, new SessionRecord(record.tokenHash(), record.createdAt(), now.plus(SESSION_TTL)));
        return presentedHash;
    }

    public synchronized boolean isWebSocketAuthorized(String sessionId, String sessionToken) {
        if (sessionId == null || sessionId.isBlank()) {
            return false;
        }
        SessionRecord record = sessions.get(sessionId);
        if (record == null) {
            if (requireSessionToken) {
                log.warn("SECURITY_EVENT=WS_SESSION_UNREGISTERED_REJECTED");
                return false;
            }
            return true;
        }
        if (record.isExpired(Instant.now())) {
            sessions.remove(sessionId);
            log.warn("SECURITY_EVENT=WS_SESSION_EXPIRED");
            return false;
        }
        boolean ok = sessionToken != null
                && !sessionToken.isBlank()
                && constantTimeEquals(record.tokenHash(), sha256Hex(sessionToken));
        if (!ok) {
            log.warn("SECURITY_EVENT=WS_SESSION_AUTH_REJECTED");
        }
        return ok;
    }

    /**
     * Checks whether a session remains active (not expired) for continuing WS telemetry delivery.
     */
    public synchronized boolean isSessionActive(String sessionId) {
        if (sessionId == null || sessionId.isBlank()) {
            return false;
        }
        SessionRecord record = sessions.get(sessionId);
        if (record == null) {
            return !requireSessionToken;
        }
        if (record.isExpired(Instant.now())) {
            sessions.remove(sessionId);
            log.warn("SECURITY_EVENT=WS_SESSION_EXPIRED_CLOSED");
            return false;
        }
        return true;
    }

    /**
     * Returns the SHA-256 hash of a registered, unexpired session credential (internal Java use only).
     */
    public synchronized String getRegisteredTokenHash(String sessionId) {
        if (sessionId == null || sessionId.isBlank()) {
            return null;
        }
        SessionRecord record = sessions.get(sessionId);
        if (record == null || record.isExpired(Instant.now())) {
            return null;
        }
        return record.tokenHash();
    }

    /**
     * Returns the expiration timestamp of a registered session, or a default TTL from now when unregistered.
     */
    public synchronized Instant getSessionExpiresAtOrDefault(String sessionId) {
        if (sessionId != null && !sessionId.isBlank()) {
            SessionRecord record = sessions.get(sessionId);
            if (record != null && !record.isExpired(Instant.now())) {
                return record.expiresAt();
            }
        }
        return Instant.now().plus(SESSION_TTL);
    }

    public synchronized void expireForTest(String sessionId) {
        SessionRecord record = sessions.get(sessionId);
        if (record != null) {
            sessions.put(sessionId, new SessionRecord(record.tokenHash(), record.createdAt(), Instant.now().minusSeconds(1)));
        }
    }

    public static String sha256Hex(String value) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }

    public static boolean constantTimeEquals(String a, String b) {
        if (a == null || b == null) {
            return false;
        }
        return MessageDigest.isEqual(
                a.getBytes(StandardCharsets.UTF_8),
                b.getBytes(StandardCharsets.UTF_8));
    }

    private void evictExpired(Instant now) {
        sessions.entrySet().removeIf(entry -> entry.getValue().isExpired(now));
    }

    private String randomHex(int numBytes) {
        byte[] bytes = new byte[numBytes];
        secureRandom.nextBytes(bytes);
        return HexFormat.of().formatHex(bytes);
    }
}
