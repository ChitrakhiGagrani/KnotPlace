import React, { useEffect, useRef, useState } from 'react';
import {
  Compass,
  Flame,
  Grid3x3,
  HelpCircle,
  Maximize2,
  Minus,
  Plus,
  Redo2,
  Undo2,
} from 'lucide-react';
import { useVenueStore } from '../store/venueStore';
import { useGuestStore } from '../store/guestStore';
import { HeatmapMode } from '../types/guests';

export const CanvasFloatingDock: React.FC = () => {
  const [helpOpen, setHelpOpen] = useState(false);
  const helpRef = useRef<HTMLDivElement>(null);

  const viewMode = useVenueStore((s) => s.viewMode);
  const showEffectZones = useVenueStore((s) => s.showEffectZones);
  const snapToGrid = useVenueStore((s) => s.snapToGrid);
  const zoom2D = useVenueStore((s) => s.zoom2D);
  const pastCount = useVenueStore((s) => s.past.length);
  const futureCount = useVenueStore((s) => s.future.length);

  const toggleEffectZones = useVenueStore((s) => s.toggleEffectZones);
  const toggleSnapToGrid = useVenueStore((s) => s.toggleSnapToGrid);
  const setZoom2D = useVenueStore((s) => s.setZoom2D);
  const triggerFit2D = useVenueStore((s) => s.triggerFit2D);
  const undo = useVenueStore((s) => s.undo);
  const redo = useVenueStore((s) => s.redo);
  const openStudioTour = useVenueStore((s) => s.openStudioTour);

  const heatmapMode = useGuestStore((s) => s.heatmapMode);
  const setHeatmapMode = useGuestStore((s) => s.setHeatmapMode);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (helpRef.current && !helpRef.current.contains(e.target as Node)) {
        setHelpOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, []);

  return (
    <div
      ref={helpRef}
      className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 pointer-events-auto max-w-[calc(100%-16px)]"
    >
      {helpOpen && (
        <div className="mb-2.5 mx-auto w-[340px] rounded-xl bg-[#11141C]/98 backdrop-blur-xl border border-white/[0.1] shadow-2xl p-3.5 text-[11px] text-zinc-300 space-y-2">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-1.5">
            <span className="font-semibold uppercase tracking-wider text-[10px] text-[#E5B869]">
              Navigation &amp; Shortcuts
            </span>
            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              className="text-zinc-500 hover:text-zinc-200 cursor-pointer text-[10px]"
            >
              Close
            </button>
          </div>
          <div className="space-y-1.5 leading-relaxed">
            <p>
              <strong className="text-zinc-100">2D Editor:</strong> Drag empty space to pan •{' '}
              <kbd className="px-1 py-0.2 rounded bg-white/[0.08] text-[10px]">Shift+Drag</kbd> box
              multi-select • Scroll to zoom
            </p>
            <p>
              <strong className="text-zinc-100">3D View:</strong> Left-drag Move/Rotate • Right-drag
              Orbit/Pan •{' '}
              <kbd className="px-1 py-0.2 rounded bg-white/[0.08] text-[10px]">WASD</kbd>/Arrows
              glide
            </p>
            <p>
              <strong className="text-zinc-100">Shortcuts:</strong>{' '}
              <kbd className="px-1 py-0.2 rounded bg-white/[0.08] text-[10px]">Ctrl+K</kbd> Search •{' '}
              <kbd className="px-1 py-0.2 rounded bg-white/[0.08] text-[10px]">Ctrl+Z/Y</kbd> Undo/Redo •{' '}
              <kbd className="px-1 py-0.2 rounded bg-white/[0.08] text-[10px]">Ctrl+D</kbd> Duplicate
            </p>
          </div>
          <div className="pt-2 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                setHelpOpen(false);
                openStudioTour();
              }}
              className="w-full py-1.5 px-2.5 rounded-lg bg-[#E5B869]/15 hover:bg-[#E5B869]/25 border border-[#E5B869]/35 text-[#E5B869] font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Replay Interactive Tour</span>
            </button>
          </div>
        </div>
      )}

      <div className="bg-[#11141C]/90 backdrop-blur-xl border border-white/[0.1] rounded-2xl shadow-2xl px-2 py-1.5 flex flex-wrap items-center justify-center gap-1.5 max-w-full text-xs text-zinc-300 select-none">
        {/* Overlay Segmented Control: Off | Warmth | Groups */}
        <div
          className="inline-flex items-center bg-white/[0.04] p-0.5 rounded-lg border border-white/[0.07]"
          title="Table Overlay Heatmap Mode"
        >
          {(['off', 'warmth', 'groups'] as HeatmapMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setHeatmapMode(mode)}
              className={`px-2 py-1 rounded-md text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                heatmapMode === mode
                  ? 'bg-white/[0.12] text-[#E5B869]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>

        {/* Zones Toggle */}
        <button
          type="button"
          onClick={toggleEffectZones}
          title="Toggle thermal warmth, winter draught & acoustic zones"
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
            showEffectZones
              ? 'bg-white/[0.1] border-white/[0.14] text-[#E5B869]'
              : 'bg-white/[0.03] border-white/[0.07] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.07]'
          }`}
        >
          <Flame className="w-3.5 h-3.5" />
          <span>Zones</span>
        </button>

        <div className="hidden md:block w-px h-4 bg-white/[0.08] mx-0.5" />

        {/* Grid Snap Toggle */}
        <button
          type="button"
          onClick={toggleSnapToGrid}
          title="Toggle 0.5m Grid Snap"
          className={`hidden md:flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
            snapToGrid
              ? 'bg-white/[0.1] border-white/[0.14] text-zinc-100'
              : 'bg-white/[0.03] border-white/[0.07] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.07]'
          }`}
        >
          <Grid3x3 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Snap</span>
        </button>

        {/* 2D Zoom Controls & Fit View */}
        {viewMode !== '3d' && (
          <div className="inline-flex items-center bg-white/[0.04] rounded-lg border border-white/[0.07] overflow-hidden">
            <button
              type="button"
              onClick={() => setZoom2D(zoom2D - 0.15)}
              title="Zoom Out"
              className="hidden md:block p-1.5 text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.07] cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setZoom2D(1)}
              title="Reset Zoom to 100%"
              className="hidden md:block px-1.5 py-1 text-[11px] font-mono tabular-nums text-zinc-200 hover:bg-white/[0.07] cursor-pointer min-w-[42px] text-center"
            >
              {Math.round(zoom2D * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom2D(zoom2D + 0.15)}
              title="Zoom In"
              className="hidden md:block p-1.5 text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.07] cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
            <div className="hidden md:block w-px h-3.5 bg-white/[0.08]" />
            <button
              type="button"
              onClick={triggerFit2D}
              title="Fit Hall to View"
              className="px-2 py-1 text-[11px] font-medium text-zinc-300 hover:text-[#E5B869] hover:bg-white/[0.07] flex items-center gap-1 cursor-pointer"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Fit</span>
            </button>
          </div>
        )}

        <div className="hidden md:block w-px h-4 bg-white/[0.08] mx-0.5" />

        {/* Undo / Redo */}
        <div className="hidden md:inline-flex items-center bg-white/[0.04] rounded-lg border border-white/[0.07] overflow-hidden">
          <button
            type="button"
            onClick={undo}
            disabled={pastCount === 0}
            title="Undo (Ctrl+Z)"
            className="p-1.5 text-zinc-300 hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-3.5 bg-white/[0.08]" />
          <button
            type="button"
            onClick={redo}
            disabled={futureCount === 0}
            title="Redo (Ctrl+Y)"
            className="p-1.5 text-zinc-300 hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Shortcuts Popover Trigger */}
        <button
          type="button"
          onClick={() => setHelpOpen((v) => !v)}
          title="Keyboard & Navigation Shortcuts"
          className={`hidden md:block p-1.5 rounded-lg border transition-colors cursor-pointer ${
            helpOpen
              ? 'bg-white/[0.12] border-white/[0.15] text-[#E5B869]'
              : 'bg-white/[0.03] border-white/[0.07] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.07]'
          }`}
        >
          <HelpCircle className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
