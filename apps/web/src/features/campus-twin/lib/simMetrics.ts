import type { CampusSimulationResponse } from '../../../types/api';

export function parseBatterySocPct(sim: CampusSimulationResponse | undefined): number | null {
  const bess = sim?.energyAssets.find((e) => e.assetId === 'bess-central-01');
  if (!bess) return null;
  const match = bess.detailNote.match(/SoC\s+(\d+)\s*%/i);
  return match ? Number(match[1]) : null;
}

export function parseEvHubStats(
  sim: CampusSimulationResponse | undefined,
  assetId?: 'ev-west-hub' | 'ev-south-hub',
): { active: number; total: number } {
  const hubs = (sim?.energyAssets ?? []).filter((e) =>
    assetId ? e.assetId === assetId : e.category === 'EV_CHARGING',
  );
  let total = 0;
  let kw = 0;
  for (const h of hubs) {
    const m = h.ratedCapacityLabel.match(/(\d+)\s*ports?/i);
    total += m ? Number(m[1]) : 0;
    kw += Math.max(0, h.currentPowerKw);
  }
  if (total === 0) return { active: 0, total: 0 };
  const active = Math.min(total, Math.round(kw / 19.2));
  return { active, total };
}

export function getOccupancyStatus(sim: CampusSimulationResponse | undefined): string {
  const factor = sim?.occupancyFactor ?? 0;
  if (factor >= 0.45) return 'OCCUPIED';
  if (factor >= 0.2) return 'LOW OCCUPANCY';
  return 'AFTER HOURS';
}

export function getShortBuildingName(assetId: string, fallback: string): string {
  const map: Record<string, string> = {
    'bld-engineering': 'Engineering Hall',
    'bld-science': 'Science & Mathematics Complex',
    'bld-research-lab': 'Research Laboratory',
    'bld-library': 'Library',
    'bld-admin': 'Administration Hall',
    'bld-north-residence': 'Residence Hall North',
    'bld-south-residence': 'Residence Hall South',
    'bld-sports-center': 'Sports Center',
  };
  return map[assetId] ?? fallback;
}

export function formatKw(kw: number): string {
  return `${Math.round(kw).toLocaleString('en-US')} kW`;
}
