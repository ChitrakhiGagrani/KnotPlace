import React, { useMemo } from 'react';
import {
  CircleDot,
  Columns,
  DoorOpen,
  Flame,
  Hand,
  LogOut,
  MousePointer2,
  Music,
  RectangleHorizontal,
  Repeat,
  Sparkles,
  SquareSplitVertical,
  UtensilsCrossed,
} from 'lucide-react';
import { useVenueStore } from '../store/venueStore';
import { EditorTool, FixtureType } from '../types/venue';

type PlaceableTool = 'table-round' | 'table-rect' | FixtureType;

interface ToolItem {
  id: EditorTool;
  label: string;
  hint: string;
  icon: React.ReactNode;
}

const CANVAS_TOOLS: ToolItem[] = [
  {
    id: 'select',
    label: 'Select',
    hint: 'Click, Shift+Click, or Shift+Drag box to multi-select',
    icon: <MousePointer2 className="w-4 h-4" />,
  },
  {
    id: 'pan',
    label: 'Pan',
    hint: 'Drag to pan canvas (or drag empty space / Space)',
    icon: <Hand className="w-4 h-4" />,
  },
];

const SEATING_TOOLS: ToolItem[] = [
  {
    id: 'table-round',
    label: 'Round',
    hint: 'Banquet round table',
    icon: <CircleDot className="w-4 h-4" />,
  },
  {
    id: 'table-rect',
    label: 'Rect',
    hint: 'VIP / rectangular table',
    icon: <RectangleHorizontal className="w-4 h-4" />,
  },
];

const ARCHITECTURE_TOOLS: ToolItem[] = [
  {
    id: 'mandap',
    label: 'Mandap',
    hint: 'Ceremony stage',
    icon: <Sparkles className="w-4 h-4" />,
  },
  {
    id: 'heater',
    label: 'Heater',
    hint: 'Warmth emitter',
    icon: <Flame className="w-4 h-4" />,
  },
  {
    id: 'door',
    label: 'Door',
    hint: 'Entry + draught cone',
    icon: <DoorOpen className="w-4 h-4" />,
  },
  {
    id: 'window',
    label: 'Window',
    hint: 'Cold draught zone',
    icon: <SquareSplitVertical className="w-4 h-4" />,
  },
  {
    id: 'pillar',
    label: 'Pillar',
    hint: 'Column obstacle',
    icon: <Columns className="w-4 h-4" />,
  },
  {
    id: 'dj',
    label: 'DJ',
    hint: 'Sound booth',
    icon: <Music className="w-4 h-4" />,
  },
  {
    id: 'buffet',
    label: 'Buffet',
    hint: 'Food counter',
    icon: <UtensilsCrossed className="w-4 h-4" />,
  },
  {
    id: 'exit',
    label: 'Exit',
    hint: 'Exit signpost',
    icon: <LogOut className="w-4 h-4" />,
  },
];

export const ToolPalette: React.FC = () => {
  const venue = useVenueStore((s) => s.venue);
  const activeTool = useVenueStore((s) => s.activeTool);
  const multiPlace = useVenueStore((s) => s.multiPlace);
  const paletteDock = useVenueStore((s) => s.paletteDock);

  const setActiveTool = useVenueStore((s) => s.setActiveTool);
  const toggleMultiPlace = useVenueStore((s) => s.toggleMultiPlace);
  const selectByType = useVenueStore((s) => s.selectByType);

  const isBottom = paletteDock === 'bottom';

  const counts = useMemo(() => {
    const map: Record<string, number> = {
      'table-round': 0,
      'table-rect': 0,
    };
    for (const t of venue.tables) {
      const k = t.shape === 'round' ? 'table-round' : 'table-rect';
      map[k] = (map[k] || 0) + 1;
    }
    for (const f of venue.fixtures) {
      map[f.type] = (map[f.type] || 0) + 1;
    }
    return map;
  }, [venue.tables, venue.fixtures]);

  const handleDragStart = (e: React.DragEvent<HTMLButtonElement>, tool: EditorTool) => {
    if (tool === 'select' || tool === 'pan') return;
    e.dataTransfer.setData('application/x-shaadi-tool', tool);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const renderToolButton = (item: ToolItem) => {
    const isActive = activeTool === item.id;
    const isPlaceable = item.id !== 'select' && item.id !== 'pan';
    const count = isPlaceable ? counts[item.id] || 0 : 0;

    return (
      <div key={item.id} className="relative shrink-0">
        <button
          type="button"
          draggable={isPlaceable}
          onDragStart={(e) => handleDragStart(e, item.id)}
          onClick={() => setActiveTool(item.id)}
          title={
            isPlaceable
              ? `${item.label} — ${item.hint}. Click floor to place (or drag). Click count badge (${count}) to select all.`
              : `${item.label} — ${item.hint}`
          }
          className={`rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer border ${
            isBottom ? 'w-12 h-11' : 'w-11 h-11'
          } ${
            isActive
              ? 'bg-[#E5B869]/15 border-[#E5B869]/50 text-[#E5B869]'
              : 'bg-transparent border-transparent text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
          }`}
        >
          {item.icon}
          <span className="text-[9.5px] font-medium leading-none tracking-tight">
            {item.label}
          </span>
        </button>

        {isPlaceable && count > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              selectByType(
                item.id as PlaceableTool,
                e.shiftKey || e.ctrlKey || e.metaKey
              );
            }}
            title={`Select all ${item.label}s (${count})`}
            className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#181D29] hover:bg-[#232A3B] border border-white/[0.12] text-zinc-400 hover:text-[#E5B869] text-[10px] font-semibold tabular-nums flex items-center justify-center cursor-pointer transition-colors"
          >
            {count}
          </button>
        )}
      </div>
    );
  };

  const divider = (
    <div
      className={
        isBottom ? 'h-7 w-px bg-white/[0.08] mx-0.5 shrink-0' : 'w-8 h-px bg-white/[0.08] my-0.5 shrink-0'
      }
    />
  );

  return (
    <aside
      aria-label="Tool Rail"
      className={`bg-[#0D1017] flex items-center shrink-0 z-20 select-none ${
        isBottom
          ? 'w-full h-[62px] border-t border-white/[0.08] px-3 py-1.5 flex-row gap-1.5 overflow-x-auto'
          : `w-[60px] py-2.5 px-1 flex-col gap-1.5 overflow-y-auto ${
              paletteDock === 'right'
                ? 'border-l border-white/[0.08]'
                : 'border-r border-white/[0.08]'
            }`
      }`}
    >
      {/* Group 1: Canvas (Select, Multi-Place toggle, Pan) */}
      {renderToolButton(CANVAS_TOOLS[0])}
      <button
        type="button"
        onClick={toggleMultiPlace}
        title={
          multiPlace
            ? 'Multi-Select / Stamp ON: keep placement tool active across clicks (click to switch to Single)'
            : 'Multi-Select / Stamp OFF: single placement per click (click to turn ON)'
        }
        className={`rounded-xl flex flex-col items-center justify-center gap-0.5 border transition-colors cursor-pointer shrink-0 ${
          isBottom ? 'w-12 h-11' : 'w-11 h-11'
        } ${
          multiPlace
            ? 'bg-white/[0.07] border-white/[0.14] text-[#E5B869]'
            : 'bg-transparent border-transparent text-zinc-500 hover:bg-white/[0.05] hover:text-zinc-200'
        }`}
      >
        <Repeat className="w-4 h-4" />
        <span className="text-[9px] font-medium leading-none">
          {multiPlace ? 'Multi' : 'Single'}
        </span>
      </button>
      {renderToolButton(CANVAS_TOOLS[1])}

      {divider}

      {/* Group 2: Seating */}
      {SEATING_TOOLS.map(renderToolButton)}

      {divider}

      {/* Group 3: Architecture & Thermal */}
      {ARCHITECTURE_TOOLS.map(renderToolButton)}
    </aside>
  );
};
