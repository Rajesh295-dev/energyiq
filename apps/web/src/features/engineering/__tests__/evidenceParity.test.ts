import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import decisionEvalSnapshot from '../data/decisionEvalSnapshot.json';
import { CASE_STUDY_CHAPTERS, EXECUTIVE_METRICS } from '../data/caseStudyContent';
import {
  ADR_DECISION_INDEX,
  ARCHITECTURE_EVOLUTION_STAGES,
  FAILURE_POSTMORTEMS,
  JOURNAL_MILESTONES,
} from '../data/architectureAndJournalData';
import { EVIDENCE_REGISTRY } from '../data/evidenceRegistry';

const REPO_ROOT = path.resolve(process.cwd(), '../..');
const LIVE_DECISION_EVAL = path.join(REPO_ROOT, 'services/ai-engine/reports/decision_eval_v1.json');
const LIVE_DECISION_EVAL_V2 = path.join(REPO_ROOT, 'services/ai-engine/reports/decision_eval_v2.json');
const ARCHIVED_V1_MANIFEST = path.join(REPO_ROOT, 'services/ai-engine/models_archive/phase4-v1.0.0/manifest.json');
const LIVE_MANIFEST_V2 = path.join(REPO_ROOT, 'services/ai-engine/models/manifest.json');

describe('Inside EnergyIQ evidence parity & publication hygiene', () => {
  it('keeps decisionEvalSnapshot.json numerically identical to archived v1 and authoritative v2 reports', () => {
    if (fs.existsSync(LIVE_DECISION_EVAL)) {
      const live = JSON.parse(fs.readFileSync(LIVE_DECISION_EVAL, 'utf-8'));
      expect(decisionEvalSnapshot.decisionEvalSchemaVersion).toBe(live.schemaVersion);
      expect(decisionEvalSnapshot.scenarios).toHaveLength(live.scenarios.length);
      for (const snap of decisionEvalSnapshot.scenarios) {
        const src = live.scenarios.find((s: { scenarioId: string }) => s.scenarioId === snap.scenarioId);
        expect(src).toBeDefined();
        expect(snap.baselineCostUsd).toBe(src.baselineRealized.realizedTotalCostCurrency);
        expect(snap.detOptCostUsd).toBe(src.deterministicOpt.realizedTotalCostCurrency);
        expect(snap.mlOptCostUsd).toBe(src.mlForecastOpt.realizedTotalCostCurrency);
        expect(snap.oracleCostUsd).toBe(src.perfectInfoOracle.realizedTotalCostCurrency);
        expect(snap.detSolveTimeMs).toBe(src.deterministicOpt.solveTimeMs);
        expect(snap.mlSolveTimeMs).toBe(src.mlForecastOpt.solveTimeMs);
        expect(snap.oracleLowerBoundValid).toBe(src.oracleLowerBoundValid);
      }
      expect(decisionEvalSnapshot.rolling6h15m.totalRealizedCostUsd).toBe(
        live.rolling6h15m.totalRealizedCostUsd,
      );
      expect(decisionEvalSnapshot.rolling6h15m.startUtc).toBe(
        live.rolling6h15m.windows[0].startUtc,
      );
    }

    if (fs.existsSync(ARCHIVED_V1_MANIFEST)) {
      const manifest = JSON.parse(fs.readFileSync(ARCHIVED_V1_MANIFEST, 'utf-8'));
      expect(decisionEvalSnapshot.mlManifest.modelVersion).toBe(manifest.modelVersion);
      expect(decisionEvalSnapshot.mlManifest.demandEvaluation).toEqual(manifest.demandEvaluation);
      expect(decisionEvalSnapshot.mlManifest.solarEvaluation).toEqual(manifest.solarEvaluation);
      expect(decisionEvalSnapshot.mlManifest.anomalyEvaluation).toEqual(manifest.anomalyEvaluation);
    }

    if (fs.existsSync(LIVE_DECISION_EVAL_V2)) {
      const v2 = JSON.parse(fs.readFileSync(LIVE_DECISION_EVAL_V2, 'utf-8'));
      const snapV2 = decisionEvalSnapshot.authoritativeV2;
      expect(snapV2.schemaVersion).toBe(v2.schemaVersion);
      expect(snapV2.datasetSha256).toBe(v2.datasetSha256);
      expect(snapV2.tariffProfileId).toBe(v2.defaultTariffProfile.profileId);
      expect(snapV2.scenarios).toHaveLength(v2.scenarios.length);
      for (const snap of snapV2.scenarios) {
        const src = v2.scenarios.find((s: { scenarioId: string }) => s.scenarioId === snap.scenarioId);
        expect(src).toBeDefined();
        expect(snap.baselineCostUsd).toBe(src.baselineRealized.realizedTotalCostCurrency);
        expect(snap.detOptCostUsd).toBe(src.deterministicOpt.realizedTotalCostCurrency);
        expect(snap.mlOptCostUsd).toBe(src.mlForecastOpt.realizedTotalCostCurrency);
        expect(snap.oracleCostUsd).toBe(src.perfectInfoOracle.realizedTotalCostCurrency);
        expect(snap.oracleLowerBoundValid).toBe(src.oracleLowerBoundValid);
      }
      expect(snapV2.rolling6h15m.totalRealizedCostUsd).toBe(v2.rolling6h15m.totalRealizedCostCurrency);
    }

    if (fs.existsSync(LIVE_MANIFEST_V2)) {
      const m2 = JSON.parse(fs.readFileSync(LIVE_MANIFEST_V2, 'utf-8'));
      expect(decisionEvalSnapshot.authoritativeV2.modelVersion).toBe(m2.modelVersion);
      expect(decisionEvalSnapshot.authoritativeV2.demandEvaluation).toEqual(m2.demandEvaluation);
      expect(decisionEvalSnapshot.authoritativeV2.solarEvaluation).toEqual(m2.solarEvaluation);
    }
  });

  it('renders Chapter 04 replay table directly from verified snapshot costs', () => {
    const ch4 = CASE_STUDY_CHAPTERS.find((c) => c.id === 'ch-4');
    const replay = ch4?.comparisons?.find((t) => t.id === 'comp-causal-replay');
    expect(replay).toBeDefined();
    const serialized = JSON.stringify(replay);

    expect(serialized).toContain('$13,318.00');
    expect(serialized).toContain('$12,742.85');
    expect(serialized).toContain('$15,653.18');
    expect(serialized).toContain('$15,196.35');
    expect(serialized).toContain('$15,098.00');
    expect(serialized).toContain('$14,512.15');
    expect(serialized).toContain('$18,780.04');
    expect(serialized).toContain('Winter Clear');
    expect(serialized).not.toContain('Fall Clear, 96');
    const v2Replay = ch4?.comparisons?.find((t) => t.id === 'comp-causal-replay-v2');
    expect(v2Replay).toBeDefined();
    expect(JSON.stringify(v2Replay)).toContain('$10,587.69');
    expect(JSON.stringify(v2Replay)).toContain('$13,122.02');
    expect(JSON.stringify(v2Replay)).toContain('not the physics correction alone');
  });

  it('contains zero stale, inaccurate, or leaked internal-environment strings across public data modules', () => {
    const serialized = JSON.stringify({
      CASE_STUDY_CHAPTERS,
      EXECUTIVE_METRICS,
      ADR_DECISION_INDEX,
      ARCHITECTURE_EVOLUTION_STAGES,
      FAILURE_POSTMORTEMS,
      JOURNAL_MILESTONES,
      EVIDENCE_REGISTRY,
    });

    const forbidden = [
      'SQLite',
      'CF Pages',
      'Antigravity',
      '+ WIP',
      '--extra ml',
      'cross-session 403',
      '$18,864.26',
      '$17,850.64',
      '$18,798.71',
      'dashboards/system-health.json',
      '54 Java',
      '258–1,372 ms',
      'OPTION A',
      'Track A',
      'Track B',
      'Live Capture Pending',
    ];

    for (const token of forbidden) {
      expect(serialized).not.toContain(token);
    }

    // Verify EIQ-EV-06 & EIQ-EV-13 stay synchronized with v2 and historical CI baseline and fresh local baseline
    expect(EVIDENCE_REGISTRY['EIQ-EV-06'].observedResult).toContain('phase4-v2.0.0');
    expect(EVIDENCE_REGISTRY['EIQ-EV-06'].observedResult).toContain('66.555 kW');
    expect(EVIDENCE_REGISTRY['EIQ-EV-13'].observedResult).toContain('216 passing application tests');
    expect(EVIDENCE_REGISTRY['EIQ-EV-13'].observedResult).toContain('9/9 contract checks');
    const execText = JSON.stringify(EXECUTIVE_METRICS);
    expect(execText).toContain('"14"');
    expect(execText).toContain('"26"');
    expect(execText).toContain('"233"');
    expect(EVIDENCE_REGISTRY['EIQ-EV-17'].observedResult).toContain('224 passing application tests');
    expect(EVIDENCE_REGISTRY['EIQ-EV-19'].observedResult).toContain('233 passing application tests');
    expect(EVIDENCE_REGISTRY['EIQ-EV-20'].scope).toBe('partial');
    expect(EVIDENCE_REGISTRY['EIQ-EV-18'].observedResult).toContain('three up=1 series');
    expect(execText).toContain('5–28 ms');
  });

  it('links every evidence ID referenced in chapters, milestones, ADRs, tables, and postmortems', () => {
    const allIds = new Set<string>();
    for (const m of EXECUTIVE_METRICS) m.evidenceIds.forEach((id) => allIds.add(id));
    for (const c of CASE_STUDY_CHAPTERS) {
      c.evidenceIds.forEach((id) => allIds.add(id));
      c.decisions?.forEach((d) => d.evidenceIds.forEach((id) => allIds.add(id)));
      c.comparisons?.forEach((t) => t.evidenceIds.forEach((id) => allIds.add(id)));
      c.limitations?.forEach((l) => l.evidenceIds.forEach((id) => allIds.add(id)));
      c.screenshots?.forEach((s) => s.evidenceIds.forEach((id) => allIds.add(id)));
      c.results?.forEach((r) => r.evidenceIds.forEach((id) => allIds.add(id)));
    }
    for (const s of ARCHITECTURE_EVOLUTION_STAGES) s.evidenceIds.forEach((id) => allIds.add(id));
    for (const a of ADR_DECISION_INDEX) a.evidenceIds.forEach((id) => allIds.add(id));
    for (const p of FAILURE_POSTMORTEMS) p.evidenceIds.forEach((id) => allIds.add(id));
    for (const ms of JOURNAL_MILESTONES) ms.evidenceIds.forEach((id) => allIds.add(id));

    for (const id of allIds) {
      expect(EVIDENCE_REGISTRY[id], `Unknown evidence ID: ${id}`).toBeDefined();
    }
  });

  it('keeps SVG architecture stage nodes within viewBox bounds and edge labels clear of horizontal overlap', () => {
    const nodeW = 174;
    const nodeH = 54;
    for (const stage of ARCHITECTURE_EVOLUTION_STAGES) {
      for (const node of stage.nodes) {
        expect(node.x).toBeGreaterThanOrEqual(0);
        expect(node.x + nodeW).toBeLessThanOrEqual(860);
        expect(node.y).toBeGreaterThanOrEqual(0);
        expect(node.y + nodeH).toBeLessThanOrEqual(236);
      }
      for (const edge of stage.edges) {
        const from = stage.nodes.find((n) => n.id === edge.from);
        const to = stage.nodes.find((n) => n.id === edge.to);
        expect(from).toBeDefined();
        expect(to).toBeDefined();
        if (!from || !to) continue;
        if (typeof edge.curveY === 'number') {
          expect(edge.curveY).toBeGreaterThanOrEqual(4);
          expect(edge.curveY + 18).toBeLessThanOrEqual(236);
        } else {
          const gap = Math.max(from.x, to.x) - (Math.min(from.x, to.x) + nodeW);
          const pillW = Math.max(78, Math.ceil(edge.label.length * 5.8 + 18));
          expect(
            pillW,
            `Stage ${stage.stepNumber} edge "${edge.label}" (${pillW}px) exceeds gap (${gap}px)`,
          ).toBeLessThanOrEqual(gap);
        }
      }
    }
  });
});
