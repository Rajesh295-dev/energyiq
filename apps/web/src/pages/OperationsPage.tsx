import { SystemStatusPanel } from '../features/status/SystemStatusPanel';

export function OperationsPage() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <div className="border-b border-[var(--eiq-border)] pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--eiq-ink)]">
          Platform Operations
        </h1>
        <p className="mt-1 text-sm text-[var(--eiq-ink-muted)]">
          Live operational readiness for the EnergyIQ core API, PostgreSQL database, and optional AI service (degraded mode supported).
        </p>
      </div>

      <SystemStatusPanel />

      <section className="rounded-2xl border border-[var(--eiq-border)] bg-[var(--eiq-surface)] p-5 text-xs text-[var(--eiq-ink-muted)] shadow-[var(--eiq-shadow-sm)]">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--eiq-ink)]">
          Campus Simulation Assumptions
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Gautam University is fictional; all energy ratings, lighting states, and solar angles are <strong className="font-semibold text-[var(--eiq-ink)]">SIMULATED</strong>.</li>
          <li>Solar elevation and sunrise/sunset assume synthetic 40.0° N local solar time (America/New_York).</li>
          <li>Battery dispatch (BESS) lands in Phase 3; current battery capacity (2.0 MWh / 500 kW) reports initial seeded SoC honestly.</li>
          <li>The 3D campus renders on demand and works independently when <span className="eiq-code">ai-engine</span> is unavailable.</li>
        </ul>
      </section>
    </div>
  );
}
