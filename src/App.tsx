import { useCallback, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Columns2,
  Cuboid,
  Map as MapIcon,
  RefreshCw,
  RotateCcw,
  Wrench,
} from 'lucide-react';
import { Arena2DEditor, type ArenaLayerFlags, type EditorToolMode } from './components/Arena2DEditor';
import { LandingPage } from './components/LandingPage';
import { StudioInspectorRight, type InspectorTab } from './components/StudioInspectorRight';
import { StudioSidebarLeft } from './components/StudioSidebarLeft';
import { Venue3DVisualizer } from './components/Venue3DVisualizer';
import {
  createLastMinuteRsvpBatch,
  createVenuePreset,
  generateInitialGuests,
} from './data/presets';
import { generateTablesForRoom, getPartitionCoords, snapPointToWall } from './engine/geometry';
import { evaluateArenaState, solveSeating } from './engine/seatingSolver';
import { computeHeatmapField } from './engine/thermalField';
import type {
  BanquetTable,
  DoorFixture,
  Guest,
  HeatmapField,
  HeaterFixture,
  MandapConfig,
  PartitionSnapshot,
  RoomConfig,
  SelectedEntity,
  SolveReport,
  VenueState,
  WindowFixture,
} from './types/venue';

type AppPage = 'landing' | 'studio';
type StudioViewMode = '2d' | 'split' | '3d';

interface StudioEngineState {
  venue: VenueState;
  guests: Guest[];
  field: HeatmapField;
  snapshots: PartitionSnapshot[];
  report: SolveReport;
  rsvpBatchCount: number;
}

function createInitialStudioState(presetId: 'shamiana' | 'courtyard' | 'banquet'): StudioEngineState {
  const venue = createVenuePreset(presetId);
  const guests = generateInitialGuests();
  const field = computeHeatmapField(venue);
  const solved = solveSeating({
    venue,
    guests,
    field,
    mode: 'full',
    prevSnapshots: null,
    triggerReason: `Loaded ${venue.room.presetName}`,
  });
  return {
    venue,
    guests: solved.guests,
    field,
    snapshots: solved.snapshots,
    report: solved.report,
    rsvpBatchCount: 0,
  };
}

export function App() {
  const [page, setPage] = useState<AppPage>('landing');
  const [viewMode, setViewMode] = useState<StudioViewMode>('split');
  const [toolMode, setToolMode] = useState<EditorToolMode>('select');
  const [selected, setSelected] = useState<SelectedEntity>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('inspector');
  const [show3DThermalFloor, setShow3DThermalFloor] = useState(true);
  const [layers, setLayers] = useState<ArenaLayerFlags>({
    heatmap: true,
    draughtVectors: true,
    partitions: true,
    rivalryArcs: true,
    wheelchairPaths: true,
  });

  const [engine, setEngine] = useState<StudioEngineState>(() => createInitialStudioState('shamiana'));

  // Live evaluation derived directly from current venue, guests, and thermal field
  const evaluation = useMemo(
    () => evaluateArenaState(engine.venue, engine.guests, engine.field),
    [engine.venue, engine.guests, engine.field],
  );

  const runSolver = useCallback(
    (
      nextVenue: VenueState,
      nextGuests: Guest[],
      mode: 'full' | 'incremental',
      reason: string,
      prevSnapshots: PartitionSnapshot[] | null,
      nextRsvpBatchCount?: number,
    ) => {
      const nextField = computeHeatmapField(nextVenue);
      const solved = solveSeating({
        venue: nextVenue,
        guests: nextGuests,
        field: nextField,
        mode,
        prevSnapshots,
        triggerReason: reason,
      });
      setEngine((prev) => ({
        venue: nextVenue,
        guests: solved.guests,
        field: nextField,
        snapshots: solved.snapshots,
        report: solved.report,
        rsvpBatchCount: nextRsvpBatchCount ?? prev.rsvpBatchCount,
      }));
    },
    [],
  );

  const handleLaunchStudio = useCallback((presetId: 'shamiana' | 'courtyard' | 'banquet') => {
    setEngine(createInitialStudioState(presetId));
    setSelected(null);
    setToolMode('select');
    setPage('studio');
  }, []);

  const handleLiveVenueUpdate = useCallback((nextVenue: VenueState) => {
    const nextField = computeHeatmapField(nextVenue);
    setEngine((prev) => ({
      ...prev,
      venue: nextVenue,
      field: nextField,
    }));
  }, []);

  const handleCommitVenueUpdate = useCallback(
    (nextVenue: VenueState, reason: string) => {
      runSolver(nextVenue, engine.guests, 'incremental', reason, engine.snapshots);
    },
    [engine.guests, engine.snapshots, runSolver],
  );

  const handleUpdateRoomLive = useCallback(
    (patch: Partial<RoomConfig>) => {
      const nextVenue: VenueState = {
        ...engine.venue,
        room: { ...engine.venue.room, ...patch },
      };
      handleLiveVenueUpdate(nextVenue);
    },
    [engine.venue, handleLiveVenueUpdate],
  );

  const handleCommitRoomChange = useCallback(
    (patch: Partial<RoomConfig>, reason: string, refitTables = false) => {
      const nextRoom: RoomConfig = { ...engine.venue.room, ...patch };
      const nextMandap: MandapConfig = {
        ...engine.venue.mandap,
        x: Math.min(nextRoom.widthM - 3.5, Math.max(3.5, engine.venue.mandap.x)),
        y: Math.min(nextRoom.heightM - 3.2, Math.max(3.2, engine.venue.mandap.y)),
      };
      const nextTables = refitTables
        ? generateTablesForRoom(nextRoom, nextMandap, engine.venue.doors, Math.max(42, engine.venue.tables.length))
        : engine.venue.tables;
      const nextVenue: VenueState = {
        ...engine.venue,
        room: nextRoom,
        mandap: nextMandap,
        tables: nextTables,
      };
      runSolver(
        nextVenue,
        engine.guests,
        refitTables ? 'full' : 'incremental',
        reason,
        refitTables ? null : engine.snapshots,
      );
    },
    [engine.guests, engine.snapshots, engine.venue, runSolver],
  );

  const handlePlaceFixture = useCallback(
    (tool: EditorToolMode, xM: number, yM: number) => {
      const cur = engine.venue;
      if (tool === 'add-heater') {
        const newId = `H-${Date.now().toString(36).slice(-4)}`;
        const nextHeater: HeaterFixture = {
          id: newId,
          label: `Added Heater ${cur.heaters.length + 1}`,
          x: Number(xM.toFixed(1)),
          y: Number(yM.toFixed(1)),
          powerKw: 6.4,
          radiusM: 6.0,
          active: true,
          kind: 'brass-patio',
        };
        const nextVenue = { ...cur, heaters: [...cur.heaters, nextHeater] };
        setSelected({ kind: 'heater', id: newId });
        setToolMode('select');
        runSolver(nextVenue, engine.guests, 'incremental', `Placed ${nextHeater.label}`, engine.snapshots);
      } else if (tool === 'add-door') {
        const snapped = snapPointToWall(xM, yM, cur.room);
        const newId = `D-${Date.now().toString(36).slice(-4)}`;
        const nextDoor: DoorFixture = {
          id: newId,
          label: `Side Door ${cur.doors.length + 1}`,
          edge: snapped.edge,
          offsetRatio: snapped.offsetRatio,
          widthM: 2.2,
          isOpen: true,
          draughtIntensity: 0.95,
          accessible: true,
        };
        const nextVenue = { ...cur, doors: [...cur.doors, nextDoor] };
        setSelected({ kind: 'door', id: newId });
        setToolMode('select');
        runSolver(nextVenue, engine.guests, 'incremental', `Added ${nextDoor.label}`, engine.snapshots);
      } else if (tool === 'add-window') {
        const snapped = snapPointToWall(xM, yM, cur.room);
        const newId = `W-${Date.now().toString(36).slice(-4)}`;
        const nextWin: WindowFixture = {
          id: newId,
          label: `Window Bay ${cur.windows.length + 1}`,
          edge: snapped.edge,
          offsetRatio: snapped.offsetRatio,
          widthM: 4.5,
          drafty: true,
          chillFactor: 0.9,
        };
        const nextVenue = { ...cur, windows: [...cur.windows, nextWin] };
        setSelected({ kind: 'window', id: newId });
        setToolMode('select');
        runSolver(nextVenue, engine.guests, 'incremental', `Added ${nextWin.label}`, engine.snapshots);
      } else if (tool === 'add-table') {
        const nextNum = cur.tables.reduce((m, t) => Math.max(m, t.number), 0) + 1;
        const newId = `T-${nextNum}`;
        const part = getPartitionCoords(xM, yM, cur.room);
        const nextTable: BanquetTable = {
          id: newId,
          number: nextNum,
          label: `Table ${nextNum}`,
          x: Number(xM.toFixed(2)),
          y: Number(yM.toFixed(2)),
          radiusM: 1.05,
          capacity: 10,
          wheelchairSlots: 2,
          wheelchairAccessible: true,
          locked: false,
          partitionId: part.id,
        };
        const nextVenue = { ...cur, tables: [...cur.tables, nextTable] };
        setSelected({ kind: 'table', id: newId });
        setToolMode('select');
        runSolver(nextVenue, engine.guests, 'incremental', `Placed ${nextTable.label}`, engine.snapshots);
      }
    },
    [engine.guests, engine.snapshots, engine.venue, runSolver],
  );

  // Stress-test & chaos handlers
  const handleAddLastMinuteRsvp = useCallback(
    (size: number) => {
      const nextBatch = engine.rsvpBatchCount + 1;
      const incoming = createLastMinuteRsvpBatch(nextBatch, engine.guests.length, size);
      const nextGuests = [...engine.guests, ...incoming];
      setInspectorTab('diff');
      runSolver(
        engine.venue,
        nextGuests,
        'incremental',
        `Last-minute +${size} family RSVP (${incoming[0].familyName})`,
        engine.snapshots,
        nextBatch,
      );
    },
    [engine.guests, engine.rsvpBatchCount, engine.snapshots, engine.venue, runSolver],
  );

  const handleTriggerWinterGale = useCallback(() => {
    const nextVenue: VenueState = {
      ...engine.venue,
      doors: engine.venue.doors.map((d) => ({
        ...d,
        isOpen: true,
        draughtIntensity: Number(Math.max(1.2, d.draughtIntensity).toFixed(2)),
      })),
      windows: engine.venue.windows.map((w) => ({ ...w, drafty: true })),
    };
    setInspectorTab('diff');
    runSolver(
      nextVenue,
      engine.guests,
      'incremental',
      'Opened all doors + cold winter gale draughts',
      engine.snapshots,
    );
  }, [engine.guests, engine.snapshots, engine.venue, runSolver]);

  const handleTriggerHeaterOutage = useCallback(() => {
    const activeWest =
      engine.venue.heaters.find((h) => h.active && h.x < engine.venue.room.widthM * 0.5) ??
      engine.venue.heaters.find((h) => h.active);
    if (!activeWest) return;

    const nextVenue: VenueState = {
      ...engine.venue,
      heaters: engine.venue.heaters.map((h) =>
        h.id === activeWest.id ? { ...h, active: false } : h,
      ),
    };
    setSelected({ kind: 'heater', id: activeWest.id });
    setInspectorTab('diff');
    runSolver(
      nextVenue,
      engine.guests,
      'incremental',
      `Heater outage: ${activeWest.label} went offline`,
      engine.snapshots,
    );
  }, [engine.guests, engine.snapshots, engine.venue, runSolver]);

  const handleTriggerUncleConflictDemo = useCallback(() => {
    const chacha = engine.guests.find((g) => g.name.includes('Chacha Ramesh'));
    const mama = engine.guests.find((g) => g.name.includes('Mama Suresh'));
    if (!chacha?.assignedTableId || !mama) return;
    const targetTid = chacha.assignedTableId;
    const nextGuests = engine.guests.map((g) =>
      g.id === mama.id ? { ...g, assignedTableId: targetTid } : g,
    );
    setEngine((prev) => ({ ...prev, guests: nextGuests }));
    setSelected({ kind: 'table', id: targetTid });
    setInspectorTab('inspector');
  }, [engine.guests]);

  // Manual guest & table editing handlers
  const handleMoveGuestToTable = useCallback(
    (guestId: string, targetTableId: string) => {
      const nextGuests = engine.guests.map((g) =>
        g.id === guestId ? { ...g, assignedTableId: targetTableId } : g,
      );
      setEngine((prev) => ({ ...prev, guests: nextGuests }));
    },
    [engine.guests],
  );

  const handleToggleGuestLock = useCallback(
    (guestId: string) => {
      const nextGuests = engine.guests.map((g) =>
        g.id === guestId ? { ...g, locked: !g.locked } : g,
      );
      setEngine((prev) => ({ ...prev, guests: nextGuests }));
    },
    [engine.guests],
  );

  const handleUpdateTable = useCallback(
    (tableId: string, patch: Partial<BanquetTable>, reason: string) => {
      const nextVenue: VenueState = {
        ...engine.venue,
        tables: engine.venue.tables.map((t) => (t.id === tableId ? { ...t, ...patch } : t)),
      };
      if (patch.locked !== undefined) {
        setEngine((prev) => ({ ...prev, venue: nextVenue }));
      } else {
        runSolver(nextVenue, engine.guests, 'incremental', reason, engine.snapshots);
      }
    },
    [engine.guests, engine.snapshots, engine.venue, runSolver],
  );

  const handleDeleteTable = useCallback(
    (tableId: string) => {
      const nextVenue: VenueState = {
        ...engine.venue,
        tables: engine.venue.tables.filter((t) => t.id !== tableId),
      };
      const nextGuests = engine.guests.map((g) =>
        g.assignedTableId === tableId ? { ...g, assignedTableId: null } : g,
      );
      setSelected(null);
      runSolver(nextVenue, nextGuests, 'incremental', 'Removed banquet table', engine.snapshots);
    },
    [engine.guests, engine.snapshots, engine.venue, runSolver],
  );

  const handleUpdateHeater = useCallback(
    (heaterId: string, patch: Partial<HeaterFixture>, reason: string, liveOnly = false) => {
      const nextVenue: VenueState = {
        ...engine.venue,
        heaters: engine.venue.heaters.map((h) => (h.id === heaterId ? { ...h, ...patch } : h)),
      };
      if (liveOnly) handleLiveVenueUpdate(nextVenue);
      else runSolver(nextVenue, engine.guests, 'incremental', reason, engine.snapshots);
    },
    [engine.guests, engine.snapshots, engine.venue, handleLiveVenueUpdate, runSolver],
  );

  const handleDeleteHeater = useCallback(
    (heaterId: string) => {
      const nextVenue: VenueState = {
        ...engine.venue,
        heaters: engine.venue.heaters.filter((h) => h.id !== heaterId),
      };
      setSelected(null);
      runSolver(nextVenue, engine.guests, 'incremental', 'Removed heater', engine.snapshots);
    },
    [engine.guests, engine.snapshots, engine.venue, runSolver],
  );

  const handleUpdateDoor = useCallback(
    (doorId: string, patch: Partial<DoorFixture>, reason: string, liveOnly = false) => {
      const nextVenue: VenueState = {
        ...engine.venue,
        doors: engine.venue.doors.map((d) => (d.id === doorId ? { ...d, ...patch } : d)),
      };
      if (liveOnly) handleLiveVenueUpdate(nextVenue);
      else runSolver(nextVenue, engine.guests, 'incremental', reason, engine.snapshots);
    },
    [engine.guests, engine.snapshots, engine.venue, handleLiveVenueUpdate, runSolver],
  );

  const handleDeleteDoor = useCallback(
    (doorId: string) => {
      const nextVenue: VenueState = {
        ...engine.venue,
        doors: engine.venue.doors.filter((d) => d.id !== doorId),
      };
      setSelected(null);
      runSolver(nextVenue, engine.guests, 'incremental', 'Removed door', engine.snapshots);
    },
    [engine.guests, engine.snapshots, engine.venue, runSolver],
  );

  const handleUpdateWindow = useCallback(
    (winId: string, patch: Partial<WindowFixture>, reason: string, liveOnly = false) => {
      const nextVenue: VenueState = {
        ...engine.venue,
        windows: engine.venue.windows.map((w) => (w.id === winId ? { ...w, ...patch } : w)),
      };
      if (liveOnly) handleLiveVenueUpdate(nextVenue);
      else runSolver(nextVenue, engine.guests, 'incremental', reason, engine.snapshots);
    },
    [engine.guests, engine.snapshots, engine.venue, handleLiveVenueUpdate, runSolver],
  );

  const handleDeleteWindow = useCallback(
    (winId: string) => {
      const nextVenue: VenueState = {
        ...engine.venue,
        windows: engine.venue.windows.filter((w) => w.id !== winId),
      };
      setSelected(null);
      runSolver(nextVenue, engine.guests, 'incremental', 'Removed window', engine.snapshots);
    },
    [engine.guests, engine.snapshots, engine.venue, runSolver],
  );

  const handleUpdateMandap = useCallback(
    (patch: Partial<MandapConfig>, reason: string, liveOnly = false) => {
      const nextVenue: VenueState = {
        ...engine.venue,
        mandap: { ...engine.venue.mandap, ...patch },
      };
      if (liveOnly) handleLiveVenueUpdate(nextVenue);
      else runSolver(nextVenue, engine.guests, 'incremental', reason, engine.snapshots);
    },
    [engine.guests, engine.snapshots, engine.venue, handleLiveVenueUpdate, runSolver],
  );

  if (page === 'landing') {
    return <LandingPage onLaunchStudio={handleLaunchStudio} />;
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0D1321] text-[#F5EFE6]">
      {/* Studio Top Bar */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-[#2A334D] bg-[#0D1321] px-4 text-xs">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setPage('landing')}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#2A334D] bg-[#171D2E] px-2.5 py-1.5 text-[#D5DDF0] hover:border-[#3D4A6E] hover:text-[#F5EFE6]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Overview
          </button>

          <div className="hidden sm:block">
            <div className="font-display text-sm font-semibold text-[#F5EFE6]">
              KnotPlace — Shaadi Seating Solver
            </div>
          </div>

          <select
            value={engine.venue.room.presetId}
            onChange={(e) =>
              handleLaunchStudio(e.target.value as 'shamiana' | 'courtyard' | 'banquet')
            }
            className="rounded-md border border-[#2A334D] bg-[#171D2E] px-2.5 py-1.5 text-xs font-medium text-[#F5EFE6]"
          >
            <option value="shamiana">Jaipur Winter Shamiana (34×24m)</option>
            <option value="courtyard">Udaipur Winter Courtyard (38×26m)</option>
            <option value="banquet">Delhi Glasshouse Banquet (30×22m)</option>
          </select>
        </div>

        {/* Live Telemetry Strip */}
        <div className="hidden items-center gap-4 tabular-nums xl:flex">
          <div className="flex items-center gap-1.5">
            <span className="text-[#A7B0C4]">Seated</span>
            <strong className="text-[#F5EFE6]">
              {evaluation.seatedGuests}/{engine.guests.length}
            </strong>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[#A7B0C4]">Score</span>
            <strong className="text-[#34B37E]">{evaluation.comfortScore}/100</strong>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[#A7B0C4]">Min Elder</span>
            <strong
              className={evaluation.minElderTempC >= 19.2 ? 'text-[#E89B2D]' : 'text-[#D94148]'}
            >
              {evaluation.minElderTempC}°C
            </strong>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[#A7B0C4]">Wheelchair</span>
            <strong className="text-[#3BA9C4]">
              {evaluation.wheelchairSatisfied}/{evaluation.wheelchairTotal}
            </strong>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[#A7B0C4]">Alerts</span>
            <strong
              className={evaluation.hardViolations === 0 ? 'text-[#34B37E]' : 'text-[#D94148]'}
            >
              {evaluation.hardViolations}
            </strong>
          </div>
          <div className="rounded bg-[#171D2E] px-2 py-1 text-[11px] text-[#A7B0C4]">
            {engine.report.mode === 'incremental' ? 'Partition Diff' : 'Full Solve'}:{' '}
            <strong className="text-[#F5EFE6]">{engine.report.durationMs}ms</strong>
          </div>
        </div>

        {/* View Switcher & Solver Controls */}
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-md border border-[#2A334D] bg-[#171D2E] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium ${
                viewMode === '2d'
                  ? 'bg-[#E89B2D] text-[#0D1321]'
                  : 'text-[#A7B0C4] hover:text-[#F5EFE6]'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              2D
            </button>
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium ${
                viewMode === 'split'
                  ? 'bg-[#E89B2D] text-[#0D1321]'
                  : 'text-[#A7B0C4] hover:text-[#F5EFE6]'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              Split
            </button>
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium ${
                viewMode === '3d'
                  ? 'bg-[#E89B2D] text-[#0D1321]'
                  : 'text-[#A7B0C4] hover:text-[#F5EFE6]'
              }`}
            >
              <Cuboid className="h-3.5 w-3.5" />
              3D
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              runSolver(
                engine.venue,
                engine.guests,
                'incremental',
                'Manual incremental partition repair',
                engine.snapshots,
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-[#E89B2D] px-3 py-1.5 font-semibold text-[#0D1321] hover:bg-[#F3AA3F]"
          >
            <Wrench className="h-3.5 w-3.5" />
            Repair Diff
          </button>

          <button
            type="button"
            title="Run full global re-solve"
            onClick={() =>
              runSolver(
                engine.venue,
                engine.guests,
                'full',
                'Full global optimization',
                null,
              )
            }
            className="inline-flex items-center gap-1 rounded-md border border-[#2A334D] bg-[#171D2E] px-2.5 py-1.5 text-[#D5DDF0] hover:border-[#3D4A6E]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Full Solve
          </button>

          <button
            type="button"
            title="Reset preset"
            onClick={() =>
              handleLaunchStudio(engine.venue.room.presetId as 'shamiana' | 'courtyard' | 'banquet')
            }
            className="rounded-md border border-[#2A334D] bg-[#171D2E] p-1.5 text-[#A7B0C4] hover:text-[#F5EFE6]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Main Studio Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <StudioSidebarLeft
          room={engine.venue.room}
          toolMode={toolMode}
          layers={layers}
          show3DThermalFloor={show3DThermalFloor}
          guestCount={engine.guests.length}
          onToolModeChange={setToolMode}
          onToggleLayer={(key) => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
          onToggle3DThermalFloor={() => setShow3DThermalFloor((v) => !v)}
          onUpdateRoomLive={handleUpdateRoomLive}
          onCommitRoomChange={handleCommitRoomChange}
          onAddLastMinuteRsvp={handleAddLastMinuteRsvp}
          onTriggerHeaterOutage={handleTriggerHeaterOutage}
          onTriggerWinterGale={handleTriggerWinterGale}
          onTriggerUncleConflictDemo={handleTriggerUncleConflictDemo}
        />

        {/* 2D / Split / 3D Canvas Viewport */}
        <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-[#0B101B]">
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {(viewMode === '2d' || viewMode === 'split') && (
              <div
                className={`relative h-full min-w-0 ${
                  viewMode === 'split' ? 'w-1/2 border-r border-[#2A334D]' : 'w-full'
                }`}
              >
                <Arena2DEditor
                  venue={engine.venue}
                  guests={engine.guests}
                  field={engine.field}
                  tableMetrics={evaluation.tableMetrics}
                  selected={selected}
                  affectedPartitionIds={engine.report.affectedPartitionIds}
                  toolMode={toolMode}
                  layers={layers}
                  onSelect={setSelected}
                  onLiveVenueUpdate={handleLiveVenueUpdate}
                  onCommitVenueUpdate={handleCommitVenueUpdate}
                  onPlaceFixture={handlePlaceFixture}
                />
              </div>
            )}

            {(viewMode === '3d' || viewMode === 'split') && (
              <div className={`relative h-full min-w-0 ${viewMode === 'split' ? 'w-1/2' : 'w-full'}`}>
                <Venue3DVisualizer
                  venue={engine.venue}
                  guests={engine.guests}
                  field={engine.field}
                  tableMetrics={evaluation.tableMetrics}
                  selected={selected}
                  affectedPartitionIds={engine.report.affectedPartitionIds}
                  showThermalFloor={show3DThermalFloor}
                  onSelect={setSelected}
                />
              </div>
            )}
          </div>

          {/* Bottom Thermal Scale & Diff Summary Strip */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#2A334D] bg-[#0D1321] px-4 py-2 text-[11px]">
            <div className="flex items-center gap-3">
              <span className="text-[#A7B0C4]">Thermal Scale</span>
              <div className="flex items-center gap-1.5">
                <span className="text-[#63D2EB] tabular-nums">9°C</span>
                <div
                  className="h-2 w-28 rounded-full"
                  style={{
                    background:
                      'linear-gradient(90deg, rgb(26,98,138) 0%, rgb(44,146,174) 30%, rgb(158,128,76) 62%, rgb(224,152,46) 80%, rgb(240,108,42) 100%)',
                  }}
                />
                <span className="text-[#E89B2D] tabular-nums">27°C</span>
              </div>

              <div className="hidden items-center gap-3 pl-2 text-[#D5DDF0] md:flex">
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#F7B955]" /> Elder
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#3BA9C4]" /> Wheelchair
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#D94148]" /> Rival Uncle
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#34B37E]" /> Late RSVP
                </span>
              </div>
            </div>

            <div className="truncate text-[#A7B0C4] tabular-nums">
              Last action: <span className="text-[#F5EFE6]">{engine.report.triggerReason}</span> —{' '}
              <span className="text-[#E89B2D]">
                {engine.report.affectedPartitionIds.length}/{engine.report.totalPartitions} sectors
              </span>
              , {engine.report.guestsMoved} moved, {engine.report.guestsUntouched} untouched
            </div>
          </div>
        </main>

        <StudioInspectorRight
          venue={engine.venue}
          guests={engine.guests}
          selected={selected}
          tableMetrics={evaluation.tableMetrics}
          report={engine.report}
          activeTab={inspectorTab}
          onTabChange={setInspectorTab}
          onSelect={setSelected}
          onUpdateTable={handleUpdateTable}
          onDeleteTable={handleDeleteTable}
          onMoveGuestToTable={handleMoveGuestToTable}
          onToggleGuestLock={handleToggleGuestLock}
          onUpdateHeater={handleUpdateHeater}
          onDeleteHeater={handleDeleteHeater}
          onUpdateDoor={handleUpdateDoor}
          onDeleteDoor={handleDeleteDoor}
          onUpdateWindow={handleUpdateWindow}
          onDeleteWindow={handleDeleteWindow}
          onUpdateMandap={handleUpdateMandap}
          onRunIncrementalRepair={() =>
            runSolver(
              engine.venue,
              engine.guests,
              'incremental',
              'Repaired active constraint alerts',
              engine.snapshots,
            )
          }
        />
      </div>
    </div>
  );
}

export default App;
