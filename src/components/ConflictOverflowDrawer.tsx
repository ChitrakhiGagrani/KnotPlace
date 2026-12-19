import React, { useMemo } from 'react';
import {
  Accessibility,
  AlertTriangle,
  CheckCircle2,
  Flame,
  MessageSquarePlus,
  ShieldAlert,
  Sparkles,
  Users,
  Wind,
  Wrench,
  X,
} from 'lucide-react';
import { useVenueStore } from '../store/venueStore';
import {
  computeVenueLayoutSignature,
  shouldShowSurgicalRepair,
  useGuestStore,
} from '../store/guestStore';
import { evaluateVenueTables } from '../engine/spatialScore';
import { ConflictItem, lintSeatingLayout } from '../engine/conflictLinter';
import { Guest, GuestTag } from '../types/guests';

const TAG_BADGE_CLASS: Record<GuestTag, string> = {
  wheelchair: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  elderly: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  vip: 'bg-[#E5B869]/15 text-[#E5B869] border-[#E5B869]/35',
  youth: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  regular: 'bg-white/[0.06] text-zinc-400 border-white/[0.08]',
};

function getConflictIcon(type: ConflictItem['type']) {
  switch (type) {
    case 'ELDERLY_DRAUGHT':
      return <Wind className="w-4 h-4 text-sky-400 shrink-0" />;
    case 'WHEELCHAIR_BLOCKED':
      return <Accessibility className="w-4 h-4 text-rose-400 shrink-0" />;
    case 'RIVALRY_PROXIMITY':
      return <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />;
    case 'OVER_CAPACITY':
      return <Users className="w-4 h-4 text-rose-400 shrink-0" />;
    case 'UNASSIGNED_OVERFLOW':
      return <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />;
  }
}

export const ConflictOverflowDrawer: React.FC = () => {
  const venue = useVenueStore((s) => s.venue);
  const thermalConfig = useVenueStore((s) => s.thermalConfig);
  const setSelectedItems = useVenueStore((s) => s.setSelectedItems);

  const isOpen = useGuestStore((s) => s.isConflictDrawerOpen);
  const activeTab = useGuestStore((s) => s.conflictDrawerTab);
  const setOpen = useGuestStore((s) => s.setConflictDrawerOpen);
  const groups = useGuestStore((s) => s.groups);
  const guests = useGuestStore((s) => s.guests);
  const assignments = useGuestStore((s) => s.assignments);
  const unassignedGuestIds = useGuestStore((s) => s.unassignedGuestIds);
  const isSolving = useGuestStore((s) => s.isSolving);
  const seatGuestsAtTable = useGuestStore((s) => s.seatGuestsAtTable);
  const runSurgicalRepair = useGuestStore((s) => s.runSurgicalRepair);
  const lastResult = useGuestStore((s) => s.lastResult);
  const lastSolvedSignature = useGuestStore((s) => s.lastSolvedSignature);
  const highlightOverflowGroupId = useGuestStore((s) => s.highlightOverflowGroupId);
  const setQuickRsvpOpen = useGuestStore((s) => s.setQuickRsvpOpen);

  const liveSeatedCount = useMemo(
    () => venue.tables.reduce((sum, t) => sum + (assignments[t.id]?.length ?? 0), 0),
    [venue.tables, assignments]
  );
  const isLayoutStale =
    Boolean(lastResult) &&
    Boolean(lastSolvedSignature) &&
    computeVenueLayoutSignature(venue) !== lastSolvedSignature;

  const metricsMap = useMemo(
    () => evaluateVenueTables(venue, thermalConfig),
    [venue, thermalConfig]
  );

  const lintReport = useMemo(
    () =>
      lintSeatingLayout({
        layout: venue,
        groups,
        guests,
        assignments,
        unassignedGuestIds,
        metrics: metricsMap,
        thermalConfig,
      }),
    [venue, groups, guests, assignments, unassignedGuestIds, metricsMap, thermalConfig]
  );

  const tableConflicts = useMemo(
    () => lintReport.conflicts.filter((c) => c.type !== 'UNASSIGNED_OVERFLOW'),
    [lintReport.conflicts]
  );

  const overflowGroups = useMemo(() => {
    if (unassignedGuestIds.length === 0) return [];
    const guestMap = new Map(guests.map((g) => [g.id, g]));
    const groupMap = new Map(groups.map((g) => [g.id, g]));
    const buckets = new Map<
      string,
      { groupId: string; name: string; side: string; tags: GuestTag[]; members: Guest[] }
    >();

    for (const gid of unassignedGuestIds) {
      const gst = guestMap.get(gid);
      if (!gst) continue;
      const grp = groupMap.get(gst.familyGroupId);
      const key = gst.familyGroupId;
      let entry = buckets.get(key);
      if (!entry) {
        entry = {
          groupId: key,
          name: grp?.name ?? gst.name,
          side: grp?.side ?? 'mutual',
          tags: grp?.tags ?? gst.tags,
          members: [],
        };
        buckets.set(key, entry);
      }
      entry.members.push(gst);
    }

    return Array.from(buckets.values()).sort((a, b) => {
      const score = (tags: GuestTag[]) =>
        (tags.includes('wheelchair') ? 40 : 0) +
        (tags.includes('elderly') ? 20 : 0) +
        (tags.includes('vip') ? 10 : 0);
      return score(b.tags) - score(a.tags);
    });
  }, [unassignedGuestIds, guests, groups]);

  if (!isOpen) return null;

  const conflictTableIds = Array.from(new Set(tableConflicts.flatMap((c) => c.tableIds)));
  const showRepairFooter = shouldShowSurgicalRepair({
    seatedCount: liveSeatedCount,
    overflowCount: lintReport.overflowCount,
    conflictCount: lintReport.totalHardConflicts,
    isLayoutDirty: isLayoutStale,
  });

  return (
    <aside className="fixed top-[52px] bottom-0 right-0 w-96 max-w-[94vw] bg-[#11141C]/95 backdrop-blur-xl border-l border-white/[0.09] text-zinc-200 shadow-2xl z-40 flex flex-col">
      {/* Drawer Header */}
      <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between bg-[#0B0E14]/90">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-rose-400" />
          <h2 className="text-sm font-semibold text-zinc-100">Conflicts &amp; Overflow</h2>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="p-1 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] cursor-pointer"
          aria-label="Close drawer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="px-3 pt-2.5 pb-2 border-b border-white/[0.08] flex gap-2 bg-white/[0.02]">
        <button
          type="button"
          onClick={() => setOpen(true, 'conflicts')}
          className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === 'conflicts'
              ? 'bg-white/[0.12] text-[#E5B869]'
              : 'bg-white/[0.03] text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-200'
          }`}
        >
          <span>Live Conflicts</span>
          <span
            className={`px-1.5 py-0.2 rounded-full text-[10px] font-semibold tabular-nums ${
              lintReport.totalHardConflicts > 0
                ? 'bg-rose-500 text-white'
                : 'bg-emerald-500/20 text-emerald-400'
            }`}
          >
            {lintReport.totalHardConflicts}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setOpen(true, 'overflow')}
          className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === 'overflow'
              ? 'bg-white/[0.12] text-[#E5B869]'
              : 'bg-white/[0.03] text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-200'
          }`}
        >
          <span>Overflow Dock</span>
          <span
            className={`px-1.5 py-0.2 rounded-full text-[10px] font-semibold tabular-nums ${
              unassignedGuestIds.length > 0
                ? 'bg-amber-500/25 text-amber-300'
                : 'bg-white/[0.08] text-zinc-400'
            }`}
          >
            {unassignedGuestIds.length}
          </span>
        </button>
      </div>

      {/* Drawer Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {activeTab === 'overflow' && (
          <button
            type="button"
            onClick={() => setQuickRsvpOpen(true)}
            className="w-full py-2 px-3 rounded-xl text-xs font-medium bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[#E5B869] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>+ Quick RSVP (WhatsApp Parser)</span>
          </button>
        )}

        {activeTab === 'conflicts' ? (
          tableConflicts.length === 0 ? (
            <div className="p-4 rounded-xl bg-white/[0.025] border border-white/[0.07] text-zinc-300 text-xs flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-zinc-100">0 Hard Conflicts</p>
                <p className="text-zinc-400 mt-1 leading-relaxed">
                  All seated elders are shielded from draughts, wheelchair aisles are clear,
                  rivalries are &gt; 5m apart, and capacities hold.
                </p>
              </div>
            </div>
          ) : (
            tableConflicts.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  if (c.tableIds.length > 0) {
                    setSelectedItems(c.tableIds.map((id) => ({ kind: 'table', id })));
                  }
                }}
                className="w-full text-left p-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/15 border border-rose-500/30 transition-colors cursor-pointer space-y-1"
              >
                <div className="flex items-start gap-2">
                  {getConflictIcon(c.type)}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-rose-300">
                        {c.type.replace('_', ' ')}
                      </span>
                      <span className="text-[10px] font-medium text-zinc-400">
                        Focus table →
                      </span>
                    </div>
                    <p className="text-xs font-medium text-zinc-100 mt-0.5">{c.message}</p>
                  </div>
                </div>
              </button>
            ))
          )
        ) : overflowGroups.length === 0 ? (
          <div className="p-4 rounded-xl bg-white/[0.025] border border-white/[0.07] text-zinc-400 text-xs flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-[#E5B869] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-zinc-100">Overflow Dock Empty</p>
              <p className="mt-0.5">Every guest in the roster is currently seated at a table.</p>
            </div>
          </div>
        ) : (
          overflowGroups.map((grp) => {
            const candidateTables = venue.tables.filter((t) => {
              if (t.isLocked) return false;
              const spare = t.capacity - (assignments[t.id]?.length ?? 0);
              return spare >= grp.members.length;
            });

            const isHighlighted = highlightOverflowGroupId === grp.groupId;

            return (
              <div
                key={grp.groupId}
                className={`p-3 rounded-xl border space-y-2 transition-all ${
                  isHighlighted
                    ? 'bg-[#E5B869]/10 border-[#E5B869]/50 ring-1 ring-[#E5B869]/40'
                    : 'bg-white/[0.025] border-white/[0.07]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-zinc-100">
                      {grp.name}{' '}
                      <span className="font-medium text-zinc-400 tabular-nums">
                        ({grp.members.length})
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      <span className="px-1.5 py-0.5 rounded text-[9.5px] font-medium uppercase bg-white/[0.05] border border-white/[0.08] text-zinc-400">
                        {grp.side}
                      </span>
                      {grp.tags.map((tag) => (
                        <span
                          key={tag}
                          className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold uppercase border ${TAG_BADGE_CLASS[tag]}`}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <select
                    aria-label={`Seat ${grp.name} at table`}
                    defaultValue=""
                    onChange={(e) => {
                      if (!e.target.value) return;
                      seatGuestsAtTable(
                        grp.members.map((m) => m.id),
                        e.target.value
                      );
                      e.target.value = '';
                    }}
                    className="flex-1 text-xs bg-[#161A24] border border-white/[0.1] rounded-lg px-2 py-1.5 text-zinc-200 focus:outline-none focus:border-[#E5B869]/60 cursor-pointer"
                  >
                    <option value="" disabled>
                      {candidateTables.length > 0
                        ? 'Seat at Table...'
                        : grp.members.length === 1
                        ? 'No table has 1 spare seat'
                        : `No table has ${grp.members.length} spare seats`}
                    </option>
                    {candidateTables.map((t) => {
                      const spare = t.capacity - (assignments[t.id]?.length ?? 0);
                      const tm = metricsMap[t.id];
                      const wcTag = tm?.wheelchairAccessible ? ' · WC ✓' : '';
                      const heatTag = tm
                        ? tm.inDraughtZone
                          ? ' · Draught!'
                          : ` · ${tm.temperatureC.toFixed(0)}°C`
                        : '';
                      return (
                        <option key={t.id} value={t.id}>
                          {t.label} ({spare} free{wcTag}
                          {heatTag})
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer Action */}
      {showRepairFooter && (
        <div className="p-3 border-t border-white/[0.08] bg-[#0B0E14]/90">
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
            className="w-full py-2 px-3 rounded-xl text-xs font-semibold bg-rose-500 hover:bg-rose-600 text-white shadow-sm flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>
              {activeTab === 'overflow' ? 'Run Surgical Repair' : '1-Click Surgical Repair'}
            </span>
            <Flame className="w-3.5 h-3.5 opacity-80" />
          </button>
        </div>
      )}
    </aside>
  );
};
