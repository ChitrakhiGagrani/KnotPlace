import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Box,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  Columns2,
  Copy,
  CopyPlus,
  Download,
  Eye,
  FileJson,
  FileSpreadsheet,
  Flame,
  Info,
  Layers,
  Link2,
  Loader2,
  MessageSquarePlus,
  Play,
  Printer,
  RotateCcw,
  Square,
  Trash2,
  Upload,
  Users,
  Wand2,
  Wind,
  Wrench,
  Zap,
} from 'lucide-react';
import { useVenueStore } from '../store/venueStore';
import {
  computeVenueLayoutSignature,
  shouldShowSurgicalRepair,
  useGuestStore,
} from '../store/guestStore';
import { lintSeatingLayout } from '../engine/conflictLinter';
import {
  exportSeatingDirectoryCsv,
  exportVenueAndSeatingJson,
  parseVenueBackupJson,
  printBanquetChart,
} from '../engine/exportUtils';
import { GuestSearchBar } from './GuestSearchBar';
import { VENUE_PRESETS } from '../data/presets';
import { ViewMode } from '../types/venue';
import { useCloudStore } from '../store/cloudStore';
import { buildCloudShareUrl } from '../services/awsClient';
import { useViewportTier } from '../utils/useViewportTier';

export const TopBar: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importModeRef = useRef<'full' | 'layout'>('full');
  const topBarRef = useRef<HTMLElement>(null);
  const [venueMenuOpen, setVenueMenuOpen] = useState(false);
  const [importSubOpen, setImportSubOpen] = useState(false);
  const [exportSubOpen, setExportSubOpen] = useState(false);
  const [statusPopoverOpen, setStatusPopoverOpen] = useState(false);
  const [simulateOpen, setSimulateOpen] = useState(false);
  const [cloudMenuOpen, setCloudMenuOpen] = useState(false);
  const [endpointDraft, setEndpointDraft] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const venue = useVenueStore((s) => s.venue);
  const thermalConfig = useVenueStore((s) => s.thermalConfig);
  const viewMode = useVenueStore((s) => s.viewMode);

  const setViewMode = useVenueStore((s) => s.setViewMode);
  const loadPreset = useVenueStore((s) => s.loadPreset);
  const importVenue = useVenueStore((s) => s.importVenue);
  const clearItems = useVenueStore((s) => s.clearItems);
  const updateFixture = useVenueStore((s) => s.updateFixture);
  const deleteTable = useVenueStore((s) => s.deleteTable);
  const setThermalConfig = useVenueStore((s) => s.setThermalConfig);
  const resetEnvironment = useVenueStore((s) => s.resetEnvironment);
  const openDemoTour = useVenueStore((s) => s.openDemoTour);
  const openStudioTour = useVenueStore((s) => s.openStudioTour);
  const setScanRoomOpen = useVenueStore((s) => s.setScanRoomOpen);
  const toggleInspectorOpen = useVenueStore((s) => s.toggleInspectorOpen);
  const isInspectorOpen = useVenueStore((s) => s.isInspectorOpen);
  const showToast = useVenueStore((s) => s.showToast);

  const viewportTier = useViewportTier();
  const isCompact = viewportTier !== 'desktop';

  const groups = useGuestStore((s) => s.groups);
  const guests = useGuestStore((s) => s.guests);
  const guestCount = guests.length;
  const assignments = useGuestStore((s) => s.assignments);
  const unassignedGuestIds = useGuestStore((s) => s.unassignedGuestIds);
  const lastResult = useGuestStore((s) => s.lastResult);
  const lastSolvedSignature = useGuestStore((s) => s.lastSolvedSignature);
  const isSolving = useGuestStore((s) => s.isSolving);
  const setGuestModalOpen = useGuestStore((s) => s.setGuestModalOpen);
  const setConflictDrawerOpen = useGuestStore((s) => s.setConflictDrawerOpen);
  const setQuickRsvpOpen = useGuestStore((s) => s.setQuickRsvpOpen);
  const dismissSolverSummary = useGuestStore((s) => s.dismissSolverSummary);
  const importGuestState = useGuestStore((s) => s.importGuestState);
  const resetForPresetSwitch = useGuestStore((s) => s.resetForPresetSwitch);
  const runAutoSeat = useGuestStore((s) => s.runAutoSeat);
  const runSurgicalRepair = useGuestStore((s) => s.runSurgicalRepair);

  const apiEndpoint = useCloudStore((s) => s.apiEndpoint);
  const cloudPlanId = useCloudStore((s) => s.planId);
  const cloudPlanVersion = useCloudStore((s) => s.planVersion);
  const isCloudViewOnly = useCloudStore((s) => s.isViewOnly);
  const isRsvpRunning = useCloudStore((s) => s.isRsvpRunning);
  const rsvpStage = useCloudStore((s) => s.rsvpStage);
  const cloudSyncStatus = useCloudStore((s) => s.syncStatus);
  const cloudBackend = useCloudStore((s) => s.cloudBackend);
  const lastExecutionArn = useCloudStore((s) => s.lastExecutionArn);
  const lastExecutionMs = useCloudStore((s) => s.lastExecutionMs);
  const cloudError = useCloudStore((s) => s.lastError);
  const setCloudEndpoint = useCloudStore((s) => s.setEndpoint);
  const saveCurrentPlanToCloud = useCloudStore((s) => s.saveCurrentPlanToCloud);
  const forkCurrentPlanToCloud = useCloudStore((s) => s.forkCurrentPlanToCloud);

  useEffect(() => {
    setEndpointDraft(apiEndpoint ?? '');
  }, [apiEndpoint, cloudMenuOpen]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (topBarRef.current && !topBarRef.current.contains(e.target as Node)) {
        setVenueMenuOpen(false);
        setStatusPopoverOpen(false);
        setSimulateOpen(false);
        setCloudMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, []);

  const totalSeats = venue.tables.reduce((acc, t) => acc + t.capacity, 0);
  const liveSeatedCount = venue.tables.reduce(
    (acc, t) => acc + (assignments[t.id]?.length ?? 0),
    0
  );
  const isLayoutStale =
    Boolean(lastResult) &&
    Boolean(lastSolvedSignature) &&
    computeVenueLayoutSignature(venue) !== lastSolvedSignature;

  const disabledHeatersCount = venue.fixtures.filter(
    (f) => f.type === 'heater' && f.enabled === false
  ).length;
  const isGaleActive = thermalConfig.windMultiplier > 1.01;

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

  const conflictTableIds = useMemo(
    () =>
      Array.from(
        new Set(
          lintReport.conflicts
            .filter((c) => c.type !== 'UNASSIGNED_OVERFLOW')
            .flatMap((c) => c.tableIds)
        )
      ),
    [lintReport.conflicts]
  );

  const showRepairButton = shouldShowSurgicalRepair({
    seatedCount: liveSeatedCount,
    overflowCount: lintReport.overflowCount,
    conflictCount: lintReport.totalHardConflicts,
    isLayoutDirty: isLayoutStale,
  });

  const handleFailElderlyHeater = () => {
    setSimulateOpen(false);
    dismissSolverSummary();
    const activeHeaters = venue.fixtures.filter(
      (f) => f.type === 'heater' && f.enabled !== false
    );
    if (activeHeaters.length === 0) {
      showToast('All heaters are already disabled.', 'info');
      return;
    }
    const guestMap = new Map(guests.map((g) => [g.id, g]));
    let bestHeater = activeHeaters[0];
    let bestElderlyCount = -1;
    for (const h of activeHeaters) {
      let score = 0;
      for (const t of venue.tables) {
        const dist = Math.hypot(t.x - h.x, t.y - h.y);
        if (dist > h.effectRadius + 1.5) continue;
        for (const gid of assignments[t.id] ?? []) {
          if (guestMap.get(gid)?.tags.includes('elderly')) score += 1;
        }
      }
      if (score > bestElderlyCount) {
        bestElderlyCount = score;
        bestHeater = h;
      }
    }
    updateFixture(bestHeater.id, { enabled: false }, true);
    showToast(
      `Failed ${bestHeater.label} — thermal field updated (${Math.max(0, bestElderlyCount)} elderly affected).`,
      'warning'
    );
  };

  const handleWinterGale = () => {
    setSimulateOpen(false);
    dismissSolverSummary();
    if (isGaleActive) {
      setThermalConfig({ windMultiplier: 1.0, outsideTempC: 7.0 });
      showToast('Winter Gale cleared: 1.0x normal air & 7.0°C outside.', 'info');
      return;
    }
    useVenueStore.setState((s) => ({
      venue: {
        ...s.venue,
        fixtures: s.venue.fixtures.map((f) =>
          f.type === 'door' || f.type === 'window' ? { ...f, isOpen: true } : f
        ),
      },
    }));
    setThermalConfig({ windMultiplier: 2.4, outsideTempC: 3.0 });
    showToast('Doors opened + Winter Gale active: 2.4x draughts & 3.0°C outside.', 'warning');
  };

  const handleRemoveTableOverflow = () => {
    setSimulateOpen(false);
    dismissSolverSummary();
    const occupiedUnlocked = venue.tables.find(
      (t) => !t.isLocked && (assignments[t.id]?.length ?? 0) > 0
    );
    const fallbackUnlocked = venue.tables.find((t) => !t.isLocked);
    const target = occupiedUnlocked ?? fallbackUnlocked;
    if (!target) {
      showToast('No unlocked table available to remove.', 'warning');
      return;
    }
    const displacedCount = assignments[target.id]?.length ?? 0;
    deleteTable(target.id);
    showToast(
      `Removed ${target.label} — ${displacedCount} guests moved to Overflow Dock.`,
      'warning'
    );
  };

  const handleResetEnvironment = () => {
    setSimulateOpen(false);
    dismissSolverSummary();
    resetEnvironment();
    showToast('Environment reset: 7.0°C outside, all heaters active.', 'info');
  };

  const handleImportChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const mode = importModeRef.current;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseVenueBackupJson(String(reader.result));
      if (!parsed) {
        showToast('Invalid JSON file: missing hall, tables, or fixtures.', 'warning');
        return;
      }

      if (mode === 'full') {
        importVenue(parsed.venue, { thermalConfig: parsed.thermalConfig });
        if (parsed.hasGuestData) {
          importGuestState({
            guests: parsed.guests,
            groups: parsed.groups,
            assignments: parsed.assignments,
            unassignedGuestIds: parsed.unassignedGuestIds,
            tables: parsed.venue.tables,
          });
          showToast(
            `Restored backup: ${parsed.venue.tables.length} tables & ${parsed.guests.length} guests.`,
            'info'
          );
        } else {
          resetForPresetSwitch();
          showToast(
            'Imported floor plan (no guest backup in JSON — current guests moved to Overflow).',
            'info'
          );
        }
      } else {
        importVenue(parsed.venue, { preserveThermal: true });
        resetForPresetSwitch();
        showToast(
          guests.length > 0
            ? `Imported floor plan (${parsed.venue.tables.length} tables) — ${guests.length} guests moved to Overflow.`
            : `Imported floor plan (${parsed.venue.tables.length} tables).`,
          'info'
        );
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const exportBundle = {
    venue,
    groups,
    guests,
    assignments,
    unassignedGuestIds,
    thermalConfig,
    lastResult,
  };

  const viewModes: Array<{ id: ViewMode; label: string; icon: React.ReactNode }> = isCompact
    ? [
        { id: '2d', label: '2D', icon: <Square className="w-3 h-3" /> },
        { id: '3d', label: '3D', icon: <Box className="w-3 h-3" /> },
      ]
    : [
        { id: '2d', label: '2D', icon: <Square className="w-3 h-3" /> },
        { id: 'split', label: 'Split', icon: <Columns2 className="w-3 h-3" /> },
        { id: '3d', label: '3D', icon: <Box className="w-3 h-3" /> },
      ];

  const closeAllMenus = () => {
    setVenueMenuOpen(false);
    setStatusPopoverOpen(false);
    setSimulateOpen(false);
    setCloudMenuOpen(false);
  };

  return (
    <header
      ref={topBarRef}
      className="h-13 px-2.5 sm:px-3 flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0B0E14]/95 text-zinc-200 z-30 shrink-0 select-none overflow-visible"
    >
      {/* LEFT ZONE: Compact Home + Brand & Venue Dropdown */}
      <div className="flex items-center gap-1.5 min-w-0 flex-1 md:flex-initial">
        <Link
          to="/"
          title="Back to Home"
          aria-label="Back to Home"
          className="h-8 w-8 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-400 hover:text-zinc-100 flex items-center justify-center transition-colors shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
        </Link>

        <div className="relative min-w-0 max-w-[190px]">
          <button
            type="button"
            data-tour="venue-menu"
            onClick={() => {
              const next = !venueMenuOpen;
              closeAllMenus();
              setVenueMenuOpen(next);
            }}
            className="flex items-center gap-1.5 pr-1.5 py-1 rounded-lg hover:bg-white/[0.05] transition-colors cursor-pointer min-w-0 max-w-full"
            title="Venue Presets, Room Scan, Import & Export"
          >
            <img
              src="/images/logo-mark.png"
              alt="KnotPlace"
              className="w-7 h-7 object-contain shrink-0 drop-shadow-[0_1px_6px_rgba(229,184,105,0.25)]"
            />
            <div className="flex items-center gap-1 text-left min-w-0">
              <div className="flex flex-col leading-tight min-w-0">
                <span className="hidden sm:block text-[12px] font-semibold text-zinc-100 tracking-tight truncate">
                  KnotPlace
                </span>
                <span className="text-[11px] sm:text-[10px] font-medium sm:font-normal text-zinc-200 sm:text-zinc-400 truncate">
                  {venue.name}
                </span>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            </div>
          </button>

          {venueMenuOpen && (
            <div className="absolute left-0 top-full mt-2 w-72 rounded-xl bg-[#11141C]/98 backdrop-blur-xl border border-white/[0.1] shadow-2xl py-1.5 z-50 text-xs">
              <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                <Layers className="w-3 h-3 text-[#E5B869]" />
                Load Starter Preset
              </div>
              {VENUE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    loadPreset(p.id);
                    setVenueMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-white/[0.06] flex items-center justify-between gap-2 text-zinc-200 cursor-pointer"
                >
                  <span className="truncate font-medium">{p.name}</span>
                  <span className="text-[10.5px] text-zinc-500 tabular-nums shrink-0">
                    {p.layout.tables.reduce((s, t) => s + t.capacity, 0)} seats
                  </span>
                </button>
              ))}

              <div className="my-1.5 border-t border-white/[0.08]" />

              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Room &amp; File
              </div>

              <button
                type="button"
                onClick={() => {
                  setVenueMenuOpen(false);
                  setScanRoomOpen(true);
                }}
                className="w-full px-3 py-2 text-left hover:bg-white/[0.06] flex items-center justify-between gap-2 text-zinc-200 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Camera className="w-3.5 h-3.5 text-[#E5B869]" />
                  <span>Scan Room (Camera / Photo)</span>
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#E5B869]/15 border border-[#E5B869]/40 text-[#E5B869] text-[9.5px] font-bold tracking-wide shrink-0">
                  AI
                </span>
              </button>

              <div
                className="relative"
                onMouseEnter={() => setImportSubOpen(true)}
                onMouseLeave={() => setImportSubOpen(false)}
              >
                <button
                  type="button"
                  onClick={() => setImportSubOpen((v) => !v)}
                  className="w-full px-3 py-2 text-left hover:bg-white/[0.06] flex items-center justify-between gap-2 text-zinc-200 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Upload className="w-3.5 h-3.5 text-zinc-400" />
                    <span>Import</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-500" />
                </button>

                {importSubOpen && (
                  <div className="pl-3 pr-1.5 pb-1 space-y-0.5 bg-white/[0.02] border-y border-white/[0.05]">
                    <button
                      type="button"
                      onClick={() => {
                        importModeRef.current = 'full';
                        setVenueMenuOpen(false);
                        fileInputRef.current?.click();
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.07] flex items-center gap-2 text-zinc-300 cursor-pointer"
                    >
                      <FileJson className="w-3.5 h-3.5 text-[#E5B869]" />
                      <span>Import Full Backup (.json)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        importModeRef.current = 'layout';
                        setVenueMenuOpen(false);
                        fileInputRef.current?.click();
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.07] flex items-center gap-2 text-zinc-300 cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5 text-zinc-400" />
                      <span>Import Floor Plan Only (.json)</span>
                    </button>
                  </div>
                )}
              </div>

              <div
                className="relative"
                onMouseEnter={() => setExportSubOpen(true)}
                onMouseLeave={() => setExportSubOpen(false)}
              >
                <button
                  type="button"
                  onClick={() => setExportSubOpen((v) => !v)}
                  className="w-full px-3 py-2 text-left hover:bg-white/[0.06] flex items-center justify-between gap-2 text-zinc-200 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Download className="w-3.5 h-3.5 text-[#E5B869]" />
                    <span>Export</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-500" />
                </button>

                {exportSubOpen && (
                  <div className="pl-3 pr-1.5 pb-1 space-y-0.5 bg-white/[0.02] border-y border-white/[0.05]">
                    <button
                      type="button"
                      onClick={() => {
                        setVenueMenuOpen(false);
                        exportVenueAndSeatingJson(exportBundle);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.07] flex items-center gap-2 text-zinc-300 cursor-pointer"
                    >
                      <FileJson className="w-3.5 h-3.5 text-[#E5B869]" />
                      <span>Venue Backup (.json)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setVenueMenuOpen(false);
                        exportSeatingDirectoryCsv(exportBundle);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.07] flex items-center gap-2 text-zinc-300 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-zinc-400" />
                      <span>Seating Directory (.csv)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setVenueMenuOpen(false);
                        const ok = printBanquetChart(exportBundle);
                        if (!ok) {
                          showToast('Popup blocked — allow popups to print Banquet Chart.', 'warning');
                        }
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.07] flex items-center gap-2 text-zinc-300 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-zinc-400" />
                      <span>Printable Banquet Chart</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="my-1.5 border-t border-white/[0.08]" />

              <button
                type="button"
                onClick={() => {
                  setVenueMenuOpen(false);
                  if (window.confirm('Reset workspace and clear all tables and fixtures?')) {
                    clearItems();
                  }
                }}
                className="w-full px-3 py-2 text-left hover:bg-rose-500/10 flex items-center gap-2 text-rose-400 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Workspace</span>
              </button>
            </div>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={handleImportChange}
        />
      </div>

      {/* CENTER ZONE: View Switcher + Compact Search + Live Health/Status Pill */}
      <div className="flex items-center gap-1.5 min-w-0 shrink-0">
        <div
          data-tour="view-switcher"
          className="inline-flex bg-white/[0.04] p-0.5 rounded-lg border border-white/[0.08] shrink-0"
        >
          {viewModes.map((m) => {
            const active = viewMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-white/[0.12] text-[#E5B869]'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
                }`}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        <div className="hidden md:block shrink-0">
          <GuestSearchBar />
        </div>

        {/* Compact Health / Status Pill with Breakdown Popover */}
        <div
          className="relative shrink-0"
          onMouseEnter={() => {
            if (!isCompact) setStatusPopoverOpen(true);
          }}
          onMouseLeave={() => {
            if (!isCompact) setStatusPopoverOpen(false);
          }}
        >
          <button
            type="button"
            onClick={() => {
              const next = !statusPopoverOpen;
              closeAllMenus();
              setStatusPopoverOpen(next);
            }}
            title="View seating, conflict, and overflow summary"
            className="h-8 px-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium tabular-nums transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
          >
            {lintReport.totalHardConflicts === 0 && lintReport.overflowCount === 0 ? (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
            ) : (
              <span
                className={`sm:hidden w-1.5 h-1.5 rounded-full shrink-0 ${
                  lintReport.totalHardConflicts > 0 ? 'bg-rose-500 animate-pulse' : 'bg-amber-400'
                }`}
              />
            )}
            <span className="text-zinc-200">
              {liveSeatedCount}/{guestCount}
            </span>
            {isLayoutStale && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-[#E5B869] shrink-0"
                title="Layout modified since last solve"
              />
            )}
            {lintReport.totalHardConflicts > 0 && (
              <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/35 text-rose-300 text-[10.5px] font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
                {lintReport.totalHardConflicts}
              </span>
            )}
            {lintReport.overflowCount > 0 && (
              <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10.5px] font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                {lintReport.overflowCount}
              </span>
            )}
          </button>

          {statusPopoverOpen && (
            <div className="absolute right-0 md:left-1/2 md:-translate-x-1/2 top-full mt-1.5 w-64 rounded-xl bg-[#141720]/98 backdrop-blur-xl border border-white/[0.1] shadow-2xl p-3 z-50 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
                  Seating Health
                </span>
                <span className="text-[10.5px] text-zinc-500 tabular-nums">
                  {totalSeats} total seats
                </span>
              </div>

              <div className="space-y-1.5 text-[11.5px]">
                <div className="flex items-center justify-between px-2 py-1 rounded-lg bg-white/[0.03]">
                  <span className="text-zinc-300">Seated Guests</span>
                  <span className="font-semibold text-zinc-100 tabular-nums">
                    {liveSeatedCount}/{guestCount}
                  </span>
                </div>
                <div className="flex items-center justify-between px-2 py-1 rounded-lg bg-white/[0.03]">
                  <span className="text-zinc-300">Conflicts</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      lintReport.totalHardConflicts > 0 ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {lintReport.totalHardConflicts}
                  </span>
                </div>
                <div className="flex items-center justify-between px-2 py-1 rounded-lg bg-white/[0.03]">
                  <span className="text-zinc-300">Overflow</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      lintReport.overflowCount > 0 ? 'text-amber-300' : 'text-zinc-400'
                    }`}
                  >
                    {lintReport.overflowCount}
                  </span>
                </div>
              </div>

              {showRepairButton && (
                <button
                  type="button"
                  disabled={isSolving || venue.tables.length === 0}
                  onClick={() => {
                    setStatusPopoverOpen(false);
                    runSurgicalRepair(venue, {
                      thermalConfig,
                      conflictTableIds,
                      violationsBefore: lintReport.totalHardConflicts,
                    });
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-600 text-[11px] font-semibold text-white flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>Run Surgical Repair</span>
                </button>
              )}

              <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => {
                    setStatusPopoverOpen(false);
                    setGuestModalOpen(true);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-medium text-zinc-100 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5 text-[#E5B869]" />
                  Guests
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStatusPopoverOpen(false);
                    setConflictDrawerOpen(
                      true,
                      lintReport.totalHardConflicts === 0 && lintReport.overflowCount > 0
                        ? 'overflow'
                        : 'conflicts'
                    );
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-medium text-zinc-100 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                  Issues
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* RIGHT ZONE: Mobile Tools | Cloud + Simulate + RSVP + Conditional Repair + Auto-Seat */}
      <div className="flex items-center gap-1.5 min-w-0 shrink-0">
        {/* Mobile Camera Scan Button (< 768px) */}
        <button
          type="button"
          onClick={() => setScanRoomOpen(true)}
          title="Scan Room (Camera / Photo)"
          aria-label="Scan Room"
          className="md:hidden h-8 w-8 rounded-lg border bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-[#E5B869] flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <Camera className="w-3.5 h-3.5" />
        </button>

        {/* Mobile Optional Info / Inspector Drawer Button (< 768px) */}
        <button
          type="button"
          onClick={toggleInspectorOpen}
          title={isInspectorOpen ? 'Hide Hall Info' : 'Show Hall Info'}
          aria-label="Toggle Hall Info"
          className={`md:hidden h-8 w-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
            isInspectorOpen
              ? 'bg-[#E5B869]/15 border-[#E5B869]/45 text-[#E5B869]'
              : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300'
          }`}
        >
          <Info className="w-3.5 h-3.5" />
        </button>

        {/* Cloud Sync / LocalStack AWS Pill */}
        <div className="relative hidden md:block shrink-0">
          <button
            type="button"
            data-tour="cloud-sync"
            onClick={() => {
              const next = !cloudMenuOpen;
              closeAllMenus();
              setCloudMenuOpen(next);
            }}
            title={
              cloudPlanId
                ? `Cloud ${isCloudViewOnly ? 'view-only' : 'synced'} (${
                    cloudBackend === 'localstack' ? 'LocalStack' : 'AWS'
                  }) • Plan ${cloudPlanId}`
                : apiEndpoint
                ? `AWS / LocalStack endpoint connected (${apiEndpoint})`
                : 'Local Browser Mode — Click to connect LocalStack or AWS API Gateway'
            }
            className={`h-8 max-w-[110px] px-2 rounded-lg border text-[11px] font-medium transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              cloudSyncStatus === 'error'
                ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                : cloudPlanId && isCloudViewOnly
                ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                : cloudSyncStatus === 'synced'
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : cloudSyncStatus === 'ready'
                ? 'bg-sky-500/15 border-sky-500/30 text-sky-300'
                : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300'
            }`}
          >
            {cloudSyncStatus === 'syncing' || isRsvpRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : cloudPlanId && isCloudViewOnly ? (
              <Eye className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Cloud className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate font-mono text-[10.5px]">
              {isRsvpRunning
                ? rsvpStage || 'Repairing...'
                : cloudSyncStatus === 'syncing'
                ? 'Syncing...'
                : cloudPlanId
                ? isCloudViewOnly
                  ? 'View-Only'
                  : 'Saved'
                : cloudSyncStatus === 'ready'
                ? cloudBackend === 'localstack'
                  ? 'LocalStack'
                  : 'AWS Ready'
                : 'Local'}
            </span>
          </button>

          {cloudMenuOpen && (
            <div className="absolute right-0 mt-1.5 w-80 bg-[#141720]/98 backdrop-blur-xl rounded-xl border border-white/[0.1] shadow-2xl p-3 z-50 space-y-2.5 text-zinc-200">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-zinc-100">AWS Serverless Sync</p>
                  <p className="text-[10.5px] text-zinc-400">
                    {apiEndpoint
                      ? cloudBackend === 'localstack'
                        ? 'Connected to LocalStack (Docker)'
                        : 'Connected to AWS API Gateway'
                      : 'Running in offline browser storage mode'}
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                    cloudPlanId && isCloudViewOnly
                      ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                      : cloudSyncStatus === 'synced'
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                      : apiEndpoint
                      ? 'bg-sky-500/15 border-sky-500/30 text-sky-300'
                      : 'bg-white/[0.06] border-white/[0.1] text-zinc-400'
                  }`}
                >
                  {cloudPlanId && isCloudViewOnly
                    ? 'Shared View-Only'
                    : cloudSyncStatus === 'synced'
                    ? `Synced${cloudPlanVersion ? ` v${cloudPlanVersion}` : ''}`
                    : apiEndpoint
                    ? 'API Connected'
                    : 'Local Mode'}
                </span>
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  API Gateway / LocalStack Base URL
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={endpointDraft}
                    onChange={(e) => setEndpointDraft(e.target.value)}
                    placeholder="http://localhost:4566/restapis/.../prod/_user_request_"
                    className="flex-1 px-2 py-1.5 rounded-lg bg-[#0B0E14] border border-white/[0.1] text-[11px] font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#E5B869]/50"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setCloudEndpoint(endpointDraft || null);
                      showToast(
                        endpointDraft.trim()
                          ? 'Cloud API endpoint updated.'
                          : 'Switched back to Local Mode.',
                        'info'
                      );
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-[11px] font-medium text-zinc-100 cursor-pointer shrink-0"
                  >
                    Apply
                  </button>
                </div>
              </div>

              {cloudError && (
                <div className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-[10.5px] text-rose-300">
                  {cloudError}
                </div>
              )}

              {cloudPlanId && isCloudViewOnly ? (
                <div className="space-y-2">
                  <div className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[10.5px] text-amber-200">
                    Read-only shared plan (no edit token in this browser). Fork it to save edits or
                    run Step Functions repair.
                  </div>
                  <button
                    type="button"
                    disabled={!apiEndpoint || cloudSyncStatus === 'syncing' || isRsvpRunning}
                    onClick={async () => {
                      const res = await forkCurrentPlanToCloud();
                      if (!res) return;
                      if (typeof window !== 'undefined') {
                        window.history.replaceState(null, '', res.sharePath);
                      }
                      try {
                        await navigator.clipboard.writeText(res.shareUrl);
                        setCopiedLink(true);
                        setTimeout(() => setCopiedLink(false), 2000);
                      } catch {
                        // clipboard optional
                      }
                      showToast(
                        `Saved your editable copy (${res.planId}) & copied share link.`,
                        'info'
                      );
                    }}
                    className="w-full py-2 px-3 rounded-lg bg-[#E5B869] hover:bg-[#d8a754] text-zinc-950 font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                  >
                    <CopyPlus className="w-3.5 h-3.5" />
                    Save as My Copy (Fork)
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!apiEndpoint || cloudSyncStatus === 'syncing' || isRsvpRunning}
                  onClick={async () => {
                    const res = await saveCurrentPlanToCloud();
                    if (!res) return;
                    try {
                      await navigator.clipboard.writeText(res.shareUrl);
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 2000);
                    } catch {
                      // clipboard optional
                    }
                    showToast(
                      `Saved plan ${res.planId} (v${res.version}) to DynamoDB & copied share link.`,
                      'info'
                    );
                  }}
                  className="w-full py-2 px-3 rounded-lg bg-[#E5B869] hover:bg-[#d8a754] text-zinc-950 font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  {isRsvpRunning
                    ? 'Step Functions Running...'
                    : cloudPlanId
                    ? 'Update Cloud Plan & Copy Link'
                    : 'Save to DynamoDB & Copy Share Link'}
                </button>
              )}

              {cloudPlanId && (
                <div className="px-2.5 py-2 rounded-lg bg-[#0B0E14] border border-white/[0.08] flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-mono text-zinc-300 truncate">
                    /studio?planId={cloudPlanId}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      const shareUrl = buildCloudShareUrl(cloudPlanId);
                      try {
                        await navigator.clipboard.writeText(shareUrl);
                        setCopiedLink(true);
                        setTimeout(() => setCopiedLink(false), 2000);
                      } catch {
                        // ignore
                      }
                    }}
                    className="p-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 cursor-pointer shrink-0"
                    title="Copy shareable plan URL"
                  >
                    {copiedLink ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                </div>
              )}

              {lastExecutionArn && (
                <div className="px-2.5 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 space-y-0.5 text-[10px] font-mono text-emerald-300">
                  <div className="flex items-center justify-between font-sans font-semibold text-emerald-200">
                    <span>Last Step Functions Execution</span>
                    {lastExecutionMs !== null && <span>{lastExecutionMs}ms</span>}
                  </div>
                  <div className="truncate text-[9.5px] text-emerald-300/90" title={lastExecutionArn}>
                    {lastExecutionArn}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Combined Simulate Dropdown: Guided Demo + Chaos Scenarios */}
        <div className="relative shrink-0 hidden md:block">
          <button
            type="button"
            onClick={() => {
              const next = !simulateOpen;
              closeAllMenus();
              setSimulateOpen(next);
            }}
            title="Guided Demo Walkthrough & Chaos Scenarios"
            className={`h-8 flex items-center gap-1 px-2.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
              isGaleActive || disabledHeatersCount > 0
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                : 'bg-white/[0.04] border-white/[0.08] text-zinc-200 hover:bg-white/[0.08]'
            }`}
          >
            <Zap className="w-3.5 h-3.5 text-[#E5B869]" />
            <span>Simulate</span>
            <ChevronDown className="w-3 h-3 text-zinc-400" />
          </button>

          {simulateOpen && (
            <div className="absolute right-0 top-full mt-2 w-72 rounded-xl bg-[#11141C]/98 backdrop-blur-xl border border-white/[0.1] shadow-2xl py-1.5 z-50 text-xs">
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Guided Demo
              </div>
              <button
                type="button"
                onClick={() => {
                  setSimulateOpen(false);
                  openDemoTour();
                }}
                className="w-full px-3 py-2 text-left hover:bg-white/[0.06] flex items-center justify-between gap-2 text-[#E5B869] font-medium cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                  <span>4-Step Interactive Tour</span>
                </span>
                <span className="text-[10px] text-zinc-400">Walkthrough</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSimulateOpen(false);
                  openStudioTour();
                }}
                className="w-full px-3 py-2 text-left hover:bg-white/[0.06] flex items-center justify-between gap-2 text-zinc-200 font-medium cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Eye className="w-3.5 h-3.5 text-[#E5B869] shrink-0" />
                  <span>Replay Spotlight Tour</span>
                </span>
                <span className="text-[10px] text-zinc-400">5 steps</span>
              </button>

              <div className="my-1.5 border-t border-white/[0.08]" />

              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Chaos Scenarios
              </div>
              <button
                type="button"
                onClick={handleFailElderlyHeater}
                className="w-full px-3 py-2 text-left hover:bg-white/[0.06] flex items-center justify-between gap-2 text-zinc-200 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Fail Nearest Elderly Heater</span>
                </span>
                {disabledHeatersCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-semibold tabular-nums">
                    {disabledHeatersCount} off
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={handleWinterGale}
                className={`w-full px-3 py-2 text-left hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer ${
                  isGaleActive ? 'bg-white/[0.05] text-zinc-100 font-semibold' : 'text-zinc-200'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Wind className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>Open Doors + Winter Gale (2.4x)</span>
                </span>
                {isGaleActive && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white/[0.12] text-[#E5B869] text-[10px] font-semibold">
                    <Check className="w-2.5 h-2.5" /> ON
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={handleRemoveTableOverflow}
                className="w-full px-3 py-2 text-left hover:bg-white/[0.06] flex items-center justify-between gap-2 text-zinc-200 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Trash2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span>Remove 1 Table (Overflow Stress)</span>
                </span>
              </button>

              <div className="my-1 border-t border-white/[0.08]" />

              <button
                type="button"
                onClick={handleResetEnvironment}
                className="w-full px-3 py-2 text-left hover:bg-white/[0.06] flex items-center gap-2 text-emerald-400 font-medium cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Reset Environment</span>
              </button>
            </div>
          )}
        </div>

        {/* + RSVP */}
        <button
          type="button"
          data-tour="rsvp-action"
          onClick={() => setQuickRsvpOpen(true)}
          title="Parse WhatsApp RSVP messages into guest families"
          className="hidden md:flex h-8 items-center gap-1 px-2.5 rounded-lg text-xs font-medium bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-200 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          <MessageSquarePlus className="w-3.5 h-3.5 text-zinc-400" />
          <span>+ RSVP</span>
        </button>

        {/* Conditional Crimson Surgical Repair CTA */}
        {showRepairButton && (
          <button
            type="button"
            disabled={isSolving || venue.tables.length === 0}
            onClick={() =>
              runSurgicalRepair(venue, {
                thermalConfig,
                conflictTableIds,
                violationsBefore: lintReport.totalHardConflicts,
              })
            }
            title="Repair only violating/overflow tables while preserving unaffected guests"
            className="hidden md:flex h-8 items-center gap-1.5 px-2.5 rounded-lg text-xs font-semibold bg-rose-500 hover:bg-rose-600 text-white shadow-sm disabled:opacity-50 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Wrench className="w-3.5 h-3.5 shrink-0" />
            <span>Surgical Repair</span>
          </button>
        )}

        {/* Primary Champagne Gold CTA: Auto-Seat */}
        <button
          type="button"
          data-tour="auto-seat"
          disabled={isSolving || venue.tables.length === 0}
          onClick={() => runAutoSeat(venue, thermalConfig)}
          title="Run Simulated Annealing solver in Web Worker"
          className="hidden md:flex h-8 items-center gap-1.5 px-3 rounded-lg text-xs font-semibold bg-gradient-to-r from-[#E5B869] to-[#D4A353] hover:brightness-105 text-[#090B10] shadow-sm disabled:opacity-50 transition-all cursor-pointer shrink-0 whitespace-nowrap"
        >
          {isSolving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <Wand2 className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{isSolving ? 'Solving...' : 'Auto-Seat'}</span>
        </button>
      </div>
    </header>
  );
};
