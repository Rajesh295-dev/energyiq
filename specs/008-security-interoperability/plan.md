# EnergyIQ — Phase 8A Implementation Plan (`008-security-interoperability`)

1. **G0 — Baseline & Threat Model**: Verify `9efe19b`, document trust boundaries in `spec.md` and `ADR-0009`.
2. **G1 — Server-Enforced Proposal Lifecycle (`core-api`)**:
   - Flyway `V6__advisor_action_proposals.sql` (`advisor_action_proposals` table, standard SQL compatible with PostgreSQL 16 and H2 PG-mode).
   - `AdvisorProposalEntity`, `AdvisorProposalRepository` (atomic conditional `UPDATE` for single-use concurrency-safe approval), `AdvisorProposalService`.
   - Endpoints on `AiIntelligenceController`:
     - `POST /api/v1/ai/proposals/{proposalId}/approve`
     - `POST /api/v1/ai/proposals/{proposalId}/dismiss`
     - `GET /api/v1/ai/proposals/{proposalId}`
3. **G2 — Session Authorization (`core-api`)**:
   - `VisitorSessionAuthService` (`POST /api/v1/sessions` issues opaque CSPRNG `X-Session-Token`, stores SHA-256 hash only, `2h` sliding TTL, bounded capacity).
   - `CampusSimulationController` and `EvTelemetryWebSocketHandler` validate token ownership for any registered session.
   - `apps/web/src/lib/api/client.ts` acquires and attaches `X-Session-Token` automatically on REST and WS calls.
4. **G3 — Official MCP Stdio Server (`ai-engine`)**:
   - Enable `mcp` optional dependency (`uv sync --offline --extra forecasting --extra optimization --extra mcp`).
   - `services/ai-engine/app/mcp/server.py` using official `mcp.server.lowlevel.Server` over `stdio_server`.
   - Independent official MCP SDK client test in `services/ai-engine/tests/test_mcp_interop.py`.
5. **G4 — Frontend, Security Regressions & Documentation**:
   - Update `AdvisorDrawer.tsx` to call server-enforced `approveProposal` / `dismissProposal` and display authoritative server statuses (`PENDING`, `APPLIED`, `DISMISSED`, `EXPIRED`, `REJECTED`).
   - Add Java & Python security regression tests covering every lifecycle, tamper, replay, concurrency, cross-session, and WS scenario.
   - Update `contracts/openapi/`, `ADR-0009`, `PROGRESS.md`, `journal.md`, `evidence-index.md`.
