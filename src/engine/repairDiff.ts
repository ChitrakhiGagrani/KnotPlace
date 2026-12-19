import {
  Guest,
  GuestGroup,
  RelocationMove,
  RepairDiffSummary,
  TableCapacityExpansion,
} from '../types/guests';
import { Table } from '../types/venue';

export interface ComputeRepairDiffInput {
  prevAssignments: Record<string, string[]>;
  nextAssignments: Record<string, string[]>;
  tables: Table[];
  groups: GuestGroup[];
  guests: Guest[];
  solveTimeMs: number;
  violationsBefore?: number;
  violationsAfter: number;
  addedRsvpGroupIds?: string[];
  expandedTables?: TableCapacityExpansion[];
}

/**
 * Computes per-group table relocations and overall seating stability % between
 * before-repair and after-repair seat assignments. Shared by guestStore and AWS Lambda.
 */
export function computeRepairDiffSummary(input: ComputeRepairDiffInput): RepairDiffSummary {
  const {
    prevAssignments,
    nextAssignments,
    tables,
    groups,
    guests,
    solveTimeMs,
    violationsBefore,
    violationsAfter,
    addedRsvpGroupIds,
    expandedTables,
  } = input;

  const rsvpSet = new Set(addedRsvpGroupIds ?? []);
  const prevGuestTbl = new Map<string, string>();
  for (const [tid, list] of Object.entries(prevAssignments)) {
    for (const gid of list) prevGuestTbl.set(gid, tid);
  }
  const nextGuestTbl = new Map<string, string>();
  for (const [tid, list] of Object.entries(nextAssignments)) {
    for (const gid of list) nextGuestTbl.set(gid, tid);
  }

  const tblLabelById = new Map(tables.map((t) => [t.id, t.label]));
  const grpById = new Map(groups.map((g) => [g.id, g]));

  let stayedCount = 0;
  let previouslySeatedCount = 0;
  let seatedCount = 0;
  const moveMap = new Map<string, RelocationMove>();

  for (const gst of guests) {
    const fromId = prevGuestTbl.get(gst.id) ?? null;
    const toId = nextGuestTbl.get(gst.id) ?? null;

    if (fromId !== null) previouslySeatedCount++;
    if (toId !== null) seatedCount++;

    // Only previously seated guests staying on the exact same table count toward stability.
    if (fromId !== null && fromId === toId) {
      stayedCount++;
    } else if (fromId !== toId) {
      const isNewRsvp = fromId === null && rsvpSet.has(gst.familyGroupId);
      const fromLabel = fromId
        ? tblLabelById.get(fromId) ?? 'Removed Table'
        : isNewRsvp
        ? 'New RSVP'
        : 'Overflow';
      const toLabel = toId ? tblLabelById.get(toId) ?? 'Table' : 'Overflow';
      const grp = grpById.get(gst.familyGroupId);
      const groupName = grp?.name ?? gst.name;
      const key = `${gst.familyGroupId}|${fromLabel}|${toLabel}`;
      const existing = moveMap.get(key);
      if (existing) {
        existing.guestCount += 1;
      } else {
        moveMap.set(key, {
          groupId: gst.familyGroupId,
          groupName,
          guestCount: 1,
          fromTableLabel: fromLabel,
          toTableLabel: toLabel,
          ...(isNewRsvp ? { isNewRsvp: true } : {}),
        });
      }
    }
  }

  const isInitialSeating = previouslySeatedCount === 0;
  const stabilityPct = isInitialSeating
    ? 100
    : Math.round((stayedCount / previouslySeatedCount) * 100);

  const movePriority = (m: RelocationMove): number => {
    if (m.isNewRsvp && m.toTableLabel !== 'Overflow') return 0;
    if (
      m.fromTableLabel !== 'Overflow' &&
      m.fromTableLabel !== 'New RSVP' &&
      m.toTableLabel !== 'Overflow'
    ) {
      return 1;
    }
    if (m.toTableLabel !== 'Overflow') return 2;
    return 3;
  };

  const moves = Array.from(moveMap.values()).sort(
    (a, b) => movePriority(a) - movePriority(b) || b.guestCount - a.guestCount
  );

  return {
    solveTimeMs,
    violationsBefore: violationsBefore ?? violationsAfter,
    violationsAfter,
    stabilityPct,
    stayedCount,
    previouslySeatedCount,
    seatedCount,
    totalGuests: guests.length,
    isInitialSeating,
    ...(expandedTables && expandedTables.length > 0 ? { expandedTables } : {}),
    moves,
  };
}
