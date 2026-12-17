import { Guest, GuestGroup, RelocationMove, RepairDiffSummary } from '../types/guests';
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
  } = input;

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
  const moveMap = new Map<string, RelocationMove>();

  for (const gst of guests) {
    const fromId = prevGuestTbl.get(gst.id) ?? null;
    const toId = nextGuestTbl.get(gst.id) ?? null;
    if (fromId === toId) {
      stayedCount++;
    } else {
      const fromLabel = fromId ? (tblLabelById.get(fromId) ?? 'Removed Table') : 'Overflow';
      const toLabel = toId ? (tblLabelById.get(toId) ?? 'Table') : 'Overflow';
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
        });
      }
    }
  }

  const stabilityPct =
    guests.length === 0 ? 100 : Math.round((stayedCount / guests.length) * 100);

  return {
    solveTimeMs,
    violationsBefore: violationsBefore ?? violationsAfter,
    violationsAfter,
    stabilityPct,
    stayedCount,
    totalGuests: guests.length,
    moves: Array.from(moveMap.values()),
  };
}
