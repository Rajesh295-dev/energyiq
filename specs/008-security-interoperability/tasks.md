# EnergyIQ — Phase 8A Tasks (`008-security-interoperability`)

- [x] `T801` Verify baseline `9efe19b` and author `specs/008-security-interoperability/` threat model & plan.
- [x] `T802` Add Flyway `V6__advisor_action_proposals.sql`, `AdvisorProposalEntity`, `AdvisorProposalRepository`, and `AdvisorProposalService`.
- [x] `T803` Implement `VisitorSessionAuthService` and `POST /api/v1/sessions` (hashed opaque `X-Session-Token`).
- [x] `T804` Enforce session authorization on `CampusSimulationController`, `AiIntelligenceController` (approve/dismiss/get proposals), and `EvTelemetryWebSocketHandler`.
- [x] `T805` Implement `services/ai-engine/app/mcp/server.py` (official `mcp` SDK stdio transport) — *verified live on host & sandbox*.
- [x] `T806` Verify real MCP handshake, `tools/list`, and all 7 `tools/call` invocations with independent official MCP SDK client (`test_mcp_interop.py` `PASS`, `24/24` pytest).
- [x] `T807` Update frontend `client.ts` (eager `POST /api/v1/sessions`), `useCampusTelemetryStream.ts` (first-frame `AUTH`), & `AdvisorDrawer.tsx` (authoritative approve/dismiss).
- [x] `T808` Run comprehensive security regression tests (`AdvisorProposalSecurityTest` `6/6 PASS`, incl. `firstFrameWebSocketAuthSendsZeroTelemetryUntilValidToken`).
- [x] `T809` Run full regression suite: Java host `52/52` (prior run), Python `24/24` + `ruff`, Frontend `58/58` + `eslint` + `vite build` (`1.13s`), contracts `6/6`, `HYGIENE_AND_WHITESPACE=PASS`.
- [x] `T810` Update `ADR-0009`, `PROGRESS.md`, `journal.md`, and `evidence-index.md` with owner-verified Incognito browser acceptance (`HTTP 200`, `HTTP 101`, `AUTH_OK`, 1 Hz snapshots & heartbeat).
