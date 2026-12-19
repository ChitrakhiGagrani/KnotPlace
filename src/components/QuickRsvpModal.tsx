import React, { useEffect, useMemo, useState } from 'react';
import {
  Cloud,
  Loader2,
  MessageSquarePlus,
  ShieldAlert,
  Sparkles,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useVenueStore } from '../store/venueStore';
import { useGuestStore } from '../store/guestStore';
import { useCloudStore } from '../store/cloudStore';
import { ParsedRsvpEntry, parseRsvpMessages } from '../engine/rsvpParser';
import { lintSeatingLayout } from '../engine/conflictLinter';
import { GuestSide, GuestTag } from '../types/guests';

const WINTER_DEMO_RSVP_TEXT =
  'Kulkarni Uncle family 4 guests, 1 wheelchair, 1 elderly, separate from Gupta';

const SAMPLE_MESSAGES = [
  {
    label: 'VIP Senior Family',
    text: 'Sharma ji + 4, 2 elderly, 1 wheelchair, VIP, bride side',
  },
  {
    label: 'Wheelchair + Rivalry',
    text: 'Verma Uncle family of 3, VIP, keep away from Kapoor, groom side',
  },
  {
    label: '3-Family Batch',
    text: [
      'Gupta uncle with wife and 2 kids, 1 elderly, bride side',
      'Rohan & Priya, college friends, youth',
      'Malhotra family (4), VIP, avoid Sharma',
    ].join('\n'),
  },
];

const ALL_TAGS: GuestTag[] = ['wheelchair', 'elderly', 'vip', 'youth', 'regular'];

export const QuickRsvpModal: React.FC = () => {
  const isOpen = useGuestStore((s) => s.isQuickRsvpOpen);
  const setOpen = useGuestStore((s) => s.setQuickRsvpOpen);
  const groups = useGuestStore((s) => s.groups);
  const guests = useGuestStore((s) => s.guests);
  const assignments = useGuestStore((s) => s.assignments);
  const unassignedGuestIds = useGuestStore((s) => s.unassignedGuestIds);
  const importRsvpBatch = useGuestStore((s) => s.importRsvpBatch);
  const runSurgicalRepair = useGuestStore((s) => s.runSurgicalRepair);
  const setConflictDrawerOpen = useGuestStore((s) => s.setConflictDrawerOpen);

  const venue = useVenueStore((s) => s.venue);
  const thermalConfig = useVenueStore((s) => s.thermalConfig);
  const showToast = useVenueStore((s) => s.showToast);

  const apiEndpoint = useCloudStore((s) => s.apiEndpoint);
  const cloudPlanId = useCloudStore((s) => s.planId);
  const isCloudViewOnly = useCloudStore((s) => s.isViewOnly);
  const rsvpStage = useCloudStore((s) => s.rsvpStage);
  const lastExecutionArn = useCloudStore((s) => s.lastExecutionArn);
  const lastExecutionMs = useCloudStore((s) => s.lastExecutionMs);
  const runCloudRsvpRepair = useCloudStore((s) => s.runCloudRsvpRepair);
  const cancelCloudRsvpRepair = useCloudStore((s) => s.cancelCloudRsvpRepair);

  const [rawText, setRawText] = useState(SAMPLE_MESSAGES[0].text);
  const [editableEntries, setEditableEntries] = useState<ParsedRsvpEntry[]>([]);
  const [isCloudRunning, setIsCloudRunning] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);

  const parsedFromText = useMemo(
    () => parseRsvpMessages(rawText, groups),
    [rawText, groups]
  );

  useEffect(() => {
    setEditableEntries(parsedFromText);
  }, [parsedFromText]);

  if (!isOpen) return null;

  const updateEntry = (tempId: string, patch: Partial<ParsedRsvpEntry>) => {
    setEditableEntries((prev) =>
      prev.map((e) => (e.tempId === tempId ? { ...e, ...patch } : e))
    );
  };

  const toggleEntryTag = (tempId: string, tag: GuestTag) => {
    setEditableEntries((prev) =>
      prev.map((e) => {
        if (e.tempId !== tempId) return e;
        const has = e.tags.includes(tag);
        let nextTags = has
          ? e.tags.filter((t) => t !== tag)
          : [...e.tags.filter((t) => t !== 'regular'), tag];
        if (nextTags.length === 0) nextTags = ['regular'];
        const nextCounts = { ...e.tagCounts };
        if (has) {
          delete nextCounts[tag];
        } else if (tag !== 'regular') {
          nextCounts[tag] = tag === 'vip' || tag === 'youth' ? e.headcount : 1;
        }
        return { ...e, tags: nextTags, tagCounts: nextCounts };
      })
    );
  };

  const totalNewGuests = editableEntries.reduce((sum, e) => sum + e.headcount, 0);

  const handleAddToOverflow = () => {
    if (editableEntries.length === 0) return;
    importRsvpBatch(editableEntries);
    setOpen(false);
    setConflictDrawerOpen(true, 'overflow');
    showToast(`Added ${totalNewGuests} RSVP guest(s) to Overflow Dock.`, 'info');
  };

  const handleAddAndRepair = () => {
    if (editableEntries.length === 0) return;
    setCloudError(null);
    const addedIds = importRsvpBatch(editableEntries);
    const latest = useGuestStore.getState();
    const lint = lintSeatingLayout({
      layout: venue,
      groups: latest.groups,
      guests: latest.guests,
      assignments: latest.assignments,
      unassignedGuestIds: latest.unassignedGuestIds,
      thermalConfig,
    });
    const conflictTableIds = Array.from(
      new Set(
        lint.conflicts
          .filter((c) => c.type !== 'UNASSIGNED_OVERFLOW')
          .flatMap((c) => c.tableIds)
      )
    );
    setOpen(false);
    runSurgicalRepair(venue, {
      thermalConfig,
      conflictTableIds,
      violationsBefore: lint.totalHardConflicts,
      addedRsvpGroupIds: addedIds,
    });
  };

  const handleCloudStepFunctionsRepair = async () => {
    if (editableEntries.length === 0 || isCloudRunning || !apiEndpoint || (cloudPlanId && isCloudViewOnly)) {
      return;
    }
    setCloudError(null);
    setIsCloudRunning(true);
    const res = await runCloudRsvpRepair({
      rawText,
      entries: editableEntries,
    });
    setIsCloudRunning(false);
    if (!res) {
      setCloudError(
        useCloudStore.getState().lastError ??
          'Step Functions execution failed. Check LocalStack / AWS API URL.'
      );
      return;
    }
    if (res.noChanges) {
      setCloudError(res.message || 'No valid RSVP updates found (Step Functions skipped repair).');
      return;
    }
    setOpen(false);
    showToast(
      `AWS Step Functions SUCCEEDED in ${res.durationMs}ms (Plan ${res.planId} v${res.version})`,
      'info'
    );
  };

  const hasSeatedGuests = Object.values(assignments).some((list) => list.length > 0);
  const canRepair =
    venue.tables.length > 0 && (hasSeatedGuests || unassignedGuestIds.length + totalNewGuests > 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="bg-[#11141C]/98 backdrop-blur-xl rounded-2xl border border-white/[0.1] shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden text-zinc-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between bg-[#0B0E14]/90">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#E5B869]/15 border border-[#E5B869]/35 text-[#E5B869] flex items-center justify-center">
              <MessageSquarePlus className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Quick RSVP / WhatsApp Parser
              </h2>
              <p className="text-[11px] text-zinc-400">
                Paste single or multi-line family RSVPs (offline deterministic parser)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-zinc-400">Sample messages:</span>
            <button
              type="button"
              onClick={() => setRawText(WINTER_DEMO_RSVP_TEXT)}
              className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#E5B869]/15 hover:bg-[#E5B869]/25 text-[#E5B869] border border-[#E5B869]/40 transition-colors cursor-pointer"
            >
              Load Sample Winter RSVP
            </button>
            {SAMPLE_MESSAGES.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => setRawText(s.text)}
                className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-white/[0.04] hover:bg-white/[0.09] text-[#E5B869] border border-white/[0.09] transition-colors cursor-pointer"
              >
                {s.label}
              </button>
            ))}
          </div>

          <textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            rows={4}
            placeholder="Paste WhatsApp RSVP lines here (one family per line or separated by ;)..."
            className="w-full p-3 text-xs font-mono bg-black/30 border border-white/[0.1] rounded-xl text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-[#E5B869]/60"
          />

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5 tabular-nums">
                <Sparkles className="w-3.5 h-3.5 text-[#E5B869]" />
                Live Parsed Preview ({editableEntries.length}{' '}
                {editableEntries.length === 1 ? 'family' : 'families'} • {totalNewGuests}{' '}
                {totalNewGuests === 1 ? 'guest' : 'guests'})
              </span>
              {guests.length === 0 && (
                <span className="text-[11px] text-zinc-500">
                  Roster currently empty — importing creates these families
                </span>
              )}
            </div>

            {editableEntries.length === 0 ? (
              <div className="p-4 rounded-xl bg-white/[0.025] border border-white/[0.07] text-xs text-zinc-500 text-center">
                Type or paste an RSVP message above to preview parsed guests.
              </div>
            ) : (
              <div className="space-y-2.5">
                {editableEntries.map((entry) => (
                  <div
                    key={entry.tempId}
                    className="p-3 rounded-xl bg-white/[0.025] border border-white/[0.07] space-y-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      <div className="sm:col-span-6">
                        <label className="block text-[10px] font-medium text-zinc-400 mb-0.5">
                          Family / Group Name
                        </label>
                        <input
                          type="text"
                          value={entry.name}
                          onChange={(e) => updateEntry(entry.tempId, { name: e.target.value })}
                          className="w-full px-2.5 py-1 text-xs font-medium bg-white/[0.04] border border-white/[0.09] rounded-lg text-zinc-100 focus:outline-none focus:border-[#E5B869]/60"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[10px] font-medium text-zinc-400 mb-0.5">
                          Guests
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={entry.headcount}
                          onChange={(e) =>
                            updateEntry(entry.tempId, {
                              headcount: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                            })
                          }
                          className="w-full px-2.5 py-1 text-xs font-medium tabular-nums bg-white/[0.04] border border-white/[0.09] rounded-lg text-zinc-100 focus:outline-none focus:border-[#E5B869]/60"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[10px] font-medium text-zinc-400 mb-0.5">
                          Side
                        </label>
                        <select
                          value={entry.side}
                          onChange={(e) =>
                            updateEntry(entry.tempId, { side: e.target.value as GuestSide })
                          }
                          className="w-full px-2 py-1 text-xs font-medium bg-[#161A24] border border-white/[0.09] rounded-lg text-zinc-100 capitalize cursor-pointer"
                        >
                          <option value="bride">Bride</option>
                          <option value="groom">Groom</option>
                          <option value="mutual">Mutual</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1.5">
                        {ALL_TAGS.map((tag) => {
                          const active = entry.tags.includes(tag);
                          const cnt = entry.tagCounts[tag];
                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => toggleEntryTag(entry.tempId, tag)}
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#E5B869]/20 border-[#E5B869]/50 text-[#E5B869]'
                                  : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                              }`}
                            >
                              {tag}
                              {active && cnt && cnt !== entry.headcount ? ` (${cnt})` : ''}
                            </button>
                          );
                        })}
                      </div>

                      {entry.matchedRivalNames.length > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-rose-500/15 text-rose-300 border border-rose-500/30">
                          <ShieldAlert className="w-3 h-3" />
                          Keep away from: {Array.from(new Set(entry.matchedRivalNames)).join(', ')}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-white/[0.08] bg-[#0B0E14]/90 flex flex-col gap-2">
          {cloudError && (
            <div className="px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-[11px] text-rose-300">
              {cloudError}
            </div>
          )}
          {isCloudRunning && rsvpStage && (
            <div className="px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-500/30 text-[11px] text-sky-200 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-300" />
                Step Functions Stage: <strong className="text-white">{rsvpStage}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  cancelCloudRsvpRepair();
                  setIsCloudRunning(false);
                }}
                className="px-2 py-0.5 rounded bg-white/[0.1] hover:bg-white/[0.2] text-[10.5px] font-semibold text-zinc-100 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
          {!isCloudRunning && lastExecutionArn && (
            <div className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[10.5px] font-mono text-emerald-300 flex items-center justify-between gap-2">
              <span className="truncate" title={lastExecutionArn}>
                Last StepFn: {lastExecutionArn}
              </span>
              {lastExecutionMs !== null && (
                <span className="shrink-0 tabular-nums font-semibold">{lastExecutionMs}ms</span>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <span className="text-[11px] text-zinc-500">
              {cloudPlanId && isCloudViewOnly
                ? 'Shared View-Only plan — click "Save as My Copy" in TopBar Cloud menu before cloud repair'
                : apiEndpoint
                ? 'Step Functions async endpoint connected'
                : 'Configure Cloud endpoint in TopBar for AWS Step Functions'}
            </span>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={editableEntries.length === 0 || isCloudRunning}
                onClick={handleAddToOverflow}
                className="px-3 py-2 rounded-xl text-xs font-medium bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-zinc-200 flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-[#E5B869]" />
                Add to Overflow Dock
              </button>

              <button
                type="button"
                disabled={editableEntries.length === 0 || !canRepair || isCloudRunning}
                onClick={handleAddAndRepair}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-zinc-100 flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5 text-rose-400" />
                Local Repair
              </button>

              <button
                type="button"
                disabled={
                  editableEntries.length === 0 ||
                  !canRepair ||
                  !apiEndpoint ||
                  isCloudRunning ||
                  Boolean(cloudPlanId && isCloudViewOnly)
                }
                onClick={handleCloudStepFunctionsRepair}
                title={
                  cloudPlanId && isCloudViewOnly
                    ? 'Fork this shared plan via "Save as My Copy" in TopBar first'
                    : apiEndpoint
                    ? 'Execute ParseAndValidateRsvp -> Choice -> ThermalRepairAndPersist via AWS Step Functions'
                    : 'Set LocalStack or AWS API Gateway URL in the TopBar Cloud menu first'
                }
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-rose-500 hover:bg-rose-600 text-white shadow-sm flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                {isCloudRunning ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Cloud className="w-3.5 h-3.5" />
                )}
                {isCloudRunning
                  ? rsvpStage || 'Running Workflow...'
                  : 'AWS Step Functions Repair'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
