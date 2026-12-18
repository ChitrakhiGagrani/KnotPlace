import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Box,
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
  Wand2,
  Wind,
  Wrench,
  Zap,
} from 'lucide-react';
import { useVenueStore } from '../store/venueStore';
import { computeVenueLayoutSignature, useGuestStore } from '../store/guestStore';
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
  const [chaosOpen, setChaosOpen] = useState(false);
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
        setChaosOpen(false);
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
  const spareSeats = Math.max(0, totalSeats - liveSeatedCount);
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

  const showRepairButton =
    lintReport.totalHardConflicts > 0 || (unassignedGuestIds.length > 0 && spareSeats > 0);

  const handleFailElderlyHeater = () => {
    setChaosOpen(false);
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
    setChaosOpen(false);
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
    setChaosOpen(false);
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
    setChaosOpen(false);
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

  return (
    <header
      ref={topBarRef}
      className="h-[52px] px-2 sm:px-3 min-[1440px]:px-4 flex items-center justify-between gap-1.5 sm:gap-2 min-[1440px]:gap-4 border-b border-white/[0.08] bg-[#0B0E14]/95 text-zinc-200 z-30 shrink-0 select-none overflow-visible"
    >
      {/* LEFT ZONE: Home Link + Brand + Venue & File Menu + Capacity Pill */}
      <div className="flex-1 md:flex-initial min-w-0 flex items-center gap-1 sm:gap-1.5 min-[1440px]:gap-2">
        <Link
          to="/"
          title="Back to KnotPlace Home"
          aria-label="Back to KnotPlace Home"
          className="h-7 px-1.5 min-[1440px]:px-2 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-400 hover:text-zinc-100 flex items-center gap-1 text-[11px] font-medium transition-colors shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span className="hidden min-[1440px]:inline">Home</span>
        </Link>

        <div className="relative min-w-0">
          <button
            type="button"
            onClick={() => {
              setVenueMenuOpen((v) => !v);
              setChaosOpen(false);
            }}
            className="flex items-center gap-1.5 sm:gap-2 pr-1 sm:pr-1.5 py-1 rounded-lg hover:bg-white/[0.05] transition-colors cursor-pointer min-w-0 max-w-full"
            title="Venue Presets, Import, Export & Reset"
          >
            <img
              src="/images/logo-mark.png"
              alt="KnotPlace"
              className="w-7 h-7 object-contain shrink-0 drop-shadow-[0_1px_6px_rgba(229,184,105,0.25)]"
            />
            <div className="flex items-center gap-1 text-left min-w-0">
              <div className="flex flex-col leading-tight min-w-0">
                <span className="hidden sm:inline text-[12px] font-semibold text-zinc-100 tracking-tight truncate">
                  KnotPlace
                </span>
                <span className="text-[11px] sm:text-[10px] font-medium sm:font-normal text-zinc-200 sm:text-zinc-400 truncate sm:max-w-[115px] min-[1440px]:max-w-[180px]">
                  {venue.name}
                </span>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            </div>
          </button>

          {venueMenuOpen && (
            <div className="absolute left-0 top-full mt-2 w-72 rounded-xl bg-[#11141C]/98 backdrop-blur-xl border border-white/[0.1] shadow-2xl py-1.5 z-50 text-xs">
              <div className="px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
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

        <span className="hidden min-[1360px]:inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium bg-white/[0.04] border border-white/[0.08] text-zinc-400 tabular-nums whitespace-nowrap">
          {totalSeats} Seats
          <span className="hidden min-[1540px]:inline">
            • {venue.hall.width}×{venue.hall.length}m
          </span>
        </span>
      </div>

      {/* CENTER ZONE: View Switcher + Command Search Trigger */}
      <div className="shrink-0 md:shrink md:flex-1 flex items-center justify-center gap-1.5 min-[1440px]:gap-2 md:min-w-0">
        <div className="inline-flex bg-white/[0.04] p-0.5 rounded-lg border border-white/[0.08] shrink-0">
          {viewModes.map((m) => {
            const active = viewMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={`flex items-center gap-1 px-2 min-[1440px]:px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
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

        <div className="hidden md:block">
          <GuestSearchBar />
        </div>

        <button
          type="button"
          onClick={openDemoTour}
          title="Launch 4-step interactive Judge Demo Walkthrough"
          className="hidden min-[1280px]:inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-[#E5B869]/12 hover:bg-[#E5B869]/22 border border-[#E5B869]/35 text-[#E5B869] transition-colors cursor-pointer shrink-0"
        >
          <Play className="w-3 h-3 fill-current" />
          <span>Demo</span>
        </button>
      </div>

      {/* RIGHT ZONE: Split Status Pill + Quick RSVP + Chaos + Repair + Auto-Seat */}
      <div className="shrink-0 flex items-center gap-1.5 min-[1440px]:gap-2">
        {/* Unified Split Status Pill */}
        <div className="inline-flex items-center rounded-lg bg-white/[0.04] border border-white/[0.08] overflow-hidden text-xs shrink-0">
          <button
            type="button"
            onClick={() => setGuestModalOpen(true)}
            title={
              isLayoutStale
                ? 'Manage guests (layout modified since last solve)'
                : 'Open Guest Manager'
            }
            className="px-2 min-[1440px]:px-2.5 py-1.5 hover:bg-white/[0.08] text-zinc-200 font-medium tabular-nums transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap"
          >
            <span>
              <span className="hidden sm:inline">Seated </span>
              {liveSeatedCount}/{guestCount}
            </span>
            {isLayoutStale && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-[#E5B869]"
                title="Layout modified since last solve"
              />
            )}
          </button>

          <div className="hidden md:block w-px h-4 bg-white/[0.08]" />

          <button
            type="button"
            onClick={() =>
              setConflictDrawerOpen(
                true,
                lintReport.totalHardConflicts === 0 && lintReport.overflowCount > 0
                  ? 'overflow'
                  : 'conflicts'
              )
            }
            title="Inspect live constraint conflicts and unassigned overflow guests"
            className="hidden md:flex px-2 min-[1440px]:px-2.5 py-1.5 hover:bg-white/[0.08] font-medium tabular-nums transition-colors cursor-pointer items-center gap-1.5 whitespace-nowrap"
          >
            {lintReport.totalHardConflicts > 0 ? (
              <>
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
                <span className="text-rose-400 font-semibold">
                  {lintReport.totalHardConflicts} Conflicts
                </span>
                {lintReport.overflowCount > 0 && (
                  <span className="text-amber-300 text-[11px] font-medium">
                    • {lintReport.overflowCount} Ovfl
                  </span>
                )}
              </>
            ) : lintReport.overflowCount > 0 ? (
              <>
                <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                <span className="text-amber-300 font-medium">
                  {lintReport.overflowCount} Overflow
                </span>
              </>
            ) : (
              <>
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                <span className="text-zinc-300">0 Conflicts</span>
              </>
            )}
          </button>
        </div>

        {/* Mobile Optional Info / Inspector Drawer Button */}
        <button
          type="button"
          onClick={toggleInspectorOpen}
          title={isInspectorOpen ? 'Hide Hall Info' : 'Show Hall Info'}
          aria-label="Toggle Hall Info"
          className={`md:hidden p-1.5 rounded-lg border transition-colors cursor-pointer shrink-0 ${
            isInspectorOpen
              ? 'bg-[#E5B869]/15 border-[#E5B869]/45 text-[#E5B869]'
              : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300'
          }`}
        >
          <Info className="w-3.5 h-3.5" />
        </button>

        {/* Cloud Sync / LocalStack AWS Pill */}
        <div className="relative hidden md:block">
          <button
            type="button"
            onClick={() => {
              setCloudMenuOpen((v) => !v);
              setVenueMenuOpen(false);
              setChaosOpen(false);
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
            className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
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
            <span className="hidden min-[1360px]:inline-block max-w-[120px] truncate font-mono text-[10.5px]">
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
                  <p className="text-xs font-semibold text-zinc-100">
                    AWS Serverless Sync
                  </p>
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
                    Read-only shared plan (no edit token in this browser). Fork it to save edits or run Step Functions repair.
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
                    showToast(`Saved plan ${res.planId} (v${res.version}) to DynamoDB & copied share link.`, 'info');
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

        {/* + Quick RSVP */}
        <button
          type="button"
          onClick={() => setQuickRsvpOpen(true)}
          title="Parse WhatsApp RSVP messages into guest families"
          className="hidden md:flex items-center gap-1 px-2 min-[1440px]:px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-200 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          <MessageSquarePlus className="w-3.5 h-3.5 text-zinc-400" />
          <span>+ Quick RSVP</span>
        </button>

        {/* Chaos Stress-Test Dropdown */}
        <div className="relative shrink-0 hidden md:block">
          <button
            type="button"
            onClick={() => {
              setChaosOpen((v) => !v);
              setVenueMenuOpen(false);
            }}
            title="Live wedding chaos stress tests"
            className={`flex items-center gap-1 px-2 min-[1440px]:px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
              isGaleActive || disabledHeatersCount > 0
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                : 'bg-white/[0.04] border-white/[0.08] text-zinc-300 hover:bg-white/[0.08]'
            }`}
          >
            <Zap className="w-3.5 h-3.5 text-zinc-400" />
            <span>Chaos</span>
            <ChevronDown className="w-3 h-3 text-zinc-500" />
          </button>

          {chaosOpen && (
            <div className="absolute right-0 top-full mt-2 w-72 rounded-xl bg-[#11141C]/98 backdrop-blur-xl border border-white/[0.1] shadow-2xl py-1.5 z-50 text-xs">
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
            className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-500 hover:bg-rose-600 text-white shadow-sm disabled:opacity-50 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Wrench className="w-3.5 h-3.5 shrink-0" />
            <span>Surgical Repair</span>
          </button>
        )}

        {/* Primary Champagne Gold CTA: Auto-Seat Guests */}
        <button
          type="button"
          disabled={isSolving || venue.tables.length === 0}
          onClick={() => runAutoSeat(venue, thermalConfig)}
          title="Run Simulated Annealing solver in Web Worker"
          className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-gradient-to-r from-[#E5B869] to-[#D4A353] hover:brightness-105 text-[#090B10] shadow-sm disabled:opacity-50 transition-all cursor-pointer shrink-0 whitespace-nowrap"
        >
          {isSolving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <Wand2 className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{isSolving ? 'Solving...' : 'Auto-Seat Guests'}</span>
        </button>
      </div>
    </header>
  );
};
