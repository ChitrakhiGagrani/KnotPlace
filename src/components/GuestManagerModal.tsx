import React, { useMemo, useState } from 'react';
import {
  Accessibility,
  Crown,
  HeartHandshake,
  MessageSquarePlus,
  Plus,
  Search,
  Sparkles,
  Swords,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useGuestStore } from '../store/guestStore';
import { GuestSide, GuestTag } from '../types/guests';

const TAG_META: Array<{ id: GuestTag; label: string; badgeClass: string }> = [
  { id: 'elderly', label: 'Elderly', badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-400/30' },
  {
    id: 'wheelchair',
    label: 'Wheelchair',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
  },
  { id: 'vip', label: 'VIP', badgeClass: 'bg-[#E5B869]/15 text-[#E5B869] border-[#E5B869]/35' },
  { id: 'youth', label: 'Youth', badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-400/30' },
];

export const GuestManagerModal: React.FC = () => {
  const isOpen = useGuestStore((s) => s.isGuestModalOpen);
  const groups = useGuestStore((s) => s.groups);
  const guests = useGuestStore((s) => s.guests);
  const assignments = useGuestStore((s) => s.assignments);

  const setGuestModalOpen = useGuestStore((s) => s.setGuestModalOpen);
  const setQuickRsvpOpen = useGuestStore((s) => s.setQuickRsvpOpen);
  const loadDemo400Guests = useGuestStore((s) => s.loadDemo400Guests);
  const clearGuests = useGuestStore((s) => s.clearGuests);
  const addGroupWithGuests = useGuestStore((s) => s.addGroupWithGuests);
  const setGroupTags = useGuestStore((s) => s.setGroupTags);
  const toggleGroupRivalry = useGuestStore((s) => s.toggleGroupRivalry);
  const deleteGroup = useGuestStore((s) => s.deleteGroup);

  const [search, setSearch] = useState('');
  const [filterTag, setFilterTag] = useState<'all' | GuestTag | 'rivals'>('all');

  // New Group Form
  const [newName, setNewName] = useState('');
  const [newSide, setNewSide] = useState<GuestSide>('bride');
  const [newSize, setNewSize] = useState(4);
  const [newTags, setNewTags] = useState<GuestTag[]>([]);
  const [newRivalId, setNewRivalId] = useState('');

  const groupCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const g of guests) {
      map.set(g.familyGroupId, (map.get(g.familyGroupId) || 0) + 1);
    }
    return map;
  }, [guests]);

  const stats = useMemo(() => {
    let elderly = 0;
    let wheelchair = 0;
    let vip = 0;
    let youth = 0;
    for (const g of guests) {
      if (g.tags.includes('elderly')) elderly++;
      if (g.tags.includes('wheelchair')) wheelchair++;
      if (g.tags.includes('vip')) vip++;
      if (g.tags.includes('youth')) youth++;
    }
    const seated = Object.values(assignments).reduce((a, b) => a + b.length, 0);
    const rivalLinks =
      groups.reduce((acc, grp) => acc + grp.separateFromGroupIds.length, 0) / 2;
    return { elderly, wheelchair, vip, youth, seated, rivalLinks };
  }, [guests, groups, assignments]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groups.filter((grp) => {
      if (filterTag === 'rivals' && grp.separateFromGroupIds.length === 0) return false;
      if (
        filterTag !== 'all' &&
        filterTag !== 'rivals' &&
        !grp.tags.includes(filterTag)
      ) {
        return false;
      }
      if (!q) return true;
      if (grp.name.toLowerCase().includes(q)) return true;
      return guests.some(
        (gst) => gst.familyGroupId === grp.id && gst.name.toLowerCase().includes(q)
      );
    });
  }, [groups, guests, search, filterTag]);

  if (!isOpen) return null;

  const handleAddGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    addGroupWithGuests({
      name: newName,
      side: newSide,
      size: newSize,
      tags: newTags,
      separateFromGroupIds: newRivalId ? [newRivalId] : [],
    });
    setNewName('');
    setNewTags([]);
    setNewRivalId('');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => setGuestModalOpen(false)}
    >
      <div
        className="bg-[#11141C]/98 backdrop-blur-xl rounded-2xl shadow-2xl border border-white/[0.1] w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3 bg-white/[0.02]">
          <div>
            <h2 className="text-[15px] font-semibold text-zinc-100 flex items-center gap-2">
              <Users className="w-4 h-4 text-[#E5B869]" />
              Guest Roster & Constraint Rules
              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-white/[0.06] border border-white/[0.08] text-zinc-200 tabular-nums">
                {guests.length} Guests • {groups.length} Groups
              </span>
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Manage family groups, accessibility/warmth tags, and separation rules before running Auto-Seat.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setGuestModalOpen(false);
                setQuickRsvpOpen(true);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-zinc-200 transition-colors cursor-pointer"
            >
              <MessageSquarePlus className="w-3.5 h-3.5 text-[#E5B869]" />
              + Quick RSVP
            </button>
            <button
              type="button"
              onClick={loadDemo400Guests}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#E5B869] hover:bg-[#efc87e] text-[#090B10] transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Load 400 Demo Guests
            </button>
            {guests.length > 0 && (
              <button
                type="button"
                onClick={clearGuests}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/[0.04] border border-white/[0.08] text-zinc-400 hover:text-rose-400 hover:border-rose-500/30 hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() => setGuestModalOpen(false)}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Summary Stat Strip */}
        <div className="px-5 py-2.5 border-b border-white/[0.08] bg-[#0D1017]/80 flex items-center gap-2.5 flex-wrap text-xs">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-300 border border-amber-400/20 font-medium tabular-nums">
            <HeartHandshake className="w-3.5 h-3.5 text-amber-400" /> {stats.elderly} Elderly
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-300 border border-sky-400/20 font-medium tabular-nums">
            <Accessibility className="w-3.5 h-3.5 text-sky-400" /> {stats.wheelchair} Wheelchair
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E5B869]/10 text-[#E5B869] border border-[#E5B869]/25 font-medium tabular-nums">
            <Crown className="w-3.5 h-3.5 text-[#E5B869]" /> {stats.vip} VIP
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-300 border border-indigo-400/20 font-medium tabular-nums">
            {stats.youth} Youth
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-300 border border-rose-400/20 font-medium tabular-nums">
            <Swords className="w-3.5 h-3.5 text-rose-400" /> {Math.round(stats.rivalLinks)} Rival Pairs
          </span>
          <span className="ml-auto font-semibold text-zinc-300 tabular-nums">
            Seated: {stats.seated}/{guests.length}
          </span>
        </div>

        {/* Add New Family Form */}
        <form
          onSubmit={handleAddGroup}
          className="px-5 py-3 border-b border-white/[0.08] bg-white/[0.015] flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            placeholder="New family / group name..."
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="flex-1 min-w-[170px] px-2.5 py-1.5 text-xs bg-white/[0.04] border border-white/[0.1] rounded-lg text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-[#E5B869]/50"
          />
          <select
            value={newSide}
            onChange={(e) => setNewSide(e.target.value as GuestSide)}
            className="px-2 py-1.5 text-xs bg-[#161A24] border border-white/[0.1] rounded-lg text-zinc-200 focus:outline-none focus:border-[#E5B869]/50"
          >
            <option value="bride">Bride Side</option>
            <option value="groom">Groom Side</option>
            <option value="mutual">Mutual</option>
          </select>
          <div className="flex items-center gap-1 bg-white/[0.04] border border-white/[0.1] rounded-lg px-2 py-1">
            <span className="text-[11px] text-zinc-400">Seats:</span>
            <input
              type="number"
              min={1}
              max={12}
              value={newSize}
              onChange={(e) => setNewSize(Number(e.target.value) || 1)}
              className="w-10 text-xs font-semibold text-center text-zinc-100 bg-transparent focus:outline-none tabular-nums"
            />
          </div>
          <div className="flex items-center gap-1">
            {TAG_META.map((t) => {
              const active = newTags.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() =>
                    setNewTags((prev) =>
                      prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                    )
                  }
                  className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                    active
                      ? t.badgeClass
                      : 'bg-white/[0.03] text-zinc-400 border-white/[0.08] hover:text-zinc-200'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
          {groups.length > 0 && (
            <select
              value={newRivalId}
              onChange={(e) => setNewRivalId(e.target.value)}
              className="px-2 py-1.5 text-xs bg-[#161A24] border border-white/[0.1] rounded-lg text-zinc-200 max-w-[160px] focus:outline-none focus:border-[#E5B869]/50"
            >
              <option value="">No Rivalry...</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  Keep away: {g.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="submit"
            disabled={!newName.trim()}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-zinc-100 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#E5B869]" /> Add Group
          </button>
        </form>

        {/* Search & Tag Filters */}
        <div className="px-5 py-2.5 border-b border-white/[0.08] flex flex-wrap items-center gap-2 bg-[#0D1017]/60">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search families or guests..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white/[0.04] border border-white/[0.08] rounded-lg text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-[#E5B869]/50"
            />
          </div>
          <div className="flex items-center gap-1">
            {(['all', 'elderly', 'wheelchair', 'vip', 'youth', 'rivals'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilterTag(f)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium capitalize cursor-pointer border transition-colors ${
                  filterTag === f
                    ? 'bg-[#E5B869]/15 text-[#E5B869] border-[#E5B869]/40'
                    : 'bg-white/[0.03] text-zinc-400 border-white/[0.08] hover:bg-white/[0.06] hover:text-zinc-200'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {/* Groups List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2 bg-[#090B10]/60">
          {filteredGroups.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm font-medium text-zinc-400">
                {guests.length === 0
                  ? 'No guests loaded yet'
                  : 'No groups match your search filter'}
              </p>
              {guests.length === 0 && (
                <button
                  type="button"
                  onClick={loadDemo400Guests}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#E5B869] hover:bg-[#efc87e] text-[#090B10] shadow-sm transition-colors cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  Load 400 Demo Indian Wedding Guests
                </button>
              )}
            </div>
          ) : (
            filteredGroups.map((grp) => {
              const cnt = groupCounts.get(grp.id) || 0;
              return (
                <div
                  key={grp.id}
                  className="bg-white/[0.025] hover:bg-white/[0.04] rounded-xl border border-white/[0.07] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 transition-colors"
                >
                  <div className="min-w-[190px]">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-zinc-100">{grp.name}</span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-white/[0.06] text-zinc-300 tabular-nums">
                        {cnt} guests
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium capitalize ${
                          grp.side === 'bride'
                            ? 'bg-pink-500/15 text-pink-300 border border-pink-400/20'
                            : grp.side === 'groom'
                            ? 'bg-teal-500/15 text-teal-300 border border-teal-400/20'
                            : 'bg-white/[0.06] text-zinc-400'
                        }`}
                      >
                        {grp.side}
                      </span>
                    </div>

                    {grp.separateFromGroupIds.length > 0 && (
                      <div className="flex items-center gap-1 flex-wrap mt-1">
                        <Swords className="w-3 h-3 text-rose-400" />
                        <span className="text-[10px] font-medium text-rose-300">
                          Separate from:
                        </span>
                        {grp.separateFromGroupIds.map((rid) => {
                          const rName = groups.find((x) => x.id === rid)?.name || rid;
                          return (
                            <button
                              key={rid}
                              type="button"
                              onClick={() => toggleGroupRivalry(grp.id, rid)}
                              title="Click to remove rivalry"
                              className="px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-[10px] text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                            >
                              {rName} ×
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Interactive Tags + Add Rivalry + Delete */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {TAG_META.map((t) => {
                      const active = grp.tags.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            const next = active
                              ? grp.tags.filter((x) => x !== t.id)
                              : [...grp.tags.filter((x) => x !== 'regular'), t.id];
                            setGroupTags(grp.id, next);
                          }}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer transition-colors ${
                            active
                              ? t.badgeClass
                              : 'bg-white/[0.03] text-zinc-500 border-white/[0.07] hover:text-zinc-200'
                          }`}
                        >
                          {t.label}
                        </button>
                      );
                    })}

                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) {
                          toggleGroupRivalry(grp.id, e.target.value);
                          e.target.value = '';
                        }
                      }}
                      className="px-1.5 py-0.5 text-[10px] bg-[#161A24] border border-white/[0.08] rounded-md text-zinc-300 max-w-[120px] focus:outline-none"
                    >
                      <option value="">+ Rivalry...</option>
                      {groups
                        .filter(
                          (other) =>
                            other.id !== grp.id &&
                            !grp.separateFromGroupIds.includes(other.id)
                        )
                        .map((other) => (
                          <option key={other.id} value={other.id}>
                            {other.name}
                          </option>
                        ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => deleteGroup(grp.id)}
                      title="Delete group"
                      className="p-1 rounded text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
