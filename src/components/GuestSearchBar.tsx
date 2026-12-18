import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, Search, X } from 'lucide-react';
import { useVenueStore } from '../store/venueStore';
import { useGuestStore } from '../store/guestStore';
import { GuestTag } from '../types/guests';

interface SearchResultItem {
  key: string;
  title: string;
  subtitle: string;
  tags: GuestTag[];
  tableId: string | null;
  tableLabel: string | null;
  groupId: string;
}

const TAG_CHIP: Record<GuestTag, string> = {
  wheelchair: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  elderly: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  vip: 'bg-[#E5B869]/15 text-[#E5B869] border-[#E5B869]/35',
  youth: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  regular: 'bg-white/[0.06] text-zinc-400 border-white/[0.08]',
};

export const GuestSearchBar: React.FC = () => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  const tables = useVenueStore((s) => s.venue.tables);
  const selectSingle = useVenueStore((s) => s.selectSingle);

  const guests = useGuestStore((s) => s.guests);
  const groups = useGuestStore((s) => s.groups);
  const assignments = useGuestStore((s) => s.assignments);
  const triggerTableSpotlight = useGuestStore((s) => s.triggerTableSpotlight);
  const setConflictDrawerOpen = useGuestStore((s) => s.setConflictDrawerOpen);
  const setHighlightOverflowGroupId = useGuestStore((s) => s.setHighlightOverflowGroupId);

  const isMac =
    typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/i.test(navigator.platform);

  // Ctrl+K / Cmd+K or '/' keyboard shortcut opens centered Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
      } else if (!inField && e.key === '/') {
        e.preventDefault();
        setOpen(true);
      } else if (e.key === 'Escape' && open) {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      const t = setTimeout(() => inputRef.current?.focus(), 20);
      return () => clearTimeout(t);
    }
  }, [open]);

  const results = useMemo<SearchResultItem[]>(() => {
    const q = query.trim().toLowerCase();
    if (guests.length === 0) return [];

    const tableById = new Map(tables.map((t) => [t.id, t]));
    const guestTableMap = new Map<string, { id: string; label: string }>();
    for (const [tid, gIds] of Object.entries(assignments)) {
      const tbl = tableById.get(tid);
      if (!tbl) continue;
      for (const gid of gIds) guestTableMap.set(gid, { id: tbl.id, label: tbl.label });
    }

    const groupById = new Map(groups.map((g) => [g.id, g]));
    const matches: SearchResultItem[] = [];

    for (const grp of groups) {
      const members = guests.filter((g) => g.familyGroupId === grp.id);
      if (members.length === 0) continue;
      const firstSeat = guestTableMap.get(members[0].id);
      const grpText = `${grp.name} ${grp.side} ${grp.tags.join(' ')} ${firstSeat?.label ?? 'overflow'}`.toLowerCase();
      if (!q || grpText.includes(q)) {
        matches.push({
          key: `grp-${grp.id}`,
          title: `${grp.name} (${members.length})`,
          subtitle: `${grp.side.toUpperCase()} side family`,
          tags: grp.tags.filter((t) => t !== 'regular'),
          tableId: firstSeat?.id ?? null,
          tableLabel: firstSeat?.label ?? null,
          groupId: grp.id,
        });
      }
      if (matches.length >= 10) return matches;
    }

    if (!q) return matches;

    for (const gst of guests) {
      const grp = groupById.get(gst.familyGroupId);
      const seat = guestTableMap.get(gst.id);
      const haystack = `${gst.name} ${grp?.name ?? ''} ${gst.tags.join(' ')} ${seat?.label ?? 'overflow'}`.toLowerCase();
      if (haystack.includes(q)) {
        matches.push({
          key: `gst-${gst.id}`,
          title: gst.name,
          subtitle: grp?.name ?? 'Guest',
          tags: gst.tags.filter((t) => t !== 'regular'),
          tableId: seat?.id ?? null,
          tableLabel: seat?.label ?? null,
          groupId: gst.familyGroupId,
        });
      }
      if (matches.length >= 10) break;
    }

    return matches;
  }, [query, guests, groups, tables, assignments]);

  const handleSelectResult = (item: SearchResultItem) => {
    setOpen(false);
    if (item.tableId) {
      selectSingle({ kind: 'table', id: item.tableId });
      triggerTableSpotlight(item.tableId);
      setHighlightOverflowGroupId(null);
    } else {
      setHighlightOverflowGroupId(item.groupId);
      setConflictDrawerOpen(true, 'overflow');
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Search guests, families, tables, or tags (Ctrl+K)"
        className="w-32 min-[1360px]:w-36 min-[1440px]:w-44 min-w-0 h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-zinc-400 flex items-center justify-between gap-1.5 transition-colors cursor-pointer shrink"
      >
        <span className="flex items-center gap-2 truncate">
          <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          <span className="truncate">Search...</span>
        </span>
        <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/[0.08] text-[10px] font-mono text-zinc-400 shrink-0">
          {isMac ? '⌘K' : 'Ctrl+K'}
        </kbd>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-start justify-center pt-20 p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-[#11141C]/95 backdrop-blur-xl rounded-2xl border border-white/[0.1] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3.5 py-3 border-b border-white/[0.08] flex items-center gap-2.5">
              <Search className="w-4 h-4 text-[#E5B869] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search guest name, family, table (T-07), or tag (VIP, Elderly)..."
                className="flex-1 bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                  className="text-zinc-400 hover:text-zinc-200 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/[0.08] text-[10px] font-mono text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                ESC
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto py-1.5">
              {guests.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-zinc-500">
                  No guests loaded yet. Click Seated 0/0 or + Quick RSVP to add guests.
                </div>
              ) : results.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-zinc-500">
                  No matching guests, families, or tables for &ldquo;{query}&rdquo;.
                </div>
              ) : (
                results.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleSelectResult(item)}
                    className="w-full px-4 py-2.5 text-left hover:bg-white/[0.06] flex items-center justify-between gap-3 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-100 truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                        {item.subtitle}
                      </div>
                      {item.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {item.tags.map((t) => (
                            <span
                              key={t}
                              className={`px-1.5 py-0.2 rounded text-[9.5px] font-semibold uppercase border ${TAG_CHIP[t]}`}
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <span
                      className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums border ${
                        item.tableLabel
                          ? 'bg-white/[0.06] border-white/[0.1] text-[#E5B869]'
                          : 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                      }`}
                    >
                      <MapPin className="w-3 h-3" />
                      {item.tableLabel ?? 'Overflow'}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
