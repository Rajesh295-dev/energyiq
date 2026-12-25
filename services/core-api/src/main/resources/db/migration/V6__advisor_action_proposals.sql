-- Phase 8A: Server-enforced Advisor action proposal lifecycle (compatible with PostgreSQL 16 & H2 PG-mode)
CREATE TABLE advisor_action_proposals (
    proposal_id         VARCHAR(64) PRIMARY KEY,
    session_id          VARCHAR(128) NOT NULL,
    session_token_hash  VARCHAR(64) NOT NULL,
    action_type         VARCHAR(64) NOT NULL,
    canonical_payload   TEXT NOT NULL,
    payload_sha256      VARCHAR(64) NOT NULL,
    status              VARCHAR(16) NOT NULL,
    expected_sequence   BIGINT NOT NULL,
    expected_season     VARCHAR(16),
    expected_weather    VARCHAR(24),
    summary             VARCHAR(500) NOT NULL,
    created_at          TIMESTAMP WITH TIME ZONE NOT NULL,
    expires_at          TIMESTAMP WITH TIME ZONE NOT NULL,
    decided_at          TIMESTAMP WITH TIME ZONE,
    audit_note          VARCHAR(500)
);

CREATE INDEX idx_advisor_proposals_session_status
    ON advisor_action_proposals (session_id, status);

CREATE INDEX idx_advisor_proposals_expires_at
    ON advisor_action_proposals (expires_at);
