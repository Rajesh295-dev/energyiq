import type { EvSimulationSnapshotDto } from '../../../types/api';

interface EvFixtureBannerProps {
  evSim: EvSimulationSnapshotDto | null | undefined;
  onExitFixture?: () => void;
}

/**
 * Unmistakable banner displayed ONLY when an isolated deterministic EV test fixture is active.
 * Never shown during normal visitor-local live operation.
 */
export function EvFixtureBanner({ evSim, onExitFixture }: EvFixtureBannerProps) {
  if (!evSim?.isTestFixture) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="ev-fixture-banner"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d49a2a] bg-[#fef3d6] px-4 py-1.5 text-[11.5px] font-semibold text-[#6f3f05]"
    >
      <div className="flex items-center gap-2">
        <span className="inline-block h-2 w-2 rounded-full bg-[#b86714]" aria-hidden="true" />
        <span>
          {evSim.fixtureLabel ?? 'SIMULATED TEST FIXTURE · ACCELERATED'}
          {evSim.fixtureId ? ` (${evSim.fixtureId})` : ''}
          {evSim.timeScale > 1 ? ` · ${evSim.timeScale}× fixture scale` : ''}
        </span>
      </div>
      {onExitFixture && (
        <button
          type="button"
          onClick={onExitFixture}
          className="cursor-pointer rounded-full border border-[#a86a17] bg-[#fcfbf6] px-2.5 py-0.5 text-[11px] font-semibold text-[#6f3f05] hover:bg-[#fae8bc]"
        >
          Return to Live Campus
        </button>
      )}
    </div>
  );
}
