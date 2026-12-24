import { useMemo } from 'react';
import type { CampusSimulationResponse } from '../../../types/api';
import {
  buildScenarioProfile24h,
  computeCampusUtilization,
  type GridOperatingStatus,
  type RecordedSessionSample,
} from '../lib/energyActivity';
import { formatKw } from '../lib/simMetrics';

interface CampusEnergyActivityPanelProps {
  sim: CampusSimulationResponse | undefined;
  telemetryUnavailable?: boolean;
  displayMinutes: number;
  recordedSamples: RecordedSessionSample[];
  variant?: 'integrated' | 'compact' | 'full';
}

const STATUS_STYLES: Record<GridOperatingStatus, string> = {
  NORMAL: 'bg-[#d8efcf] text-[#17592a] border-[#badcb0]',
  ELEVATED: 'bg-[#faedd1] text-[#96530a] border-[#e8cc93]',
  HIGH: 'bg-[#fbe1dc] text-[#962a1a] border-[#e5b3a9]',
  EXPORTING: 'bg-[#dff5eb] text-[#0e6645] border-[#a8e0c7]',
  UNAVAILABLE: 'bg-[#ece9df] text-[#4c554c] border-[#d6d3c7]',
};

const STATUS_LABELS: Record<GridOperatingStatus, string> = {
  NORMAL: 'NORMAL',
  ELEVATED: 'ELEVATED',
  HIGH: 'CRITICAL',
  EXPORTING: 'EXPORTING',
  UNAVAILABLE: 'UNAVAILABLE',
};

const METER_FILL: Record<GridOperatingStatus, string> = {
  NORMAL: '#1b7f37',
  ELEVATED: '#d98a1c',
  HIGH: '#c0392b',
  EXPORTING: '#10b981',
  UNAVAILABLE: '#9aa39a',
};

function PulseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <path
        d="M3 13h4l2.5-7 4 12 2.5-5H21"
        stroke="#1b7f37"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function toPolyline(points: Array<{ x: number; y: number }>): string {
  return points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

/**
 * Authoritative campus-wide grid utilization meter and synchronized 24-hour energy trend chart.
 * - `variant="integrated"`: renders directly at the top of the homepage sidebar under `⚡ Live campus activity`.
 * - `variant="compact"`: standalone compact summary card.
 * - `variant="full"`: full-scale chart on `/monitor`.
 */
export function CampusEnergyActivityPanel({
  sim,
  telemetryUnavailable = false,
  displayMinutes,
  recordedSamples,
  variant = 'compact',
}: CampusEnergyActivityPanelProps) {
  const isFull = variant === 'full';
  const isIntegrated = variant === 'integrated';
  const util = useMemo(() => computeCampusUtilization(sim), [sim]);
  const isUnavailable = telemetryUnavailable || !util.hasTelemetry;
  const effectiveStatus: GridOperatingStatus = isUnavailable ? 'UNAVAILABLE' : util.status;
  const profile = useMemo(() => (sim ? buildScenarioProfile24h(sim) : []), [sim]);

  const matchingRecorded = useMemo(
    () =>
      sim
        ? recordedSamples.filter(
            (s) => s.season === sim.season && s.weatherCondition === sim.weatherCondition,
          )
        : [],
    [recordedSamples, sim],
  );

  // Chart geometry (crisp lightweight SVG, zero extra dependencies)
  const W = isFull ? 760 : 280;
  const H = isFull ? 240 : 62;
  const padL = isFull ? 44 : 26;
  const padR = isFull ? 14 : 6;
  const padT = isFull ? 14 : 6;
  const padB = isFull ? 26 : 13;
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
  const xTicks = isFull ? [0, 180, 360, 540, 720, 900, 1080, 1260, 1440] : [0, 360, 720, 1080, 1440];
  const tickFontSize = isFull ? 10.5 : 7.5;

  return (
    <section
      aria-label="Campus-wide live power utilization and 24-hour energy trend"
      data-testid={
        isFull
          ? 'campus-energy-full'
          : isIntegrated
            ? 'campus-energy-integrated'
            : 'campus-energy-compact'
      }
      className={
        isFull
          ? 'space-y-3 rounded-2xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-4 shadow-[var(--eiq-shadow-sm)] sm:p-5'
          : isIntegrated
            ? 'space-y-1.5 border-b border-[#e4e2d6] pb-2'
            : 'space-y-1 rounded-2xl border border-[#dbe4d6] bg-[#f8f7f1] p-2 shadow-[var(--eiq-shadow-sm)]'
      }
    >
      {/* Header + Operating Status */}
      <div className="flex items-center justify-between gap-2">
        {isIntegrated ? (
          <div className="flex items-center gap-1.5">
            <PulseIcon />
            <h2 className="text-[14.5px] font-bold tracking-tight text-[#1a241b] min-[1440px]:text-[15.5px]">
              Live campus activity
            </h2>
          </div>
        ) : (
          <h3
            className={
              isFull
                ? 'text-base font-bold tracking-tight text-[#1a241b]'
                : 'text-[11.5px] font-bold tracking-tight text-[#1a241b]'
            }
          >
            Campus &middot; Energy Activity
          </h3>
        )}
        <span
          className={`inline-flex shrink-0 items-center rounded border px-1.5 py-[1px] font-bold uppercase tracking-wide ${
            isFull ? 'text-[10.5px]' : 'text-[8.5px]'
          } ${STATUS_STYLES[effectiveStatus]}`}
        >
          {STATUS_LABELS[effectiveStatus]}
        </span>
      </div>

      {/* Horizontal Grid Utilization Meter & Capacity */}
      <div className={isFull ? 'space-y-2' : 'space-y-1'}>
        <div
          className={`flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 tabular-nums ${
            isFull ? 'text-xs sm:text-sm' : 'text-[10.5px]'
          }`}
        >
          <span className="text-[#455145]">
            Demand <strong className="font-bold text-[#1a241b]">{isUnavailable ? '—' : formatKw(util.demandKw)}</strong>
            {isFull && (
              <span className="ml-3 text-[#455145]">
                Solar <strong className="font-bold text-[#1a7532]">{isUnavailable ? '—' : formatKw(util.solarKw)}</strong>
              </span>
            )}
          </span>
          <span className="text-right text-[#455145]">
            Grid import <strong className="font-bold text-[#1a241b]">{isUnavailable ? '—' : gridLabel}</strong>{' '}
            {!isUnavailable && (
              <span className="font-semibold text-[#1a592d]">({util.utilizationPct.toFixed(0)}%)</span>
            )}
          </span>
        </div>

        <div
          role="progressbar"
          aria-label="Campus grid capacity utilization"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={isUnavailable ? undefined : Math.round(util.utilizationPct)}
          aria-valuetext={isUnavailable ? 'Unavailable' : undefined}
          className={`w-full overflow-hidden rounded-full bg-[#e3e2d6] ${isFull ? 'h-3' : 'h-1.5'}`}
        >
          <div
            className="h-full rounded-full motion-safe:transition-all motion-safe:duration-300"
            style={{
              width: isUnavailable ? '0%' : `${Math.max(2, util.utilizationPct)}%`,
              backgroundColor: METER_FILL[effectiveStatus],
            }}
          />
        </div>

        <div
          className={`flex items-center justify-between text-[#586458] tabular-nums ${
            isFull ? 'text-xs' : 'text-[9.5px]'
          }`}
        >
          <span>Available {isUnavailable ? '—' : formatKw(util.availableCapacityKw)}</span>
          <span>Cap {isUnavailable ? '—' : formatKw(util.gridCapacityKw)}</span>
        </div>
      </div>

      {/* Synchronized Demand / Solar / Grid 24-Hour Trend Graph */}
      {sim && (
        <div className={isFull ? 'space-y-2 border-t border-[#e0ded2] pt-3' : 'space-y-0.5 pt-0.5'}>
          <div
            className={`flex items-center justify-between gap-1 font-medium text-[#4d594d] ${
              isFull ? 'text-xs' : 'text-[8.5px]'
            }`}
          >
            <div className="flex items-center gap-2.5">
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
            className={
              isFull
                ? 'block h-[220px] w-full overflow-visible sm:h-[260px]'
                : 'block h-[48px] w-full overflow-visible min-[1440px]:h-[56px]'
            }
          >
            <line x1={padL} y1={padT} x2={W - padR} y2={padT} stroke="#e3e1d4" strokeWidth={isFull ? 1 : 0.75} />
            <line
              x1={padL}
              y1={padT + plotH * 0.5}
              x2={W - padR}
              y2={padT + plotH * 0.5}
              stroke="#e8e6da"
              strokeWidth={isFull ? 0.9 : 0.65}
            />
            {isFull && (
              <>
                <line
                  x1={padL}
                  y1={padT + plotH * 0.25}
                  x2={W - padR}
                  y2={padT + plotH * 0.25}
                  stroke="#f0eee4"
                  strokeWidth="0.7"
                />
                <line
                  x1={padL}
                  y1={padT + plotH * 0.75}
                  x2={W - padR}
                  y2={padT + plotH * 0.75}
                  stroke="#f0eee4"
                  strokeWidth="0.7"
                />
              </>
            )}
            <line
              x1={padL}
              y1={zeroY}
              x2={W - padR}
              y2={zeroY}
              stroke={minVal < 0 ? '#9fa69f' : '#d5d2c4'}
              strokeWidth={isFull ? 1.1 : 0.85}
            />

            <text x={padL - 4} y={padT + 3} textAnchor="end" fontSize={tickFontSize} fill="#5c685c">
              {peakLabel}
            </text>
            {isFull && (
              <text
                x={padL - 4}
                y={padT + plotH * 0.5 + 3}
                textAnchor="end"
                fontSize={tickFontSize}
                fill="#5c685c"
              >
                {`${(((maxVal + minVal) * 0.5) / 1000).toFixed(1)}k`}
              </text>
            )}
            <text x={padL - 4} y={mapY(minVal) + 2.5} textAnchor="end" fontSize={tickFontSize} fill="#5c685c">
              {minLabel}
            </text>

            {xTicks.map((m) => (
              <text
                key={m}
                x={mapX(m)}
                y={H - (isFull ? 6 : 2)}
                textAnchor={m === 0 ? 'start' : m === 1440 ? 'end' : 'middle'}
                fontSize={tickFontSize}
                fill="#5c685c"
              >
                {isFull ? `${String(m / 60).padStart(2, '0')}:00` : String(m / 60).padStart(2, '0')}
              </text>
            ))}

            <polyline
              fill="none"
              stroke="#18b874"
              strokeWidth={isFull ? 2.2 : 1.4}
              strokeLinejoin="round"
              points={solarLine}
            />
            <polyline
              fill="none"
              stroke="#d9860d"
              strokeWidth={isFull ? 2.0 : 1.35}
              strokeDasharray={isFull ? '5 3' : '3 2'}
              strokeLinejoin="round"
              points={gridLine}
            />
            <polyline
              fill="none"
              stroke="#145a32"
              strokeWidth={isFull ? 2.4 : 1.75}
              strokeLinejoin="round"
              points={demandLine}
            />

            {matchingRecorded.map((s) => (
              <circle
                key={s.key}
                cx={mapX(s.minutes)}
                cy={mapY(s.demandKw)}
                r={isFull ? 3.5 : 1.8}
                fill="#fcfbf6"
                stroke="#145a32"
                strokeWidth={isFull ? 1.5 : 1.0}
              />
            ))}

            <line
              x1={markerX}
              y1={padT}
              x2={markerX}
              y2={H - padB}
              stroke="#1b7f37"
              strokeWidth={isFull ? 1.3 : 0.9}
              strokeDasharray="2.5 2"
            />
            <circle cx={markerX} cy={demandY} r={isFull ? 4.2 : 2.4} fill="#145a32" stroke="#fcfbf6" strokeWidth="1" />
            <circle cx={markerX} cy={solarY} r={isFull ? 3.8 : 2.2} fill="#18b874" stroke="#fcfbf6" strokeWidth="0.9" />
            <circle cx={markerX} cy={gridY} r={isFull ? 3.8 : 2.2} fill="#d9860d" stroke="#fcfbf6" strokeWidth="0.9" />
          </svg>

          <p className={`leading-tight text-[#5e6a5e] ${isFull ? 'text-xs' : 'text-[8.5px]'}`}>
            Calculated 24h profile (SIMULATED) &middot; {matchingRecorded.length} recorded sample
            {matchingRecorded.length === 1 ? '' : 's'}
            {isFull ? ` · Current marker at ${sim.timeLabel}` : ''}
          </p>
        </div>
      )}
    </section>
  );
}
