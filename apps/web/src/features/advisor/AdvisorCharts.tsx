import { ProvenanceBadge } from '../../components/ProvenanceBadge';
import type { AnomalyPayloadDto, ForecastPayloadDto, OptimizationPayloadDto } from './types';

export function ForecastBandChart({
  title,
  forecast,
  accentColor = '#1b7f37',
}: {
  title: string;
  forecast: ForecastPayloadDto;
  accentColor?: string;
}) {
  const pts = forecast.points ?? [];
  if (pts.length === 0) return null;

  const w = 328;
  const h = 122;
  const padL = 42;
  const padR = 10;
  const padT = 10;
  const padB = 22;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;

  const allVals = pts.flatMap((p) => [p.lowerKw, p.valueKw, p.upperKw, p.baselineKw]);
  const maxV = Math.max(10, ...allVals);
  const minV = Math.min(0, ...allVals);
  const midV = minV + (maxV - minV) / 2;
  const span = Math.max(1, maxV - minV);

  const fmtTime = (ts: string, fallback: string) => {
    const m = /T(\d{2}:\d{2})/.exec(ts);
    return m ? m[1] : fallback;
  };
  const midIdx = Math.floor((pts.length - 1) / 2);

  const xOf = (i: number) =>
    padL + (pts.length > 1 ? (i / (pts.length - 1)) * innerW : innerW / 2);
  const yOf = (v: number) => padT + innerH - ((v - minV) / span) * innerH;

  const linePath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.valueKw).toFixed(1)}`)
    .join(' ');
  const basePath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.baselineKw).toFixed(1)}`)
    .join(' ');
  const bandUpper = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.upperKw).toFixed(1)}`)
    .join(' ');
  const bandLower = [...pts]
    .reverse()
    .map((p, i) => `L${xOf(pts.length - 1 - i).toFixed(1)},${yOf(p.lowerKw).toFixed(1)}`)
    .join(' ');
  const bandPath = `${bandUpper} ${bandLower} Z`;

  return (
    <div
      className="mt-2 rounded-lg border border-[#d6d7cc] bg-[#fcfbf6] p-2.5"
      data-testid="advisor-forecast-chart"
    >
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-[11px] font-semibold text-[#1f2920]">{title}</span>
        <ProvenanceBadge provenance="PREDICTED" />
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full"
        role="img"
        aria-label={`${title} ${forecast.horizonHours} hour forecast with P10 to P90 uncertainty band`}
      >
        <line x1={padL} y1={padT} x2={padL} y2={padT + innerH} stroke="#c8cabe" strokeWidth="1" />
        <line
          x1={padL}
          y1={padT + innerH / 2}
          x2={padL + innerW}
          y2={padT + innerH / 2}
          stroke="#e2e3d8"
          strokeWidth="0.8"
        />
        <line
          x1={padL}
          y1={padT + innerH}
          x2={padL + innerW}
          y2={padT + innerH}
          stroke="#c8cabe"
          strokeWidth="1"
        />
        <text x={padL - 4} y={padT + 6} textAnchor="end" fontSize="8" fill="#4f5b50">
          {Math.round(maxV)} kW
        </text>
        <text x={padL - 4} y={padT + innerH / 2 + 3} textAnchor="end" fontSize="7.5" fill="#637065">
          {Math.round(midV)}
        </text>
        <text x={padL - 4} y={padT + innerH} textAnchor="end" fontSize="8" fill="#4f5b50">
          {Math.round(minV)}
        </text>
        <text x={padL} y={h - 5} textAnchor="start" fontSize="8" fill="#4f5b50">
          {fmtTime(pts[0].timestamp, '0h')}
        </text>
        <text x={padL + innerW / 2} y={h - 5} textAnchor="middle" fontSize="8" fill="#637065">
          {fmtTime(pts[midIdx].timestamp, `${Math.round(forecast.horizonHours / 2)}h`)}
        </text>
        <text x={padL + innerW} y={h - 5} textAnchor="end" fontSize="8" fill="#4f5b50">
          {fmtTime(pts[pts.length - 1].timestamp, `${forecast.horizonHours}h`)}
        </text>
        <path d={bandPath} fill={accentColor} fillOpacity="0.18" />
        <path d={basePath} fill="none" stroke="#5d675f" strokeWidth="1.2" strokeDasharray="4 3" />
        <path d={linePath} fill="none" stroke={accentColor} strokeWidth="2.0" />
      </svg>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#455147]">
        <span>Peak: <strong>{forecast.peakKw.toFixed(1)} kW</strong></span>
        {typeof forecast.totalEnergyKwh === 'number' && (
          <span>Total: <strong>{forecast.totalEnergyKwh.toFixed(1)} kWh</strong></span>
        )}
        <span>Band: P10–P90</span>
        <span className="text-[#5d675f]">- - Baseline</span>
      </div>
    </div>
  );
}

export function OptimizationSummaryCard({ optimization }: { optimization: OptimizationPayloadDto }) {
  const m = optimization.metrics ?? {};
  const isComparable = m.baselineComparable !== 0;

  return (
    <div
      className="mt-2 rounded-lg border border-[#c6d7c8] bg-[#f4f8f3] p-2.5"
      data-testid="advisor-optimization-card"
    >
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-[11px] font-semibold text-[#183820]">
          OR-Tools Dispatch ({optimization.status})
        </span>
        <ProvenanceBadge provenance="OPTIMIZED_RECOMMENDATION" />
      </div>

      {optimization.status === 'INFEASIBLE' ? (
        <p className="text-[11.5px] text-[#8c2d19]">
          Infeasible: {optimization.infeasibilityReason ?? 'Constraints cannot be satisfied.'}
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded border border-[#dce3da] bg-white/80 px-2 py-1.5">
              <div className="text-[10px] text-[#526054]">Predicted Cost Savings (Sim)</div>
              {(() => {
                const base = m.baselineTotalCostCurrency ?? 0;
                const opt = m.optimizedTotalCostCurrency ?? 0;
                const saved = base - opt;
                const pct = base > 0 ? (saved / base) * 100 : 0;
                return (
                  <>
                    <div className={`font-bold ${saved >= 0 ? 'text-[#1b7f37]' : 'text-[#8c2d19]'}`}>
                      {saved >= 0 ? `Saved $${saved.toFixed(2)}` : `+$${Math.abs(saved).toFixed(2)}`}
                      {base > 0 ? ` (${Math.abs(pct).toFixed(1)}%)` : ''}
                    </div>
                    <div className="text-[9.5px] text-[#5c685d]">
                      ${base.toFixed(0)} → ${opt.toFixed(0)}
                    </div>
                  </>
                );
              })()}
            </div>
            <div className="rounded border border-[#dce3da] bg-white/80 px-2 py-1.5">
              <div className="text-[10px] text-[#526054]">Peak Demand Reduction</div>
              {(() => {
                const baseP = m.baselinePeakDemandKw ?? 0;
                const optP = m.optimizedPeakDemandKw ?? 0;
                const cut = baseP - optP;
                const pct = baseP > 0 ? (cut / baseP) * 100 : 0;
                return (
                  <>
                    <div className={`font-bold ${cut >= 0 ? 'text-[#1b7f37]' : 'text-[#8c2d19]'}`}>
                      {cut >= 0 ? `${cut.toFixed(1)} kW cut` : `+${Math.abs(cut).toFixed(1)} kW`}
                      {baseP > 0 ? ` (${Math.abs(pct).toFixed(1)}%)` : ''}
                    </div>
                    <div className="text-[9.5px] text-[#5c685d]">
                      {baseP.toFixed(0)} → {optP.toFixed(0)} kW
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[10px] text-[#455347]">
            <span>Solar util: <strong>{(m.solarUtilizationPct ?? 0).toFixed(0)}%</strong></span>
            <span>EV: <strong>{(m.evCompletionPct ?? 100).toFixed(0)}%</strong></span>
            <span>Violations: <strong>{optimization.constraintViolations}</strong></span>
            <span>Solve: <strong>{optimization.solveTimeMs} ms</strong></span>
          </div>
          {optimization.inputSource && (
            <div className="mt-1 text-[9.5px] text-[#536155]">
              Input:{' '}
              <strong>
                {optimization.inputSource === 'ML_FORECAST'
                  ? `ML Forecast${optimization.forecastModelVersion ? ` (${optimization.forecastModelVersion})` : ''}${optimization.isColdStart ? ' · Cold-start' : ''}`
                  : optimization.inputSource === 'CUSTOM_ARRAY'
                    ? 'Custom Forecast Array'
                    : 'Deterministic Profile'}
              </strong>
              {optimization.fallbackReason && (
                <span className="ml-1 text-[#7a5200]">({optimization.fallbackReason})</span>
              )}
            </div>
          )}
          {!isComparable && (
            <p className="mt-1.5 rounded border border-[#e3c27a] bg-[#fff8e6] px-2 py-1 text-[10px] text-[#7a5200]">
              Baseline EV profile clipped by {(m.baselineEvShortfallKwh ?? 0).toFixed(1)} kWh; cost comparison is non-comparable at this extreme target.
            </p>
          )}
        </>
      )}
    </div>
  );
}

export function AnomalySummaryCard({ anomalies }: { anomalies: AnomalyPayloadDto }) {
  const f = anomalies.findings?.[0];
  if (!f) return null;
  const tone =
    f.severity === 'HIGH'
      ? 'border-[#e0a29a] bg-[#fdf1ef] text-[#8c2d19]'
      : f.severity === 'MEDIUM'
        ? 'border-[#e5c27b] bg-[#fff7e5] text-[#7a5200]'
        : f.severity === 'LOW'
          ? 'border-[#d8d4a7] bg-[#faf9eb] text-[#5c5920]'
          : 'border-[#d1dbc9] bg-[#f4f8f3] text-[#1f4e2a]';

  return (
    <div className={`mt-2 rounded-lg border p-2.5 text-[11px] ${tone}`} data-testid="advisor-anomaly-card">
      <div className="mb-1 flex items-center justify-between gap-1">
        <span className="font-semibold">Anomaly Check: {f.severity}</span>
        <ProvenanceBadge provenance="PREDICTED" />
      </div>
      <p className="leading-snug">{f.explanation}</p>
      <div className="mt-1 flex flex-wrap gap-3 text-[10px] opacity-85">
        <span>Observed: {f.observedDemandKw.toFixed(1)} kW</span>
        <span>Expected: {f.expectedDemandKw.toFixed(1)} kW</span>
        <span>Residual: {f.residualKw >= 0 ? '+' : ''}{f.residualKw.toFixed(1)} kW</span>
      </div>
    </div>
  );
}
