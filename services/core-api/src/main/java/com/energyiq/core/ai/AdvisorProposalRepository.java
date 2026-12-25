package com.energyiq.core.ai;

import java.time.Instant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

public interface AdvisorProposalRepository extends JpaRepository<AdvisorProposalEntity, String> {

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query("""
            UPDATE AdvisorProposalEntity p
               SET p.status = :nextStatus,
                   p.decidedAt = :decidedAt,
                   p.auditNote = :auditNote
             WHERE p.proposalId = :proposalId
               AND p.status = 'PENDING'
               AND p.expiresAt > :now
            """)
    int transitionIfPendingAndUnexpired(
            @Param("proposalId") String proposalId,
            @Param("nextStatus") String nextStatus,
            @Param("decidedAt") Instant decidedAt,
            @Param("now") Instant now,
            @Param("auditNote") String auditNote
    );

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query("""
            UPDATE AdvisorProposalEntity p
               SET p.status = 'EXPIRED',
                   p.decidedAt = :now,
                   p.auditNote = 'Proposal expired before decision.'
             WHERE p.proposalId = :proposalId
               AND p.status = 'PENDING'
            """)
    int markExpiredIfPending(@Param("proposalId") String proposalId, @Param("now") Instant now);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query("""
            UPDATE AdvisorProposalEntity p
               SET p.status = 'REJECTED',
                   p.decidedAt = :now,
                   p.auditNote = :auditNote
             WHERE p.proposalId = :proposalId
               AND p.status = 'PENDING'
            """)
    int markRejectedIfPending(
            @Param("proposalId") String proposalId,
            @Param("now") Instant now,
            @Param("auditNote") String auditNote
    );
}
