import React, { useMemo, useState } from 'react';
import {
  Accessibility,
  AlertCircle,
  CheckCircle2,
  Flame,
  Lock,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  Wrench,
} from 'lucide-react';
import type {
  BanquetTable,
  DoorFixture,
  Guest,
  HeaterFixture,
  HeaterKind,
  MandapConfig,
  SelectedEntity,
  SolveReport,
  TableMetrics,
  VenueState,
  WallEdge,
  WindowFixture,
} from '../types/venue';

export type InspectorTab = 'inspector' | 'guests' | 'diff';

interface StudioInspectorRightProps {
  venue: VenueState;
  guests: Guest[];
  selected: SelectedEntity;
  tableMetrics: Map<string, TableMetrics>;
  report: SolveReport;
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  onSelect: (entity: SelectedEntity) => void;
  onUpdateTable: (tableId: string, patch: Partial<BanquetTable>, reason: string) => void;
  onDeleteTable: (tableId: string) => void;
  onMoveGuestToTable: (guestId: string, targetTableId: string) => void;
  onToggleGuestLock: (guestId: string) => void;
  onUpdateHeater: (heaterId: string, patch: Partial<HeaterFixture>, reason: string, liveOnly?: boolean) => void;
  onDeleteHeater: (heaterId: string) => void;
  onUpdateDoor: (doorId: string, patch: Partial<DoorFixture>, reason: string, liveOnly?: boolean) => void;
  onDeleteDoor: (doorId: string) => void;
  onUpdateWindow: (winId: string, patch: Partial<WindowFixture>, reason: string, liveOnly?: boolean) => void;
  onDeleteWindow: (winId: string) => void;
  onUpdateMandap: (patch: Partial<MandapConfig>, reason: string, liveOnly?: boolean) => void;
  onRunIncrementalRepair: () => void;
}

export const StudioInspectorRight: React.FC<StudioInspectorRightProps> = ({
  venue,
  guests,
  selected,
  tableMetrics,
  report,
  activeTab,
  onTabChange,
  onSelect,
  onUpdateTable,
  onDeleteTable,
  onMoveGuestToTable,
  onToggleGuestLock,
  onUpdateHeater,
  onDeleteHeater,
  onUpdateDoor,
  onDeleteDoor,
  onUpdateWindow,
  onDeleteWindow,
  onUpdateMandap,
  onRunIncrementalRepair,
}) => {
  const [guestQuery, setGuestQuery] = useState('');
  const [guestFilter, setGuestFilter] = useState<'all' | 'elders' | 'wheelchair' | 'rivals' | 'rsvp'>('all');

  const tableMap = useMemo(() => {
    const m = new Map<string, BanquetTable>();
    for (const t of venue.tables) m.set(t.id, t);
    return m;
  }, [venue.tables]);

  const filteredGuests = useMemo(() => {
    const q = guestQuery.trim().toLowerCase();
    return guests.filter((g) => {
      if (guestFilter === 'elders' && g.warmthNeed !== 'critical') return false;
      if (guestFilter === 'wheelchair' && g.mobility !== 'wheelchair') return false;
      if (guestFilter === 'rivals' && g.conflictsWith.length === 0) return false;
      if (guestFilter === 'rsvp' && !g.isLastMinuteRsvp) return false;
      if (!q) return true;
      const tbl = g.assignedTableId ? tableMap.get(g.assignedTableId)?.label.toLowerCase() ?? '' : '';
      return (
        g.name.toLowerCase().includes(q) ||
        g.familyName.toLowerCase().includes(q) ||
        tbl.includes(q)
      );
    });
  }, [guests, guestQuery, guestFilter, tableMap]);

  const selectedTable =
    selected?.kind === 'table' ? venue.tables.find((t) => t.id === selected.id) ?? null : null;
  const selectedHeater =
    selected?.kind === 'heater' ? venue.heaters.find((h) => h.id === selected.id) ?? null : null;
  const selectedDoor =
    selected?.kind === 'door' ? venue.doors.find((d) => d.id === selected.id) ?? null : null;
  const selectedWindow =
    selected?.kind === 'window' ? venue.windows.find((w) => w.id === selected.id) ?? null : null;

  const selectedTableGuests = useMemo(() => {
    if (!selectedTable) return [];
    return guests.filter((g) => g.assignedTableId === selectedTable.id);
  }, [guests, selectedTable]);

  const selectedTableMetrics = selectedTable ? tableMetrics.get(selectedTable.id) : undefined;

  return (
    <aside className="flex h-full w-80 shrink-0 flex-col border-l border-[#2A334D] bg-[#121827] text-xs">
      {/* Top Tabs */}
      <div className="grid grid-cols-3 border-b border-[#2A334D] bg-[#0D1321]">
        {(
          [
            { id: 'inspector', label: 'Inspector' },
            { id: 'guests', label: `Guests (${guests.length})` },
            { id: 'diff', label: `Diff (${report.affectedPartitionIds.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabChange(tab.id)}
            className={`border-b-2 py-2.5 text-center font-medium transition-colors ${
              activeTab === tab.id
                ? 'border-[#E89B2D] text-[#FFF3D6]'
                : 'border-transparent text-[#A7B0C4] hover:text-[#F5EFE6]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3.5">
        {activeTab === 'inspector' && (
          <div className="space-y-4">
            {/* Active Violations Banner */}
            {report.hardViolations > 0 && (
              <div className="rounded-lg border border-[#D94148]/60 bg-[#D94148]/15 p-3 space-y-2">
                <div className="flex items-start gap-2 text-[#FBB8BC]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D94148]" />
                  <div>
                    <div className="font-semibold">
                      {report.hardViolations} active constraint alert{report.hardViolations > 1 ? 's' : ''}
                    </div>
                    <ul className="mt-1 space-y-0.5 text-[11px] text-[#F5EFE6]/85">
                      {report.issues
                        .filter((i) => i.severity === 'hard')
                        .slice(0, 4)
                        .map((iss, idx) => (
                          <li key={idx}>• {iss.message}</li>
                        ))}
                    </ul>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onRunIncrementalRepair}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#D94148] px-3 py-1.5 font-semibold text-white hover:bg-[#C2343B]"
                >
                  <Wrench className="h-3.5 w-3.5" />
                  Auto-Repair Affected Partitions
                </button>
              </div>
            )}

            {/* Table Inspector */}
            {selectedTable && selectedTableMetrics && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#F5EFE6]">
                      {selectedTable.label}
                    </h3>
                    <p className="text-[11px] text-[#A7B0C4]">
                      Sector {selectedTableMetrics.partitionId.replace('P-', '')} ·{' '}
                      {selectedTableGuests.length}/{selectedTable.capacity} seats filled
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title={selectedTable.locked ? 'Unlock table' : 'Pin & lock table'}
                      onClick={() =>
                        onUpdateTable(
                          selectedTable.id,
                          { locked: !selectedTable.locked },
                          selectedTable.locked ? 'Unlocked table' : 'Pinned table',
                        )
                      }
                      className={`rounded-md border p-1.5 ${
                        selectedTable.locked
                          ? 'border-[#E89B2D] bg-[#E89B2D]/20 text-[#E89B2D]'
                          : 'border-[#2A334D] text-[#A7B0C4] hover:text-[#F5EFE6]'
                      }`}
                    >
                      {selectedTable.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                    </button>
                    {venue.tables.length > 35 && (
                      <button
                        type="button"
                        title="Delete table"
                        onClick={() => onDeleteTable(selectedTable.id)}
                        className="rounded-md border border-[#2A334D] p-1.5 text-[#A7B0C4] hover:border-[#D94148] hover:text-[#D94148]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Thermal Metrics Grid */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-md border border-[#2A334D] bg-[#171D2E] p-2">
                    <div className="text-[10px] text-[#A7B0C4]">Perceived Temp</div>
                    <div
                      className={`text-sm font-semibold tabular-nums ${
                        selectedTableMetrics.effectiveTempC >= 19.2 ? 'text-[#34B37E]' : 'text-[#63D2EB]'
                      }`}
                    >
                      {selectedTableMetrics.effectiveTempC}°C
                    </div>
                  </div>
                  <div className="rounded-md border border-[#2A334D] bg-[#171D2E] p-2">
                    <div className="text-[10px] text-[#A7B0C4]">Draught Speed</div>
                    <div
                      className={`text-sm font-semibold tabular-nums ${
                        selectedTableMetrics.maxDraught <= 0.34 ? 'text-[#F5EFE6]' : 'text-[#D94148]'
                      }`}
                    >
                      {selectedTableMetrics.maxDraught} m/s
                    </div>
                  </div>
                  <div className="rounded-md border border-[#2A334D] bg-[#171D2E] p-2">
                    <div className="text-[10px] text-[#A7B0C4]">Mandap Sightline</div>
                    <div className="text-sm font-semibold text-[#E89B2D] tabular-nums">
                      {Math.round(selectedTableMetrics.mandapScore * 100)}%
                    </div>
                  </div>
                  <div className="rounded-md border border-[#2A334D] bg-[#171D2E] p-2">
                    <div className="text-[10px] text-[#A7B0C4]">Comfort Index</div>
                    <div className="text-sm font-semibold text-[#F5EFE6] tabular-nums">
                      {selectedTableMetrics.comfortScore}/100
                    </div>
                  </div>
                </div>

                {/* Wheelchair Accessible Toggle */}
                <button
                  type="button"
                  onClick={() =>
                    onUpdateTable(
                      selectedTable.id,
                      {
                        wheelchairAccessible: !selectedTable.wheelchairAccessible,
                        wheelchairSlots: !selectedTable.wheelchairAccessible ? 2 : 0,
                      },
                      `Toggled wheelchair accessibility on ${selectedTable.label}`,
                    )
                  }
                  className={`flex w-full items-center justify-between rounded-md border px-2.5 py-2 font-medium ${
                    selectedTable.wheelchairAccessible
                      ? 'border-[#3BA9C4]/50 bg-[#3BA9C4]/15 text-[#A6E5F5]'
                      : 'border-[#2A334D] bg-[#171D2E] text-[#A7B0C4]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Accessibility className="h-3.5 w-3.5" />
                    Wheelchair Accessible ({selectedTable.wheelchairSlots} slots)
                  </span>
                  <span>{selectedTable.wheelchairAccessible ? 'Yes' : 'No'}</span>
                </button>

                {/* Table Alerts */}
                {selectedTableMetrics.issues.length > 0 && (
                  <div className="space-y-1">
                    {selectedTableMetrics.issues.map((iss, i) => (
                      <div
                        key={i}
                        className={`rounded-md px-2.5 py-1.5 text-[11px] ${
                          iss.severity === 'hard'
                            ? 'bg-[#D94148]/20 text-[#FBB8BC]'
                            : 'bg-[#E89B2D]/20 text-[#FFE0A6]'
                        }`}
                      >
                        {iss.message}
                      </div>
                    ))}
                  </div>
                )}

                {/* Seated Guests + Direct Manual Reassignment */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#F5EFE6]">Seated Guests</span>
                    <span className="text-[11px] text-[#A7B0C4]">Move manually anytime</span>
                  </div>
                  <div className="space-y-1.5">
                    {selectedTableGuests.map((g) => (
                      <div
                        key={g.id}
                        className="rounded-md border border-[#2A334D] bg-[#171D2E] p-2 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate font-medium text-[#F5EFE6]">{g.name}</div>
                            <div className="truncate text-[10px] text-[#A7B0C4]">
                              {g.familyName}
                              {g.mobility === 'wheelchair' ? ' · Wheelchair' : ''}
                              {g.warmthNeed === 'critical' ? ' · Elder Warm' : ''}
                              {g.conflictsWith.length > 0 ? ' · Conflict Guard' : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onToggleGuestLock(g.id)}
                            title={g.locked ? 'Unlock guest' : 'Pin guest to this table'}
                            className={`rounded p-1 ${
                              g.locked
                                ? 'bg-[#E89B2D]/20 text-[#E89B2D]'
                                : 'text-[#64708C] hover:text-[#F5EFE6]'
                            }`}
                          >
                            {g.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] text-[#A7B0C4]">Move to:</span>
                          <select
                            value={g.assignedTableId ?? ''}
                            onChange={(e) => onMoveGuestToTable(g.id, e.target.value)}
                            className="flex-1 rounded border border-[#2A334D] bg-[#0D1321] px-1.5 py-0.5 text-[11px] text-[#F5EFE6]"
                          >
                            {venue.tables.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Heater Inspector */}
            {selectedHeater && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#F5EFE6]">
                      {selectedHeater.label}
                    </h3>
                    <p className="text-[11px] text-[#A7B0C4]">
                      ({selectedHeater.x.toFixed(1)}m, {selectedHeater.y.toFixed(1)}m)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteHeater(selectedHeater.id)}
                    className="rounded-md border border-[#2A334D] p-1.5 text-[#A7B0C4] hover:border-[#D94148] hover:text-[#D94148]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateHeater(
                      selectedHeater.id,
                      { active: !selectedHeater.active },
                      `${selectedHeater.active ? 'Turned off' : 'Activated'} ${selectedHeater.label}`,
                    )
                  }
                  className={`flex w-full items-center justify-between rounded-md border px-3 py-2 font-semibold ${
                    selectedHeater.active
                      ? 'border-[#34B37E]/50 bg-[#34B37E]/15 text-[#A9F0CF]'
                      : 'border-[#D94148]/50 bg-[#D94148]/15 text-[#FBB8BC]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Flame className="h-4 w-4" /> Heater Status
                  </span>
                  <span>{selectedHeater.active ? 'Active' : 'Off'}</span>
                </button>

                <div className="space-y-1">
                  <label className="text-[11px] text-[#A7B0C4]">Heater Type</label>
                  <select
                    value={selectedHeater.kind}
                    onChange={(e) =>
                      onUpdateHeater(
                        selectedHeater.id,
                        { kind: e.target.value as HeaterKind },
                        `Changed ${selectedHeater.label} type`,
                      )
                    }
                    className="w-full rounded-md border border-[#2A334D] bg-[#171D2E] px-2.5 py-1.5 text-[#F5EFE6]"
                  >
                    <option value="brass-patio">Brass Patio Mushroom</option>
                    <option value="tower-blower">Tower Air Blower</option>
                    <option value="sigri-brazier">Heritage Sigri Brazier</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[#A7B0C4]">
                    <span>Thermal Output</span>
                    <span className="font-medium text-[#E89B2D] tabular-nums">
                      {selectedHeater.powerKw.toFixed(1)} kW
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2.5}
                    max={11}
                    step={0.5}
                    value={selectedHeater.powerKw}
                    onChange={(e) =>
                      onUpdateHeater(
                        selectedHeater.id,
                        { powerKw: Number(e.target.value) },
                        'Adjust heater kW',
                        true,
                      )
                    }
                    onPointerUp={(e) =>
                      onUpdateHeater(
                        selectedHeater.id,
                        { powerKw: Number((e.target as HTMLInputElement).value) },
                        `Tuned ${selectedHeater.label} output`,
                      )
                    }
                    className="w-full accent-[#E89B2D]"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[#A7B0C4]">
                    <span>Radiant Radius</span>
                    <span className="font-medium text-[#F5EFE6] tabular-nums">
                      {selectedHeater.radiusM.toFixed(1)}m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={3.5}
                    max={10}
                    step={0.5}
                    value={selectedHeater.radiusM}
                    onChange={(e) =>
                      onUpdateHeater(
                        selectedHeater.id,
                        { radiusM: Number(e.target.value) },
                        'Adjust heater radius',
                        true,
                      )
                    }
                    onPointerUp={(e) =>
                      onUpdateHeater(
                        selectedHeater.id,
                        { radiusM: Number((e.target as HTMLInputElement).value) },
                        `Tuned ${selectedHeater.label} spread`,
                      )
                    }
                    className="w-full accent-[#E89B2D]"
                  />
                </div>
              </div>
            )}

            {/* Door Inspector */}
            {selectedDoor && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#F5EFE6]">
                      {selectedDoor.label}
                    </h3>
                    <p className="text-[11px] text-[#A7B0C4]">
                      {selectedDoor.edge} wall · {selectedDoor.widthM.toFixed(1)}m span
                    </p>
                  </div>
                  {venue.doors.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteDoor(selectedDoor.id)}
                      className="rounded-md border border-[#2A334D] p-1.5 text-[#A7B0C4] hover:border-[#D94148] hover:text-[#D94148]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateDoor(
                      selectedDoor.id,
                      { isOpen: !selectedDoor.isOpen },
                      `${selectedDoor.isOpen ? 'Closed' : 'Opened'} ${selectedDoor.label}`,
                    )
                  }
                  className={`flex w-full items-center justify-between rounded-md border px-3 py-2 font-semibold ${
                    selectedDoor.isOpen
                      ? 'border-[#3BA9C4]/50 bg-[#3BA9C4]/15 text-[#A6E5F5]'
                      : 'border-[#34B37E]/50 bg-[#34B37E]/15 text-[#A9F0CF]'
                  }`}
                >
                  <span>Door State</span>
                  <span>{selectedDoor.isOpen ? 'Open (Cold Draught)' : 'Closed (Sealed)'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateDoor(
                      selectedDoor.id,
                      { accessible: !selectedDoor.accessible },
                      `Updated wheelchair ramp on ${selectedDoor.label}`,
                    )
                  }
                  className="flex w-full items-center justify-between rounded-md border border-[#2A334D] bg-[#171D2E] px-3 py-2 text-[#D5DDF0]"
                >
                  <span>Wheelchair Ramp Access</span>
                  <span>{selectedDoor.accessible ? 'Yes' : 'No'}</span>
                </button>

                <div className="space-y-1">
                  <label className="text-[11px] text-[#A7B0C4]">Wall Edge</label>
                  <select
                    value={selectedDoor.edge}
                    onChange={(e) =>
                      onUpdateDoor(
                        selectedDoor.id,
                        { edge: e.target.value as WallEdge },
                        `Moved ${selectedDoor.label} wall`,
                      )
                    }
                    className="w-full rounded-md border border-[#2A334D] bg-[#171D2E] px-2 py-1.5 text-[#F5EFE6]"
                  >
                    <option value="north">North Wall</option>
                    <option value="south">South Wall</option>
                    <option value="west">West Wall</option>
                    <option value="east">East Wall</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[#A7B0C4]">
                    <span>Draught Intensity</span>
                    <span className="font-medium text-[#63D2EB] tabular-nums">
                      {selectedDoor.draughtIntensity.toFixed(2)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={1.6}
                    step={0.05}
                    value={selectedDoor.draughtIntensity}
                    onChange={(e) =>
                      onUpdateDoor(
                        selectedDoor.id,
                        { draughtIntensity: Number(e.target.value) },
                        'Adjust door draught',
                        true,
                      )
                    }
                    onPointerUp={(e) =>
                      onUpdateDoor(
                        selectedDoor.id,
                        { draughtIntensity: Number((e.target as HTMLInputElement).value) },
                        `Changed ${selectedDoor.label} draught intensity`,
                      )
                    }
                    className="w-full accent-[#3BA9C4]"
                  />
                </div>
              </div>
            )}

            {/* Window Inspector */}
            {selectedWindow && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#F5EFE6]">
                      {selectedWindow.label}
                    </h3>
                    <p className="text-[11px] text-[#A7B0C4]">
                      {selectedWindow.edge} wall · {selectedWindow.widthM.toFixed(1)}m span
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteWindow(selectedWindow.id)}
                    className="rounded-md border border-[#2A334D] p-1.5 text-[#A7B0C4] hover:border-[#D94148] hover:text-[#D94148]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateWindow(
                      selectedWindow.id,
                      { drafty: !selectedWindow.drafty },
                      `${selectedWindow.drafty ? 'Sealed' : 'Opened draft on'} ${selectedWindow.label}`,
                    )
                  }
                  className={`flex w-full items-center justify-between rounded-md border px-3 py-2 font-semibold ${
                    selectedWindow.drafty
                      ? 'border-[#3BA9C4]/50 bg-[#3BA9C4]/15 text-[#A6E5F5]'
                      : 'border-[#34B37E]/50 bg-[#34B37E]/15 text-[#A9F0CF]'
                  }`}
                >
                  <span>Window Seal</span>
                  <span>{selectedWindow.drafty ? 'Leaky Draft' : 'Double-Glazed'}</span>
                </button>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[#A7B0C4]">
                    <span>Window Width</span>
                    <span className="font-medium text-[#F5EFE6] tabular-nums">
                      {selectedWindow.widthM.toFixed(1)}m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2.0}
                    max={11.0}
                    step={0.5}
                    value={selectedWindow.widthM}
                    onChange={(e) =>
                      onUpdateWindow(
                        selectedWindow.id,
                        { widthM: Number(e.target.value) },
                        'Adjust window width',
                        true,
                      )
                    }
                    onPointerUp={(e) =>
                      onUpdateWindow(
                        selectedWindow.id,
                        { widthM: Number((e.target as HTMLInputElement).value) },
                        `Resized ${selectedWindow.label}`,
                      )
                    }
                    className="w-full accent-[#3BA9C4]"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[#A7B0C4]">
                    <span>Glass Chill Factor</span>
                    <span className="font-medium text-[#63D2EB] tabular-nums">
                      {selectedWindow.chillFactor.toFixed(2)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={1.4}
                    step={0.05}
                    value={selectedWindow.chillFactor}
                    onChange={(e) =>
                      onUpdateWindow(
                        selectedWindow.id,
                        { chillFactor: Number(e.target.value) },
                        'Adjust window chill',
                        true,
                      )
                    }
                    onPointerUp={(e) =>
                      onUpdateWindow(
                        selectedWindow.id,
                        { chillFactor: Number((e.target as HTMLInputElement).value) },
                        `Tuned ${selectedWindow.label} chill loss`,
                      )
                    }
                    className="w-full accent-[#3BA9C4]"
                  />
                </div>
              </div>
            )}

            {/* Mandap Inspector */}
            {selected?.kind === 'mandap' && (
              <div className="space-y-3.5">
                <div>
                  <h3 className="font-display text-base font-semibold text-[#F5EFE6]">
                    Shaadi Mandap &amp; Havan
                  </h3>
                  <p className="text-[11px] text-[#A7B0C4]">
                    Sacred focal zone at ({venue.mandap.x.toFixed(1)}m, {venue.mandap.y.toFixed(1)}m)
                  </p>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[#A7B0C4]">
                    <span>Havan Radiant Heat</span>
                    <span className="font-medium text-[#E89B2D] tabular-nums">
                      {venue.mandap.havanHeatKw.toFixed(1)} kW
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1.0}
                    max={8.0}
                    step={0.5}
                    value={venue.mandap.havanHeatKw}
                    onChange={(e) =>
                      onUpdateMandap({ havanHeatKw: Number(e.target.value) }, 'Havan warmth', true)
                    }
                    onPointerUp={(e) =>
                      onUpdateMandap(
                        { havanHeatKw: Number((e.target as HTMLInputElement).value) },
                        'Adjusted Mandap Havan warmth',
                      )
                    }
                    className="w-full accent-[#E89B2D]"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[#A7B0C4]">
                    <span>Mandap Clearance Buffer</span>
                    <span className="font-medium text-[#F5EFE6] tabular-nums">
                      {venue.mandap.clearRadiusM.toFixed(1)}m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.8}
                    max={3.0}
                    step={0.2}
                    value={venue.mandap.clearRadiusM}
                    onChange={(e) =>
                      onUpdateMandap({ clearRadiusM: Number(e.target.value) }, 'Mandap buffer', true)
                    }
                    onPointerUp={(e) =>
                      onUpdateMandap(
                        { clearRadiusM: Number((e.target as HTMLInputElement).value) },
                        'Adjusted Mandap clearance radius',
                      )
                    }
                    className="w-full accent-[#E89B2D]"
                  />
                </div>
              </div>
            )}

            {/* Default Summary when nothing is selected */}
            {!selectedTable &&
              !selectedHeater &&
              !selectedDoor &&
              !selectedWindow &&
              selected?.kind !== 'mandap' && (
                <div className="space-y-3.5">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#F5EFE6]">
                      Arena Overview
                    </h3>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#A7B0C4]">
                      Click or drag any table, heater, door, window, or Mandap in the 2D arena. Moving a
                      fixture automatically runs dirty-partition detection and heals affected tables.
                    </p>
                  </div>

                  <div className="rounded-lg border border-[#2A334D] bg-[#171D2E] p-3 space-y-2">
                    <div className="flex items-center justify-between font-medium text-[#F5EFE6]">
                      <span>Constraint Scorecard</span>
                      <span className="text-[#34B37E] tabular-nums">{report.comfortScore}/100</span>
                    </div>
                    <div className="space-y-1.5 text-[11px] text-[#D5DDF0]">
                      <div className="flex justify-between">
                        <span>Elders Min Temp</span>
                        <span className="font-medium text-[#F7B955] tabular-nums">
                          {report.minElderTempC}°C (avg {report.avgElderTempC}°C)
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Wheelchair Paths</span>
                        <span className="font-medium text-[#3BA9C4] tabular-nums">
                          {report.wheelchairSatisfied}/{report.wheelchairTotal} clear
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Rival Uncles Separated</span>
                        <span className="font-medium text-[#34B37E] tabular-nums">
                          {report.rivalryPairsSeparated}/{report.rivalryPairsTotal} pairs
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Families Intact</span>
                        <span className="font-medium text-[#F5EFE6] tabular-nums">
                          {report.familiesIntact}/{report.familiesTotal}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Quick Jump to Key Story Guests */}
                  <div className="space-y-1.5">
                    <div className="font-semibold text-[#F5EFE6]">Key Wedding Checkpoints</div>
                    {[
                      'Dada Harihar Verma',
                      'Nana Baldev Kapoor',
                      'Chacha Ramesh Verma',
                      'Mama Suresh Kapoor',
                    ].map((name) => {
                      const g = guests.find((x) => x.name === name);
                      if (!g) return null;
                      const tbl = g.assignedTableId ? tableMap.get(g.assignedTableId) : null;
                      const tm = tbl ? tableMetrics.get(tbl.id) : null;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => tbl && onSelect({ kind: 'table', id: tbl.id })}
                          className="flex w-full items-center justify-between rounded-md border border-[#2A334D] bg-[#171D2E] px-2.5 py-2 text-left hover:border-[#E89B2D]"
                        >
                          <div>
                            <div className="font-medium text-[#F5EFE6]">{g.name}</div>
                            <div className="text-[10px] text-[#A7B0C4]">
                              {tbl ? `${tbl.label} · ${tm?.effectiveTempC ?? '?'}°C` : 'Unseated'}
                            </div>
                          </div>
                          <Sparkles className="h-3.5 w-3.5 text-[#E89B2D]" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
          </div>
        )}

        {/* Tab 2: Guest Directory */}
        {activeTab === 'guests' && (
          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[#64708C]" />
              <input
                type="text"
                value={guestQuery}
                onChange={(e) => setGuestQuery(e.target.value)}
                placeholder="Search guest, family, or table..."
                className="w-full rounded-md border border-[#2A334D] bg-[#0D1321] py-1.5 pr-2.5 pl-8 text-xs text-[#F5EFE6] placeholder:text-[#64708C]"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'elders', label: 'Elders' },
                  { id: 'wheelchair', label: 'Wheelchair' },
                  { id: 'rivals', label: 'Rivals' },
                  { id: 'rsvp', label: 'Late RSVP' },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setGuestFilter(chip.id)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                    guestFilter === chip.id
                      ? 'bg-[#E89B2D] text-[#0D1321]'
                      : 'bg-[#171D2E] text-[#A7B0C4] hover:text-[#F5EFE6]'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <div className="text-[11px] text-[#A7B0C4] tabular-nums">
              Showing {Math.min(filteredGuests.length, 80)} of {filteredGuests.length} matches
            </div>

            <div className="space-y-1.5">
              {filteredGuests.slice(0, 80).map((g) => {
                const tbl = g.assignedTableId ? tableMap.get(g.assignedTableId) : null;
                const tm = tbl ? tableMetrics.get(tbl.id) : null;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => tbl && onSelect({ kind: 'table', id: tbl.id })}
                    className="flex w-full items-center justify-between rounded-md border border-[#2A334D] bg-[#171D2E] px-2.5 py-2 text-left hover:border-[#3D4A6E]"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="truncate font-medium text-[#F5EFE6]">{g.name}</div>
                      <div className="truncate text-[10px] text-[#A7B0C4]">
                        {g.familyName}
                        {g.mobility === 'wheelchair' ? ' · ♿' : ''}
                        {g.isLastMinuteRsvp ? ' · Late RSVP' : ''}
                      </div>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <div className="font-medium text-[#E89B2D]">{tbl?.label ?? 'None'}</div>
                      <div className="text-[10px] text-[#A7B0C4]">
                        {tm ? `${tm.effectiveTempC}°C` : ''}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 3: Partition Diff & Incremental Solver Log */}
        {activeTab === 'diff' && (
          <div className="space-y-3.5">
            <div className="rounded-lg border border-[#2A334D] bg-[#171D2E] p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#F5EFE6]">
                  {report.mode === 'incremental' ? 'Incremental Partition Repair' : 'Full Arena Solve'}
                </span>
                <span className="rounded bg-[#34B37E]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#34B37E] tabular-nums">
                  {report.durationMs} ms
                </span>
              </div>
              <p className="text-[11px] text-[#A7B0C4]">{report.triggerReason}</p>
              <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] tabular-nums">
                <div>
                  Dirty Sectors:{' '}
                  <strong className="text-[#E89B2D]">
                    {report.affectedPartitionIds.length}/{report.totalPartitions}
                  </strong>
                </div>
                <div>
                  Guests Moved: <strong className="text-[#F5EFE6]">{report.guestsMoved}</strong>
                </div>
                <div>
                  Untouched: <strong className="text-[#34B37E]">{report.guestsUntouched}</strong>
                </div>
                <div>
                  Field Calc: <strong className="text-[#F5EFE6]">{report.heatmapDurationMs} ms</strong>
                </div>
              </div>
            </div>

            {/* Explanation Trace */}
            <div className="space-y-1.5">
              <div className="font-semibold text-[#F5EFE6]">Solver Reasoning</div>
              {report.explanations.map((line, i) => (
                <div
                  key={i}
                  className="flex items-start gap-2 rounded-md border border-[#2A334D] bg-[#171D2E]/60 p-2 text-[11px] text-[#D5DDF0]"
                >
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#34B37E]" />
                  <span>{line}</span>
                </div>
              ))}
            </div>

            {/* Dirty Partition Breakdown */}
            <div className="space-y-1.5">
              <div className="font-semibold text-[#F5EFE6]">Partition Thermal Deltas</div>
              <div className="grid grid-cols-2 gap-1.5">
                {report.partitionDeltas.map((pd) => (
                  <div
                    key={pd.partitionId}
                    className={`rounded-md border p-2 ${
                      pd.affected
                        ? 'border-[#E89B2D]/60 bg-[#E89B2D]/10'
                        : 'border-[#2A334D] bg-[#171D2E]/50 opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span className={pd.affected ? 'text-[#FFE0A6]' : 'text-[#A7B0C4]'}>
                        Sector {pd.label}
                      </span>
                      <span className="text-[10px] tabular-nums text-[#F5EFE6]">
                        {pd.deltaTempC >= 0 ? '+' : ''}
                        {pd.deltaTempC}°C
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[10px] text-[#A7B0C4]">{pd.reason}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Guest Relocations */}
            {report.relocations.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-semibold text-[#F5EFE6]">
                  Guest Relocations ({report.relocations.length})
                </div>
                <div className="space-y-1">
                  {report.relocations.slice(0, 25).map((rel) => (
                    <div
                      key={rel.guestId}
                      className="rounded-md border border-[#2A334D] bg-[#171D2E] px-2.5 py-1.5 text-[11px]"
                    >
                      <div className="font-medium text-[#F5EFE6]">{rel.guestName}</div>
                      <div className="text-[10px] text-[#E89B2D]">
                        {rel.fromTableLabel} → {rel.toTableLabel}
                      </div>
                      <div className="text-[10px] text-[#A7B0C4]">{rel.reason}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
