import { useMemo } from 'react';
import type { CampusSimulationResponse } from '../../../types/api';
import {
  buildScenarioProfile24h,
  computeCampusUtilization,
  type RecordedSessionSample,
} from '../lib/energyActivity';
import { formatKw } from '../lib/simMetrics';

interface CampusEnergyActivityPanelProps {
  sim: CampusSimulationResponse;
  displayMinutes: number;
  recordedSamples: RecordedSessionSample[];
}

const STATUS_STYLES = {
  NORMAL: 'bg-[#d8efcf] text-[#17592a] border-[#badcb0]',
  ELEVATED: 'bg-[#faedd1] text-[#96530a] border-[#e8cc93]',
  HIGH: 'bg-[#fbe1dc] text-[#962a1a] border-[#e5b3a9]',
  EXPORTING: 'bg-[#dff5eb] text-[#0e6645] border-[#a8e0c7]',
} as const;

const METER_FILL = {
  NORMAL: '#1b7f37',
  ELEVATED: '#d98a1c',
  HIGH: '#c0392b',
  EXPORTING: '#10b981',
} as const;

function toPolyline(points: Array<{ x: number; y: number }>): string {
  return points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

/**
 * Compact campus-wide live grid utilization meter and dynamic 24-hour energy trend chart.
 * Always reflects the ENTIRE campus regardless of which building/asset card is selected.
 * Distinguishes calculated 24-hour scenario profile curves from actual recorded backend samples.
 */
export function CampusEnergyActivityPanel({
  sim,
  displayMinutes,
  recordedSamples,
}: CampusEnergyActivityPanelProps) {
  const util = useMemo(() => computeCampusUtilization(sim), [sim]);
  const profile = useMemo(() => buildScenarioProfile24h(sim), [sim]);

  const matchingRecorded = useMemo(
    () =>
      recordedSamples.filter(
        (s) => s.season === sim.season && s.weatherCondition === sim.weatherCondition,
      ),
    [recordedSamples, sim.season, sim.weatherCondition],
  );

  // Chart geometry (crisp lightweight SVG, zero extra dependencies)
  const W = 280;
  const H = 88;
  const padL = 29;
  const padR = 6;
  const padT = 8;
  const padB = 16;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const allValues = [
    ...profile.flatMap((p) => [p.demandKw, p.solarKw, p.signedGridKw]),
    ...matchingRecorded.flatMap((s) => [s.demandKw, s.solarKw, s.signedGridKw]),
    0,
  ];
  const minVal = Math.min(0, ...allValues);
  const rawMax = Math.max(1000, ...allValues);
  const maxVal = Math.ceil(rawMax / 500) * 500;
  const span = Math.max(1, maxVal - minVal);

  const mapX = (mins: number) => padL + (Math.max(0, Math.min(1440, mins)) / 1440) * plotW;
  const mapY = (kw: number) => padT + ((maxVal - kw) / span) * plotH;

  const zeroY = mapY(0);
  const demandLine = toPolyline(profile.map((p) => ({ x: mapX(p.minutes), y: mapY(p.demandKw) })));
  const solarLine = toPolyline(profile.map((p) => ({ x: mapX(p.minutes), y: mapY(p.solarKw) })));
  const gridLine = toPolyline(profile.map((p) => ({ x: mapX(p.minutes), y: mapY(p.signedGridKw) })));

  // Active synchronized marker strictly pinned to current authoritative backend values
  const markerX = mapX(displayMinutes);
  const demandY = mapY(util.demandKw);
  const solarY = mapY(util.solarKw);
  const gridY = mapY(util.signedGridKw);

  const isExporting = util.gridExportKw > 0.05;
  const gridLabel = isExporting
    ? `-${Math.round(util.gridExportKw).toLocaleString('en-US')} kW exp.`
    : `${Math.round(util.gridImportKw).toLocaleString('en-US')} kW`;
  const peakLabel = `${(maxVal / 1000).toFixed(maxVal % 1000 === 0 ? 0 : 1)}k`;
  const minLabel = minVal < 0 ? `-${(Math.abs(minVal) / 1000).toFixed(1)}k` : '0';

  return (
    <section
      aria-label="Campus-wide live power utilization and 24-hour energy trend"
      className="space-y-1 rounded-2xl border border-[#dbe4d6] bg-[#f8f7f1] p-2 shadow-[var(--eiq-shadow-sm)] min-[1440px]:space-y-1.5 min-[1440px]:p-2.5"
    >
      {/* Header + Operating Status */}
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[12px] font-bold tracking-tight text-[#1a241b]">
          Campus &middot; Energy Activity
        </h3>
        <span
          className={`inline-flex shrink-0 items-center rounded border px-1.5 py-[1px] text-[9px] font-bold uppercase tracking-wide ${STATUS_STYLES[util.status]}`}
        >
          {util.status}
        </span>
      </div>

      {/* Campus-wide KPI line + Grid Capacity Progress Meter */}
      <div className="space-y-1">
        <div className="flex items-baseline justify-between gap-1 text-[10.5px] tabular-nums">
          <span className="text-[#455145]">
            Demand <strong className="font-bold text-[#1a241b]">{formatKw(util.demandKw)}</strong>
          </span>
          <span className="text-right text-[#455145]">
            Grid <strong className="font-bold text-[#1a241b]">{gridLabel}</strong>{' '}
            <span className="font-semibold text-[#1a592d]">({util.utilizationPct.toFixed(0)}%)</span>
          </span>
        </div>

        <div
          role="progressbar"
          aria-label="Campus grid capacity utilization"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(util.utilizationPct)}
          className="h-2 w-full overflow-hidden rounded-full bg-[#e3e2d6]"
        >
          <div
            className="h-full rounded-full motion-safe:transition-all motion-safe:duration-300"
            style={{
              width: `${Math.max(2, util.utilizationPct)}%`,
              backgroundColor: METER_FILL[util.status],
            }}
          />
        </div>

        <div className="flex items-center justify-between text-[9.5px] text-[#586458] tabular-nums">
          <span>Available {formatKw(util.availableCapacityKw)}</span>
          <span>Cap {formatKw(util.gridCapacityKw)}</span>
        </div>
      </div>

      {/* Compact 24-Hour Dynamic Multi-Line Energy Trend Chart */}
      <div className="space-y-0.5 border-t border-[#e0ded2] pt-1">
        <div className="flex items-center justify-between gap-1 text-[9px] font-medium text-[#4d594d]">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-[2px] w-2.5 rounded-full bg-[#145a32]" aria-hidden="true" />
              Demand
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-[2px] w-2.5 rounded-full bg-[#18b874]" aria-hidden="true" />
              Solar
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-[2px] w-2.5 rounded-full bg-[#d9860d]" aria-hidden="true" />
              Grid
            </span>
          </div>
          <span className="tabular-nums text-[#5b675b]">kW</span>
        </div>

        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`24-hour simulated energy profile for ${sim.season}, ${sim.weatherCondition}. Current marker at ${sim.timeLabel}: demand ${formatKw(util.demandKw)}, solar ${formatKw(util.solarKw)}, grid ${gridLabel}.`}
          className="block h-[60px] w-full overflow-visible min-[1440px]:h-[84px]"
        >
          {/* Subtle gridlines */}
          <line x1={padL} y1={padT} x2={W - padR} y2={padT} stroke="#e3e1d4" strokeWidth="0.8" />
          <line
            x1={padL}
            y1={padT + plotH * 0.5}
            x2={W - padR}
            y2={padT + plotH * 0.5}
            stroke="#e8e6da"
            strokeWidth="0.7"
          />
          <line
            x1={padL}
            y1={zeroY}
            x2={W - padR}
            y2={zeroY}
            stroke={minVal < 0 ? '#9fa69f' : '#d5d2c4'}
            strokeWidth="0.9"
          />

          {/* Y-axis unit ticks */}
          <text x={padL - 3} y={padT + 3} textAnchor="end" fontSize="7.5" fill="#5c685c">
            {peakLabel}
          </text>
          <text x={padL - 3} y={mapY(minVal) + 2.5} textAnchor="end" fontSize="7.5" fill="#5c685c">
            {minLabel}
          </text>

          {/* X-axis 6-hour ticks */}
          {[0, 360, 720, 1080, 1440].map((m) => (
            <text
              key={m}
              x={mapX(m)}
              y={H - 3}
              textAnchor={m === 0 ? 'start' : m === 1440 ? 'end' : 'middle'}
              fontSize="7.5"
              fill="#5c685c"
            >
              {String(m / 60).padStart(2, '0')}
            </text>
          ))}

          {/* Calculated 24-hour scenario profile curves */}
          <polyline fill="none" stroke="#18b874" strokeWidth="1.5" strokeLinejoin="round" points={solarLine} />
          <polyline
            fill="none"
            stroke="#d9860d"
            strokeWidth="1.45"
            strokeDasharray="3 2"
            strokeLinejoin="round"
            points={gridLine}
          />
          <polyline fill="none" stroke="#145a32" strokeWidth="1.85" strokeLinejoin="round" points={demandLine} />

          {/* Actual recorded session samples (hollow rings, distinct from profile line) */}
          {matchingRecorded.map((s) => (
            <circle
              key={s.key}
              cx={mapX(s.minutes)}
              cy={mapY(s.demandKw)}
              r="2.1"
              fill="#fcfbf6"
              stroke="#145a32"
              strokeWidth="1.1"
            />
          ))}

          {/* Synchronized vertical timeline cursor + live dots */}
          <line
            x1={markerX}
            y1={padT}
            x2={markerX}
            y2={H - padB}
            stroke="#1b7f37"
            strokeWidth="1"
            strokeDasharray="2 2"
          />
          <circle cx={markerX} cy={demandY} r="2.8" fill="#145a32" stroke="#fcfbf6" strokeWidth="1" />
          <circle cx={markerX} cy={solarY} r="2.5" fill="#18b874" stroke="#fcfbf6" strokeWidth="0.9" />
          <circle cx={markerX} cy={gridY} r="2.5" fill="#d9860d" stroke="#fcfbf6" strokeWidth="0.9" />
        </svg>

        <p className="text-[9px] leading-tight text-[#5e6a5e]">
          Calculated 24h profile (SIMULATED) &middot; {matchingRecorded.length} recorded sample
          {matchingRecorded.length === 1 ? '' : 's'}
        </p>
      </div>
    </section>
  );
}
