import { useEffect, useId, useRef, useState } from 'react';
import type { EvidenceRecord } from '../data/types';
import { ARCHITECTURE_EVOLUTION_STAGES } from '../data/architectureAndJournalData';
import { VerificationScopeBadge } from './EditorialBadges';

export type DomainGlyphKind =
  | 'solar'
  | 'battery'
  | 'grid'
  | 'shield'
  | 'ai'
  | 'layers'
  | 'clock'
  | 'facility'
  | 'vision'
  | 'network'
  | 'cube'
  | 'cloud';

/** Restrained monoline domain icons — never decorative colored boxes. */
export function DomainGlyph({
  kind,
  className = 'h-4 w-4',
}: {
  kind: DomainGlyphKind;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {kind === 'vision' && (
        <>
          <path d="M9 18h6M10 22h4" />
          <path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2h6c0-.8.4-1.5 1-2A7 7 0 0 0 12 2Z" />
        </>
      )}
      {kind === 'network' && (
        <>
          <rect x="3" y="3" width="6" height="6" rx="1.5" />
          <rect x="15" y="3" width="6" height="6" rx="1.5" />
          <rect x="9" y="15" width="6" height="6" rx="1.5" />
          <path d="M9 6h6M6 9v3a3 3 0 0 0 3 3M18 9v3a3 3 0 0 1-3 3" />
        </>
      )}
      {kind === 'cube' && (
        <>
          <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
          <path d="M12 12 20 7.5M12 12v9M12 12 4 7.5" />
        </>
      )}
      {kind === 'cloud' && (
        <path d="M17.5 19H7a4.5 4.5 0 0 1-.4-8.98A6 6 0 0 1 18.2 9a4.5 4.5 0 0 1-.7 10Z" />
      )}
      {kind === 'solar' && (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </>
      )}
      {kind === 'battery' && (
        <>
          <rect x="2" y="7" width="17" height="10" rx="2" />
          <path d="M22 10v4M6 11v2M10 11v2" />
        </>
      )}
      {kind === 'grid' && <path d="M13 2 3 14h8l-1 8 10-12h-8l1-8Z" />}
      {kind === 'shield' && (
        <>
          <path d="M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3Z" />
          <path d="m9 12 2 2 4-4" />
        </>
      )}
      {kind === 'ai' && <path d="M3 12h4l3-7 4 14 3-7h4" />}
      {kind === 'layers' && (
        <>
          <path d="m12 3 9 4.5-9 4.5L3 7.5 12 3Z" />
          <path d="m3 12 9 4.5 9-4.5M3 16.5l9 4.5 9-4.5" />
        </>
      )}
      {kind === 'clock' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </>
      )}
      {kind === 'facility' && (
        <>
          <path d="M4 20V8l8-4 8 4v12" />
          <path d="M2 20h20M9 20v-5h6v5" />
        </>
      )}
    </svg>
  );
}

type HeroSceneMode = 'day' | 'night' | 'winter';
type HotspotId = 'admin' | 'library' | 'solar' | 'grid' | 'bess' | 'ev';

interface HeroSceneConfig {
  id: HeroSceneMode;
  label: string;
  timeLabel: string;
  demandKw: string;
  solarKw: string;
  tempLabel: string;
  solarActive: boolean;
  isNight: boolean;
  isWinter: boolean;
  captionSummary: string;
}

/**
 * Verified non-EV base profiles sampled from contracts/data/campus-deterministic-profiles-v1.json
 * (indices 48 = 12:00, 88 = 22:00). Runs 100% offline with zero live backend dependency.
 */
const HERO_SCENES: HeroSceneConfig[] = [
  {
    id: 'day',
    label: 'Day',
    timeLabel: 'Spring · 12:00',
    demandKw: '2,708.0',
    solarKw: '1,001.8',
    tempLabel: '14.9°C',
    solarActive: true,
    isNight: false,
    isWinter: false,
    captionSummary: 'Spring 12:00 · Base demand 2,708 kW · Solar 1,002 kW · 14.9°C',
  },
  {
    id: 'night',
    label: 'Night',
    timeLabel: 'Spring · 22:00',
    demandKw: '2,492.2',
    solarKw: '0.0',
    tempLabel: '14.9°C',
    solarActive: false,
    isNight: true,
    isWinter: false,
    captionSummary: 'Spring 22:00 · Base demand 2,492 kW · Solar 0 kW · Night lighting active',
  },
  {
    id: 'winter',
    label: 'Winter Snow',
    timeLabel: 'Winter · 12:00',
    demandKw: '3,386.0',
    solarKw: '94.2',
    tempLabel: '-1.8°C',
    solarActive: true,
    isNight: false,
    isWinter: true,
    captionSummary: 'Winter Snow 12:00 · Base demand 3,386 kW · Solar 94 kW · −1.8°C',
  },
];

interface HotspotInfo {
  id: HotspotId;
  title: string;
  tag: string;
  detail: string;
  accent: string;
}

const HERO_HOTSPOTS: Record<HotspotId, HotspotInfo> = {
  admin: {
    id: 'admin',
    title: 'Administration Hall',
    tag: '20 lighting zones',
    detail: 'Classical clock tower synced to simulated time; building loads reconcile to 0.0 kW drift across interior and exterior zones.',
    accent: '#1B3528',
  },
  library: {
    id: 'library',
    title: 'Library',
    tag: '−84.0 kW toggle',
    detail: 'Independent lighting zone control: switching Library Interior off at 22:00 drops demand by an exact 84.0 kW while neighbors stay constant.',
    accent: '#1B3528',
  },
  solar: {
    id: 'solar',
    title: 'Solar PV Arrays',
    tag: 'Weather-coupled',
    detail: 'Rooftop and parking canopy arrays follow solar geometry and weather attenuation (1,001.8 kW Spring Day · 94.2 kW Winter Snow · 0.0 kW Night).',
    accent: '#1a7532',
  },
  grid: {
    id: 'grid',
    title: 'Utility Substation',
    tag: '5,000 kW cap',
    detail: 'Campus import ceiling protecting feeder headroom (4,975.44 kW non-coincident peak rating). Amber flow reflects net grid import.',
    accent: '#b95314',
  },
  bess: {
    id: 'bess',
    title: 'Battery Storage (BESS)',
    tag: '2.0 MWh · 50% SoC',
    detail: 'Stays static at 50% SoC inside the live twin; charge/discharge schedules run on demand through the OR-Tools CBC optimizer.',
    accent: '#5335a6',
  },
  ev: {
    id: 'ev',
    title: 'EV Charging Hubs',
    tag: '26 ports (16 + 10)',
    detail: 'Deterministic 8-state fleet lifecycle following shared Java/TypeScript road-graph splines verified to <0.05 m parity.',
    accent: '#0f695f',
  },
};

/**
 * Restored editorial SVG campus schematic opening visual with smooth Day/Night/Winter
 * transitions, meaningful energy-flow animation, and interactive verified component tooltips.
 */
export function CampusOpeningHeroVisual() {
  const [mode, setMode] = useState<HeroSceneMode>('night');
  const [hoveredHotspot, setHoveredHotspot] = useState<HotspotId | null>(null);
  const [pinnedHotspot, setPinnedHotspot] = useState<HotspotId | null>(null);

  const activeHotspot = pinnedHotspot ?? hoveredHotspot;
  const scene = HERO_SCENES.find((s) => s.id === mode) ?? HERO_SCENES[1];
  const selectedInfo = activeHotspot ? HERO_HOTSPOTS[activeHotspot] : null;

  const skyTop = scene.isNight ? '#15232e' : scene.isWinter ? '#ccd7de' : '#d2e6de';
  const skyMid = scene.isNight ? '#1d2f3c' : scene.isWinter ? '#dee5e9' : '#e8eee6';
  const skyBot = scene.isNight ? '#283d4a' : scene.isWinter ? '#eff2f4' : '#f2efe5';
  const slabTop = scene.isNight ? '#2d3b34' : scene.isWinter ? '#dde4e7' : '#d9d4c4';
  const slabLeft = scene.isNight ? '#1d2823' : scene.isWinter ? '#b6c1c7' : '#b7ad99';
  const slabRight = scene.isNight ? '#161f1b' : scene.isWinter ? '#9ca8b0' : '#9f9682';
  const lawnA = scene.isNight ? '#243a2e' : scene.isWinter ? '#e8eef1' : '#d7e4ce';
  const lawnB = scene.isNight ? '#1c2f25' : scene.isWinter ? '#d8e1e6' : '#c7d8be';
  const quadFill = scene.isNight ? '#34413c' : scene.isWinter ? '#eef2f5' : '#eae6da';
  const innerLawn = scene.isNight ? '#23362c' : scene.isWinter ? '#e0e7eb' : '#c7d7c0';
  const roofTint = scene.isWinter ? '#edf2f5' : '#4f5f59';
  const domeTint = scene.isWinter ? '#e3eaee' : '#8ea39a';
  const treeFill = scene.isNight ? '#1e382b' : scene.isWinter ? '#4c665d' : '#5b8459';
  const treeHighlight = scene.isNight ? '#264635' : scene.isWinter ? '#dce5ea' : '#6d9968';
  const windowFill = scene.isNight ? '#ffd97d' : '#f1ece0';
  const windowOpacity = scene.isNight ? 0.96 : 0.88;
  const legendColor = scene.isNight ? '#dde7e0' : '#2c382d';
  const solarStroke = scene.isNight ? '#3f6e50' : '#1a7532';
  const solarOpacity = scene.solarActive ? (scene.isWinter ? 0.65 : 1) : 0.25;
  const gridStroke = scene.isNight ? '#ea9b3d' : '#b95314';
  const bessStroke = scene.isNight ? '#a78bfa' : '#5335a6';

  const makeInteractiveProps = (id: HotspotId, label: string) => ({
    role: 'button' as const,
    tabIndex: 0,
    'aria-label': `Inspect ${label}`,
    'aria-pressed': pinnedHotspot === id,
    onMouseEnter: () => setHoveredHotspot(id),
    onFocus: () => setHoveredHotspot(id),
    onBlur: () => setHoveredHotspot((prev) => (prev === id ? null : prev)),
    onClick: () => setPinnedHotspot((prev) => (prev === id ? null : id)),
    onKeyDown: (e: React.KeyboardEvent<SVGGElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setPinnedHotspot((prev) => (prev === id ? null : id));
      } else if (e.key === 'Escape') {
        setPinnedHotspot(null);
        setHoveredHotspot(null);
      }
    },
    className: 'cursor-pointer outline-none',
  });

  return (
    <figure className="overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-paper)]">
      {/* Subtle integrated top bar (keeps controls clear of the artwork on both mobile & desktop) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pub-border)] bg-[var(--pub-paper)] px-4 py-2">
        <span className="text-xs font-medium text-[#354236]">
          Application Domain Context <span className="hidden text-[var(--pub-ink-muted)] sm:inline">&middot; Interactive Simulated Campus Microgrid</span>
        </span>
        <div role="group" aria-label="Schematic time and seasonal lighting" className="flex items-center gap-1 text-xs">
          {HERO_SCENES.map((item) => {
            const active = item.id === mode;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setMode(item.id)}
                className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528] ${
                  active
                    ? 'bg-[#1B3528] text-[#F1F5EF]'
                    : 'text-[#3c473d] hover:bg-[#ebe8dc]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Restored Editorial Botanical SVG Schematic */}
      <div className="relative">
        <svg
          viewBox="0 0 1040 370"
          role="img"
          aria-label="Illustrated editorial schematic of the fictional Gautam University campus microgrid showing Administration Hall, Library, Engineering rooftop solar, utility substation, battery storage, EV charging hubs, and animated energy feeders."
          className="block h-auto w-full"
          onMouseLeave={() => setHoveredHotspot(null)}
        >
          <defs>
            <linearGradient id="eiqHeroSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={skyTop} style={{ transition: 'stop-color 420ms ease' }} />
              <stop offset="55%" stopColor={skyMid} style={{ transition: 'stop-color 420ms ease' }} />
              <stop offset="100%" stopColor={skyBot} style={{ transition: 'stop-color 420ms ease' }} />
            </linearGradient>
            <linearGradient id="eiqHeroLawn" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={lawnA} style={{ transition: 'stop-color 420ms ease' }} />
              <stop offset="100%" stopColor={lawnB} style={{ transition: 'stop-color 420ms ease' }} />
            </linearGradient>
          </defs>

          <rect width="1040" height="370" fill="url(#eiqHeroSky)" />

          {/* Sun / Moon orb */}
          <g
            style={{
              transform: scene.isNight ? 'translate(-60px, -10px)' : scene.isWinter ? 'translate(10px, 18px)' : 'translate(0px, 0px)',
              transition: 'transform 500ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            <circle
              cx="848"
              cy="68"
              r={scene.isNight ? 20 : 34}
              fill={scene.isNight ? '#eef2e4' : scene.isWinter ? '#f3efe0' : '#f3d47d'}
              opacity={scene.isNight ? 0.92 : scene.isWinter ? 0.65 : 0.76}
              style={{ transition: 'fill 420ms ease, opacity 420ms ease, r 420ms ease' }}
            />
            <circle
              cx="848"
              cy="68"
              r="62"
              fill={scene.isNight ? '#b5d0e0' : '#f6e4ab'}
              opacity={scene.isNight ? 0.14 : scene.isWinter ? 0.18 : 0.28}
              style={{ transition: 'fill 420ms ease, opacity 420ms ease' }}
            />
          </g>

          {/* Subtle star points at night */}
          <g fill="#e8eff2" opacity={scene.isNight ? 0.65 : 0} style={{ transition: 'opacity 420ms ease' }}>
            <circle cx="140" cy="48" r="1.5" />
            <circle cx="264" cy="72" r="1.2" />
            <circle cx="388" cy="36" r="1.4" />
            <circle cx="622" cy="44" r="1.3" />
            <circle cx="718" cy="68" r="1.1" />
            <circle cx="928" cy="92" r="1.4" />
          </g>

          {/* Isometric campus diorama slab */}
          <polygon points="108,226 520,86 932,226 520,348" fill={slabTop} stroke={scene.isNight ? '#3c4e45' : '#b9b29f'} strokeWidth="1.2" style={{ transition: 'fill 420ms ease' }} />
          <polygon points="108,226 520,348 520,362 108,240" fill={slabLeft} style={{ transition: 'fill 420ms ease' }} />
          <polygon points="932,226 520,348 520,362 932,240" fill={slabRight} style={{ transition: 'fill 420ms ease' }} />
          <polygon points="128,224 520,96 912,224 520,336" fill="url(#eiqHeroLawn)" />

          {/* Central quadrangle walkways */}
          <polygon points="348,224 520,168 692,224 520,280" fill={quadFill} stroke={scene.isNight ? '#44544c' : '#cbc5b4'} strokeWidth="1" style={{ transition: 'fill 420ms ease' }} />
          <polygon points="440,224 520,196 600,224 520,252" fill={innerLawn} stroke={scene.isNight ? '#3c5046' : '#9eb398'} strokeWidth="1" style={{ transition: 'fill 420ms ease' }} />
          <ellipse cx="520" cy="224" rx="22" ry="11" fill={scene.isNight ? '#35586b' : scene.isWinter ? '#b6cdd6' : '#8bb9c4'} stroke={scene.isNight ? '#586963' : '#e4dfd0'} strokeWidth="2.5" style={{ transition: 'fill 420ms ease' }} />

          {/* Meaningful Animated Energy Feeders */}
          <path
            d="M 652 160 C 618 188, 560 208, 520 224"
            fill="none"
            stroke={solarStroke}
            strokeWidth="3.2"
            opacity={solarOpacity}
            className={scene.solarActive ? 'eiq-flow-line' : undefined}
            strokeDasharray={scene.solarActive ? undefined : '4 6'}
            style={{ transition: 'opacity 420ms ease, stroke 420ms ease' }}
          />
          <path
            d="M 412 144 C 446 166, 480 194, 520 224"
            fill="none"
            stroke={solarStroke}
            strokeWidth="2.6"
            opacity={solarOpacity * 0.85}
            className={scene.solarActive ? 'eiq-flow-line' : undefined}
            strokeDasharray={scene.solarActive ? undefined : '4 6'}
            style={{ transition: 'opacity 420ms ease, stroke 420ms ease' }}
          />
          <path
            d="M 684 250 C 632 258, 575 250, 520 234"
            fill="none"
            stroke={bessStroke}
            strokeWidth="2.8"
            className="eiq-flow-line"
            style={{ transition: 'stroke 420ms ease' }}
          />
          <path
            d="M 244 256 C 330 278, 430 274, 520 246"
            fill="none"
            stroke={gridStroke}
            strokeWidth="3.2"
            className="eiq-flow-line"
            style={{ transition: 'stroke 420ms ease' }}
          />

          {/* Interactive Buildings & Infrastructure */}
          {/* West Classical Admin Hall + Clock Tower */}
          <g transform="translate(278, 116)" {...makeInteractiveProps('admin', 'Administration Hall')}>
            {activeHotspot === 'admin' && (
              <rect x="-8" y="-38" width="130" height="136" rx="8" fill="none" stroke="#1B3528" strokeWidth="2" strokeDasharray="4 3" />
            )}
            <rect x="0" y="34" width="114" height="58" rx="2" fill={scene.isNight ? '#6e4135' : '#b46a52'} stroke="#4e291d" strokeWidth="1.2" style={{ transition: 'fill 420ms ease' }} />
            <polygon points="-6,34 57,10 120,34" fill={roofTint} stroke="#303c38" strokeWidth="1" style={{ transition: 'fill 420ms ease' }} />
            <rect x="44" y="-12" width="26" height="44" fill={scene.isNight ? '#6e4135' : '#b46a52'} stroke="#4e291d" strokeWidth="1.1" style={{ transition: 'fill 420ms ease' }} />
            <polygon points="41,-12 73,-12 57,-34" fill={scene.isWinter ? '#dae3e8' : '#4c6b60'} style={{ transition: 'fill 420ms ease' }} />
            <circle cx="57" cy="4" r="6.5" fill={scene.isNight ? '#ffe6a3' : '#faf8f2'} stroke="#38443a" strokeWidth="1" />
            <line x1="57" y1="4" x2="57" y2="0" stroke="#172119" strokeWidth="1.2" />
            <line x1="57" y1="4" x2={scene.isNight ? '53' : '61'} y2="5" stroke="#172119" strokeWidth="1.2" />
            {[14, 34, 68, 88].map((wx) => (
              <rect key={wx} x={wx} y="48" width="12" height="16" fill={windowFill} opacity={windowOpacity} style={{ transition: 'fill 420ms ease' }} />
            ))}
          </g>

          {/* North Library Dome */}
          <g transform="translate(454, 84)" {...makeInteractiveProps('library', 'Library')}>
            {activeHotspot === 'library' && (
              <rect x="-8" y="0" width="148" height="90" rx="8" fill="none" stroke="#1B3528" strokeWidth="2" strokeDasharray="4 3" />
            )}
            <rect x="0" y="34" width="132" height="48" rx="2" fill={scene.isNight ? '#754739' : '#be745c'} stroke="#552d20" strokeWidth="1.2" style={{ transition: 'fill 420ms ease' }} />
            <path d="M 30 34 A 36 28 0 0 1 102 34 Z" fill={domeTint} stroke="#485a53" strokeWidth="1.2" style={{ transition: 'fill 420ms ease' }} />
            {[18, 44, 74, 100].map((wx) => (
              <rect key={wx} x={wx} y="44" width="14" height="22" fill={windowFill} opacity={windowOpacity} style={{ transition: 'fill 420ms ease' }} />
            ))}
          </g>

          {/* East Engineering Hall + Rooftop Solar PV */}
          <g transform="translate(626, 112)" {...makeInteractiveProps('solar', 'Solar PV Arrays')}>
            {activeHotspot === 'solar' && (
              <rect x="-8" y="6" width="144" height="88" rx="8" fill="none" stroke="#1a7532" strokeWidth="2" strokeDasharray="4 3" />
            )}
            <rect x="0" y="32" width="128" height="54" rx="2" fill={scene.isNight ? '#68645c' : '#c9beab'} stroke="#524d43" strokeWidth="1.2" style={{ transition: 'fill 420ms ease' }} />
            <polygon points="10,32 118,32 108,14 20,14" fill={scene.isNight ? '#152531' : '#1e3d54'} stroke="#112433" strokeWidth="1" />
            <line x1="36" y1="14" x2="32" y2="32" stroke="#7ea2be" strokeWidth="0.9" opacity={scene.isNight ? 0.35 : 0.9} />
            <line x1="64" y1="14" x2="64" y2="32" stroke="#7ea2be" strokeWidth="0.9" opacity={scene.isNight ? 0.35 : 0.9} />
            <line x1="92" y1="14" x2="96" y2="32" stroke="#7ea2be" strokeWidth="0.9" opacity={scene.isNight ? 0.35 : 0.9} />
            <line x1="15" y1="23" x2="113" y2="23" stroke="#7ea2be" strokeWidth="0.8" opacity={scene.isNight ? 0.35 : 0.9} />
            {[14, 42, 70, 98].map((wx) => (
              <rect key={wx} x={wx} y="46" width="18" height="14" fill={scene.isNight ? '#ffd97d' : '#dbe6ea'} opacity={0.9} style={{ transition: 'fill 420ms ease' }} />
            ))}
          </g>

          {/* Substation Node (West / Amber) */}
          <g transform="translate(184, 222)" {...makeInteractiveProps('grid', 'Utility Substation')}>
            {activeHotspot === 'grid' && (
              <rect x="-6" y="8" width="78" height="48" rx="7" fill="none" stroke="#b95314" strokeWidth="2" />
            )}
            <rect x="0" y="14" width="66" height="36" rx="4" fill={scene.isNight ? '#3d2814' : '#faedd1'} stroke={gridStroke} strokeWidth="1.8" />
            <text x="33" y="36" textAnchor="middle" fontSize="11.5" fontWeight="700" fill={scene.isNight ? '#fde68a' : '#7c360b'}>GRID</text>
          </g>

          {/* Battery Energy Storage (East / Violet) */}
          <g transform="translate(684, 224)" {...makeInteractiveProps('bess', 'Battery Storage')}>
            {activeHotspot === 'bess' && (
              <rect x="-6" y="2" width="88" height="50" rx="7" fill="none" stroke="#5335a6" strokeWidth="2" />
            )}
            <rect x="0" y="8" width="76" height="38" rx="4" fill={scene.isNight ? '#281f47' : '#ebe2fc'} stroke={bessStroke} strokeWidth="1.8" />
            <text x="38" y="25" textAnchor="middle" fontSize="11" fontWeight="700" fill={scene.isNight ? '#ddd6fe' : '#3a217f'}>BESS</text>
            <text x="38" y="39" textAnchor="middle" fontSize="10" fontWeight="600" fill={scene.isNight ? '#c4b5fd' : '#5335a6'}>50% SoC</text>
          </g>

          {/* EV Charging Canopy (South-East) */}
          <g transform="translate(778, 194)" {...makeInteractiveProps('ev', 'EV Charging Hubs')}>
            {activeHotspot === 'ev' && (
              <rect x="-16" y="10" width="126" height="52" rx="7" fill="none" stroke="#0f695f" strokeWidth="2" strokeDasharray="4 3" />
            )}
            <polygon points="0,16 94,16 104,26 -10,26" fill={scene.isWinter ? '#e3eaee' : '#21352b'} style={{ transition: 'fill 420ms ease' }} />
            <rect x="12" y="26" width="4.5" height="28" fill="#46584f" />
            <rect x="78" y="26" width="4.5" height="28" fill="#46584f" />
            <rect x="24" y="38" width="22" height="11" rx="3.5" fill="#faf8f2" stroke="#2c3a32" strokeWidth="1.1" />
            <rect x="52" y="38" width="22" height="11" rx="3.5" fill="#faf8f2" stroke="#2c3a32" strokeWidth="1.1" />
          </g>

          {/* Soft Botanical Campus Trees */}
          <g fill={treeFill} opacity="0.9" style={{ transition: 'fill 420ms ease' }}>
            <circle cx="248" cy="194" r="14" />
            <circle cx="266" cy="186" r="11" />
            <circle cx="776" cy="168" r="13" />
            <circle cx="386" cy="266" r="11" />
            <circle cx="640" cy="274" r="12" />
          </g>
          <g fill={treeHighlight} opacity="0.78" style={{ transition: 'fill 420ms ease' }}>
            <circle cx="244" cy="190" r="9" />
            <circle cx="772" cy="164" r="8" />
          </g>

          {/* Quiet Legend */}
          <g transform="translate(24, 344)" fontSize="11.5" fontWeight="600" fill={legendColor}>
            <line x1="0" y1="0" x2="18" y2="0" stroke={solarStroke} strokeWidth="3" opacity={solarOpacity} />
            <text x="24" y="4">Solar PV</text>
            <line x1="92" y1="0" x2="110" y2="0" stroke={bessStroke} strokeWidth="3" />
            <text x="116" y="4">Battery (BESS)</text>
            <line x1="216" y1="0" x2="234" y2="0" stroke={gridStroke} strokeWidth="3" />
            <text x="240" y="4">Grid (5,000 kW cap)</text>
          </g>
        </svg>

        {/* Interactive Component Tooltip Strip (floats unobtrusively when focused/hovered) */}
        {selectedInfo && (
          <div
            role="status"
            aria-live="polite"
            className="border-t border-[var(--pub-border)] bg-[#faf8f2] px-4 py-2.5 text-xs"
            style={{ borderLeft: `3px solid ${selectedInfo.accent}` }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <strong className="text-[var(--pub-ink)]">{selectedInfo.title}</strong>
              <span className="eiq-code rounded bg-[#ebe8dc] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#1B3528]">
                {selectedInfo.tag}
              </span>
            </div>
            <p className="mt-0.5 text-[#354236]">{selectedInfo.detail}</p>
          </div>
        )}
      </div>

      {/* Calm Editorial Caption */}
      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--pub-border)] bg-[var(--pub-paper)] px-4 py-2.5 text-xs">
        <span className="text-[#354236]">Domain example powering the engineering story &middot; Select any component to inspect system rules</span>
        <span className="eiq-code text-[11px] font-medium text-[#1a5229] tabular-nums">
          {scene.captionSummary}
        </span>
      </figcaption>
    </figure>
  );
}

/** Authentic full-UI Campus gallery (lazy-loaded secondary evidence inside Chapter 03 Digital Twin). */
export function AuthenticTwinGallery({ expandable = false }: { expandable?: boolean }) {
  const [selected, setSelected] = useState<'day' | 'night' | 'winter'>('day');
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!lightboxOpen) return;
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen]);

  const items = {
    day: {
      label: 'Spring · Sunny',
      src: '/assets/case-study/campus-day-full.webp',
      alt: 'Full EnergyIQ campus interface during sunny spring midday showing 3,035 kW demand, 995 kW solar generation, 2,040 kW grid import, and 16/26 EV ports occupied',
      caption: 'Spring / Sunny / 12:00 ET (59°F): full-viewport frosted-glass interface, 3,035 kW demand, 995 kW solar, 8/8 occupied buildings, and 16/26 EV ports (326.4 kW).',
    },
    night: {
      label: 'Spring · Night',
      src: '/assets/case-study/campus-night-full.webp',
      alt: 'Full EnergyIQ campus interface at night showing 2,638 kW demand, 0 kW solar, illuminated windows, streetlights, and 11/26 EV ports occupied',
      caption: 'Spring / Clear / 22:00 ET (59°F): zero solar generation, 2,638 kW grid import, deep-forest night glass UI, active lighting zones, and 11/26 EV ports (145.2 kW).',
    },
    winter: {
      label: 'Winter · Snow',
      src: '/assets/case-study/campus-winter-full.webp',
      alt: 'Full EnergyIQ campus interface during winter snowfall showing 3,667 kW demand, 92 kW solar, 3,575 kW grid import, bare trees, snow roofs, and 17/26 EV ports occupied',
      caption: 'Winter / Snowing / 12:00 ET (29°F): dormant bare deciduous trees, snow-dusted conifers and roofs, 3,667 kW winter load, 92 kW solar, and 17/26 EV ports (281.0 kW).',
    },
  };
  const current = items[selected];

  const galleryBody = (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pub-border)] px-4 py-2.5">
        <div role="group" aria-label="Full application screenshot selector" className="flex flex-wrap gap-1 text-xs">
          {(['day', 'night', 'winter'] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={selected === key}
              onClick={() => setSelected(key)}
              className={`cursor-pointer rounded-full px-2.5 py-0.5 font-semibold transition-colors ${
                selected === key
                  ? 'bg-[#1B3528] text-[#F1F5EF]'
                  : 'border border-[var(--pub-border)] bg-[#f5f3ea] text-[#2b372c] hover:bg-[#ebe8dc]'
              }`}
            >
              {items[key].label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          className="cursor-pointer rounded border border-[var(--pub-border)] bg-[#f5f3ea] px-2.5 py-1 text-[11px] font-semibold text-[#1B3528] transition-colors hover:bg-[#ebe8dc] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528]"
        >
          Inspect full resolution
        </button>
      </div>
      <img
        src={current.src}
        alt={current.alt}
        loading="lazy"
        width={1920}
        height={1200}
        className="aspect-[16/10] w-full bg-[#e9e5d7] object-cover"
      />
      <figcaption className="border-t border-[var(--pub-border)] px-4 py-2 text-xs text-[var(--pub-ink-muted)]">
        {current.caption} All campus telemetry is <span className="eiq-code font-medium text-[#1a5229]">SIMULATED</span> reference data.
      </figcaption>
    </>
  );

  const lightbox = lightboxOpen && (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Full-resolution capture: ${current.label}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#14261c]/80 p-3 sm:p-6"
      onClick={() => setLightboxOpen(false)}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-[1280px] flex-col overflow-hidden rounded-xl border border-[var(--pub-border)] bg-[#faf8f2] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pub-border)] px-4 py-2.5">
          <div className="text-xs font-semibold text-[var(--pub-ink)]">
            {current.label} &middot; <span className="font-normal text-[var(--pub-ink-muted)]">Captured EnergyIQ interface (SIMULATED)</span>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={() => setLightboxOpen(false)}
            className="cursor-pointer rounded-full border border-[var(--pub-border)] bg-[#f5f3ea] px-3 py-1 text-xs font-semibold text-[var(--pub-ink)] hover:bg-[#ebe8dc] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528]"
          >
            Close
          </button>
        </div>
        <div className="overflow-auto bg-[#1b241f]">
          <img
            src={current.src}
            alt={current.alt}
            className="h-auto w-full object-contain"
          />
        </div>
        <p className="border-t border-[var(--pub-border)] px-4 py-2 text-xs text-[var(--pub-ink-muted)]">
          {current.caption}
        </p>
      </div>
    </div>
  );

  if (expandable) {
    return (
      <>
        <details className="my-5 overflow-hidden rounded-xl border border-[var(--pub-border)] bg-[var(--pub-paper)]">
          <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs font-semibold text-[#1B3528] hover:bg-[#f5f3ea] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528]">
            <span>Inspect captured digital twin screenshots (Spring Day &middot; Night &middot; Winter Snow)</span>
            <span className="eiq-code text-[11px] font-medium text-[var(--pub-ink-muted)]">
              Secondary product evidence &middot; SIMULATED
            </span>
          </summary>
          <figure className="border-t border-[var(--pub-border)]">{galleryBody}</figure>
        </details>
        {lightbox}
      </>
    );
  }

  return (
    <>
      <figure className="my-7 overflow-hidden rounded-xl border border-[var(--pub-border)] bg-[var(--pub-paper)]">
        <div className="border-b border-[var(--pub-border)] px-4 py-2">
          <span className="text-xs font-semibold text-[var(--pub-ink)]">
            Captured Digital Twin States (Full Application Interface)
          </span>
        </div>
        {galleryBody}
      </figure>
      {lightbox}
    </>
  );
}

/** Compact Chapter 02 horizontal phase evolution ribbon linking to /engineering/architecture. */
export function ArchitectureEvolutionRibbon({
  onOpenArchitecture,
}: {
  onOpenArchitecture: () => void;
}) {
  return (
    <div className="my-8 overflow-hidden rounded-xl border border-[var(--pub-border)] bg-[var(--pub-paper)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pub-border)] pb-3">
        <div>
          <p className="eiq-code text-[11px] font-semibold uppercase tracking-wider text-[#1a5229]">
            Modular Monorepo Evolution · 7 Milestones
          </p>
          <h3 className="mt-0.5 text-sm font-semibold text-[var(--pub-ink)]">
            From contract-first foundation to Flyway V7 &amp; 512 MiB cloud qualification
          </h3>
        </div>
        <button
          type="button"
          onClick={onOpenArchitecture}
          className="cursor-pointer rounded-full border border-[#1B3528] bg-[#1B3528] px-3 py-1 text-xs font-semibold text-[#F1F5EF] transition-colors hover:bg-[#14291f] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145a32]"
        >
          Open Interactive Explorer &#8594;
        </button>
      </div>

      <ol className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {ARCHITECTURE_EVOLUTION_STAGES.map((stage, idx) => (
          <li
            key={stage.id}
            className="relative flex flex-col justify-between border-t-2 border-[#1B3528]/30 pt-2.5 text-xs"
          >
            <div>
              <span className="eiq-code text-[10.5px] font-bold text-[#1a5229]">
                0{idx + 1} · {stage.phaseLabel}
              </span>
              <p className="mt-1 font-medium leading-snug text-[var(--pub-ink)]">
                {stage.title.split('&')[0].trim()}
              </p>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--pub-border)] pt-3 text-xs text-[var(--pub-ink-muted)]">
        <span>
          <strong className="text-[var(--pub-ink)]">Intentionally skipped:</strong> Kafka, Kubernetes, Terraform, premature microservices, paid cloud SaaS.
        </span>
        <span className="eiq-code">ADR-0001 &#8211; ADR-0010</span>
      </div>
    </div>
  );
}

/** Accessible click-to-inspect evidence modal dialog. */
export function EvidenceDrawerModal({
  record,
  onClose,
}: {
  record: EvidenceRecord | null;
  onClose: () => void;
}) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!record) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [record, onClose]);

  if (!record) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#14261c]/45 p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[540px] rounded-t-2xl border border-[var(--pub-border)] bg-[#faf8f2] p-5 shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--pub-border)] pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="eiq-code rounded bg-[#1B3528] px-2 py-0.5 text-[11px] font-bold text-[#F1F5EF]">
                {record.id}
              </span>
              <VerificationScopeBadge scope={record.scope} label={record.scopeLabel} />
              <span className="eiq-code text-[11px] text-[var(--pub-ink-muted)]">{record.date}</span>
            </div>
            <h2 id={titleId} className="mt-2 text-base font-bold text-[var(--pub-ink)]">
              {record.title}
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close evidence details"
            className="shrink-0 cursor-pointer rounded-full border border-[var(--pub-border)] bg-[#f5f3ea] px-2.5 py-1 text-xs font-semibold text-[var(--pub-ink)] hover:bg-[#ebe8dc] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3528]"
          >
            Close
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-[#253126]">{record.observedResult}</p>

        <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-[var(--pub-border)] pt-3 text-xs">
          <div>
            <dt className="font-semibold text-[var(--pub-ink-muted)]">Commits / Baseline</dt>
            <dd className="eiq-code mt-0.5 text-[var(--pub-ink)]">{record.commits}</dd>
          </div>
          <div>
            <dt className="font-semibold text-[var(--pub-ink-muted)]">Artifacts</dt>
            <dd className="eiq-code mt-1 space-y-0.5 text-[11px] text-[#354236]">
              {record.artifacts.map((a) => (
                <div key={a} className="break-words [overflow-wrap:anywhere]">
                  {a}
                </div>
              ))}
            </dd>
          </div>
          {(record.adrs.length > 0 || record.specs.length > 0) && (
            <div>
              <dt className="font-semibold text-[var(--pub-ink-muted)]">Specs &amp; ADRs</dt>
              <dd className="mt-0.5 text-[#354236]">
                {[...record.adrs, ...record.specs].join(' · ')}
              </dd>
            </div>
          )}
          <div className="rounded-lg border border-[#e3c489] bg-[#fcf6e8] p-2.5">
            <dt className="font-bold text-[#754006]">Limitation / Caveat</dt>
            <dd className="mt-0.5 text-[#5c390c]">{record.limitation}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
