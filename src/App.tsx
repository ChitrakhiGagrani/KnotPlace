import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  Cloud,
  RotateCcw,
  Smartphone,
  Wrench,
  X,
} from 'lucide-react';
import { TopBar } from './components/TopBar';
import { ToolPalette } from './components/ToolPalette';
import { PropertiesPanel } from './components/PropertiesPanel';
import { CanvasFloatingDock } from './components/CanvasFloatingDock';
import { GuestManagerModal } from './components/GuestManagerModal';
import { QuickRsvpModal } from './components/QuickRsvpModal';
import { ScanRoomModal } from './components/ScanRoomModal';
import { ModalErrorBoundary } from './components/ModalErrorBoundary';
import { ConflictOverflowDrawer } from './components/ConflictOverflowDrawer';
import { DemoTourOverlay } from './components/DemoTourOverlay';
import { StudioTour } from './components/StudioTour';
import { Venue2DCanvas } from './components/editor2d/Venue2DCanvas';
import { Venue3DCanvas } from './components/simulator3d/Venue3DCanvas';
import { useVenueStore } from './store/venueStore';
import { computeVenueLayoutSignature, useGuestStore } from './store/guestStore';
import { useCloudStore } from './store/cloudStore';
import { lintSeatingLayout } from './engine/conflictLinter';
import { VENUE_PRESETS } from './data/presets';
import { useViewportTier } from './utils/useViewportTier';

export const App: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const loadPreset = useVenueStore((s) => s.loadPreset);
  const viewMode = useVenueStore((s) => s.viewMode);
  const setViewMode = useVenueStore((s) => s.setViewMode);
  const paletteDock = useVenueStore((s) => s.paletteDock);
  const inspectorDock = useVenueStore((s) => s.inspectorDock);
  const isInspectorOpen = useVenueStore((s) => s.isInspectorOpen);
  const toggleInspectorOpen = useVenueStore((s) => s.toggleInspectorOpen);
  const setInspectorOpen = useVenueStore((s) => s.setInspectorOpen);
  const selectedItems = useVenueStore((s) => s.selectedItems);
  const venue = useVenueStore((s) => s.venue);
  const toast = useVenueStore((s) => s.toast);
  const clearToast = useVenueStore((s) => s.clearToast);
  const assignments = useGuestStore((s) => s.assignments);
  const unassignedGuestIds = useGuestStore((s) => s.unassignedGuestIds);
  const guests = useGuestStore((s) => s.guests);
  const groups = useGuestStore((s) => s.groups);
  const thermalConfig = useVenueStore((s) => s.thermalConfig);
  const lastResult = useGuestStore((s) => s.lastResult);
  const lastSolvedSignature = useGuestStore((s) => s.lastSolvedSignature);
  const showSolverSummary = useGuestStore((s) => s.showSolverSummary);
  const dismissSolverSummary = useGuestStore((s) => s.dismissSolverSummary);
  const lastRepairDiff = useGuestStore((s) => s.lastRepairDiff);
  const dismissRepairDiff = useGuestStore((s) => s.dismissRepairDiff);
  const undoLastRepair = useGuestStore((s) => s.undoLastRepair);
  const previousRepairSnapshot = useGuestStore((s) => s.previousRepairSnapshot);
  const hydratePlanFromCloud = useCloudStore((s) => s.hydratePlanFromCloud);
  const lastExecutionArn = useCloudStore((s) => s.lastExecutionArn);
  const lastExecutionMs = useCloudStore((s) => s.lastExecutionMs);

  const prevUnassignedLenRef = useRef(unassignedGuestIds.length);
  const hydratedPlanRef = useRef<string | null>(null);
  const viewportTier = useViewportTier();
  const isMobile = viewportTier === 'mobile';
  const isCompactViewport = viewportTier !== 'desktop';
  const prevCompactRef = useRef<boolean | null>(null);
  const [mobileBannerDismissed, setMobileBannerDismissed] = useState(false);

  // Adapt layout on tablet/mobile (< 1100px): switch Split -> 2D and collapse Inspector into a slide-over drawer
  useEffect(() => {
    const prev = prevCompactRef.current;
    prevCompactRef.current = isCompactViewport;
    if (isCompactViewport && prev !== true) {
      if (useVenueStore.getState().viewMode === 'split') {
        setViewMode('2d');
      }
      setInspectorOpen(false);
    }
  }, [isCompactViewport, setViewMode, setInspectorOpen]);

  // Support deep-linked preset selection from the Landing Page (e.g. /studio?preset=l-shaped-hall)
  // AND shareable DynamoDB plan links (e.g. /studio?planId=shaadi-a8f3k2)
  useEffect(() => {
    const requestedPlanId = searchParams.get('planId');
    if (requestedPlanId) {
      if (hydratedPlanRef.current !== requestedPlanId) {
        hydratedPlanRef.current = requestedPlanId;
        void hydratePlanFromCloud(requestedPlanId).then((ok) => {
          const { showToast } = useVenueStore.getState();
          if (ok) {
            const viewOnly = useCloudStore.getState().isViewOnly;
            showToast(
              viewOnly
                ? `Loaded shared plan "${requestedPlanId}" in View-Only mode.`
                : `Loaded plan "${requestedPlanId}" from DynamoDB.`,
              'info'
            );
          } else {
            showToast(
              useCloudStore.getState().lastError || `Could not load plan "${requestedPlanId}".`,
              'warning'
            );
          }
        });
      }
      return;
    }

    const requestedPreset = searchParams.get('preset');
    if (requestedPreset && VENUE_PRESETS.some((p) => p.id === requestedPreset)) {
      loadPreset(requestedPreset);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, loadPreset, setSearchParams, hydratePlanFromCloud]);
  const lintReport = useMemo(
    () =>
      lintSeatingLayout({
        layout: venue,
        groups,
        guests,
        assignments,
        unassignedGuestIds,
        thermalConfig,
      }),
    [venue, groups, guests, assignments, unassignedGuestIds, thermalConfig]
  );

  // Auto-dismiss stale Auto-Seat Complete banner when hard conflicts arise or overflow grows
  useEffect(() => {
    const prevLen = prevUnassignedLenRef.current;
    prevUnassignedLenRef.current = unassignedGuestIds.length;
    if (
      showSolverSummary &&
      (lintReport.totalHardConflicts > 0 || unassignedGuestIds.length > prevLen)
    ) {
      dismissSolverSummary();
    }
  }, [
    showSolverSummary,
    lintReport.totalHardConflicts,
    unassignedGuestIds.length,
    dismissSolverSummary,
  ]);

  const liveSeatedCount = venue.tables.reduce(
    (sum, t) => sum + (assignments[t.id]?.length ?? 0),
    0
  );
  const isLayoutModified =
    Boolean(lastResult) &&
    Boolean(lastSolvedSignature) &&
    computeVenueLayoutSignature(venue) !== lastSolvedSignature;
  const undo = useVenueStore((s) => s.undo);
  const redo = useVenueStore((s) => s.redo);
  const selectAll = useVenueStore((s) => s.selectAll);
  const clearSelection = useVenueStore((s) => s.clearSelection);
  const batchDeleteSelected = useVenueStore((s) => s.batchDeleteSelected);
  const batchDuplicateSelected = useVenueStore((s) => s.batchDuplicateSelected);
  const setActiveTool = useVenueStore((s) => s.setActiveTool);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';
      if (isInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        e.preventDefault();
        redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        selectAll();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        if (selectedItems.length > 0) {
          e.preventDefault();
          batchDuplicateSelected();
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedItems.length > 0) {
          e.preventDefault();
          batchDeleteSelected();
        }
      } else if (e.key === 'Escape') {
        const st = useVenueStore.getState();
        if (st.seatPovTableId) {
          st.exitSeatPov();
          return;
        }
        clearSelection();
        setActiveTool('select');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    selectedItems.length,
    undo,
    redo,
    selectAll,
    clearSelection,
    batchDeleteSelected,
    batchDuplicateSelected,
    setActiveTool,
  ]);

  const showPalette = !isMobile;
  const inspectorRightWidth =
    !isCompactViewport && isInspectorOpen && inspectorDock === 'right' ? 310 : 0;
  const inspectorBottomHeight =
    !isCompactViewport && isInspectorOpen && inspectorDock === 'bottom' ? 256 : 0;

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#090B10] text-zinc-100">
      <TopBar />

      {/* Mobile Preview Mode Banner (< 768px) */}
      {isMobile && !mobileBannerDismissed && (
        <div className="md:hidden px-3 py-1.5 bg-[#141926] border-b border-[#E5B869]/30 text-[11px] text-zinc-200 flex items-center justify-between gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <Smartphone className="w-3.5 h-3.5 text-[#E5B869] shrink-0" />
            <span className="truncate">
              Mobile preview mode — open on desktop to edit floor plan
            </span>
          </span>
          <button
            type="button"
            onClick={() => setMobileBannerDismissed(true)}
            className="text-zinc-400 hover:text-zinc-100 cursor-pointer shrink-0 p-0.5"
            aria-label="Dismiss mobile preview notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Middle Row: Left Rail + Canvas Workspace + Collapsible Inspector */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {showPalette && paletteDock === 'left' && <ToolPalette />}
        {!isCompactViewport && isInspectorOpen && inspectorDock === 'left' && <PropertiesPanel />}

        <main className="relative flex-1 flex min-w-0 min-h-0 overflow-hidden bg-[#090B10]">
          {viewMode === '2d' && (
            <div className="flex-1 min-w-0 h-full relative overflow-hidden">
              <Venue2DCanvas />
              <CanvasFloatingDock />
            </div>
          )}

          {viewMode === '3d' && (
            <div className="flex-1 min-w-0 h-full relative overflow-hidden">
              <Venue3DCanvas />
              <CanvasFloatingDock />
            </div>
          )}

          {viewMode === 'split' && (
            <div className="flex-1 flex flex-col lg:flex-row min-w-0 h-full">
              <div className="w-full lg:w-1/2 h-1/2 lg:h-full border-b lg:border-b-0 lg:border-r border-white/[0.08] relative min-w-0 min-h-0 overflow-hidden">
                <Venue2DCanvas />
                <div className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-[#11141C]/85 backdrop-blur-md border border-white/[0.08] text-[10px] font-semibold uppercase tracking-wider text-zinc-300 pointer-events-none">
                  2D Floor Plan
                </div>
                <CanvasFloatingDock />
              </div>
              <div className="w-full lg:w-1/2 h-1/2 lg:h-full relative min-w-0 min-h-0 overflow-hidden">
                <Venue3DCanvas />
              </div>
            </div>
          )}

          {/* Collapsed Inspector Expand Handle (Desktop & Tablet) */}
          {!isInspectorOpen && !isMobile && (
            <button
              type="button"
              onClick={toggleInspectorOpen}
              title="Expand Inspector"
              className="absolute top-3 right-3 z-30 px-2.5 py-1.5 rounded-lg bg-[#11141C]/90 hover:bg-[#161A24] backdrop-blur-md border border-white/[0.1] text-[11px] font-semibold text-zinc-200 flex items-center gap-1 shadow-xl cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5 text-[#E5B869]" />
              <span>Inspector</span>
            </button>
          )}
        </main>

        {!isCompactViewport && isInspectorOpen && inspectorDock === 'right' && <PropertiesPanel />}
        {showPalette && paletteDock === 'right' && <ToolPalette />}
      </div>

      {!isCompactViewport && isInspectorOpen && inspectorDock === 'bottom' && <PropertiesPanel />}
      {showPalette && paletteDock === 'bottom' && <ToolPalette />}

      {/* Tablet / Mobile Slide-Over Inspector Drawer */}
      {isCompactViewport && isInspectorOpen && (
        <>
          <div
            className="fixed inset-0 top-[52px] z-30 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setInspectorOpen(false)}
          />
          <div className="fixed right-0 top-[52px] bottom-0 z-40">
            <PropertiesPanel />
          </div>
        </>
      )}

      {/* Modals & Drawers */}
      <GuestManagerModal />
      <QuickRsvpModal />
      <ModalErrorBoundary
        title="Scan Room Modal Error"
        onDismiss={() => useVenueStore.getState().setScanRoomOpen(false)}
      >
        <ScanRoomModal />
      </ModalErrorBoundary>
      <ConflictOverflowDrawer />
      <DemoTourOverlay />
      <ModalErrorBoundary
        title="Studio Tour Error"
        onDismiss={() => useVenueStore.getState().closeStudioTour()}
      >
        <StudioTour />
      </ModalErrorBoundary>

      {/* Surgical Repair Diff Card (docked cleanly clear of bottom dock & inspector) */}
      {lastRepairDiff && (
        <div
          style={{
            right:
              inspectorRightWidth +
              (showPalette && paletteDock === 'right' ? 60 : 0) +
              14,
            bottom:
              inspectorBottomHeight +
              (showPalette && paletteDock === 'bottom' ? 62 : 0) +
              92,
          }}
          className="fixed z-40 px-3.5 py-3 rounded-2xl bg-[#11141C]/95 backdrop-blur-xl text-zinc-100 border border-white/10 shadow-2xl w-[310px] max-w-[calc(100vw-24px)] space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Wrench className="w-4 h-4 text-[#E5B869] shrink-0" />
              <span className="text-xs font-semibold">
                {lastRepairDiff.isInitialSeating
                  ? 'Initial Seating Complete'
                  : 'Surgical Repair Complete'}
              </span>
              <span className="text-[10px] text-zinc-400 font-mono tabular-nums">
                ({lastRepairDiff.solveTimeMs}ms)
              </span>
            </div>
            <button
              type="button"
              onClick={dismissRepairDiff}
              className="text-zinc-400 hover:text-zinc-100 cursor-pointer"
              aria-label="Dismiss repair summary"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {lastExecutionArn && (
            <div className="px-2 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between gap-2 text-[10px] text-emerald-300 font-mono">
              <span className="inline-flex items-center gap-1 truncate">
                <Cloud className="w-3 h-3 shrink-0" />
                StepFn: ...{lastExecutionArn.slice(-18)}
              </span>
              {lastExecutionMs !== null && (
                <span className="shrink-0 tabular-nums">{lastExecutionMs}ms</span>
              )}
            </div>
          )}

          <div className="flex items-center justify-between text-[11px] bg-white/[0.04] border border-white/[0.06] rounded-lg px-2.5 py-1.5 tabular-nums">
            <span>
              Violations:{' '}
              <strong className="text-rose-400">{lastRepairDiff.violationsBefore}</strong> →{' '}
              <strong
                className={
                  lastRepairDiff.violationsAfter === 0 ? 'text-emerald-400' : 'text-rose-400'
                }
              >
                {lastRepairDiff.violationsAfter}
              </strong>
            </span>
            {lastRepairDiff.isInitialSeating ? (
              <span className="text-emerald-400 font-semibold">
                {lastRepairDiff.seatedCount}/{lastRepairDiff.totalGuests} seated
              </span>
            ) : (
              <span className="text-emerald-400 font-semibold">
                {lastRepairDiff.stabilityPct}% Stable ({lastRepairDiff.stayedCount}/
                {lastRepairDiff.previouslySeatedCount} kept)
              </span>
            )}
          </div>

          {lastRepairDiff.expandedTables && lastRepairDiff.expandedTables.length > 0 && (
            <div className="px-2 py-1.5 rounded-lg bg-[#E5B869]/10 border border-[#E5B869]/25 text-[10.5px] text-[#E5B869] space-y-0.5">
              {lastRepairDiff.expandedTables.map((ex) => (
                <div key={ex.tableId}>
                  Expanded <strong>{ex.label}</strong> ({ex.fromCapacity} → {ex.toCapacity}{' '}
                  seats) for late RSVP
                </div>
              ))}
            </div>
          )}

          {lastRepairDiff.moves.length > 0 ? (
            <div className="max-h-28 overflow-y-auto space-y-1 text-[10.5px] text-zinc-300 pr-1">
              {lastRepairDiff.moves.map((m, idx) => (
                <div key={`${m.groupId}-${idx}`} className="truncate">
                  <span className="font-medium text-zinc-100">{m.groupName}</span> ({m.guestCount}):{' '}
                  <span className="text-zinc-400">{m.fromTableLabel}</span> →{' '}
                  <span className="text-[#E5B869]">{m.toTableLabel}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-zinc-400">No guest table changes needed.</p>
          )}

          {previousRepairSnapshot && (
            <button
              type="button"
              onClick={undoLastRepair}
              className="w-full py-1.5 px-2.5 rounded-lg text-[11px] font-medium bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Undo Repair
            </button>
          )}
        </div>
      )}

      {/* Auto-Seat Complete Summary Card (docked cleanly above bottom-right edge) */}
      {!lastRepairDiff && showSolverSummary && lastResult && (
        <div
          style={{
            right:
              inspectorRightWidth +
              (showPalette && paletteDock === 'right' ? 60 : 0) +
              14,
            bottom:
              inspectorBottomHeight +
              (showPalette && paletteDock === 'bottom' ? 62 : 0) +
              92,
          }}
          className="fixed z-40 px-3.5 py-3 rounded-2xl bg-[#11141C]/95 backdrop-blur-xl text-zinc-100 border border-white/10 shadow-2xl w-[300px] max-w-[calc(100vw-24px)] space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <CheckCircle2
                className={`w-4 h-4 shrink-0 ${
                  lastResult.hardViolations === 0 ? 'text-emerald-400' : 'text-[#E5B869]'
                }`}
              />
              <span className="text-xs font-semibold">Auto-Seat Complete</span>
              <span className="text-[10px] text-zinc-400 font-mono tabular-nums">
                ({lastResult.solveTimeMs}ms)
              </span>
              {isLayoutModified && (
                <span className="px-1.5 py-0.5 rounded bg-[#E5B869]/15 border border-[#E5B869]/35 text-[#E5B869] text-[9.5px] font-medium">
                  Modified
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={dismissSolverSummary}
              className="text-zinc-400 hover:text-zinc-100 cursor-pointer"
              aria-label="Dismiss solver summary"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-zinc-400 pt-0.5 tabular-nums">
            <span>
              Seated:{' '}
              <strong className="text-[#E5B869]">
                {liveSeatedCount}/{lastResult.totalGuests}
              </strong>
            </span>
            <span>
              Violations:{' '}
              <strong
                className={
                  lastResult.hardViolations === 0 ? 'text-emerald-400' : 'text-rose-400'
                }
              >
                {lastResult.hardViolations}
              </strong>
            </span>
            <span>
              Elderly Warm: <strong className="text-zinc-100">{lastResult.elderlyWarmPct}%</strong>
            </span>
            <span>
              Families Intact:{' '}
              <strong className="text-zinc-100">{lastResult.familiesIntactPct}%</strong>
            </span>
            <span className="col-span-2">
              Rivals Separated:{' '}
              <strong
                className={lastResult.rivalsSeparated ? 'text-emerald-400' : 'text-rose-400'}
              >
                {lastResult.rivalsSeparated ? '✓ Separated (>5m)' : '✗ Conflict'}
              </strong>
            </span>
          </div>
        </div>
      )}

      {/* Non-blocking overlap / status warning toast (positioned cleanly above bottom dock) */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-xl bg-[#11141C]/95 backdrop-blur-xl text-zinc-100 border border-white/10 shadow-2xl flex items-center gap-2 text-xs font-medium">
          <AlertTriangle
            className={`w-4 h-4 shrink-0 ${
              toast.tone === 'warning' ? 'text-rose-400' : 'text-[#E5B869]'
            }`}
          />
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={clearToast}
            className="text-zinc-400 hover:text-zinc-100 cursor-pointer ml-1"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

export default App;
