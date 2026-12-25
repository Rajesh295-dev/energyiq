# Tasks: Secure Cloud Integration (`006-secure-cloud-integration`)

- [x] **T001**: Author `spec.md`, `plan.md`, `tasks.md`, and `ADR-0008`.
- [ ] **T002**: Implement `apps/web/worker.ts` API gateway with Cloudflare Access JWT verification, route/method allowlist, CSRF/Origin check, header sanitization, `X-EnergyIQ-Origin-Auth` injection, bounded size/timeout, and `no-store` caching.
- [ ] **T003**: Update `apps/web/wrangler.jsonc` (`main`, `assets.binding`, `run_worker_first`) and `apps/web/tsconfig.json` if needed for Worker typechecking.
- [ ] **T004**: Implement `OriginAuthProperties`, `OriginAuthStartupValidator`, `OriginAuthFilter`, `OriginAuthHandshakeInterceptor`, EV fixture cloud disablement, and `application-cloud.yml` in `services/core-api`.
- [ ] **T005**: Update `apps/web/src/lib/api/client.ts`, `useCampusTelemetryStream.ts`, and `GrafanaDashboardPanel.tsx` for `same-origin`, cloud polling fallback, and localhost Grafana guard.
- [ ] **T006**: Add Worker, Spring Boot security, and frontend regression tests.
- [ ] **T007**: Run full test suites (`core-api`, `ai-engine`, `web`), lint, typecheck, contract validation, and Docker builds.
- [ ] **T008**: Update `docs/ROADMAP.md` and `docs/PROGRESS.md` with verification evidence and manual owner deployment steps.
