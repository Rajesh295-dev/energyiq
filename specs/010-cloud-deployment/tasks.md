# Tasks — Spec 010: Secure Cloud Deployment & Operational Acceptance

## G0–G6 (Local Qualification — Stop at Approval Gate A)

- [x] `T1001` Reconcile baseline `797e19b`, clean working tree, existing Worker/Railway inventory, and `ADR-0008`–`0010`
- [x] `T1002` Verify current official Cloudflare Workers, Railway, and GroqCloud free-tier limits vs. trial credits
- [x] `T1003` Create `specs/010-cloud-deployment/{spec,plan,tasks}.md`
- [x] `T1004` Update `apps/web/worker.ts` with Phase 8A/8B route allowlist, validated `X-Session-Token` forwarding, `15_000 ms` timeout, `X-Frame-Options: DENY`, and API `CSP`
- [x] `T1005` Add `apps/web/public/_headers` for static asset security headers & immutable asset caching
- [x] `T1006` Tighten `services/core-api/src/main/resources/application-cloud.yml` (`12s` AI read timeout, JSON gzip compression, disable Prometheus & api-docs beans, explicit `require-session-token: true`)
- [x] `T1007` Remove duplicate top-level `payload.evSimulation` from `EvTelemetryWebSocketHandler.java` (preserve `payload.campusSimulation.evSimulation`)
- [x] `T1008` Expand `apps/web/src/lib/__tests__/workerGateway.test.ts` covering Phase 8A/8B routes, `X-Session-Token` validation, headers, and blocked `/api/v1/ai/tools`
- [x] `T1009` Measure representative WS/REST snapshot payload sizes, egress/visitor-hour, and AI engine `1/5/10/25` concurrency latencies
- [x] `T1010` Run frontend, Python, contracts, Wrangler dry run, secret hygiene, and whitespace checks (Java compile verified; Mockito host rerun required for `54/54`)
- [x] `T1010b` Add isolated `docker-compose.railway-sim.yml` (`512m` caps), HikariCP `minimum-idle: 0`, `CpuAdmissionGuard(2)` (`429 AI_ENGINE_BUSY`), and `solver.SetTimeLimit(4000)` (`33/33` pytest + `25x` burst probe)
- [x] `T1011` **Owner Host Check**: Java `54/54` (`BUILD SUCCESS`, `5.969s`), `docker-compose.railway-sim.yml` `512 MiB` healthy (`core-api 281.2 MiB`, `ai-engine 178.4 MiB`, `postgres 24.24 MiB`), readiness `UP`, unauth `401`, auth `200`, measured gzip **`5,927 B / 38,632 B` (`84.7%`, `10.67 MB/v-hr`)**
- [x] `T1011b` **Owner Host Load Sample**: `25` visitors / `30s` / `2s` polling (`0` Groq calls) — `375/375` `HTTP 200`, `p95=102.8 ms`, avg `5,936.3 B / 38,455.3 B` (`84.6%`), cross-session `PASS`, `6/6` optimize `200`, RAM `314.4→324.7 / 182.8→189.2 / 19.0→28.55 MiB`, `0` restarts *(bounded test, not soak/max capacity)*
- [x] `T1012` **Approval Gate A — `PASS` (Local Qualification Closed)**

## G7–G8 (Gated on Owner Railway Account/Budget Check & Explicit Approval)

- [ ] `T1012b` Owner verifies live Railway plan/credits, DB volume allocation, and monthly budget before provisioning/deploying
- [ ] `T1013` Deploy `core-api`, `ai-engine`, `energyiq-db` (private networking), and Cloudflare Worker `energyiq` (private Access staging)
- [ ] `T1014` Execute live G7 E2E browser, security, direct-origin denial, cold-start, and bounded performance acceptance
- [ ] `T1015` **Approval Gate B**: Owner reviews measured staging results before any public release
- [ ] `T1016` Complete G8 closeout docs, sanitized evidence artifacts, and final atomic Git checkpoint
