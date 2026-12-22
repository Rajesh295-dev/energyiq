# ADR-0002: Interactive SVG for Fictional Gautam University Campus Twin

- **Status**: Superseded by [ADR-0004](0004-procedural-3d-campus-rendering.md) (2026-12-22) — preserved for architectural history; 2D SVG remains the non-WebGL accessible fallback.
- **Date**: 2026-12-22
- **Applies To**: Phase 1 virtual coordinates (`x`, `y`) & Phase 2 campus map rendering

## Context

EnergyIQ models a **fictional university** (**Gautam University**) with ~13 primary energy assets
(buildings, solar PV, BESS, EV hubs, utility substation) and ~13 feeder links. It must render
cleanly on desktop/tablet/mobile, animate directional energy flows from real simulation state,
support full keyboard/screen-reader accessibility, avoid external tile dependencies/API keys, and
be deterministic in Playwright visual regression tests.

## Decision

Render the Gautam University campus digital twin using **custom interactive SVG** (React + TypeScript
semantic SVG elements with crisp architectural vector layers and a normalized `1000 x 650` virtual
coordinate space stored in the database) rather than MapLibre GL JS or full HTML5 Canvas.

- Do **not** store fake real-world latitude/longitude coordinates that could misrepresent the
  fictional campus as an actual university site.
- Reserve HTML5 Canvas only as a future fallback if profiling ever shows SVG frame-rate bottlenecks
  (unlikely at <100 nodes/edges).

## Alternatives Considered

- **MapLibre GL JS**: Excels for real-world geographic basemaps, vector tiles, and thousands of
  geo-referenced features. For a fictional campus, external map tiles add network/attribution/style
  failures, misleading real-world geography, heavier bundle size, and weaker native DOM keyboard
  accessibility for individual buildings.
- **HTML5 Canvas (2D / WebGL)**: High raw draw throughput, but lacks native semantic DOM nodes,
  focus rings, ARIA labels, and crisp CSS reduced-motion rules—requiring substantial custom hit-
  testing and accessibility scaffolding for only ~13 assets.

## Consequences

- Crisp vector rendering at any DPR, zero external network dependencies, offline-reliable.
- Native `<g role="button" tabindex="0" aria-label="...">` semantics, focus rings, and clean
  `prefers-reduced-motion` CSS handling.
- Deterministic, low-flake Playwright visual regression screenshots.
- If a future phase ever adds real geographic multi-site visualization, revisit MapLibre GL JS in a
  new ADR.
