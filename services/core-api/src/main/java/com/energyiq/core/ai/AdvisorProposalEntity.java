package com.energyiq.core.ai;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "advisor_action_proposals")
public class AdvisorProposalEntity {
    public static final String STATUS_PENDING = "PENDING";
    public static final String STATUS_APPLIED = "APPLIED";
    public static final String STATUS_DISMISSED = "DISMISSED";
    public static final String STATUS_EXPIRED = "EXPIRED";
    public static final String STATUS_REJECTED = "REJECTED";

    @Id
    @Column(name = "proposal_id", nullable = false, length = 64)
    private String proposalId;

    @Column(name = "session_id", nullable = false, length = 128)
    private String sessionId;

    @Column(name = "session_token_hash", nullable = false, length = 64)
    private String sessionTokenHash;

    @Column(name = "action_type", nullable = false, length = 64)
    private String actionType;

    @Column(name = "canonical_payload", nullable = false, columnDefinition = "TEXT")
    private String canonicalPayload;

    @Column(name = "payload_sha256", nullable = false, length = 64)
    private String payloadSha256;

    @Column(name = "status", nullable = false, length = 16)
    private String status;

    @Column(name = "expected_sequence", nullable = false)
    private long expectedSequence;

    @Column(name = "expected_control_revision")
    private Long expectedControlRevision;

    @Column(name = "expected_season", length = 16)
    private String expectedSeason;

    @Column(name = "expected_weather", length = 24)
    private String expectedWeather;

    @Column(name = "summary", nullable = false, length = 500)
    private String summary;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "decided_at")
    private Instant decidedAt;

    @Column(name = "audit_note", length = 500)
    private String auditNote;

    protected AdvisorProposalEntity() {}

    public AdvisorProposalEntity(
            String proposalId,
            String sessionId,
            String sessionTokenHash,
            String actionType,
            String canonicalPayload,
            String payloadSha256,
            String status,
            long expectedSequence,
            String expectedSeason,
            String expectedWeather,
            String summary,
            Instant createdAt,
            Instant expiresAt
    ) {
        this.proposalId = proposalId;
        this.sessionId = sessionId;
        this.sessionTokenHash = sessionTokenHash;
        this.actionType = actionType;
        this.canonicalPayload = canonicalPayload;
        this.payloadSha256 = payloadSha256;
        this.status = status;
        this.expectedSequence = expectedSequence;
        this.expectedSeason = expectedSeason;
        this.expectedWeather = expectedWeather;
        this.summary = summary;
        this.createdAt = createdAt;
        this.expiresAt = expiresAt;
    }

    public String getProposalId() { return proposalId; }
    public String getSessionId() { return sessionId; }
    public String getSessionTokenHash() { return sessionTokenHash; }
    public String getActionType() { return actionType; }
    public String getCanonicalPayload() { return canonicalPayload; }
    public String getPayloadSha256() { return payloadSha256; }
    public String getStatus() { return status; }
    public long getExpectedSequence() { return expectedSequence; }
    public Long getExpectedControlRevision() { return expectedControlRevision; }
    public void setExpectedControlRevision(Long expectedControlRevision) { this.expectedControlRevision = expectedControlRevision; }
    public String getExpectedSeason() { return expectedSeason; }
    public String getExpectedWeather() { return expectedWeather; }
    public String getSummary() { return summary; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getExpiresAt() { return expiresAt; }
    public Instant getDecidedAt() { return decidedAt; }
    public String getAuditNote() { return auditNote; }
}
