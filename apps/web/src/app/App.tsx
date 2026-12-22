import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../lib/api/client';
import { CampusHeader } from '../features/campus-foundation/CampusHeader';
import { AssetCatalog } from '../features/campus-foundation/AssetCatalog';
import { ScenarioList } from '../features/campus-foundation/ScenarioList';
import { SystemStatusPanel } from '../features/status/SystemStatusPanel';

export function App() {
  const campusQuery = useQuery({
    queryKey: ['campus'],
    queryFn: ({ signal }) => apiClient.getCampus(signal),
  });

  return (
    <div className="min-h-screen bg-[var(--eiq-bg)] text-[var(--eiq-ink)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:border focus:border-[var(--eiq-accent)] focus:bg-[var(--eiq-surface)] focus:px-3 focus:py-2 focus:text-sm focus:font-semibold"
      >
        Skip to main content
      </a>

      <CampusHeader campus={campusQuery.data} />

      <main id="main-content" className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <SystemStatusPanel />
        <AssetCatalog categoryCounts={campusQuery.data?.categoryCounts} />
        <ScenarioList />
      </main>

      <footer className="border-t border-[var(--eiq-border)] bg-[var(--eiq-surface)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-[var(--eiq-ink-muted)] sm:px-6">
          <span>
            Gautam University is a fictional university. All campus energy records are SIMULATED reference data, not real-world telemetry.
          </span>
          <span className="eiq-mono">EnergyIQ Phase 1 Foundation</span>
        </div>
      </footer>
    </div>
  );
}
