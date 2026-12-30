# ADR-0009: Server-Enforced Advisor Action Approvals, Session Credentials & Stdio MCP

- **Status**: Accepted (`2026-12-25`, Phase 8A on baseline `9efe19b`; amended `2026-12-26` with Flyway `V7` Option A durable controls)
- **Related**: `ADR-0001`, `ADR-0003`, `ADR-0008`, `specs/008-security-interoperability/`

## Context

In Phases 5B–5C, `ai-engine` returned `actionProposal` JSON objects whose confirmation state was tracked primarily in the browser (`pending` → `applied`/`dismissed`), and `X-Session-Id` served as both a public session identifier and an unauthenticated lookup key. Additionally, `mcp-tools-v1.schema.json` defined bounded tool metadata, but no live Model Context Protocol (`mcp`) wire-protocol server existed yet.

## Decision

1. **Authoritative Proposal Lifecycle in Spring Boot (`core-api`) + PostgreSQL (`V6`)**:
   - Store Advisor action proposals in `advisor_action_proposals` with server-generated CSPRNG IDs, canonical JSON payloads, SHA-256 integrity hashes, `expected_sequence` preconditions, `10m` expiry, and `session_token_hash` binding.
   - Apply approvals atomically via conditional `UPDATE ... WHERE proposal_id = :id AND status = 'PENDING' AND expires_at > :now` so concurrent or replayed approvals cannot apply twice.
   - `ai-engine` and LLMs retain zero approval or mutation authority.
2. **Server-Issued Visitor Session Credential (`X-Session-Token`)**:
   - `POST /api/v1/sessions` issues an opaque 256-bit `SecureRandom` token bound to a public `sessionId`, storing only its SHA-256 hash in `VisitorSessionAuthService` (bounded `500` active sessions, `2h` sliding TTL).
   - Once a session has a registered credential, missing/wrong/expired tokens are rejected on REST reads/mutations, Advisor calls, proposal approval/dismissal, and WebSocket upgrades with sanitized non-disclosing errors.
   - **Browser WebSocket compatibility**: Native browser `WebSocket` cannot attach custom `X-Session-Token` HTTP headers. Both `X-Session-Token` handshake headers (non-browser clients) and RFC 6455 **first-frame `AUTH`** (`{"type":"AUTH","sessionToken":"..."}`, `5s` timeout, zero token in URL, zero telemetry before `AUTH_OK`) are supported.
3. **Genuine MCP Interoperability over `stdio`**:
   - Implement `services/ai-engine/app/mcp/server.py` using the official version-pinned `mcp` Python SDK (`1.30.0`, locked in `services/ai-engine/uv.lock`) over **stdio** transport, reusing `BoundedToolExecutor` (`7` tools, all `mutatesState=false`).
   - Do not expose MCP publicly over HTTP in Phase 8A. Keep session context sourced outside model-controlled arguments. Note: `--extra mcp` is intentionally excluded from the HTTP runtime `services/ai-engine/Dockerfile` image (local/developer stdio transport only).

4. **Flyway `V7` Durable Simulation Control State & Atomic Proposal Application (Option A, `2026-12-26`)**:
   - Forward-only `V7__visitor_simulation_controls.sql` adds `visitor_simulation_controls` (authoritative control fields only: scenario, season, weather, clock, simulation mode, lighting overrides, `control_revision`, and `expires_at`—**zero** 1 Hz EV telemetry or transient physics snapshots) and adds `expected_control_revision BIGINT` to `advisor_action_proposals`.
   - Proposal status transition (`transitionIfPendingAndUnexpired`) and control state mutation (`simulationService.persistControlsInTransaction`) execute inside **one** PostgreSQL `@Transactional` boundary. `TransactionSynchronization.afterCommit()` only refreshes the in-memory derived cache; reads auto-rehydrate from PostgreSQL whenever `db.controlRevision > mem.controlRevision`.
   - Proposal freshness validates `expected_control_revision` (independent of the continuously advancing 1 Hz EV `sequence`) plus merged `(season, weather)` compatibility and `expectedWeather`.
   - Estimated storage impact: `~512 B/row` × max `500` active sessions = `~256 KiB` data (`< 1 MiB` including indexes); writes occur only on explicit control edits, sync/reset, and proposal approval.
   - **Scope distinction**: Durable simulation control state survives `core-api` restarts; `VisitorSessionAuthService` visitor credentials remain in-memory (`2h` TTL, max `500` sessions) and reset on restart. Expired/unauthorized sessions cannot hydrate persisted control rows (`cleanupExpiredPersistedControls()`).

## Consequences

- Eliminates replay, payload tampering, cross-session hijacking, concurrent double-approval, and silent proposal/state divergence risks for Advisor-originated actions without adding Redis, external IdPs, or paid infrastructure.
- Direct manual header controls follow the exact same PostgreSQL-authoritative `control_revision` state model as proposal approvals.
- Public deployment enforces `energyiq.security.require-session-token=true` by default (`application.yml` / `application-cloud.yml`, env override `REQUIRE_SESSION_TOKEN`) and requires `GROQ_API_KEY` on Railway for live LLM inference.
