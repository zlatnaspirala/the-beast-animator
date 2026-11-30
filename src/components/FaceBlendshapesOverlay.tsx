import { useState } from 'react';
import { ChevronDown, ChevronUp, SlidersHorizontal } from 'lucide-react';
import {
  FACIAL_BLENDSHAPES,
  type FacialBlendshapeMap,
  type FacialBlendshapeName,
} from '../types/mocap';

const KEY_BLENDSHAPES: readonly FacialBlendshapeName[] = [
  'jawOpen',
  'mouthSmileLeft',
  'mouthSmileRight',
  'mouthFunnel',
  'mouthPucker',
  'eyeBlinkLeft',
  'eyeBlinkRight',
  'browInnerUp',
  'browDownLeft',
  'cheekPuff',
];

interface FaceBlendshapesOverlayProps {
  blendshapes: FacialBlendshapeMap;
  rawBlendshapes?: FacialBlendshapeMap;
  sourceLabel: 'Live ARKit' | 'Demo Cycle' | 'Take Playback';
}

export function FaceBlendshapesOverlay({
  blendshapes,
  rawBlendshapes,
  sourceLabel,
}: FaceBlendshapesOverlayProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const keysToRender = showAll ? FACIAL_BLENDSHAPES : KEY_BLENDSHAPES;

  return (
    <aside
      aria-label="Face blendshape debug monitor"
      className="absolute top-2.5 right-2.5 sm:top-4 sm:right-4 z-20 w-[198px] sm:w-[264px] bg-[#12161F]/95 border border-[#232A38] rounded-xl overflow-hidden shadow-lg"
    >
      <div className="px-2.5 sm:px-3 py-1.5 sm:py-2 flex items-center justify-between gap-1.5 border-b border-[#1D2330]">
        <div className="flex items-center gap-1.5 min-w-0">
          <SlidersHorizontal className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span className="text-[11px] sm:text-xs font-medium text-[#E2E8F0] truncate">
            Blendshapes
          </span>
          <span className="hidden sm:inline text-[10px] font-mono text-[#7D8799] truncate">
            · {sourceLabel}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            title={showAll ? 'Show 10 key blendshapes' : 'Show all 25 blendshapes'}
            className={`px-1.5 py-0.5 text-[10px] font-mono rounded border cursor-pointer transition-colors ${
              showAll
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : 'bg-[#0B0D11] border-[#232A38] text-[#8B94A5] hover:text-[#E2E8F0]'
            }`}
          >
            {showAll ? '25' : 'Key'}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={
              collapsed ? 'Expand blendshape debug' : 'Collapse blendshape debug'
            }
            className="p-1 text-[#8B94A5] hover:text-[#F3F5F8] rounded transition-colors cursor-pointer"
          >
            {collapsed ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="max-h-[260px] sm:max-h-[320px] overflow-y-auto px-2.5 sm:px-3 py-2 flex flex-col gap-1.5 bg-[#0A0C10]/90">
          {keysToRender.map((name) => {
            const val = blendshapes[name] ?? 0;
            const raw = rawBlendshapes?.[name];
            const hasRawDiff =
              raw !== undefined && Math.abs(raw - val) >= 0.03;
            const pct = Math.min(100, Math.max(0, Math.round(val * 100)));
            const rawPct =
              raw !== undefined
                ? Math.min(100, Math.max(0, Math.round(raw * 100)))
                : null;
            const isActive = val >= 0.04;
            const isHigh = val >= 0.55;

            return (
              <div key={name} className="flex flex-col gap-0.5">
                <div className="flex items-center justify-between gap-1 text-[10px] font-mono tabular-nums">
                  <span
                    className={`truncate ${
                      isActive ? 'text-[#E2E8F0]' : 'text-[#647084]'
                    }`}
                    title={name}
                  >
                    {name}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {hasRawDiff && raw !== undefined && (
                      <span
                        className="text-[9px] text-[#647084]"
                        title="Raw MediaPipe score before threshold mapping"
                      >
                        r{raw.toFixed(2)}
                      </span>
                    )}
                    <span
                      className={
                        isHigh
                          ? 'text-emerald-400 font-medium'
                          : isActive
                            ? 'text-amber-400'
                            : 'text-[#525D70]'
                      }
                    >
                      {val.toFixed(2)}
                    </span>
                  </div>
                </div>

                <svg
                  viewBox="0 0 100 6"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="h-1.5 w-full rounded-full bg-[#141923] overflow-hidden block"
                >
                  <rect
                    x={0}
                    y={0}
                    width={pct}
                    height={6}
                    rx={3}
                    className={
                      isHigh
                        ? 'fill-emerald-400'
                        : isActive
                          ? 'fill-amber-400'
                          : 'fill-[#2B3445]'
                    }
                  />
                  {hasRawDiff && rawPct !== null && (
                    <rect
                      x={Math.min(98.5, Math.max(0, rawPct - 0.75))}
                      y={0}
                      width={1.5}
                      height={6}
                      className="fill-[#E2E8F0]/80"
                    />
                  )}
                </svg>
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
}
