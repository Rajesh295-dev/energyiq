# EnergyIQ — Phase 8A Specification: Security & MCP Interoperability

- **Feature ID**: `008-security-interoperability`
- **Baseline Commit**: `9efe19b` (`main`)
- **Status**: Implementing (`G0–G4` coordinated batch)
- **Constitution**: `.specify/memory/constitution.md` (`v2.0.1`)

## 1. Threat Model & Trust Boundaries

```text
Browser (Anonymous Visitor)
  │  X-Session-Id (public identifier) + X-Session-Token (CSPRNG server-issued credential)
  ▼
Cloudflare Worker Gateway (cloud) / localhost:5173 (local)
  │  X-EnergyIQ-Origin-Auth (constant-time shared secret in cloud)
  ▼
Spring Boot Core API (Authoritative Security & Lifecycle Boundary)
  ├── PostgreSQL (Flyway V1–V6; advisor_action_proposals table)
  ├── In-memory VisitorSessionAuthService (SHA-256 token hashes only)
  └── Internal Private Network (REST)
        ▼
      Python AI Engine (Stateless Intelligence & MCP Stdio Server)
        ├── GroqCloud Free-Tier API (GROQ_API_KEY backend-only)
        └── Local stdio MCP Server (python -m app.mcp.server; no public HTTP)
```

### Identified Risks & Mitigations

| Risk | Vector | Mitigation (Phase 8A) |
| :--- | :--- | :--- |
| Spoofed `X-Session-Id` | Attacker guesses or reuses another visitor's session ID | Server-issued CSPRNG `X-Session-Token` stored as SHA-256 hash; validated on reads, mutations, Advisor calls, proposals, and WS upgrades |
| Direct mutation bypass / unconfirmed AI action | LLM or client applies Advisor recommendation directly | `ai-engine` has zero write path; proposals created strictly by `core-api` as `PENDING` and applied only via `POST /api/v1/ai/proposals/{id}/approve` |
| Replay / concurrent double approval | Duplicate approval requests sent sequentially or concurrently | Atomic conditional `UPDATE advisor_action_proposals SET status = 'APPLIED' WHERE proposal_id = :id AND status = 'PENDING' AND expires_at > :now` |
| Tampered payload | Client alters approved action payload | `canonical_payload` + `payload_sha256` persisted server-side; mismatch transitions proposal to `REJECTED` (`422`) |
| Expired / stale proposals | Old proposal approved after TTL or conflicting scenario change | `10 min` TTL (`410 Gone` → `EXPIRED`); scenario precondition & optional strict sequence check (`409 Conflict`) |
| Cross-session proposal hijack | Visitor B attempts to approve/dismiss Visitor A's proposal | `session_id` + `session_token_hash` ownership check returns non-disclosing `403`/`404` and emits sanitized audit log |
| MCP arbitrary mutation / session override | Prompt injection or malicious MCP client calls unapproved tools | Official `mcp` SDK over `stdio` only; strictly 7 `mutatesState=false` tools; session identity sourced outside model args |

## 2. Proposal Lifecycle State Machine

```text
  PENDING ──(owner approve, valid, unexpired)──▶ APPLIED   (single-use atomic DB transition)
     ├──(owner dismiss)────────────────────────▶ DISMISSED
     ├──(now >= expires_at)────────────────────▶ EXPIRED
     └──(payload tampering / invalid action)───▶ REJECTED
```

## 3. Manual Simulation Controls Note

Direct manual controls (`PUT /api/v1/simulation/campus`, season/weather/day-night header controls) remain an explicit user-initiated authorized path protected by session authorization (`X-Session-Token` once registered). Approval workflows govern **Advisor-originated** action proposals so AI recommendations can never mutate state autonomously.

## 4. MCP Interoperability Scope

- Official version-pinned `mcp` Python SDK (`2.3.0`) over **stdio** transport (`python -m app.mcp.server`).
- Reuses `BoundedToolExecutor` (`7` tools, all `mutatesState=false`).
- Network HTTP/SSE MCP transport is **not exposed** in Phase 8A.
- Verified with an independent official MCP SDK client (`mcp.client.stdio`).
