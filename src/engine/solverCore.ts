import {
  DEFAULT_SOLVER_WEIGHTS,
  Guest,
  GuestGroup,
  SolverResult,
  SolverWeights,
  TableCapacityExpansion,
} from '../types/guests';
import { VenueLayout } from '../types/venue';
import { evaluateVenueTables, TableSpatialMetrics } from './spatialScore';
import { ThermalConfig } from './thermalField';

export interface SolverInput {
  layout: VenueLayout;
  groups: GuestGroup[];
  guests: Guest[];
  lockedAssignments?: Record<string, string[]>;
  weights?: Partial<SolverWeights>;
  previousAssignments?: Record<string, string[]>;
  stabilityPenaltyPerGuest?: number;
  conflictTableIds?: string[];
  thermalConfig?: Partial<ThermalConfig>;
  seed?: number;
}

export interface SolverOutput {
  assignments: Record<string, string[]>;
  unassignedGuestIds: string[];
  result: SolverResult;
  expandedTables?: TableCapacityExpansion[];
}

const HARD_PENALTY = 10_000;
const UNASSIGNED_WHEELCHAIR = 6_000;
const UNASSIGNED_ELDERLY = 5_000;
const UNASSIGNED_VIP = 4_000;
const UNASSIGNED_REGULAR = 2_000;
const SIDE_CLUSTER_W = 14;

/**
 * Deterministic seeded PRNG (Mulberry32).
 */
function mulberry32(seed = 1337) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Evaluates the exact objective score and hard violation count for a given assignments map.
 */
export function evaluateSolutionObjective(
  input: Pick<
    SolverInput,
    | 'layout'
    | 'groups'
    | 'guests'
    | 'weights'
    | 'previousAssignments'
    | 'stabilityPenaltyPerGuest'
    | 'thermalConfig'
  >,
  assignments: Record<string, string[]>
): { score: number; hardViolations: number } {
  const {
    layout,
    groups,
    guests,
    weights: partialWeights,
    previousAssignments,
    stabilityPenaltyPerGuest = 0,
    thermalConfig,
  } = input;
  const w: SolverWeights = { ...DEFAULT_SOLVER_WEIGHTS, ...(partialWeights ?? {}) };
  const tables = layout.tables;
  const T = tables.length;
  const N = guests.length;
  const G = groups.length;
  const metricsMap = evaluateVenueTables(layout, thermalConfig);

  const tableIdxById = new Map<string, number>();
  tables.forEach((t, i) => tableIdxById.set(t.id, i));
  const groupIdxById = new Map<string, number>();
  groups.forEach((g, i) => groupIdxById.set(g.id, i));
  const guestIdxById = new Map<string, number>();
  guests.forEach((g, i) => guestIdxById.set(g.id, i));

  const guestTable = new Int32Array(N).fill(-1);
  for (const [tblId, gIds] of Object.entries(assignments)) {
    const ti = tableIdxById.get(tblId);
    if (ti === undefined) continue;
    for (const gid of gIds) {
      const gi = guestIdxById.get(gid);
      if (gi !== undefined) guestTable[gi] = ti;
    }
  }

  const prevGuestTable = new Int32Array(N).fill(-1);
  if (previousAssignments && stabilityPenaltyPerGuest > 0) {
    for (const [tblId, gIds] of Object.entries(previousAssignments)) {
      const ti = tableIdxById.get(tblId);
      if (ti === undefined) continue;
      for (const gid of gIds) {
        const gi = guestIdxById.get(gid);
        if (gi !== undefined) prevGuestTable[gi] = ti;
      }
    }
  }

  const groupMembers: number[][] = Array.from({ length: G }, () => []);
  guests.forEach((gst, gi) => {
    const grp = groupIdxById.get(gst.familyGroupId);
    if (grp !== undefined) groupMembers[grp].push(gi);
  });

  const rivalSets: Set<number>[] = Array.from({ length: N }, () => new Set<number>());
  for (let gi = 0; gi < G; gi++) {
    for (const rId of groups[gi].separateFromGroupIds) {
      const rgi = groupIdxById.get(rId);
      if (rgi === undefined || rgi === gi) continue;
      for (const a of groupMembers[gi]) {
        for (const b of groupMembers[rgi]) {
          rivalSets[a].add(b);
          rivalSets[b].add(a);
        }
      }
    }
  }
  for (let i = 0; i < N; i++) {
    for (const avoidId of guests[i].avoidGuestIds) {
      const j = guestIdxById.get(avoidId);
      if (j !== undefined && j !== i) {
        rivalSets[i].add(j);
        rivalSets[j].add(i);
      }
    }
  }

  let score = 0;
  let hardViolations = 0;
  const tableCount = new Int32Array(T);
  const brideCount = new Int32Array(T);
  const groomCount = new Int32Array(T);
  const groupTableCounts = new Int32Array(Math.max(1, G) * T);

  for (let gi = 0; gi < N; gi++) {
    const ti = guestTable[gi];
    const gst = guests[gi];
    const grp = groupIdxById.get(gst.familyGroupId) ?? -1;
    const isW = gst.tags.includes('wheelchair');
    const isE = gst.tags.includes('elderly');
    const isV = gst.tags.includes('vip');
    const isY = gst.tags.includes('youth');

    if (ti < 0) {
      score -= isW
        ? UNASSIGNED_WHEELCHAIR
        : isE
        ? UNASSIGNED_ELDERLY
        : isV
        ? UNASSIGNED_VIP
        : UNASSIGNED_REGULAR;
      continue;
    }

    tableCount[ti]++;
    if (grp >= 0) {
      groupTableCounts[grp * T + ti]++;
      if (groups[grp].side === 'bride') brideCount[ti]++;
      else if (groups[grp].side === 'groom') groomCount[ti]++;
    }

    const m = metricsMap[tables[ti].id];
    if (isE) {
      if (m?.inDraughtZone) {
        hardViolations++;
        score -= HARD_PENALTY;
      }
      score += w.elderlyWarmth * (m?.warmthScore ?? 0) - w.elderlyQuietness * (m?.noiseLevel ?? 0);
    }
    if (isW) {
      if (!m?.wheelchairAccessible) {
        hardViolations++;
        score -= HARD_PENALTY;
      }
      score += w.wheelchairEntrance * (m?.entranceProximity ?? 0);
    }
    if (isV) score += w.vipSightline * (m?.mandapVisibility ?? 0);
    if (isY) score += w.youthDjProximity * (m?.noiseLevel ?? 0);
    if (stabilityPenaltyPerGuest > 0 && prevGuestTable[gi] >= 0 && ti !== prevGuestTable[gi]) {
      score -= stabilityPenaltyPerGuest;
    }

    for (const rj of rivalSets[gi]) {
      if (rj <= gi) continue;
      const tj = guestTable[rj];
      if (tj >= 0) {
        const d = Math.hypot(tables[ti].x - tables[tj].x, tables[ti].y - tables[tj].y);
        if (d <= 5.0) {
          hardViolations++;
          score -= HARD_PENALTY;
        }
      }
    }
  }

  for (let ti = 0; ti < T; ti++) {
    if (tableCount[ti] > tables[ti].capacity) {
      const over = tableCount[ti] - tables[ti].capacity;
      hardViolations += over;
      score -= HARD_PENALTY * over;
    }
    if (brideCount[ti] > 0 && groomCount[ti] === 0) score += SIDE_CLUSTER_W;
    if (groomCount[ti] > 0 && brideCount[ti] === 0) score += SIDE_CLUSTER_W;
  }

  for (let grp = 0; grp < G; grp++) {
    const mems = groupMembers[grp];
    if (mems.length <= 1) continue;
    let tablesUsed = 0;
    let seatedInGrp = 0;
    const base = grp * T;
    for (let ti = 0; ti < T; ti++) {
      const c = groupTableCounts[base + ti];
      if (c > 0) {
        tablesUsed++;
        seatedInGrp += c;
      }
    }
    if (tablesUsed === 1 && seatedInGrp === mems.length) score += w.familyCohesion;
    else if (tablesUsed > 1) score -= w.familyCohesion * (tablesUsed - 1);
  }

  return { score, hardViolations };
}

export function solveSeating(input: SolverInput): SolverOutput {
  const startTime = performance.now();
  const {
    layout,
    groups,
    guests,
    lockedAssignments = {},
    weights: partialWeights,
    previousAssignments,
    stabilityPenaltyPerGuest = 0,
    conflictTableIds = [],
    thermalConfig,
    seed = 1337,
  } = input;

  const w: SolverWeights = { ...DEFAULT_SOLVER_WEIGHTS, ...(partialWeights ?? {}) };
  const tables = layout.tables;
  const T = tables.length;
  const N = guests.length;
  const G = groups.length;

  const assignments: Record<string, string[]> = {};
  for (const t of tables) assignments[t.id] = [];

  if (T === 0 || N === 0) {
    return {
      assignments,
      unassignedGuestIds: guests.map((g) => g.id),
      result: {
        totalScore: 0,
        hardViolations: 0,
        violationDetails: [],
        solveTimeMs: Math.round(performance.now() - startTime),
        seatedCount: 0,
        totalGuests: N,
        elderlyWarmPct: 100,
        familiesIntactPct: 100,
        rivalsSeparated: true,
        summary: T === 0 ? 'Add tables to seat guests.' : 'No guests to seat.',
      },
    };
  }

  const metricsMap: Record<string, TableSpatialMetrics> = evaluateVenueTables(
    layout,
    thermalConfig
  );

  // Precomputed per-table lookups
  const tableIdxById = new Map<string, number>();
  const tCap = new Int32Array(T);
  const tLocked = new Uint8Array(T);
  const tWarmth = new Float64Array(T);
  const tDraught = new Uint8Array(T);
  const tWheelchair = new Uint8Array(T);
  const tMandap = new Float64Array(T);
  const tNoise = new Float64Array(T);
  const tEntrance = new Float64Array(T);

  for (let i = 0; i < T; i++) {
    const tbl = tables[i];
    tableIdxById.set(tbl.id, i);
    tCap[i] = Math.max(0, Math.round(tbl.capacity));
    tLocked[i] = tbl.isLocked ? 1 : 0;
    const m = metricsMap[tbl.id];
    tWarmth[i] = m ? m.warmthScore : 0.5;
    tDraught[i] = m && m.inDraughtZone ? 1 : 0;
    tWheelchair[i] = m && m.wheelchairAccessible ? 1 : 0;
    tMandap[i] = m ? m.mandapVisibility : 0.5;
    tNoise[i] = m ? m.noiseLevel : 0;
    tEntrance[i] = m ? m.entranceProximity : 0.5;
  }

  // T x T Euclidean distance matrix & 5m rivalry neighborhood
  const distMatrix = new Float64Array(T * T);
  const within5m: number[][] = Array.from({ length: T }, () => []);
  for (let i = 0; i < T; i++) {
    for (let j = 0; j < T; j++) {
      const d = Math.hypot(tables[i].x - tables[j].x, tables[i].y - tables[j].y);
      distMatrix[i * T + j] = d;
      if (d <= 5.0) within5m[i].push(j);
    }
  }

  const unlockedTableIds: number[] = [];
  const accessibleTableIds: number[] = [];
  const nonDraughtTableIds: number[] = [];
  for (let i = 0; i < T; i++) {
    if (tLocked[i] || tCap[i] <= 0) continue;
    unlockedTableIds.push(i);
    if (tWheelchair[i]) accessibleTableIds.push(i);
    if (!tDraught[i]) nonDraughtTableIds.push(i);
  }

  // Index groups & guests
  const groupIdxById = new Map<string, number>();
  for (let i = 0; i < G; i++) groupIdxById.set(groups[i].id, i);

  const guestIdxById = new Map<string, number>();
  for (let i = 0; i < N; i++) guestIdxById.set(guests[i].id, i);

  const gGroup = new Int32Array(N);
  const gElderly = new Uint8Array(N);
  const gWheelchair = new Uint8Array(N);
  const gVip = new Uint8Array(N);
  const gYouth = new Uint8Array(N);
  const gSide = new Uint8Array(N);
  const gUnassignedPenalty = new Int32Array(N);
  const prevGuestTable = new Int32Array(N).fill(-1);

  const groupMembers: number[][] = Array.from({ length: G }, () => []);

  for (let i = 0; i < N; i++) {
    const gst = guests[i];
    const gi = groupIdxById.get(gst.familyGroupId) ?? -1;
    gGroup[i] = gi;
    if (gi >= 0) {
      groupMembers[gi].push(i);
      const side = groups[gi].side;
      gSide[i] = side === 'bride' ? 1 : side === 'groom' ? 2 : 0;
    }
    const isW = gst.tags.includes('wheelchair');
    const isE = gst.tags.includes('elderly');
    const isV = gst.tags.includes('vip');
    const isY = gst.tags.includes('youth');
    gWheelchair[i] = isW ? 1 : 0;
    gElderly[i] = isE ? 1 : 0;
    gVip[i] = isV ? 1 : 0;
    gYouth[i] = isY ? 1 : 0;
    gUnassignedPenalty[i] = isW
      ? UNASSIGNED_WHEELCHAIR
      : isE
      ? UNASSIGNED_ELDERLY
      : isV
      ? UNASSIGNED_VIP
      : UNASSIGNED_REGULAR;
  }

  if (previousAssignments && stabilityPenaltyPerGuest > 0) {
    for (const [tblId, gIds] of Object.entries(previousAssignments)) {
      const ti = tableIdxById.get(tblId);
      if (ti === undefined) continue;
      for (const gid of gIds) {
        const gi = guestIdxById.get(gid);
        if (gi !== undefined) prevGuestTable[gi] = ti;
      }
    }
  }

  // Symmetric rival guest graph
  const rivalSets: Set<number>[] = Array.from({ length: N }, () => new Set<number>());
  for (let gi = 0; gi < G; gi++) {
    for (const rId of groups[gi].separateFromGroupIds) {
      const rgi = groupIdxById.get(rId);
      if (rgi === undefined || rgi === gi) continue;
      for (const a of groupMembers[gi]) {
        for (const b of groupMembers[rgi]) {
          rivalSets[a].add(b);
          rivalSets[b].add(a);
        }
      }
    }
  }
  for (let i = 0; i < N; i++) {
    for (const avoidId of guests[i].avoidGuestIds) {
      const j = guestIdxById.get(avoidId);
      if (j !== undefined && j !== i) {
        rivalSets[i].add(j);
        rivalSets[j].add(i);
      }
    }
  }
  const gRivals: number[][] = rivalSets.map((s) => Array.from(s));

  const grpHasWheelchair = new Uint8Array(G);
  const grpHasElderly = new Uint8Array(G);
  const grpHasRivals = new Uint8Array(G);
  const grpHasVip = new Uint8Array(G);
  for (let grp = 0; grp < G; grp++) {
    for (const gi of groupMembers[grp]) {
      if (gWheelchair[gi]) grpHasWheelchair[grp] = 1;
      if (gElderly[gi]) grpHasElderly[grp] = 1;
      if (gRivals[gi].length > 0) grpHasRivals[grp] = 1;
      if (gVip[gi]) grpHasVip[grp] = 1;
    }
  }

  // Active working state (reused across seeds and polish)
  const guestTable = new Int32Array(N).fill(-1);
  const guestFixed = new Uint8Array(N);
  const tableCount = new Int32Array(T);
  const tableBrideCount = new Int32Array(T);
  const tableGroomCount = new Int32Array(T);
  const groupTableCounts = new Int32Array(Math.max(1, G) * T);

  const assignGuestState = (gi: number, ti: number) => {
    const prev = guestTable[gi];
    if (prev === ti) return;
    if (prev >= 0) {
      tableCount[prev]--;
      if (gSide[gi] === 1) tableBrideCount[prev]--;
      else if (gSide[gi] === 2) tableGroomCount[prev]--;
      const grp = gGroup[gi];
      if (grp >= 0) groupTableCounts[grp * T + prev]--;
    }
    guestTable[gi] = ti;
    if (ti >= 0) {
      tableCount[ti]++;
      if (gSide[gi] === 1) tableBrideCount[ti]++;
      else if (gSide[gi] === 2) tableGroomCount[ti]++;
      const grp = gGroup[gi];
      if (grp >= 0) groupTableCounts[grp * T + ti]++;
    }
  };

  // Repair mode scope: lock unaffected clean tables & auto-expand capacity for late RSVPs if needed
  const isRepairMode = Boolean(previousAssignments && stabilityPenaltyPerGuest > 0);
  const hasPreviousSeated =
    isRepairMode && prevGuestTable.some((ti) => ti >= 0 && !tLocked[ti]);
  const repairPinnedTable = new Int32Array(N).fill(-1);
  const expandedTables: TableCapacityExpansion[] = [];
  let searchTableIds = unlockedTableIds;
  let searchAccessibleIds = accessibleTableIds;
  let searchNonDraughtIds = nonDraughtTableIds;

  if (isRepairMode) {
    // Load baseline assignments respecting locked tables & existing caps
    const baselineTable = new Int32Array(N).fill(-1);
    const baseCapCount = new Int32Array(T);
    const baseFixed = new Uint8Array(N);

    for (const [tblId, guestIds] of Object.entries(lockedAssignments)) {
      const ti = tableIdxById.get(tblId);
      if (ti === undefined || !tLocked[ti]) continue;
      for (const gid of guestIds) {
        const gi = guestIdxById.get(gid);
        if (gi === undefined || baseCapCount[ti] >= tCap[ti]) continue;
        baselineTable[gi] = ti;
        baseCapCount[ti]++;
        baseFixed[gi] = 1;
      }
    }

    if (previousAssignments) {
      for (const [tblId, gIds] of Object.entries(previousAssignments)) {
        const ti = tableIdxById.get(tblId);
        if (ti === undefined || tLocked[ti]) continue;
        for (const gid of gIds) {
          const gi = guestIdxById.get(gid);
          if (gi === undefined || baseFixed[gi] || baselineTable[gi] >= 0) continue;
          if (baseCapCount[ti] >= tCap[ti]) continue;
          baselineTable[gi] = ti;
          baseCapCount[ti]++;
        }
      }
    }

    const totalCapacity = tCap.reduce((sum, c) => sum + c, 0);
    const expandedSet = new Set<number>();

    if (N > totalCapacity) {
      let shortfall = N - totalCapacity;
      const unseated: number[] = [];
      for (let gi = 0; gi < N; gi++) {
        if (!baseFixed[gi] && baselineTable[gi] < 0) unseated.push(gi);
      }
      const needW = unseated.some((gi) => gWheelchair[gi] === 1);
      const needE = unseated.some((gi) => gElderly[gi] === 1);
      const needV = unseated.some((gi) => gVip[gi] === 1);

      const unseatedRivalNear = new Set<number>();
      for (const gi of unseated) {
        for (const rj of gRivals[gi]) {
          const rt = baselineTable[rj];
          if (rt >= 0) {
            for (const nt of within5m[rt]) unseatedRivalNear.add(nt);
          }
        }
      }

      const expandRank: Array<{ ti: number; rank: number }> = [];
      for (const ti of unlockedTableIds) {
        if (tCap[ti] >= 12) continue;
        let rank = tWarmth[ti] * 24;
        if (needW) rank += tWheelchair[ti] ? 80 : -90;
        if (needE) rank += tDraught[ti] === 0 ? 60 : -75;
        if (needV) rank += tMandap[ti] * 18;
        if (needW) rank += tEntrance[ti] * 16;
        if (unseatedRivalNear.has(ti)) rank -= 250;
        if (tCap[ti] <= 10) rank += 8;
        expandRank.push({ ti, rank });
      }
      expandRank.sort((a, b) => b.rank - a.rank);

      for (const { ti } of expandRank) {
        if (shortfall <= 0) break;
        const fromCap = tCap[ti];
        const addSeats = Math.min(2, 12 - fromCap, shortfall);
        if (addSeats <= 0) continue;
        tCap[ti] = fromCap + addSeats;
        shortfall -= addSeats;
        expandedSet.add(ti);
        expandedTables.push({
          tableId: tables[ti].id,
          label: tables[ti].label,
          fromCapacity: fromCap,
          toCapacity: tCap[ti],
        });
      }
    }

    if (hasPreviousSeated) {
      const dirtySet = new Set<number>(expandedSet);
      let needsWheelchairDonor = false;
      let needsWarmDonor = false;
      let unassignedCount = 0;

      for (const tid of conflictTableIds) {
        const ti = tableIdxById.get(tid);
        if (ti !== undefined && !tLocked[ti]) dirtySet.add(ti);
      }

      for (let gi = 0; gi < N; gi++) {
        if (baseFixed[gi]) continue;
        const ti = baselineTable[gi];
        if (ti < 0) {
          unassignedCount++;
          if (gWheelchair[gi]) needsWheelchairDonor = true;
          if (gElderly[gi]) needsWarmDonor = true;
          continue;
        }
        if (gElderly[gi] === 1 && tDraught[ti] === 1 && !tLocked[ti]) {
          dirtySet.add(ti);
          needsWarmDonor = true;
        }
        if (gWheelchair[gi] === 1 && tWheelchair[ti] === 0 && !tLocked[ti]) {
          dirtySet.add(ti);
          needsWheelchairDonor = true;
        }
        for (const r of gRivals[gi]) {
          const tj = baselineTable[r];
          if (tj < 0) continue;
          if (ti === tj || distMatrix[ti * T + tj] < 5.0) {
            if (!tLocked[ti]) dirtySet.add(ti);
            if (!tLocked[tj]) dirtySet.add(tj);
          }
        }
      }

      // Only add donor tables when there are violations, expanded tables, or unassigned guests
      if (dirtySet.size > 0 || unassignedCount > 0) {
        const donorCandidates: Array<{ ti: number; rank: number }> = [];
        for (const ti of unlockedTableIds) {
          if (dirtySet.has(ti)) continue;
          let elderlyAtT = 0;
          let wcAtT = 0;
          for (let gi = 0; gi < N; gi++) {
            if (baselineTable[gi] === ti) {
              if (gElderly[gi]) elderlyAtT++;
              if (gWheelchair[gi]) wcAtT++;
            }
          }
          const spare = tCap[ti] - baseCapCount[ti];
          const warmthBonus = tDraught[ti] === 0 ? tWarmth[ti] * (needsWarmDonor ? 22 : 12) : -25;
          const accessBonus = tWheelchair[ti] ? (needsWheelchairDonor ? 24 : 8) : 0;
          const rank = spare * 16 + warmthBonus + accessBonus - elderlyAtT * 12 - wcAtT * 20;
          donorCandidates.push({ ti, rank });
        }
        donorCandidates.sort((a, b) => b.rank - a.rank);

        let dirtySpare = 0;
        let nonExpandedDirty = 0;
        for (const ti of dirtySet) {
          dirtySpare += Math.max(0, tCap[ti] - baseCapCount[ti]);
          if (!expandedSet.has(ti)) nonExpandedDirty++;
        }
        const desiredDonors =
          expandedSet.size > 0 && nonExpandedDirty === 0
            ? 0
            : Math.min(4, Math.max(2, dirtySet.size));
        for (
          let k = 0;
          k < donorCandidates.length && (k < desiredDonors || dirtySpare < unassignedCount);
          k++
        ) {
          const dTi = donorCandidates[k].ti;
          const dSpare = Math.max(0, tCap[dTi] - baseCapCount[dTi]);
          if (k >= desiredDonors && dSpare === 0) continue;
          dirtySet.add(dTi);
          dirtySpare += dSpare;
        }

        // Guarantee at least one feasible accessible/warm table in dirtySet when needed
        if (needsWheelchairDonor && !Array.from(dirtySet).some((ti) => tWheelchair[ti] === 1)) {
          const bestWc = donorCandidates.find((d) => tWheelchair[d.ti] === 1);
          if (bestWc) dirtySet.add(bestWc.ti);
        }
        if (needsWarmDonor && !Array.from(dirtySet).some((ti) => tDraught[ti] === 0)) {
          const bestWarm = donorCandidates.find((d) => tDraught[d.ti] === 0);
          if (bestWarm) dirtySet.add(bestWarm.ti);
        }
      }

      // Freeze all guests seated at clean (non-dirty) unlocked tables
      for (let gi = 0; gi < N; gi++) {
        if (baseFixed[gi]) continue;
        const ti = baselineTable[gi];
        if (ti >= 0 && !tLocked[ti] && !dirtySet.has(ti)) {
          repairPinnedTable[gi] = ti;
        }
      }

      searchTableIds = unlockedTableIds.filter((ti) => dirtySet.has(ti));
      searchAccessibleIds = searchTableIds.filter((ti) => tWheelchair[ti] === 1);
      searchNonDraughtIds = searchTableIds.filter((ti) => tDraught[ti] === 0);
    }
  }

  const resetAllStateWithLocks = () => {
    for (let gi = 0; gi < N; gi++) {
      assignGuestState(gi, -1);
      guestFixed[gi] = 0;
    }
    for (const [tblId, guestIds] of Object.entries(lockedAssignments)) {
      const ti = tableIdxById.get(tblId);
      if (ti === undefined || !tLocked[ti]) continue;
      for (const gid of guestIds) {
        const gi = guestIdxById.get(gid);
        if (gi === undefined || tableCount[ti] >= tCap[ti]) continue;
        assignGuestState(gi, ti);
        guestFixed[gi] = 1;
      }
    }
    if (hasPreviousSeated) {
      for (let gi = 0; gi < N; gi++) {
        const pt = repairPinnedTable[gi];
        if (pt >= 0 && !guestFixed[gi] && tableCount[pt] < tCap[pt]) {
          assignGuestState(gi, pt);
          guestFixed[gi] = 1;
        }
      }
    }
  };

  const isHardFeasibleAtTable = (
    list: number[],
    ti: number,
    ignoreGuests?: Set<number>
  ): boolean => {
    for (let k = 0; k < list.length; k++) {
      const gi = list[k];
      if (gElderly[gi] && tDraught[ti]) return false;
      if (gWheelchair[gi] && !tWheelchair[ti]) return false;
      const rivals = gRivals[gi];
      if (rivals.length > 0) {
        const near = within5m[ti];
        for (let r = 0; r < rivals.length; r++) {
          const rj = rivals[r];
          if (ignoreGuests && ignoreGuests.has(rj)) continue;
          const rTbl = guestTable[rj];
          if (rTbl >= 0 && near.includes(rTbl)) return false;
        }
      }
    }
    return true;
  };

  const guestSoftScoreAt = (gi: number, ti: number): number => {
    if (ti < 0) return -gUnassignedPenalty[gi];
    let s = 0;
    if (gElderly[gi]) {
      s += w.elderlyWarmth * tWarmth[ti] - w.elderlyQuietness * tNoise[ti];
    }
    if (gWheelchair[gi]) {
      s += w.wheelchairEntrance * tEntrance[ti];
    }
    if (gVip[gi]) {
      s += w.vipSightline * tMandap[ti];
    }
    if (gYouth[gi]) {
      s += w.youthDjProximity * tNoise[ti];
    }
    if (stabilityPenaltyPerGuest > 0 && prevGuestTable[gi] >= 0 && ti !== prevGuestTable[gi]) {
      s -= stabilityPenaltyPerGuest;
    }
    return s;
  };

  const computeFullObjective = (): { score: number; hard: number } => {
    let score = 0;
    let hard = 0;

    for (let ti = 0; ti < T; ti++) {
      if (tableCount[ti] > tCap[ti]) {
        const over = tableCount[ti] - tCap[ti];
        hard += over;
        score -= HARD_PENALTY * over;
      }
      if (tableBrideCount[ti] > 0 && tableGroomCount[ti] === 0) score += SIDE_CLUSTER_W;
      if (tableGroomCount[ti] > 0 && tableBrideCount[ti] === 0) score += SIDE_CLUSTER_W;
    }

    for (let gi = 0; gi < N; gi++) {
      const ti = guestTable[gi];
      if (ti < 0) {
        score -= gUnassignedPenalty[gi];
        continue;
      }
      if (gElderly[gi] && tDraught[ti]) {
        hard++;
        score -= HARD_PENALTY;
      }
      if (gWheelchair[gi] && !tWheelchair[ti]) {
        hard++;
        score -= HARD_PENALTY;
      }
      score += guestSoftScoreAt(gi, ti);

      const rivals = gRivals[gi];
      for (let r = 0; r < rivals.length; r++) {
        const rj = rivals[r];
        if (rj <= gi) continue;
        const tj = guestTable[rj];
        if (tj >= 0 && distMatrix[ti * T + tj] <= 5.0) {
          hard++;
          score -= HARD_PENALTY;
        }
      }
    }

    for (let grp = 0; grp < G; grp++) {
      const mems = groupMembers[grp];
      if (mems.length <= 1) continue;
      let tablesUsed = 0;
      let seatedInGrp = 0;
      const base = grp * T;
      for (let ti = 0; ti < T; ti++) {
        const c = groupTableCounts[base + ti];
        if (c > 0) {
          tablesUsed++;
          seatedInGrp += c;
        }
      }
      if (tablesUsed === 1 && seatedInGrp === mems.length) {
        score += w.familyCohesion;
      } else if (tablesUsed > 1) {
        score -= w.familyCohesion * (tablesUsed - 1);
      }
    }

    return { score, hard };
  };

  const computeMoveDelta = (
    listA: number[],
    tA: number,
    tB: number,
    listB: number[] = []
  ): { delta: number; hardDelta: number } => {
    const affectedGroups = new Set<number>();
    const rivalPairs = new Set<number>();
    let before = 0;
    let hardBefore = 0;

    const evalTableSideAndCap = (ti: number): { s: number; h: number } => {
      if (ti < 0) return { s: 0, h: 0 };
      let s = 0;
      let h = 0;
      if (tableCount[ti] > tCap[ti]) {
        h = tableCount[ti] - tCap[ti];
        s -= HARD_PENALTY * h;
      }
      if (tableBrideCount[ti] > 0 && tableGroomCount[ti] === 0) s += SIDE_CLUSTER_W;
      if (tableGroomCount[ti] > 0 && tableBrideCount[ti] === 0) s += SIDE_CLUSTER_W;
      return { s, h };
    };

    const evalGuest = (gi: number, ti: number): { s: number; h: number } => {
      if (ti < 0) return { s: -gUnassignedPenalty[gi], h: 0 };
      let h = 0;
      let s = guestSoftScoreAt(gi, ti);
      if (gElderly[gi] && tDraught[ti]) {
        h++;
        s -= HARD_PENALTY;
      }
      if (gWheelchair[gi] && !tWheelchair[ti]) {
        h++;
        s -= HARD_PENALTY;
      }
      return { s, h };
    };

    const collectMeta = (gi: number) => {
      if (gGroup[gi] >= 0) affectedGroups.add(gGroup[gi]);
      const rivals = gRivals[gi];
      for (let r = 0; r < rivals.length; r++) {
        const rj = rivals[r];
        const a = gi < rj ? gi : rj;
        const b = gi < rj ? rj : gi;
        rivalPairs.add(a * N + b);
      }
    };

    const evalGroup = (grp: number): number => {
      const mems = groupMembers[grp];
      if (mems.length <= 1) return 0;
      let tablesUsed = 0;
      let seatedInGrp = 0;
      const base = grp * T;
      for (let ti = 0; ti < T; ti++) {
        const c = groupTableCounts[base + ti];
        if (c > 0) {
          tablesUsed++;
          seatedInGrp += c;
        }
      }
      if (tablesUsed === 1 && seatedInGrp === mems.length) return w.familyCohesion;
      if (tablesUsed > 1) return -w.familyCohesion * (tablesUsed - 1);
      return 0;
    };

    const tcA1 = evalTableSideAndCap(tA);
    const tcB1 = tB !== tA ? evalTableSideAndCap(tB) : { s: 0, h: 0 };
    before += tcA1.s + tcB1.s;
    hardBefore += tcA1.h + tcB1.h;

    for (const gi of listA) {
      const gRes = evalGuest(gi, tA);
      before += gRes.s;
      hardBefore += gRes.h;
      collectMeta(gi);
    }
    for (const gi of listB) {
      const gRes = evalGuest(gi, tB);
      before += gRes.s;
      hardBefore += gRes.h;
      collectMeta(gi);
    }
    for (const grp of affectedGroups) before += evalGroup(grp);
    for (const key of rivalPairs) {
      const a = Math.floor(key / N);
      const b = key % N;
      const ta = guestTable[a];
      const tb = guestTable[b];
      if (ta >= 0 && tb >= 0 && distMatrix[ta * T + tb] <= 5.0) {
        before -= HARD_PENALTY;
        hardBefore++;
      }
    }

    // Apply move
    for (const gi of listA) assignGuestState(gi, tB);
    for (const gi of listB) assignGuestState(gi, tA);

    let after = 0;
    let hardAfter = 0;
    const tcA2 = evalTableSideAndCap(tA);
    const tcB2 = tB !== tA ? evalTableSideAndCap(tB) : { s: 0, h: 0 };
    after += tcA2.s + tcB2.s;
    hardAfter += tcA2.h + tcB2.h;

    for (const gi of listA) {
      const gRes = evalGuest(gi, tB);
      after += gRes.s;
      hardAfter += gRes.h;
    }
    for (const gi of listB) {
      const gRes = evalGuest(gi, tA);
      after += gRes.s;
      hardAfter += gRes.h;
    }
    for (const grp of affectedGroups) after += evalGroup(grp);
    for (const key of rivalPairs) {
      const a = Math.floor(key / N);
      const b = key % N;
      const ta = guestTable[a];
      const tb = guestTable[b];
      if (ta >= 0 && tb >= 0 && distMatrix[ta * T + tb] <= 5.0) {
        after -= HARD_PENALTY;
        hardAfter++;
      }
    }

    return { delta: after - before, hardDelta: hardAfter - hardBefore };
  };

  const getUnlockedGuestsAtTable = (ti: number): number[] => {
    const out: number[] = [];
    for (let gi = 0; gi < N; gi++) {
      if (guestTable[gi] === ti && !guestFixed[gi]) out.push(gi);
    }
    return out;
  };

  const unlockedGuestIndices: number[] = [];
  const groupPriority = (grp: number): number => {
    let p = 0;
    if (grpHasWheelchair[grp]) p += 40_000;
    if (grpHasElderly[grp]) p += 20_000;
    if (grpHasRivals[grp]) p += 10_000;
    if (grpHasVip[grp]) p += 5_000;
    return p + groupMembers[grp].length * 50;
  };

  const runSingleSeedPipeline = (
    seedValue: number,
    perSeedBudgetMs: number
  ): { guestTable: Int32Array; score: number; hard: number } => {
    const seedStart = performance.now();
    resetAllStateWithLocks();
    const rng = mulberry32(seedValue);

    const isRepairModeRun = Boolean(previousAssignments && stabilityPenaltyPerGuest > 0);

    if (isRepairModeRun && hasPreviousSeated) {
      // Displaced guests = unlocked, unpinned guests (either unassigned or from dirty/donor tables)
      const displaced: number[] = [];
      for (let gi = 0; gi < N; gi++) {
        if (!guestFixed[gi]) displaced.push(gi);
      }

      // Group-aware constraint-first greedy repack of only displaced/unassigned guests
      const displacedByGroup = new Map<number, number[]>();
      for (const gi of displaced) {
        const grp = gGroup[gi];
        if (!displacedByGroup.has(grp)) displacedByGroup.set(grp, []);
        displacedByGroup.get(grp)!.push(gi);
      }
      const chunks = Array.from(displacedByGroup.entries()).sort((a, b) => {
        const pA = a[0] >= 0 ? groupPriority(a[0]) : 0;
        const pB = b[0] >= 0 ? groupPriority(b[0]) : 0;
        return pB - pA;
      });

      const repackChunk = (members: number[]) => {
        const grpIdx = gGroup[members[0]];
        const hasW = members.some((gi) => gWheelchair[gi]);
        const hasE = members.some((gi) => gElderly[gi]);
        const pool = hasW
          ? searchAccessibleIds
          : hasE
          ? searchNonDraughtIds
          : searchTableIds;

        let bestT = -1;
        let bestS = -Infinity;
        for (const ti of pool) {
          if (tCap[ti] - tableCount[ti] < members.length) continue;
          if (!isHardFeasibleAtTable(members, ti)) continue;
          let sc = grpIdx >= 0 ? w.familyCohesion : 0;
          for (const gi of members) sc += guestSoftScoreAt(gi, ti) + gUnassignedPenalty[gi];
          const freeAfter = tCap[ti] - tableCount[ti] - members.length;
          const packBias = freeAfter === 0 ? 14 : freeAfter >= 4 ? 4 : -10;
          if (sc + packBias > bestS) {
            bestS = sc + packBias;
            bestT = ti;
          }
        }
        if (bestT >= 0) {
          for (const gi of members) assignGuestState(gi, bestT);
          return;
        }
        for (const gi of members) {
          const gPool = gWheelchair[gi]
            ? searchAccessibleIds
            : gElderly[gi]
            ? searchNonDraughtIds
            : searchTableIds;
          let bT = -1;
          let bS = -Infinity;
          for (const ti of gPool) {
            if (tableCount[ti] >= tCap[ti]) continue;
            if (!isHardFeasibleAtTable([gi], ti)) continue;
            const sameGrpBonus =
              grpIdx >= 0 && groupTableCounts[grpIdx * T + ti] > 0 ? w.familyCohesion * 0.45 : 0;
            const sc = guestSoftScoreAt(gi, ti) + gUnassignedPenalty[gi] + sameGrpBonus;
            if (sc > bS) {
              bS = sc;
              bT = ti;
            }
          }
          if (bT >= 0) assignGuestState(gi, bT);
        }
      };

      for (const [, members] of chunks) {
        repackChunk(members);
      }
    } else {
      // 1. Score-Guided Greedy Warm Start (full solve)
      const jitter = seedValue === seed ? 0 : 8;
      const orderedGroups = Array.from({ length: G }, (_, i) => i).sort(
        (a, b) => groupPriority(b) - groupPriority(a)
      );

      for (const grpIdx of orderedGroups) {
        const members = groupMembers[grpIdx].filter((gi) => !guestFixed[gi] && guestTable[gi] < 0);
        if (members.length === 0) continue;

        const pool = grpHasWheelchair[grpIdx]
          ? accessibleTableIds
          : grpHasElderly[grpIdx]
          ? nonDraughtTableIds
          : unlockedTableIds;

        let bestTable = -1;
        let bestScore = -Infinity;

        for (const ti of pool) {
          if (tCap[ti] - tableCount[ti] < members.length) continue;
          if (!isHardFeasibleAtTable(members, ti)) continue;

          let sc = w.familyCohesion + (jitter ? (rng() - 0.5) * jitter : 0);
          for (const gi of members) sc += guestSoftScoreAt(gi, ti) + gUnassignedPenalty[gi];
          const side = gSide[members[0]];
          if (side === 1 && tableBrideCount[ti] > 0 && tableGroomCount[ti] === 0) sc += SIDE_CLUSTER_W;
          if (side === 2 && tableGroomCount[ti] > 0 && tableBrideCount[ti] === 0) sc += SIDE_CLUSTER_W;

          const freeAfter = tCap[ti] - tableCount[ti] - members.length;
          const packBias = freeAfter === 0 ? 18 : freeAfter >= 4 ? 6 : -14;
          if (sc + packBias > bestScore) {
            bestScore = sc + packBias;
            bestTable = ti;
          }
        }

        if (bestTable >= 0) {
          for (const gi of members) assignGuestState(gi, bestTable);
        } else {
          for (const gi of members) {
            let bestT = -1;
            let bestS = -Infinity;
            for (const ti of pool) {
              if (tableCount[ti] >= tCap[ti]) continue;
              if (!isHardFeasibleAtTable([gi], ti)) continue;
              const sameGrpBonus = groupTableCounts[grpIdx * T + ti] > 0 ? w.familyCohesion * 0.45 : 0;
              const sc = guestSoftScoreAt(gi, ti) + gUnassignedPenalty[gi] + sameGrpBonus;
              if (sc > bestS) {
                bestS = sc;
                bestT = ti;
              }
            }
            if (bestT >= 0) assignGuestState(gi, bestT);
          }
        }
      }

      for (let gi = 0; gi < N; gi++) {
        if (guestTable[gi] >= 0 || guestFixed[gi]) continue;
        const pool = gWheelchair[gi]
          ? accessibleTableIds
          : gElderly[gi]
          ? nonDraughtTableIds
          : unlockedTableIds;
        let bestT = -1;
        let bestS = -Infinity;
        for (const ti of pool) {
          if (tableCount[ti] >= tCap[ti]) continue;
          if (!isHardFeasibleAtTable([gi], ti)) continue;
          const sc = guestSoftScoreAt(gi, ti) + gUnassignedPenalty[gi];
          if (sc > bestS) {
            bestS = sc;
            bestT = ti;
          }
        }
        if (bestT >= 0) assignGuestState(gi, bestT);
      }
    }

    const initialEval = computeFullObjective();
    let curScore = initialEval.score;
    let curHard = initialEval.hard;
    let bestSeedScore = curScore;
    let bestSeedHard = curHard;
    const bestSeedGuestTable = new Int32Array(guestTable);

    const runTargetedLNS = () => {
      if (searchTableIds.length < 3) return;
      const tableRank: Array<{ ti: number; priority: number }> = [];
      for (const ti of searchTableIds) {
        const mems = getUnlockedGuestsAtTable(ti);
        let util = 0;
        let hasRegularOnVipSeat = false;
        let hasSplit = false;
        const seenGrps = new Set<number>();

        for (const gi of mems) {
          util += guestSoftScoreAt(gi, ti);
          if (tMandap[ti] >= 0.65 && !gVip[gi] && !gElderly[gi] && !gWheelchair[gi]) {
            hasRegularOnVipSeat = true;
          }
          const grp = gGroup[gi];
          if (grp >= 0 && !seenGrps.has(grp)) {
            seenGrps.add(grp);
            if (groupTableCounts[grp * T + ti] < groupMembers[grp].length) hasSplit = true;
          }
        }

        const avgUtil = mems.length > 0 ? util / mems.length : -50;
        let prio = -avgUtil + rng() * 35;
        if (hasSplit) prio += 90;
        if (hasRegularOnVipSeat) prio += 75;
        if (tableCount[ti] < tCap[ti]) prio += 40;
        tableRank.push({ ti, priority: prio });
      }

      tableRank.sort((a, b) => b.priority - a.priority);
      const ruinCount = Math.min(4, searchTableIds.length);
      const ruinedSet = new Set(tableRank.slice(0, ruinCount).map((x) => x.ti));

      const poolGuests: number[] = [];
      for (let gi = 0; gi < N; gi++) {
        if (guestFixed[gi]) continue;
        if (guestTable[gi] === -1 || ruinedSet.has(guestTable[gi])) {
          poolGuests.push(gi);
        }
      }
      if (poolGuests.length === 0) return;

      const snapshot = new Int32Array(poolGuests.length);
      for (let i = 0; i < poolGuests.length; i++) {
        snapshot[i] = guestTable[poolGuests[i]];
        assignGuestState(poolGuests[i], -1);
      }

      const poolByGroup = new Map<number, number[]>();
      for (const gi of poolGuests) {
        const grp = gGroup[gi];
        if (!poolByGroup.has(grp)) poolByGroup.set(grp, []);
        poolByGroup.get(grp)!.push(gi);
      }

      const poolEntries = Array.from(poolByGroup.entries()).map(([grp, mems]) => {
        let prio = rng() * 400;
        if (grp >= 0) {
          if (grpHasWheelchair[grp]) prio += 40_000;
          if (grpHasElderly[grp]) prio += 20_000;
          if (grpHasRivals[grp]) prio += 10_000;
          if (grpHasVip[grp]) prio += 5_000;
        }
        prio += mems.length * 40;
        return { grp, mems, prio };
      });
      poolEntries.sort((a, b) => b.prio - a.prio);

      for (const { grp, mems } of poolEntries) {
        if (grp >= 0 && mems.length > 1) {
          let bestT = -1;
          let bestS = -Infinity;
          for (const ti of searchTableIds) {
            if (tCap[ti] - tableCount[ti] < mems.length) continue;
            if (!isHardFeasibleAtTable(mems, ti)) continue;
            let sc = w.familyCohesion;
            for (const gi of mems) sc += guestSoftScoreAt(gi, ti) + gUnassignedPenalty[gi];
            if (sc > bestS) {
              bestS = sc;
              bestT = ti;
            }
          }
          if (bestT >= 0) {
            for (const gi of mems) assignGuestState(gi, bestT);
            continue;
          }
        }

        for (const gi of mems) {
          let bestT = -1;
          let bestS = -Infinity;
          for (const ti of searchTableIds) {
            if (tableCount[ti] >= tCap[ti]) continue;
            if (!isHardFeasibleAtTable([gi], ti)) continue;
            const sameGrpBonus =
              grp >= 0 && groupTableCounts[grp * T + ti] > 0 ? w.familyCohesion * 0.45 : 0;
            const sc = guestSoftScoreAt(gi, ti) + gUnassignedPenalty[gi] + sameGrpBonus;
            if (sc > bestS) {
              bestS = sc;
              bestT = ti;
            }
          }
          if (bestT >= 0) assignGuestState(gi, bestT);
        }
      }

      const repacked = computeFullObjective();
      if (repacked.hard <= curHard && repacked.score > curScore) {
        curScore = repacked.score;
        curHard = repacked.hard;
        if (
          curHard < bestSeedHard ||
          (curHard === bestSeedHard && curScore > bestSeedScore)
        ) {
          bestSeedScore = curScore;
          bestSeedHard = curHard;
          bestSeedGuestTable.set(guestTable);
        }
      } else {
        for (const gi of poolGuests) assignGuestState(gi, -1);
        for (let i = 0; i < poolGuests.length; i++) {
          assignGuestState(poolGuests[i], snapshot[i]);
        }
      }
    };

    if (searchTableIds.length >= 2 && N >= 2) {
      unlockedGuestIndices.length = 0;
      for (let gi = 0; gi < N; gi++) {
        if (!guestFixed[gi]) unlockedGuestIndices.push(gi);
      }

      const MAX_ITERS = isRepairModeRun ? 900 : 9_000;
      let temp = isRepairModeRun ? 140 : 240;
      const cooling = Math.pow(0.5 / temp, 1 / MAX_ITERS);

      for (let iter = 0; iter < MAX_ITERS; iter++) {
        if ((iter & 127) === 0 && performance.now() - seedStart > perSeedBudgetMs) break;
        if (iter > 0 && iter % 250 === 0 && performance.now() - seedStart < perSeedBudgetMs * 0.85) {
          runTargetedLNS();
        }
        if (unlockedGuestIndices.length === 0) break;

        const op = rng();
        let listA: number[] = [];
        let listB: number[] = [];
        let tA = -1;
        let tB = -1;

        if (op < 0.45 && G > 0) {
          const g1 = unlockedGuestIndices[Math.floor(rng() * unlockedGuestIndices.length)];
          tA = guestTable[g1];
          if (tA < 0 || tLocked[tA]) continue;
          const grpA = gGroup[g1];
          listA =
            grpA >= 0
              ? groupMembers[grpA].filter((g) => !guestFixed[g] && guestTable[g] === tA)
              : [g1];
          if (listA.length === 0) continue;

          const hasW = grpA >= 0 ? grpHasWheelchair[grpA] : gWheelchair[g1];
          const hasE = grpA >= 0 ? grpHasElderly[grpA] : gElderly[g1];
          const feasibleTargets = hasW
            ? searchAccessibleIds
            : hasE
            ? searchNonDraughtIds
            : searchTableIds;
          if (feasibleTargets.length === 0) continue;

          tB = feasibleTargets[Math.floor(rng() * feasibleTargets.length)];
          if (tB === tA) continue;

          const groupsAtB = new Map<number, number[]>();
          for (let gi = 0; gi < N; gi++) {
            if (guestTable[gi] === tB && !guestFixed[gi]) {
              const gb = gGroup[gi];
              if (!groupsAtB.has(gb)) groupsAtB.set(gb, []);
              groupsAtB.get(gb)!.push(gi);
            }
          }
          const bEntries = Array.from(groupsAtB.values());
          if (bEntries.length === 0) continue;

          const pick1 = bEntries[Math.floor(rng() * bEntries.length)];
          listB = pick1;
          if (bEntries.length >= 2 && pick1.length < listA.length && rng() < 0.5) {
            const pick2 = bEntries[Math.floor(rng() * bEntries.length)];
            if (pick2 !== pick1) listB = [...pick1, ...pick2];
          }

          if (
            tableCount[tA] - listA.length + listB.length > tCap[tA] ||
            tableCount[tB] - listB.length + listA.length > tCap[tB]
          ) {
            continue;
          }
          const ignoreSet = new Set([...listA, ...listB]);
          if (
            !isHardFeasibleAtTable(listA, tB, ignoreSet) ||
            !isHardFeasibleAtTable(listB, tA, ignoreSet)
          ) {
            continue;
          }
        } else if (op < 0.75) {
          const g1 = unlockedGuestIndices[Math.floor(rng() * unlockedGuestIndices.length)];
          tA = guestTable[g1];
          if (tA >= 0 && tLocked[tA]) continue;

          const grpA = gGroup[g1];
          listA =
            grpA >= 0
              ? groupMembers[grpA].filter((g) => !guestFixed[g] && guestTable[g] === tA)
              : [g1];
          if (listA.length === 0) continue;

          const hasW = grpA >= 0 ? grpHasWheelchair[grpA] : gWheelchair[g1];
          const hasE = grpA >= 0 ? grpHasElderly[grpA] : gElderly[g1];
          const feasibleTargets = hasW
            ? searchAccessibleIds
            : hasE
            ? searchNonDraughtIds
            : searchTableIds;
          if (feasibleTargets.length === 0) continue;

          tB = feasibleTargets[Math.floor(rng() * feasibleTargets.length)];
          if (tB === tA || tCap[tB] - tableCount[tB] < listA.length) continue;
          const ignoreSet = new Set(listA);
          if (!isHardFeasibleAtTable(listA, tB, ignoreSet)) continue;
        } else {
          tA = searchTableIds[Math.floor(rng() * searchTableIds.length)];
          tB = searchTableIds[Math.floor(rng() * searchTableIds.length)];
          if (tA === tB) continue;
          listA = getUnlockedGuestsAtTable(tA);
          listB = getUnlockedGuestsAtTable(tB);
          if (listA.length === 0 && listB.length === 0) continue;
          if (listA.length > tCap[tB] || listB.length > tCap[tA]) continue;

          const ignoreSet = new Set([...listA, ...listB]);
          if (
            !isHardFeasibleAtTable(listA, tB, ignoreSet) ||
            !isHardFeasibleAtTable(listB, tA, ignoreSet)
          ) {
            continue;
          }
        }

        const { delta, hardDelta } = computeMoveDelta(listA, tA, tB, listB);
        if (hardDelta <= 0 && (delta >= 0 || rng() < Math.exp(delta / temp))) {
          curScore += delta;
          curHard += hardDelta;
          if (
            curHard < bestSeedHard ||
            (curHard === bestSeedHard && curScore > bestSeedScore)
          ) {
            bestSeedScore = curScore;
            bestSeedHard = curHard;
            bestSeedGuestTable.set(guestTable);
          }
        } else {
          for (const gi of listA) assignGuestState(gi, tA);
          for (const gi of listB) assignGuestState(gi, tB);
        }

        temp *= cooling;
      }
    }

    return { guestTable: bestSeedGuestTable, score: bestSeedScore, hard: bestSeedHard };
  };

  // 1. Multi-Start Global Exploration (3 seeds for full solve, 1 seed for repair)
  const seeds =
    stabilityPenaltyPerGuest > 0 ? [seed] : [seed, seed + 1013, seed + 2027];
  const perSeedBudget = seeds.length === 1 ? 85 : 34;

  let winningRun = runSingleSeedPipeline(seeds[0], perSeedBudget);
  for (let s = 1; s < seeds.length; s++) {
    const candidate = runSingleSeedPipeline(seeds[s], perSeedBudget);
    if (
      candidate.hard < winningRun.hard ||
      (candidate.hard === winningRun.hard && candidate.score > winningRun.score)
    ) {
      winningRun = candidate;
    }
  }

  // Restore winning seed state
  resetAllStateWithLocks();
  for (let gi = 0; gi < N; gi++) {
    if (!guestFixed[gi]) assignGuestState(gi, winningRun.guestTable[gi]);
  }

  let { score: curScore, hard: curHard } = computeFullObjective();

  // 2. Exhaustive Deterministic 2-Opt Polish Pass (up to 10 passes until 0 improving moves)
  const EPS = 1e-6;
  const MAX_POLISH_PASSES = 10;

  const buildTableGuests = () => {
    const map: number[][] = Array.from({ length: T }, () => []);
    for (let gi = 0; gi < N; gi++) {
      const ti = guestTable[gi];
      if (ti >= 0 && !guestFixed[gi]) map[ti].push(gi);
    }
    return map;
  };

  const buildFamilyChunks = (): Array<{ grp: number; ti: number; list: number[] }> => {
    const chunks: Array<{ grp: number; ti: number; list: number[] }> = [];
    const byGrpAndTable = new Map<string, { grp: number; ti: number; list: number[] }>();
    for (let gi = 0; gi < N; gi++) {
      if (guestFixed[gi]) continue;
      const ti = guestTable[gi];
      if (ti >= 0 && tLocked[ti]) continue;
      const grp = gGroup[gi];
      const key = grp >= 0 ? `${grp}:${ti}` : `solo-${gi}:${ti}`;
      let entry = byGrpAndTable.get(key);
      if (!entry) {
        entry = { grp, ti, list: [] };
        byGrpAndTable.set(key, entry);
        chunks.push(entry);
      }
      entry.list.push(gi);
    }
    return chunks;
  };

  const polishIgnoreSet = new Set<number>();

  for (let pass = 0; pass < MAX_POLISH_PASSES; pass++) {
    let improved = false;
    let stepAImproved = false;

    // A. All Whole-Table Swaps (every pair of active search tables i < j)
    if (searchTableIds.length >= 2) {
      const tblGuests = buildTableGuests();
      for (let a = 0; a < searchTableIds.length; a++) {
        const tA = searchTableIds[a];
        for (let b = a + 1; b < searchTableIds.length; b++) {
          const tB = searchTableIds[b];
          const listA = tblGuests[tA];
          const listB = tblGuests[tB];
          if (listA.length === 0 && listB.length === 0) continue;
          if (listA.length > tCap[tB] || listB.length > tCap[tA]) continue;

          if (curHard === 0) {
            polishIgnoreSet.clear();
            for (const gi of listA) polishIgnoreSet.add(gi);
            for (const gi of listB) polishIgnoreSet.add(gi);
            if (
              !isHardFeasibleAtTable(listA, tB, polishIgnoreSet) ||
              !isHardFeasibleAtTable(listB, tA, polishIgnoreSet)
            ) {
              continue;
            }
          }

          const { delta, hardDelta } = computeMoveDelta(listA, tA, tB, listB);
          if (hardDelta < 0 || (hardDelta === 0 && delta > EPS)) {
            curScore += delta;
            curHard += hardDelta;
            tblGuests[tA] = listB;
            tblGuests[tB] = listA;
            improved = true;
            stepAImproved = true;
          } else {
            for (const gi of listA) assignGuestState(gi, tA);
            for (const gi of listB) assignGuestState(gi, tB);
          }
        }
      }
    }

    // B. All Cross-Table Family Swaps
    if (performance.now() - startTime < 200) {
      const chunks = buildFamilyChunks().filter((c) => c.ti >= 0);
      for (let a = 0; a < chunks.length; a++) {
        if ((a & 7) === 0 && performance.now() - startTime > 220) break;
        const cA = chunks[a];
        const tA = cA.ti;
        const listA = cA.list;
        if (!listA.every((g) => guestTable[g] === tA)) continue;

        for (let b = a + 1; b < chunks.length; b++) {
          const cB = chunks[b];
          const tB = cB.ti;
          if (tA === tB) continue;
          const listB = cB.list;
          if (!listB.every((g) => guestTable[g] === tB)) continue;

          if (
            tableCount[tA] - listA.length + listB.length > tCap[tA] ||
            tableCount[tB] - listB.length + listA.length > tCap[tB]
          ) {
            continue;
          }

          if (curHard === 0) {
            polishIgnoreSet.clear();
            for (const gi of listA) polishIgnoreSet.add(gi);
            for (const gi of listB) polishIgnoreSet.add(gi);
            if (
              !isHardFeasibleAtTable(listA, tB, polishIgnoreSet) ||
              !isHardFeasibleAtTable(listB, tA, polishIgnoreSet)
            ) {
              continue;
            }
          }

          const { delta, hardDelta } = computeMoveDelta(listA, tA, tB, listB);
          if (hardDelta < 0 || (hardDelta === 0 && delta > EPS)) {
            curScore += delta;
            curHard += hardDelta;
            cA.ti = tB;
            cB.ti = tA;
            improved = true;
            break; // cA moved to tB; continue cleanly to next chunk
          } else {
            for (const gi of listA) assignGuestState(gi, tA);
            for (const gi of listB) assignGuestState(gi, tB);
          }
        }
      }
    }

    // C. 1-Opt Slack Relocation (only when at least 1 active search table has open seats)
    if (
      performance.now() - startTime < 260 &&
      searchTableIds.some((tid) => tCap[tid] > tableCount[tid])
    ) {
      const chunks = buildFamilyChunks();
      for (const cA of chunks) {
        const tA = cA.ti;
        const listA = cA.list;
        if (!listA.every((g) => guestTable[g] === tA)) continue;

        let bestTarget = -1;
        let bestDelta = EPS;
        let bestHardDelta = 0;

        for (const tB of searchTableIds) {
          if (tB === tA) continue;
          if (tCap[tB] - tableCount[tB] < listA.length) continue;

          if (curHard === 0) {
            polishIgnoreSet.clear();
            for (const gi of listA) polishIgnoreSet.add(gi);
            if (!isHardFeasibleAtTable(listA, tB, polishIgnoreSet)) continue;
          }

          const { delta, hardDelta } = computeMoveDelta(listA, tA, tB);
          // Revert immediately after probing
          for (const gi of listA) assignGuestState(gi, tA);

          if (
            hardDelta < bestHardDelta ||
            (hardDelta === bestHardDelta && delta > bestDelta)
          ) {
            bestHardDelta = hardDelta;
            bestDelta = delta;
            bestTarget = tB;
          }
        }

        if (bestTarget >= 0 && (bestHardDelta < 0 || (bestHardDelta === 0 && bestDelta > EPS))) {
          for (const gi of listA) assignGuestState(gi, bestTarget);
          curScore += bestDelta;
          curHard += bestHardDelta;
          cA.ti = bestTarget;
          improved = true;
        }
      }
    }

    if (!improved) break;
    if (!stepAImproved && performance.now() - startTime > 265) break;
  }

  // Final audit & output construction
  const unassignedGuestIds: string[] = [];
  let seatedCount = 0;
  for (let gi = 0; gi < N; gi++) {
    const ti = guestTable[gi];
    if (ti >= 0) {
      assignments[tables[ti].id].push(guests[gi].id);
      seatedCount++;
    } else {
      unassignedGuestIds.push(guests[gi].id);
    }
  }

  const violationDetails: string[] = [];
  let hardViolations = 0;

  for (let ti = 0; ti < T; ti++) {
    if (tableCount[ti] > tCap[ti]) {
      hardViolations += tableCount[ti] - tCap[ti];
      violationDetails.push(`${tables[ti].label}: over capacity`);
    }
  }

  let totalElderly = 0;
  let elderlyWarm = 0;
  let elderlyInDraught = 0;
  let wheelchairBlocked = 0;

  for (let gi = 0; gi < N; gi++) {
    const ti = guestTable[gi];
    if (gElderly[gi]) {
      totalElderly++;
      if (ti >= 0) {
        if (tDraught[ti]) {
          hardViolations++;
          elderlyInDraught++;
        }
        if (tWarmth[ti] >= 0.35) elderlyWarm++;
      }
    }
    if (gWheelchair[gi] && ti >= 0 && !tWheelchair[ti]) {
      hardViolations++;
      wheelchairBlocked++;
    }
  }

  if (elderlyInDraught > 0) violationDetails.push(`${elderlyInDraught} elderly in draught zone`);
  if (wheelchairBlocked > 0) {
    violationDetails.push(`${wheelchairBlocked} wheelchair guest(s) lack 1.3m clearance`);
  }

  let rivalConflicts = 0;
  for (let gi = 0; gi < N; gi++) {
    const ti = guestTable[gi];
    if (ti < 0) continue;
    for (const rj of gRivals[gi]) {
      if (rj <= gi) continue;
      const tj = guestTable[rj];
      if (tj >= 0 && distMatrix[ti * T + tj] <= 5.0) {
        hardViolations++;
        rivalConflicts++;
      }
    }
  }
  if (rivalConflicts > 0) violationDetails.push(`${rivalConflicts} rival pair(s) within 5m`);

  let multiGroups = 0;
  let intactGroups = 0;
  for (let grp = 0; grp < G; grp++) {
    const mems = groupMembers[grp];
    if (mems.length <= 1) continue;
    multiGroups++;
    let used = 0;
    let seatedInGrp = 0;
    const base = grp * T;
    for (let ti = 0; ti < T; ti++) {
      const c = groupTableCounts[base + ti];
      if (c > 0) {
        used++;
        seatedInGrp += c;
      }
    }
    if (used === 1 && seatedInGrp === mems.length) intactGroups++;
  }

  const elderlyWarmPct =
    totalElderly === 0 ? 100 : Math.round((elderlyWarm / totalElderly) * 100);
  const familiesIntactPct =
    multiGroups === 0 ? 100 : Math.round((intactGroups / multiGroups) * 100);
  const rivalsSeparated = rivalConflicts === 0;
  const solveTimeMs = Math.max(1, Math.round(performance.now() - startTime));

  return {
    assignments,
    unassignedGuestIds,
    ...(expandedTables.length > 0 ? { expandedTables } : {}),
    result: {
      totalScore: Math.round(curScore),
      hardViolations,
      violationDetails,
      solveTimeMs,
      seatedCount,
      totalGuests: N,
      elderlyWarmPct,
      familiesIntactPct,
      rivalsSeparated,
      summary:
        hardViolations === 0
          ? `Seated ${seatedCount}/${N} guests in ${solveTimeMs}ms with 0 hard violations.`
          : `Seated ${seatedCount}/${N} guests with ${hardViolations} hard violation(s).`,
    },
  };
}
