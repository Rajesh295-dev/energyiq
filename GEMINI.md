# GEMINI.md — EnergyIQ

Runtime guidance for Gemini / Antigravity agents working in this repository.

## Authority & Synchronization

- **Supreme Governance**: `.specify/memory/constitution.md` (**v2.0.1**).
- **Cross-Agent Canonical Guide**: `AGENTS.md` (stack, deployment targets, roadmap, environment
  notes, and approval boundaries).
- **Design Reference**: `DESIGN.md` (preliminary baseline in Phase 0; refined in Phase 2).
- Keep `GEMINI.md`, `AGENTS.md`, and `.specify/memory/constitution.md` synchronized without
  contradictions.

## Antigravity & Spec Kit Integration

- Spec Kit `1.5.1` is configured with the Antigravity (`agy`) integration only.
- All 9 skills live under `.agents/skills/speckit-*/SKILL.md` (tracked in
  `.specify/integrations/agy.manifest.json`) and are auto-discovered by Antigravity:
  `speckit-constitution`, `speckit-specify`, `speckit-clarify`, `speckit-plan`, `speckit-tasks`,
  `speckit-analyze`, `speckit-checklist`, `speckit-implement`, `speckit-converge`.
- Do NOT initialize additional agent integrations.
- Do NOT hand-edit managed files under `.specify/templates/`, `.specify/scripts/`, or
  `.agents/skills/speckit-*/`.

## Runtime Discipline

1. **Respect Phase Scope**: Phases 0–8C and the *Inside EnergyIQ* case study are implemented in
   the repository. Proceed only within the currently approved batch; do not alter authoritative
   simulation physics, retrain ML models, install unapproved packages, modify live cloud resources,
   or commit/push until approved.
2. **Streamlined Execution**: Do not add unnecessary approval gates for routine, low-risk tasks
   once a phase is approved. Stop for owner approval only for destructive actions, sensitive
   credential/data access, external/global dependency installs, billable infrastructure or external
   deployments, significant architectural changes, or weakening sandbox/security/CI controls.
3. **Excluded Tools — Do Not Install or Search**:
   - **Hallmark** is intentionally excluded—do not install it or search for replacement
     design-agent skills.
   - **AWS CLI / Terraform / OpenTofu** are deferred—do not install them or treat them as required.
   - Target deployment is **Vercel** (frontend) + **Railway** (Spring Boot, FastAPI, PostgreSQL)
     with **Docker Compose** locally and **GitHub Actions** CI/CD.
4. **Verified Toolchain Guardrails**:
   - Java 21: Explicitly use `JAVA_HOME=/Library/Java/JavaVirtualMachines/temurin-21.jdk/Contents/Home`
     (do not reinstall Java or modify global shell config).
   - Python 3.12: Use `uv` with Python `3.12` (never system Python `3.14` or Python `3.9` `pip`).
   - Node.js 24 LTS: Use the verified project-isolated runtime at `.tools/node/bin` (`v24.22.3`,
     `npm` `11.19.1`, `darwin arm64`, git-ignored, verified `PASS` in owner terminal and
     Antigravity sandbox without `DYLD_LIBRARY_PATH`). Select per command via
     `PATH="$PWD/.tools/node/bin:$PATH"`. Do NOT use Homebrew `node@24`, modify Homebrew/Node `26`/
     AgentFlow, or alter global shell config.
   - Docker (**host-executed model accepted**): Owner verified Docker Engine `29.9.3` & Compose
     `v5.7.0` (`PASS`). Direct sandbox Docker access is not required and stays restricted—never
     weaken sandbox. Preserve `open-webui` (port `3000` → `8080`) and all unrelated workloads; use
     a separate `energyiq` Compose project and localhost-only bindings.
5. **Evidence & Visual Honesty**:
   - Label findings accurately (`PASS`, `WARNING`, `BLOCKER`, `DEFERRED`, `UNVERIFIED`) with
     supporting command output. Never fabricate test passes, metrics, or live telemetry.
   - Visually validate future UI work via Playwright tests, visual regression screenshots,
     responsive checks, accessibility checks, and explicit loading/empty/error/stale/disconnected/
     reduced-motion states.
