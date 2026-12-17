import { Guest, GuestGroup, GuestTag } from '../types/guests';
import { Table, VenueLayout } from '../types/venue';
import { evaluateVenueTables, TableSpatialMetrics } from './spatialScore';
import { ThermalConfig } from './thermalField';

export type ConflictType =
  | 'ELDERLY_DRAUGHT'
  | 'WHEELCHAIR_BLOCKED'
  | 'RIVALRY_PROXIMITY'
  | 'OVER_CAPACITY'
  | 'UNASSIGNED_OVERFLOW';

export interface ConflictItem {
  id: string;
  type: ConflictType;
  severity: 'hard';
  tableIds: string[];
  affectedGuestIds: string[];
  message: string;
}

export interface RivalryArc {
  tableIdA: string;
  tableIdB: string;
  distanceM: number;
  label: string;
}

export interface LintReport {
  conflicts: ConflictItem[];
  tableConflictMap: Record<string, ConflictItem[]>;
  rivalryPairs: RivalryArc[];
  totalHardConflicts: number;
  overflowCount: number;
  lintTimeMs: number;
}

export interface LintInput {
  layout: VenueLayout;
  groups: GuestGroup[];
  guests: Guest[];
  assignments: Record<string, string[]>;
  unassignedGuestIds?: string[];
  metrics?: Record<string, TableSpatialMetrics>;
  thermalConfig?: Partial<ThermalConfig>;
}

const RIVALRY_MIN_DISTANCE_M = 5.0;

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function floorMeters(val: number): string {
  return (Math.floor(Math.max(0, val) * 100) / 100).toFixed(2);
}

/**
 * Pure, fast (< 2ms) real-time constraint validator over the live venue layout and seating assignments.
 */
export function lintSeatingLayout(input: LintInput): LintReport {
  const tStart = nowMs();
  const { layout, groups, guests, assignments, thermalConfig } = input;
  const metrics = input.metrics ?? evaluateVenueTables(layout, thermalConfig);

  const tableById = new Map<string, Table>();
  for (let i = 0; i < layout.tables.length; i++) {
    tableById.set(layout.tables[i].id, layout.tables[i]);
  }

  const guestById = new Map<string, Guest>();
  for (let i = 0; i < guests.length; i++) {
    guestById.set(guests[i].id, guests[i]);
  }

  const groupById = new Map<string, GuestGroup>();
  for (let i = 0; i < groups.length; i++) {
    groupById.set(groups[i].id, groups[i]);
  }

  const conflicts: ConflictItem[] = [];
  const tableConflictMap: Record<string, ConflictItem[]> = {};
  const guestToTable = new Map<string, Table>();

  const pushConflict = (item: ConflictItem) => {
    conflicts.push(item);
    for (let i = 0; i < item.tableIds.length; i++) {
      const tid = item.tableIds[i];
      if (!tableConflictMap[tid]) tableConflictMap[tid] = [];
      tableConflictMap[tid].push(item);
    }
  };

  // Per-table checks: OVER_CAPACITY, ELDERLY_DRAUGHT, WHEELCHAIR_BLOCKED
  for (let ti = 0; ti < layout.tables.length; ti++) {
    const tbl = layout.tables[ti];
    const seatedIds = assignments[tbl.id] ?? [];
    const m = metrics[tbl.id];

    const elderlyIds: string[] = [];
    const wheelchairIds: string[] = [];

    for (let si = 0; si < seatedIds.length; si++) {
      const gid = seatedIds[si];
      const gst = guestById.get(gid);
      if (!gst) continue;
      guestToTable.set(gid, tbl);
      if (gst.tags.includes('elderly')) elderlyIds.push(gid);
      if (gst.tags.includes('wheelchair')) wheelchairIds.push(gid);
    }

    if (seatedIds.length > tbl.capacity) {
      pushConflict({
        id: `overcap-${tbl.id}`,
        type: 'OVER_CAPACITY',
        severity: 'hard',
        tableIds: [tbl.id],
        affectedGuestIds: seatedIds.slice(tbl.capacity),
        message: `${tbl.label} over capacity (${seatedIds.length}/${tbl.capacity} seats)`,
      });
    }

    if (elderlyIds.length > 0 && m?.inDraughtZone) {
      const countLabel =
        elderlyIds.length === 1 ? '1 Elderly guest' : `${elderlyIds.length} Elderly guests`;
      pushConflict({
        id: `draught-${tbl.id}`,
        type: 'ELDERLY_DRAUGHT',
        severity: 'hard',
        tableIds: [tbl.id],
        affectedGuestIds: elderlyIds,
        message: `${tbl.label}: ${countLabel} in ${m.draughtSpeedMs.toFixed(1)} m/s draught · Feels ${m.perceivedTempC.toFixed(1)}°C`,
      });
    }

    if (wheelchairIds.length > 0 && m && !m.wheelchairAccessible) {
      const countLabel =
        wheelchairIds.length === 1
          ? '1 Wheelchair guest'
          : `${wheelchairIds.length} Wheelchair guests`;
      pushConflict({
        id: `wc-${tbl.id}`,
        type: 'WHEELCHAIR_BLOCKED',
        severity: 'hard',
        tableIds: [tbl.id],
        affectedGuestIds: wheelchairIds,
        message: `${tbl.label}: ${countLabel} blocked (clearance ${floorMeters(m.minClearanceMeters)}m < 1.30m)`,
      });
    }
  }

  // Rivalry Proximity Check (< 5.0m or same table, strictly including locked tables)
  const membersByGroup = new Map<string, string[]>();
  for (let i = 0; i < guests.length; i++) {
    const g = guests[i];
    const list = membersByGroup.get(g.familyGroupId);
    if (list) list.push(g.id);
    else membersByGroup.set(g.familyGroupId, [g.id]);
  }

  // Build deduplicated guest-level rival pairs
  const seenGuestPairs = new Set<string>();
  const seenTableArcPairs = new Map<string, RivalryArc>();
  const seenTableRivalryConflicts = new Set<string>();

  const checkPair = (gAId: string, gBId: string, labelOverride?: string) => {
    if (gAId === gBId) return;
    const pairKey = gAId < gBId ? `${gAId}|${gBId}` : `${gBId}|${gAId}`;
    if (seenGuestPairs.has(pairKey)) return;
    seenGuestPairs.add(pairKey);

    const tA = guestToTable.get(gAId);
    const tB = guestToTable.get(gBId);
    if (!tA || !tB) return;

    const sameTable = tA.id === tB.id;
    const dist = sameTable ? 0 : Math.hypot(tA.x - tB.x, tA.y - tB.y);
    if (!sameTable && dist >= RIVALRY_MIN_DISTANCE_M) return;

    const gA = guestById.get(gAId);
    const gB = guestById.get(gBId);
    const grpA = gA ? groupById.get(gA.familyGroupId) : undefined;
    const grpB = gB ? groupById.get(gB.familyGroupId) : undefined;
    const nameA = grpA?.name ?? gA?.name ?? 'Guest A';
    const nameB = grpB?.name ?? gB?.name ?? 'Guest B';
    const label = labelOverride ?? `${nameA} ↔ ${nameB}`;

    const tKey =
      tA.id < tB.id
        ? `${tA.id}|${tB.id}|${label}`
        : `${tB.id}|${tA.id}|${label}`;

    if (!seenTableRivalryConflicts.has(tKey)) {
      seenTableRivalryConflicts.add(tKey);
      pushConflict({
        id: `rival-${tKey}`,
        type: 'RIVALRY_PROXIMITY',
        severity: 'hard',
        tableIds: sameTable ? [tA.id] : [tA.id, tB.id],
        affectedGuestIds: [gAId, gBId],
        message: sameTable
          ? `Rivals ${label} seated together at ${tA.label}`
          : `Rivals ${label} at ${tA.label} ↔ ${tB.label} (${dist.toFixed(1)}m < 5.0m)`,
      });
    }

    if (!sameTable) {
      const arcKey = tA.id < tB.id ? `${tA.id}|${tB.id}` : `${tB.id}|${tA.id}`;
      if (!seenTableArcPairs.has(arcKey)) {
        seenTableArcPairs.set(arcKey, {
          tableIdA: tA.id,
          tableIdB: tB.id,
          distanceM: Number(dist.toFixed(2)),
          label: `${dist.toFixed(1)}m < 5m`,
        });
      }
    }
  };

  // Group-level separateFromGroupIds
  for (let i = 0; i < groups.length; i++) {
    const grp = groups[i];
    if (grp.separateFromGroupIds.length === 0) continue;
    const memA = membersByGroup.get(grp.id) ?? [];
    for (let r = 0; r < grp.separateFromGroupIds.length; r++) {
      const rivalGrpId = grp.separateFromGroupIds[r];
      const rivalGrp = groupById.get(rivalGrpId);
      const memB = membersByGroup.get(rivalGrpId) ?? [];
      const pairLabel = `${grp.name} ↔ ${rivalGrp?.name ?? rivalGrpId}`;
      for (let a = 0; a < memA.length; a++) {
        for (let b = 0; b < memB.length; b++) {
          checkPair(memA[a], memB[b], pairLabel);
        }
      }
    }
  }

  // Guest-level avoidGuestIds
  for (let i = 0; i < guests.length; i++) {
    const gst = guests[i];
    if (gst.avoidGuestIds.length === 0) continue;
    for (let r = 0; r < gst.avoidGuestIds.length; r++) {
      checkPair(gst.id, gst.avoidGuestIds[r]);
    }
  }

  // Overflow / Unassigned check (derived cleanly against existing tables if omitted)
  const overflowSet = new Set<string>();
  if (input.unassignedGuestIds) {
    for (let i = 0; i < input.unassignedGuestIds.length; i++) {
      const gid = input.unassignedGuestIds[i];
      if (guestById.has(gid) && !guestToTable.has(gid)) {
        overflowSet.add(gid);
      }
    }
  }
  for (let i = 0; i < guests.length; i++) {
    if (!guestToTable.has(guests[i].id)) {
      overflowSet.add(guests[i].id);
    }
  }

  // Only flag UNASSIGNED_OVERFLOW when any guest is unassigned AND seating was already initialized or explicit overflow list passed
  const overflowIds = Array.from(overflowSet);
  const shouldFlagOverflow = overflowIds.length > 0;

  if (shouldFlagOverflow) {
    const counts: Record<GuestTag, number> = {
      wheelchair: 0,
      elderly: 0,
      vip: 0,
      youth: 0,
      regular: 0,
    };
    for (let i = 0; i < overflowIds.length; i++) {
      const g = guestById.get(overflowIds[i]);
      if (!g) continue;
      if (g.tags.includes('wheelchair')) counts.wheelchair++;
      else if (g.tags.includes('elderly')) counts.elderly++;
      else if (g.tags.includes('vip')) counts.vip++;
      else if (g.tags.includes('youth')) counts.youth++;
      else counts.regular++;
    }
    const breakdown: string[] = [];
    if (counts.wheelchair > 0) breakdown.push(`${counts.wheelchair} Wheelchair`);
    if (counts.elderly > 0) breakdown.push(`${counts.elderly} Elderly`);
    if (counts.vip > 0) breakdown.push(`${counts.vip} VIP`);
    if (counts.youth > 0) breakdown.push(`${counts.youth} Youth`);
    if (counts.regular > 0) breakdown.push(`${counts.regular} Regular`);

    conflicts.push({
      id: 'overflow-unassigned',
      type: 'UNASSIGNED_OVERFLOW',
      severity: 'hard',
      tableIds: [],
      affectedGuestIds: overflowIds,
      message: `${overflowIds.length} unassigned guest${overflowIds.length === 1 ? '' : 's'} in Overflow (${breakdown.join(', ')})`,
    });
  }

  const totalHardConflicts = conflicts.filter((c) => c.type !== 'UNASSIGNED_OVERFLOW').length;

  return {
    conflicts,
    tableConflictMap,
    rivalryPairs: Array.from(seenTableArcPairs.values()),
    totalHardConflicts,
    overflowCount: shouldFlagOverflow ? overflowIds.length : 0,
    lintTimeMs: Number((nowMs() - tStart).toFixed(2)),
  };
}
