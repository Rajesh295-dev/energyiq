import type { RendererPerformanceMetrics } from '../campus-twin/lib/rendererMetrics';
import type { TelemetryStreamStatus } from '../campus-twin/lib/useCampusTelemetryStream';

interface RendererDiagnosticsTabProps {
  metrics: RendererPerformanceMetrics;
  telemetryStatus: TelemetryStreamStatus;
  onOpenCampus?: () => void;
}

/**
 * Browser-local WebGL & Three.js performance telemetry preserved in React because server-side
 * Prometheus/Grafana cannot measure per-visitor GPU frame pacing, draw calls, or shader state.
 * Distinguishes uninitialized/idle, last-recorded, and unavailable WebGL states honestly.
 */
export function RendererDiagnosticsTab({
  metrics,
  telemetryStatus,
  onOpenCampus,
}: RendererDiagnosticsTabProps) {
  const isUnavailable = metrics.availability === 'UNAVAILABLE';
  const hasRecordedFrames = metrics.activeRenderFrames > 0 && !isUnavailable;
  const isInitializing = metrics.availability === 'INITIALIZING';
  const formattedTime = metrics.lastUpdatedIso
    ? new Date(metrics.lastUpdatedIso).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;

  const statusBadge = isUnavailable
    ? {
        label: 'WebGL Unavailable',
        cls: 'border-[#e6cc93] bg-[#fdf1d4] text-[#7c4908]',
      }
    : hasRecordedFrames
      ? {
          label: 'Last Recorded · Idle',
          cls: 'border-[#badcb0] bg-[#e2f3de] text-[#17592a]',
        }
      : isInitializing
        ? {
            label: 'Initializing',
            cls: 'border-[var(--eiq-border)] bg-[#f4f2e8] text-[#4c584c]',
          }
        : {
            label: 'Idle · No Samples Yet',
            cls: 'border-[var(--eiq-border)] bg-[#f4f2e8] text-[#4c584c]',
          };

  const subtitle = isUnavailable
    ? `${metrics.unavailableReason ?? 'WebGL context unavailable.'} Interactive 2D fallback remains operational.`
    : hasRecordedFrames
      ? `Last-recorded Campus View metrics (on-demand rendering pauses while viewing Monitor${formattedTime ? ` · updated ${formattedTime}` : ''}).`
      : 'No 3D frames recorded in this browser tab yet. Open Campus View to capture live frame timings.';

  return (
    <section
      aria-label="3D renderer and performance diagnostics"
      data-testid="monitor-renderer-diagnostics"
      className="space-y-4 rounded-2xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-4 shadow-[var(--eiq-shadow-sm)] sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e3d6] pb-3">
        <div>
          <h2 className="text-lg font-bold text-[#1a241b]">Browser-Local 3D Renderer Diagnostics</h2>
          <p className="text-xs text-[#546054]">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <span
            data-testid="renderer-availability-badge"
            className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide ${statusBadge.cls}`}
          >
            {statusBadge.label}
          </span>
          {onOpenCampus && (
            <button
              type="button"
              onClick={onOpenCampus}
              className="cursor-pointer rounded-full border border-[#145a32] bg-[#145a32] px-3 py-1 text-xs font-semibold text-white hover:bg-[#114b29]"
            >
              Open 3D Campus
            </button>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-6 tabular-nums">
        <div className="rounded-xl border border-[#e6e4d8] bg-[#faf9f4] p-3">
          <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[#5c685c]">Frame Rate</dt>
          <dd className="mt-1 text-lg font-bold text-[#1a241b]">
            {hasRecordedFrames ? `${metrics.fps} fps` : isUnavailable ? 'N/A' : '—'}
          </dd>
          <dd className="text-[11px] text-[#546054]">
            {hasRecordedFrames
              ? `avg ${metrics.frameTimeMs} ms · p95 ${metrics.p95FrameTimeMs} ms`
              : isUnavailable
                ? '2D fallback active'
                : 'Awaiting first render'}
          </dd>
        </div>
        <div className="rounded-xl border border-[#e6e4d8] bg-[#faf9f4] p-3">
          <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[#5c685c]">Draw Calls</dt>
          <dd className="mt-1 text-lg font-bold text-[#1a241b]">
            {hasRecordedFrames ? metrics.drawCalls : '—'}
          </dd>
          <dd className="text-[11px] text-[#546054]">
            {hasRecordedFrames ? `${metrics.triangles.toLocaleString()} tris` : 'Idle'}
          </dd>
        </div>
        <div className="rounded-xl border border-[#e6e4d8] bg-[#faf9f4] p-3">
          <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[#5c685c]">GPU Buffers</dt>
          <dd className="mt-1 text-lg font-bold text-[#1a241b]">
            {hasRecordedFrames ? `${metrics.geometries} geo / ${metrics.textures} tex` : '—'}
          </dd>
          <dd className="text-[11px] text-[#546054]">
            {hasRecordedFrames ? `${metrics.programs} shader programs` : metrics.renderMode}
          </dd>
        </div>
        <div className="rounded-xl border border-[#e6e4d8] bg-[#faf9f4] p-3">
          <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[#5c685c]">3D Asset Load</dt>
          <dd className="mt-1 text-lg font-bold text-[#1a241b]">
            {metrics.loadedAssetCount > 0 ? `${metrics.assetLoadDurationMs} ms` : '—'}
          </dd>
          <dd className="text-[11px] text-[#546054]">
            {metrics.loadedAssetCount > 0
              ? `${metrics.loadedAssetCount} GLB loads${metrics.loadedAssetBytes > 0 ? ` · ${(metrics.loadedAssetBytes / 1024).toFixed(0)} KB` : ''}`
              : 'Not loaded yet'}
          </dd>
        </div>
        <div className="rounded-xl border border-[#e6e4d8] bg-[#faf9f4] p-3">
          <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[#5c685c]">JS Memory</dt>
          <dd className="mt-1 text-lg font-bold text-[#1a241b]">
            {metrics.jsHeapUsedMb !== null ? `${metrics.jsHeapUsedMb} MB` : 'N/A'}
          </dd>
          <dd className="text-[11px] text-[#546054]">
            {metrics.jsHeapLimitMb !== null ? `of ${metrics.jsHeapLimitMb} MB heap` : 'Browser-restricted'}
          </dd>
        </div>
        <div className="rounded-xl border border-[#e6e4d8] bg-[#faf9f4] p-3">
          <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[#5c685c]">Stream &amp; GPU</dt>
          <dd className="mt-1 text-sm font-bold text-[#1a241b]">
            {telemetryStatus} &middot; {metrics.activeRenderFrames} frames
          </dd>
          <dd className="truncate text-[11px] text-[#546054]" title={metrics.gpuRenderer}>
            {metrics.gpuRenderer}
          </dd>
        </div>
      </dl>
    </section>
  );
}
