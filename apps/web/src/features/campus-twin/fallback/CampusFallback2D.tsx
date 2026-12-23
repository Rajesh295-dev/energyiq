import type { EvVehicleStateDto } from '../../../types/api';
import type { CampusSelectionId } from '../scene/CampusMasterplan';
import type { SeasonVisualPalette } from '../environment/seasons';

interface CampusFallback2DProps {
  isNight: boolean;
  timeLabel: string;
  seasonLabel: string;
  seasonPalette: SeasonVisualPalette;
  zoneDims: Record<string, number>;
  evVehicles?: EvVehicleStateDto[];
  selectedVehicleId?: string | null;
  onSelectVehicle?: (vehicleId: string) => void;
  selectedId: CampusSelectionId | null;
  onSelect: (id: CampusSelectionId) => void;
  reason?: string;
}

function worldToSvg(x: number, z: number): { sx: number; sy: number } {
  // Maps 3D world bounds x in [-72, 62], z in [-58, 64] cleanly onto SVG 800x475
  return {
    sx: 400 + x * 5.2,
    sy: 232 + (z - 2.9) * 3.85,
  };
}

/**
 * Accessible 2D SVG masterplan synchronized with the authoritative reference image:
 * curved loop boulevard + foreground approach gate + radial central quad + 3 feeder routes.
 */
const NODES: Array<{
  id: CampusSelectionId;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  intZone?: string;
}> = [
  { id: 'bld-north-residence', label: 'Res. North', x: 195, y: 40, w: 120, h: 48, fill: '#a66c55', intZone: 'lzn-nres-interior' },
  { id: 'bld-research-lab', label: 'Research Lab', x: 350, y: 28, w: 136, h: 48, fill: '#6c7a86', intZone: 'lzn-res-lab-interior' },
  { id: 'bld-south-residence', label: 'Res. South', x: 525, y: 42, w: 125, h: 48, fill: '#a96b52', intZone: 'lzn-sres-interior' },
  { id: 'bld-science', label: 'Science & Math', x: 112, y: 122, w: 148, h: 62, fill: '#627c8d', intZone: 'lzn-sci-interior' },
  { id: 'bld-library', label: 'Library Dome', x: 332, y: 88, w: 116, h: 64, fill: '#8f8878', intZone: 'lzn-lib-interior' },
  { id: 'bld-sports-center', label: 'Sports Center', x: 518, y: 140, w: 152, h: 72, fill: '#35605a', intZone: 'lzn-sports-interior' },
  { id: 'bld-engineering', label: 'Engineering Hall', x: 64, y: 210, w: 144, h: 66, fill: '#995542', intZone: 'lzn-eng-interior' },
  { id: 'solar-eng-roof', label: 'Eng PV', x: 76, y: 216, w: 68, h: 16, fill: '#173359' },
  { id: 'ev-west-hub', label: 'EV Hub A', x: 224, y: 268, w: 72, h: 32, fill: '#0d7a65' },
  { id: 'bld-admin', label: 'Admin Hall (Clock)', x: 330, y: 312, w: 140, h: 46, fill: '#8f4f3e', intZone: 'lzn-adm-interior' },
  { id: 'ev-south-hub', label: 'EV Hub B', x: 522, y: 264, w: 72, h: 32, fill: '#0d7a65' },
  { id: 'bess-central-01', label: 'Battery', x: 46, y: 298, w: 76, h: 42, fill: '#5b3c99' },
  { id: 'grid-main-substation', label: 'Substation', x: 44, y: 356, w: 80, h: 46, fill: '#5d666e' },
  { id: 'solar-west-canopy', label: 'Solar Canopy', x: 160, y: 334, w: 130, h: 42, fill: '#1c3e68' },
  { id: 'entrance', label: 'GAUTAM UNIV.', x: 352, y: 416, w: 96, h: 24, fill: '#2b241d' },
];

export function CampusFallback2D({
  isNight,
  timeLabel,
  seasonLabel,
  seasonPalette,
  zoneDims,
  evVehicles = [],
  selectedVehicleId = null,
  onSelectVehicle,
  selectedId,
  onSelect,
  reason,
}: CampusFallback2DProps) {
  const sky = isNight ? '#132136' : '#dceaf4';
  const lawn = isNight ? '#213026' : seasonPalette.lawnBase;
  const road = isNight ? '#282d33' : '#4a525b';
  const path = seasonPalette.snowCap ? '#d2dce6' : '#d6cab7';

  return (
    <div
      className="flex h-full w-full flex-col items-center justify-center p-4"
      style={{ backgroundColor: sky }}
      data-testid="campus-fallback-2d"
    >
      <p className="mb-2 border border-[var(--eiq-border-strong)] bg-[var(--eiq-surface)] px-3 py-1 text-xs font-medium text-[var(--eiq-ink)]">
        2D Accessible Campus View active ({reason ?? 'WebGL unavailable'}) — {seasonLabel} • {timeLabel} •{' '}
        {isNight ? 'Night' : 'Day'} (SIMULATED)
      </p>

      <svg
        viewBox="0 0 800 475"
        role="img"
        aria-label="2D schematic fallback of complete Gautam University 14-asset campus"
        className="w-full max-w-5xl border border-[var(--eiq-border-strong)] shadow-sm"
      >
        <rect x="0" y="0" width="800" height="475" fill={lawn} />

        {/* Continuous curved loop boulevard matching masterplan */}
        <path
          d="M 400 374 C 330 374 300 402 225 404 C 145 406 80 410 42 390 C 16 360 18 280 28 205 C 40 120 65 40 165 28 C 285 16 460 16 575 30 C 668 48 708 125 712 208 C 712 288 645 338 565 358 C 495 374 448 374 400 374 Z"
          fill="none"
          stroke={road}
          strokeWidth="22"
          strokeLinejoin="round"
        />
        {/* Shortened approach road under Gautam University entrance gate */}
        <rect x="386" y="368" width="28" height="84" fill={road} />
        {/* Canopy drive-through & EV access spurs */}
        <path d="M 294 388 Q 225 365 152 388" fill="none" stroke={road} strokeWidth="10" />
        <path d="M 298 372 Q 302 315 262 288" fill="none" stroke={road} strokeWidth="10" />
        <path d="M 642 325 Q 608 300 578 284" fill="none" stroke={road} strokeWidth="10" />

        {/* Expanded open central quadrangle walkways between Library & Admin Hall */}
        <line x1="398" y1="152" x2="398" y2="314" stroke={path} strokeWidth="9" />
        <line x1="302" y1="232" x2="494" y2="232" stroke={path} strokeWidth="6" />
        <line x1="288" y1="172" x2="508" y2="292" stroke={path} strokeWidth="6" />
        <line x1="288" y1="292" x2="508" y2="172" stroke={path} strokeWidth="6" />
        <circle cx="398" cy="232" r="48" fill={seasonPalette.lawnAccent} stroke={path} strokeWidth="7" />
        <circle cx="398" cy="232" r="10" fill={seasonPalette.snowCap ? '#cfe2f0' : '#4a8ea8'} />

        {/* Simulated electrical feeder overlay matching 3D conduits */}
        <path d="M 225 350 L 400 350 L 502 308 L 506 188 L 410 112 L 230 132" fill="none" stroke="#1ed794" strokeWidth="3.5" />
        <path d="M 84 340 L 84 358" fill="none" stroke="#9b72ff" strokeWidth="3.5" />
        <path d="M 124 386 L 370 374" fill="none" stroke="#f5b027" strokeWidth="3.5" />

        {NODES.map((n) => {
          const isLit = n.intZone ? (zoneDims[n.intZone] ?? 0) > 15 : false;
          const active = selectedId === n.id;
          return (
            <g
              key={n.id}
              role="button"
              tabIndex={0}
              aria-label={`Select ${n.label}`}
              onClick={() => onSelect(n.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(n.id);
                }
              }}
              className="cursor-pointer outline-none"
            >
              <rect
                x={n.x}
                y={n.y}
                width={n.w}
                height={n.h}
                rx="2"
                fill={n.fill}
                stroke={active ? '#0d8a70' : isLit ? '#ffd88a' : '#e0d8c8'}
                strokeWidth={active ? 4 : isLit ? 2.5 : 1.5}
              />
              <text
                x={n.x + n.w / 2}
                y={n.y + n.h / 2 + 4}
                textAnchor="middle"
                fill="#f8f4ec"
                fontSize={n.h < 28 ? '9' : '11'}
                fontWeight="700"
                fontFamily="sans-serif"
              >
                {n.label}
              </text>
            </g>
          );
        })}

        {/* Synchronized authoritative EV markers */}
        {evVehicles.map((v) => {
          const { sx, sy } = worldToSvg(v.positionX, v.positionZ);
          const deg = (v.headingRad * 180) / Math.PI;
          const isSel = selectedVehicleId === v.vehicleId;
          const ring =
            v.status === 'CHARGING'
              ? '#10b981'
              : v.status === 'WAITING'
                ? '#d98a1c'
                : v.status === 'CHARGE_COMPLETE'
                  ? '#7c4dff'
                  : '#f8f4ec';
          return (
            <g
              key={v.vehicleId}
              role="button"
              tabIndex={0}
              aria-label={`EV ${v.displayLabel}, ${v.status}, ${v.currentSocPct.toFixed(0)}% SoC`}
              transform={`translate(${sx.toFixed(1)}, ${sy.toFixed(1)}) rotate(${deg.toFixed(1)})`}
              onClick={() => onSelectVehicle?.(v.vehicleId)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectVehicle?.(v.vehicleId);
                }
              }}
              className="cursor-pointer outline-none"
            >
              <rect
                x={-5}
                y={-8}
                width={10}
                height={16}
                rx={2}
                fill={v.colorHex}
                stroke={isSel ? '#0d8a70' : ring}
                strokeWidth={isSel ? 2.5 : 1.5}
              />
              {v.headlightsOn && <circle cx={0} cy={8} r={2} fill="#fff4c4" />}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
