import React, { useMemo, useState } from 'react';
import {
  Accessibility,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  DoorOpen,
  Eye,
  Flame,
  Layers,
  Lock,
  PanelBottom,
  PanelLeft,
  PanelRight,
  RotateCcw,
  RotateCw,
  Ruler,
  SlidersHorizontal,
  Trash2,
  Unlock,
  Users,
  Volume2,
  Wand2,
  Wind,
  X,
  XCircle,
} from 'lucide-react';
import { useVenueStore } from '../store/venueStore';
import { useGuestStore } from '../store/guestStore';
import { useViewportTier } from '../utils/useViewportTier';
import { SolverWeights } from '../types/guests';
import { evaluateVenueTables } from '../engine/spatialScore';
import { VENUE_PRESETS } from '../data/presets';
import { getDefaultTableDimensions } from '../utils/geometry';
import {
  DockPosition,
  Fixture,
  HallShape,
  Table,
  TableShape,
  VenueEnvironmentType,
} from '../types/venue';

const DOCK_BUTTONS: Array<{ id: DockPosition; label: string; icon: React.ReactNode }> = [
  { id: 'left', label: 'Left', icon: <PanelLeft className="w-3 h-3" /> },
  { id: 'bottom', label: 'Down', icon: <PanelBottom className="w-3 h-3" /> },
  { id: 'right', label: 'Right', icon: <PanelRight className="w-3 h-3" /> },
];

const DARK_CARD = 'p-3.5 rounded-xl bg-white/[0.025] border border-white/[0.07]';
const DARK_INPUT =
  'w-full px-2.5 py-1.5 text-xs bg-white/[0.04] border border-white/[0.09] rounded-lg text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-[#E5B869]/60';

export const PropertiesPanel: React.FC = () => {
  const venue = useVenueStore((s) => s.venue);
  const selectedItems = useVenueStore((s) => s.selectedItems);
  const thermalConfig = useVenueStore((s) => s.thermalConfig);
  const inspectorDock = useVenueStore((s) => s.inspectorDock);

  const setInspectorDock = useVenueStore((s) => s.setInspectorDock);
  const toggleInspectorOpen = useVenueStore((s) => s.toggleInspectorOpen);
  const setVenueName = useVenueStore((s) => s.setVenueName);
  const updateHall = useVenueStore((s) => s.updateHall);
  const loadPreset = useVenueStore((s) => s.loadPreset);
  const selectSingle = useVenueStore((s) => s.selectSingle);
  const toggleSelectedItem = useVenueStore((s) => s.toggleSelectedItem);
  const clearSelection = useVenueStore((s) => s.clearSelection);
  const seatPovTableId = useVenueStore((s) => s.seatPovTableId);
  const enterSeatPov = useVenueStore((s) => s.enterSeatPov);
  const exitSeatPov = useVenueStore((s) => s.exitSeatPov);

  const updateTable = useVenueStore((s) => s.updateTable);
  const deleteTable = useVenueStore((s) => s.deleteTable);
  const duplicateTable = useVenueStore((s) => s.duplicateTable);

  const updateFixture = useVenueStore((s) => s.updateFixture);
  const toggleFixtureOpen = useVenueStore((s) => s.toggleFixtureOpen);
  const toggleHeaterEnabled = useVenueStore((s) => s.toggleHeaterEnabled);
  const deleteFixture = useVenueStore((s) => s.deleteFixture);
  const duplicateFixture = useVenueStore((s) => s.duplicateFixture);

  const batchSetTableCapacity = useVenueStore((s) => s.batchSetTableCapacity);
  const batchSetTableShape = useVenueStore((s) => s.batchSetTableShape);
  const batchUpdateTables = useVenueStore((s) => s.batchUpdateTables);
  const batchUpdateFixtures = useVenueStore((s) => s.batchUpdateFixtures);
  const batchRotateSelected = useVenueStore((s) => s.batchRotateSelected);
  const batchAlignSelected = useVenueStore((s) => s.batchAlignSelected);
  const batchDuplicateSelected = useVenueStore((s) => s.batchDuplicateSelected);
  const batchDeleteSelected = useVenueStore((s) => s.batchDeleteSelected);

  const [batchCapDraft, setBatchCapDraft] = useState(8);
  const [batchRadiusDraft, setBatchRadiusDraft] = useState(4.8);
  const [prioritiesOpen, setPrioritiesOpen] = useState(false);

  const viewportTier = useViewportTier();
  const isSlideOver = viewportTier !== 'desktop';
  const isBottom = !isSlideOver && inspectorDock === 'bottom';

  const selectedTables: Table[] = [];
  const selectedFixtures: Fixture[] = [];
  for (const item of selectedItems) {
    if (item.kind === 'table') {
      const found = venue.tables.find((t) => t.id === item.id);
      if (found) selectedTables.push(found);
    } else {
      const found = venue.fixtures.find((f) => f.id === item.id);
      if (found) selectedFixtures.push(found);
    }
  }

  const singleTable =
    selectedItems.length === 1 && selectedTables.length === 1 ? selectedTables[0] : null;
  const singleFixture =
    selectedItems.length === 1 && selectedFixtures.length === 1 ? selectedFixtures[0] : null;
  const isMulti = selectedTables.length + selectedFixtures.length > 1;

  const assignments = useGuestStore((s) => s.assignments);
  const guests = useGuestStore((s) => s.guests);
  const groups = useGuestStore((s) => s.groups);
  const weights = useGuestStore((s) => s.weights);
  const isSolving = useGuestStore((s) => s.isSolving);
  const setWeight = useGuestStore((s) => s.setWeight);
  const resetWeights = useGuestStore((s) => s.resetWeights);
  const runAutoSeat = useGuestStore((s) => s.runAutoSeat);
  const setGuestModalOpen = useGuestStore((s) => s.setGuestModalOpen);

  const singleTableMetrics = useMemo(() => {
    if (!singleTable) return null;
    return evaluateVenueTables(venue, thermalConfig)[singleTable.id] ?? null;
  }, [singleTable, venue, thermalConfig]);

  const singleTableFamilies = useMemo(() => {
    if (!singleTable) return [];
    const seatedIds = assignments[singleTable.id] || [];
    if (seatedIds.length === 0) return [];
    const guestMap = new Map(guests.map((g) => [g.id, g]));
    const groupMap = new Map(groups.map((g) => [g.id, g]));
    const byGrp = new Map<
      string,
      { groupName: string; side: string; members: typeof guests }
    >();
    for (const gid of seatedIds) {
      const gst = guestMap.get(gid);
      if (!gst) continue;
      const grp = groupMap.get(gst.familyGroupId);
      const key = gst.familyGroupId;
      let entry = byGrp.get(key);
      if (!entry) {
        entry = {
          groupName: grp?.name || 'Guests',
          side: grp?.side || 'mutual',
          members: [],
        };
        byGrp.set(key, entry);
      }
      entry.members.push(gst);
    }
    return Array.from(byGrp.values());
  }, [singleTable, assignments, guests, groups]);

  const selectedTableIds = selectedTables.map((t) => t.id);
  const selectedFixtureIds = selectedFixtures.map((f) => f.id);
  const hasRadiusFixtures = selectedFixtures.some(
    (f) => f.type === 'heater' || f.type === 'door' || f.type === 'window' || f.type === 'dj'
  );
  const hasStrengthFixtures = selectedFixtures.some(
    (f) => f.type === 'heater' || f.type === 'door' || f.type === 'window'
  );

  const totalSeats = venue.tables.reduce((acc, t) => acc + t.capacity, 0);
  const activeHeaterCount = venue.fixtures.filter(
    (f) => f.type === 'heater' && f.enabled !== false
  ).length;
  const draughtCount = venue.fixtures.filter(
    (f) => f.type === 'door' || f.type === 'window'
  ).length;
  const areaM2 =
    venue.hall.width * venue.hall.length -
    (venue.hall.shape === 'l-shaped'
      ? Math.max(0, venue.hall.cutoutWidth) * Math.max(0, venue.hall.cutoutLength)
      : 0);

  return (
    <aside
      className={`bg-[#0D1017]/95 backdrop-blur-xl text-zinc-200 flex flex-col shrink-0 z-20 ${
        isSlideOver
          ? 'h-full w-[310px] max-w-[90vw] border-l border-white/[0.08] overflow-y-auto shadow-2xl'
          : isBottom
          ? 'w-full h-64 border-t border-white/[0.08] overflow-y-auto'
          : `w-[310px] overflow-y-auto ${
              inspectorDock === 'left'
                ? 'border-r border-white/[0.08]'
                : 'border-l border-white/[0.08]'
            }`
      }`}
    >
      {/* Inspector Header Bar */}
      <div className="px-2.5 py-2 border-b border-white/[0.08] bg-[#0B0E14]/90 flex items-center justify-between gap-1.5 shrink-0 sticky top-0 z-10 backdrop-blur-md">
        <span className="text-[10.5px] font-semibold uppercase tracking-wide text-zinc-400 truncate min-w-0">
          {isMulti
            ? `Inspector • Multi (${selectedTables.length + selectedFixtures.length})`
            : singleTable
            ? `Inspector • ${singleTable.label}`
            : singleFixture
            ? `Inspector • ${singleFixture.type}`
            : 'Inspector • Hall Overview'}
        </span>

        <div className="flex items-center gap-1 shrink-0">
          {!isSlideOver && (
            <div
              className="inline-flex items-center bg-white/[0.04] border border-white/[0.08] rounded-md p-0.5 gap-0.5"
              title="Move Inspector to Left, Down, or Right"
            >
              {DOCK_BUTTONS.map((btn) => {
                const active = inspectorDock === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => setInspectorDock(btn.id)}
                    title={`Dock Inspector ${btn.label}`}
                    className={`p-1 rounded text-[10px] transition-colors cursor-pointer ${
                      active
                        ? 'bg-white/[0.14] text-[#E5B869]'
                        : 'text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.06]'
                    }`}
                  >
                    {btn.icon}
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={toggleInspectorOpen}
            title="Collapse Inspector"
            className="p-1 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* MULTI-SELECTION BATCH EDITOR */}
      {isMulti ? (
        <div
          className={`p-3.5 ${
            isBottom ? 'grid grid-cols-1 md:grid-cols-3 gap-3.5 items-start' : 'space-y-3.5'
          }`}
        >
          <div className={`${DARK_CARD} space-y-3`}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-[#E5B869]/15 text-[#E5B869] border border-[#E5B869]/30">
                  <Layers className="w-3 h-3" /> Multi-Select
                </span>
                <h2 className="text-sm font-semibold text-zinc-100 mt-1.5 tabular-nums">
                  {selectedTables.length > 0 &&
                    `${selectedTables.length} Table${selectedTables.length > 1 ? 's' : ''}`}
                  {selectedTables.length > 0 && selectedFixtures.length > 0 && ' • '}
                  {selectedFixtures.length > 0 &&
                    `${selectedFixtures.length} Fixture${selectedFixtures.length > 1 ? 's' : ''}`}
                </h2>
              </div>
              <button
                type="button"
                onClick={clearSelection}
                className="px-2 py-1 rounded-md text-[11px] font-medium bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 cursor-pointer"
              >
                Clear
              </button>
            </div>

            <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto p-1.5 rounded-lg bg-black/25 border border-white/[0.06]">
              {selectedTables.map((t) => (
                <span
                  key={t.id}
                  className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded bg-white/[0.06] border border-white/[0.08] text-[11px] font-medium text-zinc-200 tabular-nums"
                >
                  <button
                    type="button"
                    onClick={() => selectSingle({ kind: 'table', id: t.id })}
                    className="hover:text-[#E5B869] cursor-pointer"
                    title="Inspect only this table"
                  >
                    {t.label} ({t.capacity})
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSelectedItem({ kind: 'table', id: t.id })}
                    className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                    title="Remove from selection"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              {selectedFixtures.map((f) => (
                <span
                  key={f.id}
                  className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded bg-[#E5B869]/10 border border-[#E5B869]/25 text-[11px] font-medium text-[#E5B869]"
                >
                  <button
                    type="button"
                    onClick={() => selectSingle({ kind: 'fixture', id: f.id })}
                    className="hover:underline cursor-pointer"
                    title="Inspect only this fixture"
                  >
                    {f.label}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSelectedItem({ kind: 'fixture', id: f.id })}
                    className="text-[#E5B869]/70 hover:text-rose-400 cursor-pointer"
                    title="Remove from selection"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Align Selected
              </label>
              <div className="grid grid-cols-6 gap-1">
                {(
                  [
                    ['left', 'Align Left', <AlignStartVertical className="w-3.5 h-3.5" />],
                    ['centerX', 'Align Center X', <AlignCenterVertical className="w-3.5 h-3.5" />],
                    ['right', 'Align Right', <AlignEndVertical className="w-3.5 h-3.5" />],
                    ['top', 'Align Top', <AlignStartHorizontal className="w-3.5 h-3.5" />],
                    ['centerY', 'Align Middle Y', <AlignCenterHorizontal className="w-3.5 h-3.5" />],
                    ['bottom', 'Align Bottom', <AlignEndHorizontal className="w-3.5 h-3.5" />],
                  ] as const
                ).map(([axis, title, icon]) => (
                  <button
                    key={axis}
                    type="button"
                    title={title}
                    onClick={() => batchAlignSelected(axis)}
                    className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.07] text-zinc-300 flex items-center justify-center cursor-pointer"
                  >
                    {icon}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {selectedTables.length > 0 && (
              <div className={`${DARK_CARD} space-y-2.5`}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#E5B869]" />
                    Batch Table Seats
                  </span>
                  <span className="text-xs font-semibold text-[#E5B869] tabular-nums">
                    {selectedTables.reduce((a, b) => a + b.capacity, 0)} total
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={4}
                    max={12}
                    step={1}
                    value={batchCapDraft}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setBatchCapDraft(v);
                      batchSetTableCapacity(selectedTableIds, v);
                    }}
                    className="flex-1 accent-[#E5B869] cursor-pointer"
                  />
                  <span className="w-6 text-right text-xs font-semibold text-zinc-100 tabular-nums">
                    {batchCapDraft}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {[6, 8, 10, 12].map((cap) => (
                    <button
                      key={cap}
                      type="button"
                      onClick={() => {
                        setBatchCapDraft(cap);
                        batchSetTableCapacity(selectedTableIds, cap);
                      }}
                      className="py-1 rounded-md text-[11px] font-medium bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.1] text-zinc-200 cursor-pointer tabular-nums"
                    >
                      {cap} Seats
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => batchSetTableShape(selectedTableIds, 'round')}
                    className="py-1.5 rounded-lg text-[11px] font-medium bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.1] text-zinc-200 cursor-pointer"
                  >
                    Set Round
                  </button>
                  <button
                    type="button"
                    onClick={() => batchSetTableShape(selectedTableIds, 'rect')}
                    className="py-1.5 rounded-lg text-[11px] font-medium bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.1] text-zinc-200 cursor-pointer"
                  >
                    Set Rect
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      batchUpdateTables(selectedTableIds, { isLocked: true }, true)
                    }
                    className="py-1.5 rounded-lg text-[11px] font-medium bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.1] text-zinc-200 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Lock className="w-3 h-3" /> Lock All
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      batchUpdateTables(selectedTableIds, { isLocked: false }, true)
                    }
                    className="py-1.5 rounded-lg text-[11px] font-medium bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.1] text-zinc-200 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Unlock className="w-3 h-3" /> Unlock All
                  </button>
                </div>
              </div>
            )}

            {hasRadiusFixtures && (
              <div className={`${DARK_CARD} space-y-2`}>
                <div className="flex items-center justify-between text-xs font-semibold text-zinc-200">
                  <span>Batch Effect Radius</span>
                  <span className="font-mono tabular-nums text-[#E5B869]">
                    {batchRadiusDraft.toFixed(1)}m
                  </span>
                </div>
                <input
                  type="range"
                  min={1.5}
                  max={12}
                  step={0.5}
                  value={batchRadiusDraft}
                  onChange={(e) => {
                    const r = Number(e.target.value);
                    setBatchRadiusDraft(r);
                    batchUpdateFixtures(selectedFixtureIds, { effectRadius: r }, false);
                  }}
                  className="w-full accent-[#E5B869] cursor-pointer"
                />
                {hasStrengthFixtures && (
                  <div className="grid grid-cols-3 gap-1 pt-1">
                    {[1, 2, 3].map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() =>
                          batchUpdateFixtures(selectedFixtureIds, { strength: lvl }, true)
                        }
                        className="py-1 rounded text-[11px] font-medium bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.1] text-zinc-200 cursor-pointer"
                      >
                        {lvl === 1 ? 'Mild' : lvl === 2 ? 'Med' : 'High'}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className={`${DARK_CARD} space-y-3`}>
            <div className="space-y-1.5">
              <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <RotateCw className="w-3 h-3" /> Rotate All Selected
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => batchRotateSelected(0, true)}
                  className="py-1.5 text-[11px] font-medium bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.07] rounded-md text-zinc-200 cursor-pointer"
                >
                  0°
                </button>
                {[15, 45, 90].map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    onClick={() => batchRotateSelected(deg, false)}
                    className="py-1.5 text-[11px] font-medium bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.07] rounded-md text-zinc-200 cursor-pointer tabular-nums"
                  >
                    +{deg}°
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-white/[0.08] flex gap-2">
              <button
                type="button"
                onClick={batchDuplicateSelected}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-100 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> Duplicate All
              </button>
              <button
                type="button"
                onClick={batchDeleteSelected}
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 border border-rose-500/30 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </div>
          </div>
        </div>
      ) : singleTable ? (
        /* SINGLE TABLE EDITOR */
        <div
          className={`p-3.5 ${
            isBottom ? 'grid grid-cols-1 md:grid-cols-3 gap-3.5 items-start' : 'space-y-3.5'
          }`}
        >
          <div className={`${DARK_CARD} space-y-3`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-[#E5B869]/15 text-[#E5B869] border border-[#E5B869]/30">
                  Table Selected
                </span>
                <h2 className="text-base font-semibold text-zinc-100 mt-1">
                  {singleTable.label}
                </h2>
              </div>
              <button
                onClick={() =>
                  updateTable(singleTable.id, { isLocked: !singleTable.isLocked }, true)
                }
                title={singleTable.isLocked ? 'Unlock table' : 'Lock table position'}
                className={`p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                  singleTable.isLocked
                    ? 'bg-[#E5B869]/15 border-[#E5B869]/40 text-[#E5B869]'
                    : 'bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {singleTable.isLocked ? (
                  <Lock className="w-4 h-4" />
                ) : (
                  <Unlock className="w-4 h-4" />
                )}
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Table Label
              </label>
              <input
                type="text"
                value={singleTable.label}
                onChange={(e) => updateTable(singleTable.id, { label: e.target.value })}
                className={DARK_INPUT}
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Table Shape
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['round', 'rect'] as TableShape[]).map((shape) => {
                  const active = singleTable.shape === shape;
                  return (
                    <button
                      key={shape}
                      type="button"
                      onClick={() => {
                        const dims = getDefaultTableDimensions(shape, singleTable.capacity);
                        updateTable(
                          singleTable.id,
                          { shape, width: dims.width, height: dims.height },
                          true
                        );
                      }}
                      className={`py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                        active
                          ? 'bg-white/[0.12] border-[#E5B869]/50 text-[#E5B869]'
                          : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {shape === 'round' ? 'Round' : 'Rectangular'}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="space-y-3.5">
            <div className={`${DARK_CARD} space-y-2`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#E5B869]" />
                  Seat Capacity
                </span>
                <span className="text-sm font-semibold text-[#E5B869] tabular-nums">
                  {singleTable.capacity}
                </span>
              </div>
              <input
                type="range"
                min={4}
                max={12}
                step={1}
                value={singleTable.capacity}
                onChange={(e) => {
                  const cap = Number(e.target.value);
                  const dims = getDefaultTableDimensions(singleTable.shape, cap);
                  updateTable(singleTable.id, {
                    capacity: cap,
                    width: dims.width,
                    height: dims.height,
                  });
                }}
                className="w-full accent-[#E5B869] cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-zinc-500 font-mono tabular-nums">
                <span>4</span>
                <span>6</span>
                <span>8</span>
                <span>10</span>
                <span>12</span>
              </div>
            </div>

            <div className={`${DARK_CARD} space-y-2.5`}>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">X (m)</label>
                  <input
                    type="number"
                    step={0.5}
                    value={Number(singleTable.x.toFixed(2))}
                    onChange={(e) =>
                      updateTable(singleTable.id, { x: Number(e.target.value) || 0 })
                    }
                    className={`${DARK_INPUT} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">Y (m)</label>
                  <input
                    type="number"
                    step={0.5}
                    value={Number(singleTable.y.toFixed(2))}
                    onChange={(e) =>
                      updateTable(singleTable.id, { y: Number(e.target.value) || 0 })
                    }
                    className={`${DARK_INPUT} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    {singleTable.shape === 'round' ? 'Diameter (m)' : 'Width (m)'}
                  </label>
                  <input
                    type="number"
                    step={0.1}
                    min={1.0}
                    max={5.0}
                    value={Number(singleTable.width.toFixed(2))}
                    onChange={(e) => {
                      const val = Math.max(1.0, Math.min(5.0, Number(e.target.value) || 1.5));
                      updateTable(
                        singleTable.id,
                        singleTable.shape === 'round'
                          ? { width: val, height: val }
                          : { width: val }
                      );
                    }}
                    className={`${DARK_INPUT} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Depth (m)
                  </label>
                  <input
                    type="number"
                    step={0.1}
                    min={0.8}
                    max={4.0}
                    disabled={singleTable.shape === 'round'}
                    value={Number(singleTable.height.toFixed(2))}
                    onChange={(e) => {
                      const val = Math.max(0.8, Math.min(4.0, Number(e.target.value) || 1.0));
                      updateTable(singleTable.id, { height: val });
                    }}
                    className={`${DARK_INPUT} tabular-nums disabled:opacity-40`}
                  />
                </div>
              </div>

              <div className="space-y-1.5 pt-1 border-t border-white/[0.06]">
                <div className="flex items-center justify-between text-[11px] font-medium text-zinc-400">
                  <span className="flex items-center gap-1">
                    <RotateCw className="w-3 h-3" /> Rotation
                  </span>
                  <span className="font-mono tabular-nums text-zinc-200">
                    {Math.round(singleTable.rotation)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={359}
                  step={5}
                  value={((singleTable.rotation % 360) + 360) % 360}
                  onChange={(e) =>
                    updateTable(singleTable.id, { rotation: Number(e.target.value) })
                  }
                  className="w-full accent-[#E5B869] cursor-pointer"
                />
                <div className="flex gap-1.5">
                  {[0, 45, 90].map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      onClick={() =>
                        updateTable(
                          singleTable.id,
                          { rotation: deg === 0 ? 0 : (singleTable.rotation + deg) % 360 },
                          true
                        )
                      }
                      className="flex-1 py-1 text-[11px] font-medium bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] rounded-md text-zinc-300 cursor-pointer tabular-nums"
                    >
                      {deg === 0 ? 'Reset 0°' : `+${deg}°`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-white/[0.06] space-y-2">
                <button
                  type="button"
                  onClick={() =>
                    seatPovTableId === singleTable.id
                      ? exitSeatPov()
                      : enterSeatPov(singleTable.id, null)
                  }
                  className={`w-full flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    seatPovTableId === singleTable.id
                      ? 'bg-[#E5B869] text-[#090B10] border-[#E5B869]'
                      : 'bg-[#E5B869]/15 text-[#E5B869] hover:bg-[#E5B869]/25 border-[#E5B869]/40'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  {seatPovTableId === singleTable.id
                    ? 'Exit 3D Seat POV'
                    : 'Sit Here (3D Seat POV)'}
                </button>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => duplicateTable(singleTable.id)}
                    className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" /> Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteTable(singleTable.id)}
                    className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 border border-rose-500/30 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-3.5">
            {/* Live Spatial Metrics Card */}
            {singleTableMetrics && (
              <div className={`${DARK_CARD} space-y-2.5`}>
                <div className="flex items-center justify-between gap-1.5 flex-wrap">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Spatial Metrics
                  </span>
                  <div className="flex items-center gap-1 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                        singleTableMetrics.wheelchairAccessible
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                      }`}
                    >
                      <Accessibility className="w-3 h-3" />
                      {singleTableMetrics.wheelchairAccessible
                        ? `Accessible (${singleTableMetrics.minClearanceMeters.toFixed(1)}m)`
                        : `Tight Aisle (${singleTableMetrics.minClearanceMeters.toFixed(1)}m)`}
                    </span>
                    {singleTableMetrics.inDraughtZone && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/30">
                        Draught Zone
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-2 text-[11.5px] tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-zinc-400">
                      <Flame className="w-3.5 h-3.5 text-[#E5B869]" /> Warmth / Temp
                    </span>
                    <span className="font-semibold text-zinc-100">
                      {singleTableMetrics.temperatureC.toFixed(1)}°C (
                      {Math.round(singleTableMetrics.warmthScore * 100)}%)
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-zinc-400">
                      <Wind className="w-3.5 h-3.5 text-sky-400" /> Draught
                    </span>
                    <span
                      className={`font-semibold ${
                        singleTableMetrics.inDraughtZone ? 'text-rose-300' : 'text-zinc-100'
                      }`}
                    >
                      {singleTableMetrics.draughtSpeedMs >= 0.08
                        ? `${singleTableMetrics.draughtSpeedMs.toFixed(1)} m/s · Feels ${singleTableMetrics.perceivedTempC.toFixed(1)}°C`
                        : '0.0 m/s · Calm'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-zinc-400">
                      <Eye className="w-3.5 h-3.5 text-[#E5B869]" /> Mandap Sightline
                    </span>
                    <span className="font-semibold text-zinc-100">
                      {Math.round(singleTableMetrics.mandapVisibility * 100)}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-zinc-400">
                      <Volume2 className="w-3.5 h-3.5 text-zinc-400" /> DJ Noise
                    </span>
                    <span className="font-semibold text-zinc-100">
                      {Math.round(singleTableMetrics.noiseLevel * 100)}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-zinc-400">
                      <DoorOpen className="w-3.5 h-3.5 text-zinc-400" /> Entrance Proximity
                    </span>
                    <span className="font-semibold text-zinc-100">
                      {Math.round(singleTableMetrics.entranceProximity * 100)}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-white/[0.07]">
                    <span className="flex items-center gap-1.5 text-zinc-400">
                      <Accessibility className="w-3.5 h-3.5 text-zinc-400" /> Wheelchair Access
                    </span>
                    {singleTableMetrics.wheelchairAccessible ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Clear (
                        {singleTableMetrics.minClearanceMeters.toFixed(1)}m)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-semibold text-rose-400">
                        <XCircle className="w-3.5 h-3.5" /> Blocked (
                        {(Math.floor(singleTableMetrics.minClearanceMeters * 100) / 100).toFixed(2)}
                        m)
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Assigned Families & Guests */}
            <div className={`${DARK_CARD} space-y-2.5`}>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Assigned Guests
                </span>
                <span className="text-[11px] font-semibold text-[#E5B869] tabular-nums">
                  {(assignments[singleTable.id] || []).length}/{singleTable.capacity}
                </span>
              </div>

              {singleTableFamilies.length === 0 ? (
                <div className="text-[11px] text-zinc-500 space-y-1.5">
                  <p>No guests seated here yet.</p>
                  <button
                    type="button"
                    onClick={() => setGuestModalOpen(true)}
                    className="text-[#E5B869] font-medium hover:underline cursor-pointer"
                  >
                    Open Guest Manager →
                  </button>
                </div>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {singleTableFamilies.map((fam, idx) => (
                    <div
                      key={idx}
                      className="p-2 rounded-lg bg-black/25 border border-white/[0.06] space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-semibold text-zinc-100 truncate">
                          {fam.groupName}
                        </span>
                        <span className="text-[10px] font-medium text-zinc-400 capitalize">
                          {fam.side}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {fam.members.map((gst) => (
                          <span
                            key={gst.id}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] text-[10px] text-zinc-300"
                          >
                            <span>{gst.name}</span>
                            {gst.tags
                              .filter((t) => t !== 'regular')
                              .map((tag) => (
                                <span
                                  key={tag}
                                  className={`px-1 rounded text-[9px] font-semibold uppercase ${
                                    tag === 'elderly'
                                      ? 'bg-amber-500/20 text-amber-300'
                                      : tag === 'wheelchair'
                                      ? 'bg-sky-500/20 text-sky-300'
                                      : tag === 'vip'
                                      ? 'bg-[#E5B869]/20 text-[#E5B869]'
                                      : 'bg-indigo-500/20 text-indigo-300'
                                  }`}
                                >
                                  {tag}
                                </span>
                              ))}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : singleFixture ? (
        /* SINGLE FIXTURE EDITOR */
        <div
          className={`p-3.5 ${
            isBottom ? 'grid grid-cols-1 md:grid-cols-3 gap-3.5 items-start' : 'space-y-3.5'
          }`}
        >
          <div className={`${DARK_CARD} space-y-3`}>
            <div>
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-white/[0.06] text-zinc-300 border border-white/[0.08]">
                {singleFixture.type} Fixture
              </span>
              <h2 className="text-base font-semibold text-zinc-100 mt-1.5">
                {singleFixture.label}
              </h2>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Label
              </label>
              <input
                type="text"
                value={singleFixture.label}
                onChange={(e) => updateFixture(singleFixture.id, { label: e.target.value })}
                className={DARK_INPUT}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">X (m)</label>
                <input
                  type="number"
                  step={0.5}
                  value={Number(singleFixture.x.toFixed(2))}
                  onChange={(e) =>
                    updateFixture(singleFixture.id, { x: Number(e.target.value) || 0 })
                  }
                  className={`${DARK_INPUT} tabular-nums`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">Y (m)</label>
                <input
                  type="number"
                  step={0.5}
                  value={Number(singleFixture.y.toFixed(2))}
                  onChange={(e) =>
                    updateFixture(singleFixture.id, { y: Number(e.target.value) || 0 })
                  }
                  className={`${DARK_INPUT} tabular-nums`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Width (m)
                </label>
                <input
                  type="number"
                  step={0.2}
                  min={0.3}
                  max={15}
                  value={Number(singleFixture.width.toFixed(2))}
                  onChange={(e) =>
                    updateFixture(singleFixture.id, {
                      width: Math.max(0.3, Number(e.target.value) || 1),
                    })
                  }
                  className={`${DARK_INPUT} tabular-nums`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Depth (m)
                </label>
                <input
                  type="number"
                  step={0.2}
                  min={0.3}
                  max={15}
                  value={Number(singleFixture.height.toFixed(2))}
                  onChange={(e) =>
                    updateFixture(singleFixture.id, {
                      height: Math.max(0.3, Number(e.target.value) || 1),
                    })
                  }
                  className={`${DARK_INPUT} tabular-nums`}
                />
              </div>
            </div>
          </div>

          <div className="space-y-3.5">
            {(singleFixture.type === 'door' || singleFixture.type === 'window') && (
              <div className={`${DARK_CARD} space-y-1.5`}>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-zinc-200">
                    Opening Status
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleFixtureOpen(singleFixture.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      singleFixture.isOpen !== false
                        ? 'bg-white/[0.12] border-[#E5B869]/50 text-[#E5B869]'
                        : 'bg-white/[0.04] border-white/[0.1] text-zinc-400'
                    }`}
                  >
                    {singleFixture.isOpen !== false ? 'Open' : 'Closed'}
                  </button>
                </div>
                <p className="text-[10.5px] text-zinc-400">
                  {singleFixture.isOpen !== false
                    ? 'Cold winter draught plume active inward.'
                    : 'Sealed — 0 m/s draught airflow.'}
                </p>
              </div>
            )}

            {singleFixture.type === 'heater' && (
              <div className={`${DARK_CARD} space-y-1.5`}>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-zinc-200">
                    Heater Power
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleHeaterEnabled(singleFixture.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      singleFixture.enabled !== false
                        ? 'bg-[#E5B869]/20 border-[#E5B869]/50 text-[#E5B869]'
                        : 'bg-white/[0.04] border-white/[0.1] text-zinc-400'
                    }`}
                  >
                    {singleFixture.enabled !== false ? 'On' : 'Off'}
                  </button>
                </div>
                <p className="text-[10.5px] text-zinc-400">
                  {singleFixture.enabled !== false
                    ? 'Emitting convective & radiative warmth.'
                    : 'Powered off — 0W heat output.'}
                </p>
              </div>
            )}

            {(singleFixture.type === 'heater' ||
              singleFixture.type === 'door' ||
              singleFixture.type === 'window' ||
              singleFixture.type === 'dj') && (
              <div className={`${DARK_CARD} space-y-2.5`}>
                <div className="flex items-center justify-between text-xs font-medium text-zinc-200">
                  <span>
                    {singleFixture.type === 'heater'
                      ? 'Warmth Radius'
                      : singleFixture.type === 'dj'
                      ? 'Acoustic Reach'
                      : 'Draught Zone'}
                  </span>
                  <span className="font-mono tabular-nums text-[#E5B869]">
                    {singleFixture.effectRadius.toFixed(1)}m
                  </span>
                </div>
                <input
                  type="range"
                  min={1.5}
                  max={12}
                  step={0.5}
                  value={singleFixture.effectRadius}
                  onChange={(e) =>
                    updateFixture(singleFixture.id, { effectRadius: Number(e.target.value) })
                  }
                  className="w-full accent-[#E5B869] cursor-pointer"
                />

                {(singleFixture.type === 'heater' ||
                  singleFixture.type === 'door' ||
                  singleFixture.type === 'window') && (
                  <div className="pt-1">
                    <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1.5">
                      <span>
                        {singleFixture.type === 'heater' ? 'Heater Strength' : 'Draught Intensity'}
                      </span>
                      <span className="font-medium text-zinc-200">
                        {singleFixture.strength === 3
                          ? 'High'
                          : singleFixture.strength === 1
                          ? 'Mild'
                          : 'Medium'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {[1, 2, 3].map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => updateFixture(singleFixture.id, { strength: lvl }, true)}
                          className={`py-1 rounded text-[11px] font-medium border cursor-pointer ${
                            (singleFixture.strength ?? 2) === lvl
                              ? 'bg-white/[0.12] text-[#E5B869] border-[#E5B869]/40'
                              : 'bg-white/[0.03] text-zinc-400 border-white/[0.07] hover:text-zinc-200'
                          }`}
                        >
                          {lvl === 1 ? 'Mild' : lvl === 2 ? 'Med' : 'High'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className={`${DARK_CARD} space-y-3`}>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-zinc-400">
                <span className="flex items-center gap-1">
                  <RotateCw className="w-3 h-3" /> Rotation
                </span>
                <span className="font-mono tabular-nums text-zinc-200">
                  {Math.round(singleFixture.rotation)}°
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={359}
                step={5}
                value={((singleFixture.rotation % 360) + 360) % 360}
                onChange={(e) =>
                  updateFixture(singleFixture.id, { rotation: Number(e.target.value) })
                }
                className="w-full accent-[#E5B869] cursor-pointer"
              />
              <div className="flex gap-1.5">
                {[0, 45, 90].map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    onClick={() =>
                      updateFixture(
                        singleFixture.id,
                        { rotation: deg === 0 ? 0 : (singleFixture.rotation + deg) % 360 },
                        true
                      )
                    }
                    className="flex-1 py-1 text-[11px] font-medium bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] rounded-md text-zinc-300 cursor-pointer tabular-nums"
                  >
                    {deg === 0 ? 'Reset 0°' : `+${deg}°`}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-white/[0.07] flex gap-2">
              <button
                type="button"
                onClick={() => duplicateFixture(singleFixture.id)}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> Duplicate
              </button>
              <button
                type="button"
                onClick={() => deleteFixture(singleFixture.id)}
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 border border-rose-500/30 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* HALL OVERVIEW & PRESETS */
        <div
          className={`p-3.5 ${
            isBottom ? 'grid grid-cols-1 md:grid-cols-3 gap-3.5 items-start' : 'space-y-3.5'
          }`}
        >
          {/* Card 1: Hall & Thermal Telemetry */}
          <div className={`${DARK_CARD} space-y-2.5`}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#E5B869]" />
                Hall &amp; Thermal
              </span>
              <span className="text-[11px] font-mono tabular-nums text-[#E5B869]">
                {areaM2.toFixed(0)} m²
              </span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-semibold tracking-tight text-zinc-100 tabular-nums">
                {totalSeats}
              </span>
              <span className="text-xs text-zinc-400 tabular-nums">
                chairs across {venue.tables.length} tables
              </span>
            </div>

            <div className="pt-2 border-t border-white/[0.07] grid grid-cols-2 gap-y-1.5 text-[11px] tabular-nums">
              <span className="text-zinc-400 flex items-center gap-1">
                <Flame className="w-3 h-3 text-[#E5B869]" /> {activeHeaterCount} Active Heaters
              </span>
              <span className="text-zinc-400 flex items-center gap-1 justify-end">
                <Wind className="w-3 h-3 text-sky-400" /> {draughtCount} Openings
              </span>
              <span className="text-zinc-500">
                Outside: <strong className="text-zinc-200">{thermalConfig.outsideTempC.toFixed(1)}°C</strong>
              </span>
              <span className="text-zinc-500 text-right">
                Wind: <strong className="text-zinc-200">{thermalConfig.windMultiplier.toFixed(1)}x</strong>
              </span>
            </div>
          </div>

          {/* Card 2: Hall Dimensions & Shape */}
          <div className={`${DARK_CARD} space-y-2.5`}>
            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Venue Title
              </label>
              <input
                type="text"
                value={venue.name}
                onChange={(e) => setVenueName(e.target.value)}
                className={DARK_INPUT}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
                <Ruler className="w-3.5 h-3.5 text-zinc-500" />
                Dimensions (meters)
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] text-zinc-500 mb-0.5">Width</label>
                  <input
                    type="number"
                    min={12}
                    max={60}
                    step={1}
                    value={venue.hall.width}
                    onChange={(e) =>
                      updateHall({
                        width: Math.max(12, Math.min(60, Number(e.target.value) || 20)),
                      })
                    }
                    className={`${DARK_INPUT} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-500 mb-0.5">Length</label>
                  <input
                    type="number"
                    min={12}
                    max={60}
                    step={1}
                    value={venue.hall.length}
                    onChange={(e) =>
                      updateHall({
                        length: Math.max(12, Math.min(60, Number(e.target.value) || 20)),
                      })
                    }
                    className={`${DARK_INPUT} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-500 mb-0.5">Height</label>
                  <input
                    type="number"
                    min={3}
                    max={10}
                    step={0.2}
                    value={venue.hall.ceilingHeight}
                    onChange={(e) =>
                      updateHall({
                        ceilingHeight: Math.max(3, Math.min(10, Number(e.target.value) || 4.8)),
                      })
                    }
                    className={`${DARK_INPUT} tabular-nums`}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(['rect', 'l-shaped'] as HallShape[]).map((shape) => (
                <button
                  key={shape}
                  type="button"
                  onClick={() =>
                    updateHall({
                      shape,
                      cutoutWidth:
                        shape === 'l-shaped'
                          ? venue.hall.cutoutWidth || Math.round(venue.hall.width * 0.4)
                          : 0,
                      cutoutLength:
                        shape === 'l-shaped'
                          ? venue.hall.cutoutLength || Math.round(venue.hall.length * 0.4)
                          : 0,
                    })
                  }
                  className={`py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                    venue.hall.shape === shape
                      ? 'bg-white/[0.12] text-[#E5B869] border-[#E5B869]/40'
                      : 'bg-white/[0.03] text-zinc-400 border-white/[0.07] hover:text-zinc-200'
                  }`}
                >
                  {shape === 'rect' ? 'Rectangular' : 'L-Shaped'}
                </button>
              ))}
            </div>

            {venue.hall.shape === 'l-shaped' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-zinc-500 mb-0.5">Cutout W (m)</label>
                  <input
                    type="number"
                    min={4}
                    max={venue.hall.width - 6}
                    value={venue.hall.cutoutWidth}
                    onChange={(e) => updateHall({ cutoutWidth: Number(e.target.value) || 8 })}
                    className={`${DARK_INPUT} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-500 mb-0.5">Cutout L (m)</label>
                  <input
                    type="number"
                    min={4}
                    max={venue.hall.length - 6}
                    value={venue.hall.cutoutLength}
                    onChange={(e) => updateHall({ cutoutLength: Number(e.target.value) || 8 })}
                    className={`${DARK_INPUT} tabular-nums`}
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                3D Architecture Style
              </label>
              <select
                value={venue.hall.venueType}
                onChange={(e) => updateHall({ venueType: e.target.value as VenueEnvironmentType })}
                className="w-full px-2.5 py-1.5 text-xs bg-[#161A24] border border-white/[0.09] rounded-lg text-zinc-200 focus:outline-none focus:border-[#E5B869]/60 cursor-pointer"
              >
                <option value="banquet">Indoor Royal Banquet Hall</option>
                <option value="tent">Open-Air Shamiana Lawn Tent</option>
                <option value="l-hall">Palace Courtyard L-Hall</option>
              </select>
            </div>
          </div>

          {/* Card 3: Starter Presets + Collapsible Solver Priorities */}
          <div className="space-y-3.5">
            <div className={`${DARK_CARD} space-y-2`}>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Starter Hall Presets
              </h3>
              <div className="space-y-1.5">
                {VENUE_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => loadPreset(p.id)}
                    className="w-full text-left p-2 rounded-lg border border-white/[0.07] bg-white/[0.02] hover:border-[#E5B869]/40 hover:bg-white/[0.05] transition-colors cursor-pointer group"
                  >
                    <div className="text-xs font-medium text-zinc-200 group-hover:text-[#E5B869]">
                      {p.name}
                    </div>
                    <div className="text-[10.5px] text-zinc-500 mt-0.5">{p.subtitle}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Collapsible Solver Priorities Accordion */}
            <div className="rounded-xl bg-white/[0.025] border border-white/[0.07] overflow-hidden">
              <button
                type="button"
                onClick={() => setPrioritiesOpen((o) => !o)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-zinc-200 hover:bg-white/[0.04] cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#E5B869]" />
                  <span>Solver Priorities</span>
                </span>
                {prioritiesOpen ? (
                  <ChevronUp className="w-3.5 h-3.5 text-zinc-400" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
                )}
              </button>

              {prioritiesOpen && (
                <div className="px-3.5 pb-3.5 pt-2 space-y-2 border-t border-white/[0.07]">
                  {(
                    [
                      ['vipSightline', 'VIP Sightline'],
                      ['elderlyWarmth', 'Elderly Warmth'],
                      ['familyCohesion', 'Family Cohesion'],
                      ['wheelchairEntrance', 'Wheelchair Entrance'],
                      ['elderlyQuietness', 'Elderly Quietness'],
                      ['youthDjProximity', 'Youth DJ Proximity'],
                    ] as Array<[keyof SolverWeights, string]>
                  ).map(([key, label]) => (
                    <div key={key} className="space-y-0.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-400">{label}</span>
                        <span className="font-mono tabular-nums text-zinc-200">
                          {weights[key]}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={200}
                        step={5}
                        value={weights[key]}
                        onChange={(e) => setWeight(key, Number(e.target.value))}
                        className="w-full h-1.5 accent-[#E5B869] cursor-pointer"
                      />
                    </div>
                  ))}

                  <div className="flex gap-1.5 pt-1.5">
                    <button
                      type="button"
                      onClick={resetWeights}
                      className="flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white/[0.04] border border-white/[0.08] text-zinc-300 hover:bg-white/[0.09] cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" /> Reset
                    </button>
                    <button
                      type="button"
                      disabled={isSolving || venue.tables.length === 0}
                      onClick={() => runAutoSeat(venue, thermalConfig)}
                      className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-semibold bg-[#E5B869]/20 hover:bg-[#E5B869]/30 border border-[#E5B869]/40 text-[#E5B869] disabled:opacity-40 cursor-pointer"
                    >
                      <Wand2 className="w-3 h-3" />
                      {isSolving ? 'Solving...' : 'Re-Solve Seating'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
