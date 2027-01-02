import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AdvisorDrawer } from '../AdvisorDrawer';
import { apiClient } from '../../../lib/api/client';

describe('AdvisorDrawer', () => {
  it('renders grounded forecast chart, optimization card, and confirmation-gated proposal', async () => {
    const appliedSpy = vi.fn();
    vi.spyOn(apiClient, 'approveProposal').mockResolvedValueOnce({
      proposalId: 'prop-1',
      status: 'APPLIED',
      decidedAt: '2026-12-25T12:01:00Z',
      payload: { season: 'WINTER', weatherCondition: 'SNOW' },
      simulation: {} as never,
    });
    vi.spyOn(apiClient, 'advisorChat').mockResolvedValueOnce({
      schemaVersion: '1.0.0',
      kind: 'ADVISOR_RESPONSE',
      mode: 'DETERMINISTIC_FALLBACK',
      model: 'deterministic-rule-v1',
      fallbackReason: 'NO_API_KEY',
      answer: 'Demand peaks at 3120.0 kW and optimization saves $426.91.',
      citations: [
        {
          toolName: 'energyiq_get_demand_forecast',
          provenance: 'PREDICTED',
          summary: 'Demand peak',
          timestamp: '2026-12-25T12:00:00Z',
        },
      ],
      toolCalls: [
        {
          toolName: 'energyiq_get_demand_forecast',
          durationMs: 12,
          status: 'OK',
          provenance: 'PREDICTED',
          summary: 'Demand peak',
        },
      ],
      latencyMs: 25,
      checkedAt: '2026-12-25T12:00:00Z',
      forecast: {
        provenance: 'PREDICTED',
        modelVersion: 'phase4-v1.0.0',
        horizonHours: 24,
        peakKw: 3120,
        peakAt: '2026-12-25T18:00:00Z',
        points: [
          { timestamp: 't0', valueKw: 2400, lowerKw: 2300, upperKw: 2500, baselineKw: 2380 },
          { timestamp: 't1', valueKw: 3120, lowerKw: 2980, upperKw: 3260, baselineKw: 3000 },
        ],
      },
      optimization: {
        provenance: 'OPTIMIZED_RECOMMENDATION',
        status: 'OPTIMAL',
        solver: 'OR-Tools CBC_MIXED_INTEGER_PROGRAMMING',
        solveTimeMs: 14,
        constraintViolations: 0,
        timestepMinutes: 60,
        constraintsUsed: { gridCapacityKw: 5000, initialSocPct: 50 },
        metrics: {
          baselineTotalCostCurrency: 11938.24,
          optimizedTotalCostCurrency: 11511.33,
          costDeltaCurrency: -426.91,
          baselinePeakDemandKw: 3510.87,
          optimizedPeakDemandKw: 3285.09,
          peakDemandDeltaKw: -225.78,
          solarUtilizationPct: 100,
          evCompletionPct: 100,
          baselineComparable: 1,
        },
        schedule: [
          { timestamp: '04:00', batteryChargeKw: 250, batteryDischargeKw: 0, batterySocPct: 62, gridImportKw: 2584 },
          { timestamp: '17:00', batteryChargeKw: 0, batteryDischargeKw: 300, batterySocPct: 48, gridImportKw: 3285 },
        ],
      },
      actionProposal: {
        proposalId: 'prop-1',
        actionType: 'UPDATE_SIMULATION',
        requiresConfirmation: true,
        mutatesState: false,
        summary: 'Proposed campus scenario update (season=WINTER, weather=SNOW).',
        payload: { season: 'WINTER', weatherCondition: 'SNOW' },
        provenance: 'OPTIMIZED_RECOMMENDATION',
      },
    });

    const user = userEvent.setup();
    render(
      <AdvisorDrawer
        open
        onClose={() => {}}
        onProposalApplied={appliedSpy}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'When will campus demand peak?' }));

    await waitFor(() => {
      expect(screen.getByTestId('advisor-forecast-chart')).toBeInTheDocument();
      expect(screen.getByTestId('advisor-optimization-card')).toBeInTheDocument();
      expect(screen.getByTestId('advisor-battery-dispatch-chart')).toBeInTheDocument();
      expect(screen.getByTestId('advisor-grid-utilization-bar')).toHaveTextContent(/3285 \/ 5000 kW/);
      expect(screen.getByTestId('advisor-grid-utilization-bar')).toHaveTextContent(/65\.7%/);
      expect(screen.getByText(/Saved \$426\.91/)).toBeInTheDocument();
      expect(screen.getByText(/225\.8 kW cut/)).toBeInTheDocument();
      expect(screen.getByText(/Demand Forecast · PREDICTED/)).toBeInTheDocument();
      expect(screen.getByTestId('advisor-action-proposal')).toBeInTheDocument();
    });

    expect(appliedSpy).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /Approve & Apply/i }));
    await waitFor(() => {
      expect(apiClient.approveProposal).toHaveBeenCalledWith('prop-1', { season: 'WINTER', weatherCondition: 'SNOW' });
      expect(screen.getByText('Action Applied')).toBeInTheDocument();
    });
  });

  it('renders anomaly card, non-comparable optimization warning, and degraded error state', async () => {
    vi.spyOn(apiClient, 'advisorChat').mockResolvedValueOnce({
      schemaVersion: '1.0.0',
      kind: 'ADVISOR_RESPONSE',
      mode: 'DETERMINISTIC_FALLBACK',
      model: 'deterministic-rule-v1',
      fallbackReason: 'AI_ENGINE_UNAVAILABLE',
      answer: 'Anomaly detected and baseline EV profile clipped.',
      citations: [],
      toolCalls: [],
      latencyMs: 10,
      checkedAt: '2026-12-25T12:00:00Z',
      anomalies: {
        provenance: 'PREDICTED',
        modelVersion: 'phase4-v1.0.0',
        anomalyCount: 1,
        findings: [
          {
            timestamp: '2026-12-25T14:00:00Z',
            observedDemandKw: 4600,
            expectedDemandKw: 3100,
            residualKw: 1500,
            anomalyScore: 0.72,
            isAnomaly: true,
            severity: 'HIGH',
            explanation: 'High-severity demand residual (1500.0 kW above expected).',
          },
        ],
      },
      optimization: {
        provenance: 'OPTIMIZED_RECOMMENDATION',
        status: 'OPTIMAL',
        solver: 'OR-Tools CBC_MIXED_INTEGER_PROGRAMMING',
        solveTimeMs: 9,
        constraintViolations: 0,
        metrics: {
          baselineTotalCostCurrency: 15000,
          optimizedTotalCostCurrency: 14800,
          costDeltaCurrency: -200,
          baselinePeakDemandKw: 4100,
          optimizedPeakDemandKw: 3900,
          peakDemandDeltaKw: -200,
          solarUtilizationPct: 100,
          evCompletionPct: 100,
          baselineComparable: 0,
          baselineEvShortfallKwh: 177.1,
        },
      },
    });

    const user = userEvent.setup();
    render(
      <AdvisorDrawer
        open
        onClose={() => {}}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Explain current anomalies' }));

    await waitFor(() => {
      expect(screen.getByTestId('advisor-anomaly-card')).toBeInTheDocument();
      expect(screen.getByText(/non-comparable at this extreme target/i)).toBeInTheDocument();
      expect(screen.getByText(/AI service unavailable/i)).toBeInTheDocument();
    });
  });

  it('progressively renders SSE streamed tokens, displays TTFT, and cancels cleanly via Stop', async () => {
    let releaseStream: (() => void) | undefined;
    let capturedSignal: AbortSignal | undefined;

    vi.spyOn(apiClient, 'advisorChatStream').mockImplementationOnce(async (_payload, handlers, signal) => {
      capturedSignal = signal;
      handlers.onMeta?.({ mode: 'GROQ_CLOUD', model: 'openai/gpt-oss-20b' });
      handlers.onToken?.('Peak demand ');
      handlers.onToken?.('is 3025 kW.');
      await new Promise<void>((resolve) => {
        releaseStream = resolve;
      });
      if (signal?.aborted) {
        return;
      }
      handlers.onDone({
        schemaVersion: '1.0.0',
        kind: 'ADVISOR_RESPONSE',
        mode: 'GROQ_CLOUD',
        model: 'openai/gpt-oss-20b',
        inferenceMode: 'streaming',
        ttftMs: 182,
        answer: 'Peak demand is 3025 kW.',
        citations: [],
        toolCalls: [],
        latencyMs: 410,
        checkedAt: '2027-01-02T06:40:00Z',
      });
    });

    const user = userEvent.setup();
    render(<AdvisorDrawer open onClose={() => {}} streamingEnabled />);

    await user.click(screen.getByRole('button', { name: 'When will campus demand peak?' }));

    await waitFor(() => {
      expect(screen.getByText('Peak demand is 3025 kW.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Stop/i })).toBeInTheDocument();
    });

    releaseStream?.();
    await waitFor(() => {
      expect(screen.getByText(/TTFT 182 ms/i)).toBeInTheDocument();
      expect(screen.getAllByText('Peak demand is 3025 kW.')).toHaveLength(1);
    });
    expect(capturedSignal?.aborted).toBe(false);

    // Second request: abort mid-stream via Stop button
    let secondSignal: AbortSignal | undefined;
    vi.spyOn(apiClient, 'advisorChatStream').mockImplementationOnce(async (_payload, handlers, signal) => {
      secondSignal = signal;
      handlers.onMeta?.({ mode: 'GROQ_CLOUD', model: 'openai/gpt-oss-20b' });
      handlers.onToken?.('Partial reply');
      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });

    await user.click(screen.getByRole('button', { name: 'Explain current anomalies' }));
    await waitFor(() => {
      expect(screen.getByText('Partial reply')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /Stop/i }));
    await waitFor(() => {
      expect(secondSignal?.aborted).toBe(true);
      expect(screen.getByText('Partial reply')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Stop/i })).not.toBeInTheDocument();
    });
  });
});
