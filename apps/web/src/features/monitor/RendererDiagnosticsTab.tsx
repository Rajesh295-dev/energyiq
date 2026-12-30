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
        cls: 'border-[var(--mon-amber-border)] bg-[var(--mon-amber-bg)] text-[var(--mon-amber)]',
      }
    : hasRecordedFrames
      ? {
          label: 'Last Recorded · Idle',
          cls: 'border-[var(--mon-green-border)] bg-[var(--mon-green-bg)] text-[var(--mon-green)]',
        }
      : isInitializing
        ? {
            label: 'Initializing',
            cls: 'border-[var(--mon-border)] bg-[var(--mon-surface-elevated)] text-[var(--mon-ink-secondary)]',
          }
        : {
            label: 'Idle · No Samples Yet',
            cls: 'border-[var(--mon-border)] bg-[var(--mon-surface-elevated)] text-[var(--mon-ink-secondary)]',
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
      className="space-y-4 rounded-md border border-[var(--mon-border)] bg-[var(--mon-surface)] p-4 shadow-[var(--mon-shadow)] sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--mon-border-subtle)] pb-3">
        <div>
          <h2 className="text-lg font-bold text-[var(--mon-ink)]">Browser-Local 3D Renderer Diagnostics</h2>
          <p className="text-xs text-[var(--mon-ink-muted)]">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <span
            data-testid="renderer-availability-badge"
            className={`rounded border px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide ${statusBadge.cls}`}
          >
            {statusBadge.label}
          </span>
          {onOpenCampus && (
            <button
              type="button"
              onClick={onOpenCampus}
              className="cursor-pointer rounded border border-[var(--mon-green-border)] bg-[var(--mon-green-bg)] px-3 py-1 text-xs font-semibold text-[var(--mon-green)] transition-colors hover:bg-[#145a32] hover:text-white"
            >
              Open 3D Campus
            </button>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:gap-4 tabular-nums">
        <div className="flex flex-col justify-between rounded border border-[var(--mon-border)] bg-[var(--mon-surface-elevated)] p-3 lg:min-h-[124px] lg:p-5">
          <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--mon-ink-muted)] lg:text-[11px]">Frame Rate</dt>
          <dd className="mt-1 text-lg font-bold text-[var(--mon-ink)] lg:mt-2 lg:text-2xl">
            {hasRecordedFrames ? `${metrics.fps} fps` : isUnavailable ? 'N/A' : '—'}
          </dd>
          <dd className="text-[11px] text-[var(--mon-ink-muted)] lg:mt-1 lg:text-xs">
            {hasRecordedFrames
              ? `avg ${metrics.frameTimeMs} ms · p95 ${metrics.p95FrameTimeMs} ms`
              : isUnavailable
                ? '2D fallback active'
                : 'Awaiting first render'}
          </dd>
        </div>
        <div className="flex flex-col justify-between rounded border border-[var(--mon-border)] bg-[var(--mon-surface-elevated)] p-3 lg:min-h-[124px] lg:p-5">
          <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--mon-ink-muted)] lg:text-[11px]">Draw Calls</dt>
          <dd className="mt-1 text-lg font-bold text-[var(--mon-ink)] lg:mt-2 lg:text-2xl">
            {hasRecordedFrames ? metrics.drawCalls : '—'}
          </dd>
          <dd className="text-[11px] text-[var(--mon-ink-muted)] lg:mt-1 lg:text-xs">
            {hasRecordedFrames ? `${metrics.triangles.toLocaleString()} tris` : 'Idle'}
          </dd>
        </div>
        <div className="flex flex-col justify-between rounded border border-[var(--mon-border)] bg-[var(--mon-surface-elevated)] p-3 lg:min-h-[124px] lg:p-5">
          <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--mon-ink-muted)] lg:text-[11px]">GPU Buffers</dt>
          <dd className="mt-1 text-lg font-bold text-[var(--mon-ink)] lg:mt-2 lg:text-2xl">
            {hasRecordedFrames ? `${metrics.geometries} geo / ${metrics.textures} tex` : '—'}
          </dd>
          <dd className="text-[11px] text-[var(--mon-ink-muted)] lg:mt-1 lg:text-xs">
            {hasRecordedFrames ? `${metrics.programs} shader programs` : metrics.renderMode}
          </dd>
        </div>
        <div className="flex flex-col justify-between rounded border border-[var(--mon-border)] bg-[var(--mon-surface-elevated)] p-3 lg:min-h-[124px] lg:p-5">
          <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--mon-ink-muted)] lg:text-[11px]">3D Asset Load</dt>
          <dd className="mt-1 text-lg font-bold text-[var(--mon-ink)] lg:mt-2 lg:text-2xl">
            {metrics.loadedAssetCount > 0 ? `${metrics.assetLoadDurationMs} ms` : '—'}
          </dd>
          <dd className="text-[11px] text-[var(--mon-ink-muted)] lg:mt-1 lg:text-xs">
            {metrics.loadedAssetCount > 0
              ? `${metrics.loadedAssetCount} GLB loads${metrics.loadedAssetBytes > 0 ? ` · ${(metrics.loadedAssetBytes / 1024).toFixed(0)} KB` : ''}`
              : 'Not loaded yet'}
          </dd>
        </div>
        <div className="flex flex-col justify-between rounded border border-[var(--mon-border)] bg-[var(--mon-surface-elevated)] p-3 lg:min-h-[124px] lg:p-5">
          <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--mon-ink-muted)] lg:text-[11px]">JS Memory</dt>
          <dd className="mt-1 text-lg font-bold text-[var(--mon-ink)] lg:mt-2 lg:text-2xl">
            {metrics.jsHeapUsedMb !== null ? `${metrics.jsHeapUsedMb} MB` : 'N/A'}
          </dd>
          <dd className="text-[11px] text-[var(--mon-ink-muted)] lg:mt-1 lg:text-xs">
            {metrics.jsHeapLimitMb !== null ? `of ${metrics.jsHeapLimitMb} MB heap` : 'Browser-restricted'}
          </dd>
        </div>
        <div className="flex flex-col justify-between rounded border border-[var(--mon-border)] bg-[var(--mon-surface-elevated)] p-3 lg:min-h-[124px] lg:p-5">
          <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--mon-ink-muted)] lg:text-[11px]">Stream &amp; GPU</dt>
          <dd className="mt-1 text-sm font-bold text-[var(--mon-ink)] lg:mt-2 lg:text-xl">
            {telemetryStatus} &middot; {metrics.activeRenderFrames} frames
          </dd>
          <dd className="truncate text-[11px] text-[var(--mon-ink-muted)] lg:mt-1 lg:text-xs" title={metrics.gpuRenderer}>
            {metrics.gpuRenderer}
          </dd>
        </div>
      </dl>
    </section>
  );
}
