import type { CampusSimulationResponse } from '../../../types/api';

export function parseBatterySocPct(sim: CampusSimulationResponse | undefined): number | null {
  const bess = sim?.energyAssets.find((e) => e.assetId === 'bess-central-01');
  if (!bess) return null;
  const match = bess.detailNote.match(/SoC\s+(\d+)\s*%/i);
  return match ? Number(match[1]) : null;
}

/**
 * Returns authoritative EV charging hub occupancy strictly from backend `evSimulation`.
 * Zero synthetic heuristics (legacy kw/19.2 estimate removed in Phase 3A).
 */
export function parseEvHubStats(
  sim: CampusSimulationResponse | undefined,
  assetId?: 'ev-west-hub' | 'ev-south-hub',
): { active: number; charging: number; waiting: number; total: number; livePowerKw: number } {
  const evSim = sim?.evSimulation;
  if (evSim && evSim.hubs.length > 0) {
    const hubs = assetId ? evSim.hubs.filter((h) => h.hubId === assetId) : evSim.hubs;
    return hubs.reduce(
      (acc, h) => ({
        active: acc.active + h.occupiedPorts,
        charging: acc.charging + h.chargingPorts,
        waiting: acc.waiting + h.waitingCount,
        total: acc.total + h.totalPorts,
        livePowerKw: acc.livePowerKw + h.livePowerKw,
      }),
      { active: 0, charging: 0, waiting: 0, total: 0, livePowerKw: 0 },
    );
  }
  // Fallback when inspecting an older mock without evSimulation payload
  const hubs = (sim?.energyAssets ?? []).filter((e) =>
    assetId ? e.assetId === assetId : e.category === 'EV_CHARGING',
  );
  let total = 0;
  let livePowerKw = 0;
  for (const h of hubs) {
    const m = h.ratedCapacityLabel.match(/(\d+)\s*ports?/i);
    total += m ? Number(m[1]) : 0;
    livePowerKw += Math.max(0, h.currentPowerKw);
  }
  return { active: 0, charging: 0, waiting: 0, total, livePowerKw };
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

export function getHubDisplayName(hubId: string): string {
  if (hubId === 'ev-west-hub') return 'EV Hub A';
  if (hubId === 'ev-south-hub') return 'EV Hub B';
  return hubId;
}

export function formatKw(kw: number | null | undefined): string {
  if (typeof kw !== 'number' || !Number.isFinite(kw)) return '—';
  return `${Math.round(kw).toLocaleString('en-US')} kW`;
}
