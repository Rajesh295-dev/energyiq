import { useEffect, useRef, useState } from 'react';
import type { CampusSelectionId } from './CampusMasterplan';

interface CameraPresetsBarProps {
  selectedId: CampusSelectionId | null;
  hasSelectedVehicle: boolean;
  followEvActive: boolean;
  onSelectPreset: (id: CampusSelectionId) => void;
  onToggleFollowEv: () => void;
}

const CINEMATIC_VIEWS: ReadonlyArray<{ id: CampusSelectionId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'entrance', label: 'Entrance' },
  { id: 'ev-west-hub', label: 'EV Hub A' },
  { id: 'ev-south-hub', label: 'EV Hub B' },
  { id: 'solar-west-canopy', label: 'Solar Canopy' },
  { id: 'bld-library', label: 'Quad & Library' },
  { id: 'bess-central-01', label: 'Battery' },
  { id: 'grid-main-substation', label: 'Substation' },
];

/**
 * Single compact camera preset dropdown positioned in the top-left corner of the viewport,
 * preserving all eight cinematic views, smooth transitions, and Follow EV tracking.
 */
export function CameraPresetsBar({
  selectedId,
  hasSelectedVehicle,
  followEvActive,
  onSelectPreset,
  onToggleFollowEv,
}: CameraPresetsBarProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const activePreset =
    CINEMATIC_VIEWS.find((view) => view.id === (selectedId ?? 'overview')) ?? CINEMATIC_VIEWS[0];

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative flex items-center gap-1.5 text-[11px]">
      <div className="relative">
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls="campus-camera-presets-menu"
          aria-label="Campus camera presets"
          data-testid="camera-preset-dropdown-trigger"
          onClick={() => setOpen((prev) => !prev)}
          className="flex cursor-pointer items-center gap-2 rounded-full border border-[#d6d3c5] bg-[#fcfbf6]/95 px-3 py-1 font-semibold text-[#1d2b1f] shadow-[var(--eiq-shadow-sm)] backdrop-blur-xs transition-colors hover:border-[#145a32]/50 hover:bg-[#f4f7f1]"
        >
          <span className="inline-block h-2 w-2 rounded-full bg-[#145a32]" aria-hidden="true" />
          <span>{activePreset.label}</span>
          <svg
            viewBox="0 0 16 16"
            className={`h-3.5 w-3.5 text-[#3b4d3e] transition-transform ${open ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        {open && (
          <div
            id="campus-camera-presets-menu"
            role="listbox"
            aria-label="Camera views"
            data-testid="camera-preset-dropdown-menu"
            className="absolute left-0 top-full z-30 mt-1.5 min-w-[168px] rounded-xl border border-[#d6d3c5] bg-[#fcfbf6]/98 p-1 shadow-[var(--eiq-shadow-md)] backdrop-blur-xs"
          >
            {CINEMATIC_VIEWS.map((view) => {
              const isSelected = !followEvActive && activePreset.id === view.id;
              return (
                <button
                  key={view.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onSelectPreset(view.id);
                    setOpen(false);
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11px] font-semibold transition-colors ${
                    isSelected
                      ? 'bg-[#145a32] text-white'
                      : 'text-[#283429] hover:bg-[#ebeae0]'
                  }`}
                >
                  <span>{view.label}</span>
                  {isSelected && (
                    <span className="text-[10px] leading-none" aria-hidden="true">
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {hasSelectedVehicle && (
        <button
          type="button"
          aria-pressed={followEvActive}
          onClick={onToggleFollowEv}
          className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold shadow-[var(--eiq-shadow-sm)] transition-colors ${
            followEvActive
              ? 'border-[#145a32] bg-[#e2f3de] text-[#145a32]'
              : 'border-[#d6d3c5] bg-[#fcfbf6]/95 text-[#283429] hover:bg-[#ebeae0]'
          }`}
        >
          {followEvActive ? 'Following EV' : 'Follow EV'}
        </button>
      )}
    </div>
  );
}
