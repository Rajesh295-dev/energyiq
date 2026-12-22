import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient, ApiRequestError } from '../../lib/api/client';
import { CATEGORY_LABELS, type AssetCategory, type EnergyAssetSummary } from '../../types/api';
import { EmptyState, ErrorPanel, LoadingState } from '../../components/FeedbackStates';
import { ProvenanceBadge } from '../../components/ProvenanceBadge';

const CATEGORY_ORDER: AssetCategory[] = [
  'UTILITY_GRID',
  'SOLAR_PV',
  'BATTERY_STORAGE',
  'EV_CHARGING',
  'ACADEMIC',
  'RESEARCH',
  'LIBRARY',
  'ADMINISTRATIVE',
  'RECREATION',
  'RESIDENCE',
];

function primaryRating(asset: EnergyAssetSummary): string {
  if (asset.ratedLoadKw !== null) return `${asset.ratedLoadKw.toLocaleString()} kW load`;
  if (asset.ratedGenerationKw !== null) return `${asset.ratedGenerationKw.toLocaleString()} kW PV`;
  if (asset.energyCapacityKwh !== null) {
    return `${asset.energyCapacityKwh.toLocaleString()} kWh / ${asset.maxDischargeKw ?? 0} kW`;
  }
  if (asset.maxImportKw !== null) {
    return `${asset.maxImportKw.toLocaleString()} kW import / ${asset.maxExportKw ?? 0} kW export`;
  }
  return '—';
}

interface AssetCatalogProps {
  categoryCounts?: Record<string, number>;
}

export function AssetCatalog({ categoryCounts }: AssetCatalogProps) {
  const [selectedCategory, setSelectedCategory] = useState<AssetCategory | 'ALL'>('ALL');
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);

  const assetsQuery = useQuery({
    queryKey: ['assets', selectedCategory],
    queryFn: ({ signal }) => apiClient.getAssets(selectedCategory, signal),
  });

  const detailQuery = useQuery({
    queryKey: ['asset-detail', selectedAssetId],
    queryFn: ({ signal }) => apiClient.getAssetDetail(selectedAssetId!, signal),
    enabled: Boolean(selectedAssetId),
  });

  return (
    <section aria-labelledby="campus-assets-heading" className="border border-[var(--eiq-border)] bg-[var(--eiq-surface)]">
      <div className="border-b border-[var(--eiq-border)] px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="campus-assets-heading" className="text-sm font-semibold uppercase tracking-wider text-[var(--eiq-ink)]">
              Campus Energy Assets
            </h2>
            <p className="text-xs text-[var(--eiq-ink-muted)]">
              Canonical read-only catalog for fictional Gautam University (SI units, virtual schematic coordinates).
            </p>
          </div>
          {assetsQuery.data && <ProvenanceBadge provenance={assetsQuery.data.provenance} />}
        </div>

        <nav aria-label="Filter assets by category" className="mt-3 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategory('ALL')}
            aria-pressed={selectedCategory === 'ALL'}
            className={`border px-2.5 py-1 text-xs font-medium cursor-pointer ${
              selectedCategory === 'ALL'
                ? 'border-[var(--eiq-accent)] bg-[var(--eiq-accent)] text-white'
                : 'border-[var(--eiq-border)] bg-[var(--eiq-bg)] text-[var(--eiq-ink)] hover:bg-[var(--eiq-surface-muted)]'
            }`}
          >
            All
          </button>
          {CATEGORY_ORDER.map((cat) => {
            const count = categoryCounts?.[cat];
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                aria-pressed={active}
                className={`border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  active
                    ? 'border-[var(--eiq-accent)] bg-[var(--eiq-accent)] text-white'
                    : 'border-[var(--eiq-border)] bg-[var(--eiq-bg)] text-[var(--eiq-ink)] hover:bg-[var(--eiq-surface-muted)]'
                }`}
              >
                {CATEGORY_LABELS[cat]}
                {typeof count === 'number' ? ` (${count})` : ''}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {assetsQuery.isLoading && <LoadingState label="Loading campus energy assets…" />}

          {assetsQuery.error && !assetsQuery.isLoading && (
            <ErrorPanel
              title="Unable to load assets"
              message={assetsQuery.error.message}
              correlationId={
                assetsQuery.error instanceof ApiRequestError
                  ? assetsQuery.error.correlationId
                  : undefined
              }
              onRetry={() => void assetsQuery.refetch()}
            />
          )}

          {assetsQuery.data && assetsQuery.data.assets.length === 0 && (
            <EmptyState label="No campus assets match the selected category filter." />
          )}

          {assetsQuery.data && assetsQuery.data.assets.length > 0 && (
            <div className="overflow-x-auto border border-[var(--eiq-border)]">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-[var(--eiq-surface-muted)] text-xs uppercase tracking-wider text-[var(--eiq-ink-muted)]">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Asset</th>
                    <th className="px-3 py-2 font-semibold">Category</th>
                    <th className="px-3 py-2 font-semibold">Rated Capacity</th>
                    <th className="px-3 py-2 font-semibold">Grid Pos.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--eiq-border)]">
                  {assetsQuery.data.assets.map((asset) => {
                    const isSelected = selectedAssetId === asset.id;
                    return (
                      <tr
                        key={asset.id}
                        className={isSelected ? 'bg-[var(--eiq-accent-soft)]' : 'hover:bg-[var(--eiq-bg)]'}
                      >
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => setSelectedAssetId(asset.id)}
                            className="text-left font-medium text-[var(--eiq-accent)] hover:underline cursor-pointer"
                            aria-pressed={isSelected}
                          >
                            {asset.name}
                          </button>
                          <div className="text-xs text-[var(--eiq-ink-muted)] eiq-mono">{asset.id}</div>
                        </td>
                        <td className="px-3 py-2 text-xs text-[var(--eiq-ink)]">
                          {CATEGORY_LABELS[asset.category]}
                        </td>
                        <td className="px-3 py-2 text-xs text-[var(--eiq-ink)] eiq-mono">
                          {primaryRating(asset)}
                        </td>
                        <td className="px-3 py-2 text-xs text-[var(--eiq-ink-muted)] eiq-mono">
                          ({asset.schematicX}, {asset.schematicY})
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <aside aria-label="Selected asset details" className="border border-[var(--eiq-border)] bg-[var(--eiq-bg)] p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--eiq-ink-muted)]">
            Asset Inspection
          </h3>

          {!selectedAssetId && (
            <p className="mt-3 text-sm text-[var(--eiq-ink-muted)]">
              Select an asset from the catalog table to inspect its SI operating limits and connected feeders.
            </p>
          )}

          {selectedAssetId && detailQuery.isLoading && (
            <div className="mt-3">
              <LoadingState label="Loading asset details…" />
            </div>
          )}

          {selectedAssetId && detailQuery.error && (
            <div className="mt-3">
              <ErrorPanel
                title="Asset detail unavailable"
                message={detailQuery.error.message}
                correlationId={
                  detailQuery.error instanceof ApiRequestError
                    ? detailQuery.error.correlationId
                    : undefined
                }
                onRetry={() => void detailQuery.refetch()}
              />
            </div>
          )}

          {detailQuery.data && (
            <div className="mt-3 space-y-3 text-sm">
              <div>
                <p className="font-semibold text-[var(--eiq-ink)]">{detailQuery.data.asset.name}</p>
                <p className="mt-1 text-xs text-[var(--eiq-ink-muted)]">
                  {detailQuery.data.asset.description}
                </p>
              </div>
              <dl className="grid grid-cols-2 gap-x-2 gap-y-1.5 border-t border-[var(--eiq-border)] pt-2 text-xs">
                <dt className="text-[var(--eiq-ink-muted)]">Category</dt>
                <dd className="text-right font-medium text-[var(--eiq-ink)]">
                  {CATEGORY_LABELS[detailQuery.data.asset.category]}
                </dd>
                <dt className="text-[var(--eiq-ink-muted)]">Provenance</dt>
                <dd className="text-right eiq-mono text-[var(--eiq-ink)]">
                  {detailQuery.data.asset.provenance}
                </dd>
                <dt className="text-[var(--eiq-ink-muted)]">Unit System</dt>
                <dd className="text-right eiq-mono text-[var(--eiq-ink)]">
                  {detailQuery.data.asset.unitSystem}
                </dd>
                {detailQuery.data.asset.socMinPct !== null && detailQuery.data.asset.socMaxPct !== null && (
                  <>
                    <dt className="text-[var(--eiq-ink-muted)]">SoC Bounds</dt>
                    <dd className="text-right eiq-mono text-[var(--eiq-ink)]">
                      {detailQuery.data.asset.socMinPct}% – {detailQuery.data.asset.socMaxPct}%
                    </dd>
                  </>
                )}
                {detailQuery.data.asset.roundTripEfficiency !== null && (
                  <>
                    <dt className="text-[var(--eiq-ink-muted)]">Round-Trip Eff.</dt>
                    <dd className="text-right eiq-mono text-[var(--eiq-ink)]">
                      {Math.round(detailQuery.data.asset.roundTripEfficiency * 100)}%
                    </dd>
                  </>
                )}
                {detailQuery.data.asset.chargerCount !== null && (
                  <>
                    <dt className="text-[var(--eiq-ink-muted)]">Chargers</dt>
                    <dd className="text-right eiq-mono text-[var(--eiq-ink)]">
                      {detailQuery.data.asset.chargerCount} ports
                    </dd>
                  </>
                )}
              </dl>

              <div className="border-t border-[var(--eiq-border)] pt-2">
                <p className="text-xs font-semibold text-[var(--eiq-ink)]">
                  Connected Feeders ({detailQuery.data.inboundLinks.length + detailQuery.data.outboundLinks.length})
                </p>
                <ul className="mt-1.5 space-y-1 text-xs eiq-mono text-[var(--eiq-ink-muted)]">
                  {detailQuery.data.inboundLinks.map((lnk) => (
                    <li key={lnk.id}>
                      IN ← {lnk.sourceAssetId} ({lnk.capacityKw} kW, {lnk.tier})
                    </li>
                  ))}
                  {detailQuery.data.outboundLinks.map((lnk) => (
                    <li key={lnk.id}>
                      OUT → {lnk.targetAssetId} ({lnk.capacityKw} kW, {lnk.tier})
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
