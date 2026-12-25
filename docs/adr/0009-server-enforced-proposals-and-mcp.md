# ADR-0009: Server-Enforced Advisor Action Approvals, Session Credentials & Stdio MCP

- **Status**: Accepted (`2026-12-25`, Phase 8A on baseline `9efe19b`)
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
   - Implement `services/ai-engine/app/mcp/server.py` using the official version-pinned `mcp` Python SDK (`2.3.0`) over **stdio** transport, reusing `BoundedToolExecutor` (`7` tools, all `mutatesState=false`).
   - Do not expose MCP publicly over HTTP in Phase 8A. Keep session context sourced outside model-controlled arguments.

## Consequences

- Eliminates replay, payload tampering, cross-session hijacking, and concurrent double-approval risks for Advisor-originated actions without adding Redis, external IdPs, or paid infrastructure.
- Direct manual header controls remain usable as an explicit authorized path protected by session credentials.
- Public deployment still requires configuring `SESSION_AUTH_REQUIRED=true` (if strict mandatory tokens are desired on first-request paths) and `GROQ_API_KEY` on Railway.
