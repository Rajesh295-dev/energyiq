# Inside EnergyIQ — Phase 1 Interactive Implementation Blueprint

- **Status**: Phase 1 Blueprint Only (`2026-12-25`, zero application code changes in Phase 1)
- **Target Priority Tiers**: **P0** (Essential Publication MVP), **P1** (Technical Differentiators), **P2** (Applied AI & Replay Explorers)

---

## 1. Three-Route Experience & Navigation Architecture

Accessed seamlessly from the existing **Engineering Case Study** link in `AppFooter` (`#B8DEB5`):

| Route | Role | Key Content & Behavior | Footer Policy |
|---|---|---|---|
| `/engineering` | **Main Case Study** | Continuous, scrollable Chapters 1–7 narrative (`Recruiter` / `Hiring Manager` / `Senior Engineer` depth cues), sticky chapter nav + reading progress bar + contextual `EIQ-EV-*` right sidebar (desktop), inline interactive demos (`P0`–`P2`). | **Rendered** (shared Deep Forest Green `AppFooter` `#1B3528`) |
| `/engineering/architecture` | **Interactive Architecture** | Deep-dive interactive system topology, service boundary explorer, architecture evolution slider (`v1`–`v8`), request-trace stepper, and ADR decision comparisons — linked from header sub-nav & Ch 2/3 without cluttering the main reading flow. | **Rendered** |
| `/engineering/journal` | **Curated Public Engineering Log** | Filterable timeline + structured failure postmortem cards (`Expected → Root Cause → Fix → Prevention`), milestone badges, and sanitized benchmark summaries curated from `docs/engineering/journal.md`. | **Rendered** |

- **Sub-navigation Header**: Reuses EnergyIQ warm ivory header (`--eiq-surface`, `--eiq-border`) + leaf mark + `Case Study` / `Architecture` / `Engineering Log` pills + `Live App` (`/`) + `GitHub ↗` (`https://github.com/Rajesh295-dev/energyiq`, `noopener noreferrer`), plus reading progress bar (`1px–2px` forest green `#1a5229`).
- **Offline / Degraded Resilience (Hard Requirement)**: All three routes **must render 100% cleanly** from static typed TypeScript modules & sanitized JSON fixtures bundled in `apps/web` even when `core-api`, `ai-engine`, PostgreSQL, WebSocket, and GroqCloud are completely offline! Optional live-twin hooks remain cleanly isolated.

---

## 2. Responsive Three-Column & Mobile Layout Specification

- **Desktop (`>= 1024px`, `lg+`)**:
  - Top bar: EnergyIQ brand + Case Study sub-nav + reading progress bar (`prefers-reduced-motion` instant width, no jarring transition).
  - Intro band: Title (*Inside EnergyIQ*), author attribution (`Rajesh Gautam`), 3-tier reading depth selector/anchors, compact executive summary cards, and optional lazy-loaded miniature 3D preview (`P1`).
  - Main Grid (`max-w-[1380px] mx-auto grid-cols-[220px_minmax(0,1fr)_300px]`):
    - **Left (`220px` sticky)**: Chapters 1–7 TOC with active IntersectionObserver highlight.
    - **Center (`minmax(0, 1fr)`, `max-w-[74ch]` prose column)**: Continuous editorial narrative, diagrams, screenshots, and interactive embeds.
    - **Right (`300px` sticky)**: Contextual Evidence Drawer updating automatically to the active chapter's `EIQ-EV-*` commits, source paths, ADRs, specs, and sanitized metric cards.
- **Tablet (`768px–1023px`) & Mobile (`< 768px`)**:
  - Single-column continuous article (`px-4`, zero horizontal overflow down to `320px`).
  - Top collapsible `<details>` or pill-drawer chapter index + inline expandable **"Supporting Evidence (`EIQ-EV-*`)"** disclosure cards beneath each chapter header.
  - Interactive charts/tracers scroll horizontally *only* inside wide code/table containers if needed, never on `<body>`.

---

## 3. Blueprint for All Ten Signature Interactive Features

| # | Feature | Tier | Route(s) | Existing Reuse / Static Data Source | Implementation & Degraded-Mode Spec |
|---|---|---|---|---|---|
| **1** | **Interactive Architecture Evolution** | **P0** | `/engineering`, `/engineering/architecture` | Reconstructed from `Git` (`7cc2248` → `6982cbd`), `ADR-0001`..`0010` | Stage stepper (`Phase 1 → 2 → 3 → 6/Observability → 4–5/AI → 8A Security → 8C Cloud`). Each stage renders an SVG node diagram, added components, limitation solved, trade-offs, and exact `EIQ-EV-*` commits. *(Zero invented intermediate stages.)* |
| **2** | **Miniature Interactive Digital Twin** | **P1** | `/engineering` (Intro / Ch 3) | Lazy `CampusCanvas` or lightweight R3F subset + pure TS port of seasonal/lighting curves (`CampusFallback2D` fallback) | Strictly **sandboxed local React state** — **zero API calls to visitor session** so live app clock/season stay untouched. Controls: camera orbit, click building, demo clock slider, Spring/Summer/Winter toggle, live demand/solar readout (`SIMULATED`). Auto-degrades to interactive 2D SVG if WebGL disabled. |
| **3** | **Interactive Request Tracing** | **P1** | `/engineering/architecture`, Ch 3/5 | Verified code paths (`worker.ts`, `OriginAuthFilter.java`, `CampusSimulationController.java`, `AiIntelligenceController.java`, `tools.py`) | Step-by-step interactive flow diagram (`Simulation Mutation`, `First-Frame WS AUTH`, `Proposal Approval`, `Advisor Chat + Fallback`) inspecting hop responsibility, failure handling (`401`/`403`/`409`/`429`), sanitized payloads, and observed timings *only* where measured (`102.8 ms` p95, `5–19 ms` solver). |
| **4** | **Engineering Decision Comparisons** | **P1** | `/engineering`, `/engineering/architecture` | `docs/adr/0001`–`0010` | Structured comparison cards (Problem, Constraints, Considered Alternatives, Chosen Option, Trade-offs, Flip Conditions, ADR link) e.g. R3F 3D vs SVG, Plain WS + cloud polling vs STOMP, Cloudflare Worker gateway vs direct CORS, Local-only Grafana vs Cloud observability. |
| **5** | **Engineering Failure Journal** | **P0** | Ch 6 & `/engineering/journal` | Curated from `docs/engineering/journal.md` (`EIQ-EV-01`–`12`) | Filterable failure cards (`Frontend/3D`, `Observability`, `AI/ML`, `Security/Auth`, `Infra/CI`) expanding into the 7-part postmortem (`Expected → Happened → Investigation → Root Cause → Fix → Prevention → Unresolved`). |
| **6** | **Reproducible Performance Benchmarks** | **P1** | Ch 7 | Measured records from `PROGRESS.md`, `journal.md`, `manifest.json`, `512 MiB` Gate A host outputs | Tabbed benchmark viewer showing exact Hardware/Commit/Workload/Command/Result/Limitations tables (`M4 Pro` `60+ fps` / `724` calls, `512 MiB` `375/375` `HTTP 200` `102.8 ms` p95, `84.6%` gzip, `CpuAdmissionGuard` `63.9s → 74.9 ms`). |
| **7** | **Interactive AI Evaluation** | **P2** | Ch 4 | Static snapshot exported from `services/ai-engine/reports/decision_eval_v1.json` + `models/manifest.json` + `live_groq_*` | Toggle scenarios (`heldout_fall_clear`, `rain`, `winter_clear`, `winter_snow`, `high_ev`, `grid_stress`), inspect baseline vs Det vs ML vs Oracle costs, MAE/RMSE vs naive baselines, `96×15m` rolling windows, and honest Winter FP (`83`) / cold-start limitations. *Note: Spring/Summer held-out actual replay explicitly labeled unavailable without breaking split.* |
| **8** | **AI-Assisted Development Transparency** | **P0** | Ch 2 & Ch 7 | Constitution `v2.0.1`, `AGENTS.md`, `specs/001`–`010`, documented corrections (`journal.md`) | Interactive workflow visual (`Spec → Clarify → Plan → Tasks → Implement → Validate → Owner Review`) paired with concrete owner-caught rejections/revisions (cold-start replay bug, `NO_API_KEY` mislabeling on `L05`, `5 kW` unit slip, partial-quota fallback gap). |
| **9** | **Living Engineering Timeline** | **P1** | `/engineering/journal`, Ch 1/7 | Reconstructed from Git `7cc2248..6ed00a3` + `PROGRESS.md` | Expandable chronological timeline (`Milestone 001` → `8C`) filtering by Phase/Layer, linking ADRs, specs, test counts, and status (`Implemented`, `Verified locally`, `Cloud staging partial/unverified`). |
| **10** | **Contextual Engineering Evidence Sidebar** | **P0** | All chapters (`/engineering`) | Typed static registry built from `evidence-matrix.md` (`EIQ-EV-01`..`12`) | IntersectionObserver syncs right sidebar (desktop) / inline drawer (mobile) with current active chapter — surfacing Git commits, GitHub source paths, ADRs, specs, screenshot slots, and provenance badges. |

---

## 4. Technical Stack Evaluation & Dependency Policy (Zero Installs in Phase 1)

| Option Evaluated | Verdict | Rationale |
|---|---|---|
| **React 19 + TS + Tailwind + Existing Tokens** | **Adopt (Already Installed)** | Zero bundle bloat, shares `AppFooter`, warm ivory/forest tokens, CSS Grid layout, and build pipeline (`vite build`). |
| **Existing Custom SVG Charting (`AdvisorCharts` / `energyActivity` pattern)** | **Adopt for P0/P1/P2 Charts** | Keeps bundle light (~10–20 KB vs ~150+ KB Recharts); crisp `aria-label` accessible SVGs. Skip Recharts. |
| **Three.js / R3F v9 (`lazy()` `CampusCanvas`)** | **Reuse Lazy Chunk (P1)** | Zero new deps; reuse existing `CampusFallback2D` when WebGL disabled. |
| **MDX (`@mdx-js/rollup`)** | **Defer / Avoid for P0** | Typed TSX sections + small reusable primitives give compile-time TypeScript checking of `EIQ-EV-*` evidence IDs without MDX toolchain complexity. |
| **React Flow** | **Avoid** | Overkill (`+100+ KB`) for deterministic 5–7 node architecture stages; static/interactive responsive SVG diagrams are faster, lighter, and WCAG-accessible. |

---

## 5. P0 / P1 / P2 Phased Implementation Roadmap & Maintenance Plan

- **Phase 2A — P0 Core Case Study (`/engineering`, `/engineering/journal`)**:
  - Build `/engineering` 3-column layout shell, progress bar, reading-depth toggles/anchors, typed `evidenceRegistry.ts` (`EIQ-EV-01`–`12`), Chapters 1–7 narrative after owner review of questions, Architecture Evolution stepper, Failure Journal cards, Contextual Evidence Sidebar, and captured EnergyIQ screenshots (`docs/case-study/assets/` or `apps/web/public/case-study/`).
- **Phase 2B — P1 Interactive Engineering Depth (`/engineering/architecture`)**:
  - Add `/engineering/architecture` route, Interactive Request Tracer (4 flows), Decision Comparison explorer (ADR `0001`–`0010`), Sandboxed Miniature 3D Twin (isolated demo state), Reproducible Benchmark tabs, and expandable Living Timeline.
- **Phase 2C — P2 Applied AI Evaluation Studio**:
  - Bundle sanitized `decision_eval_v1.json` + `manifest.json` + live Groq eval summary into Interactive AI Evaluation explorer (demand/solar forecast charts, oracle replay table, guardrails/MCP boundary explorer).
- **Hybrid Documentation Maintenance**: Already lightweight via `AGENTS.md` (`docs/engineering/{journal.md,evidence-index.md}` updated per significant batch; add the 9 structured fields in `AGENTS.md` cleanly so future case study evidence stays normalized without extra ceremony).
