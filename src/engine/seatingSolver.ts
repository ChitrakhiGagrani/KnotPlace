import type {
  BanquetTable,
  ConflictIssue,
  Guest,
  HeatmapField,
  PartitionDelta,
  PartitionSnapshot,
  RelocationEvent,
  SolveReport,
  TableMetrics,
  VenueState,
} from '../types/venue';
import { clamp, distance, getPartitionCoords } from './geometry';
import { buildPartitionSnapshots, sampleTableEnvironment } from './thermalField';

export interface EvaluationResult {
  tableMetrics: Map<string, TableMetrics>;
  issues: ConflictIssue[];
  hardViolations: number;
  softViolations: number;
  comfortScore: number;
  avgElderTempC: number;
  avgGuestTempC: number;
  minElderTempC: number;
  wheelchairSatisfied: number;
  wheelchairTotal: number;
  rivalryPairsSeparated: number;
  rivalryPairsTotal: number;
  familiesIntact: number;
  familiesTotal: number;
  seatedGuests: number;
}

const ELDER_MIN_TEMP_C = 19.2;
const ELDER_MAX_DRAUGHT = 0.34;
const ADJACENT_RIVALRY_DIST_M = 4.6;

export function evaluateArenaState(
  venue: VenueState,
  guests: Guest[],
  field: HeatmapField,
): EvaluationResult {
  const tableMap = new Map<string, BanquetTable>();
  for (const t of venue.tables) tableMap.set(t.id, t);

  const guestsByTable = new Map<string, Guest[]>();
  for (const t of venue.tables) guestsByTable.set(t.id, []);
  for (const g of guests) {
    if (g.assignedTableId && guestsByTable.has(g.assignedTableId)) {
      guestsByTable.get(g.assignedTableId)!.push(g);
    }
  }

  // Precompute table environments
  const tableMetrics = new Map<string, TableMetrics>();
  for (const t of venue.tables) {
    const env = sampleTableEnvironment(t, field, venue);
    tableMetrics.set(t.id, {
      tableId: t.id,
      avgTempC: env.avgTempC,
      effectiveTempC: env.effectiveTempC,
      maxDraught: env.maxDraught,
      mandapScore: env.mandapScore,
      wheelchairPathClear: env.wheelchairPathClear,
      overlapWarning: env.overlapWarning,
      comfortScore: env.comfortScore,
      partitionId: getPartitionCoords(t.x, t.y, venue.room).id,
      issues: [],
    });
  }

  const issues: ConflictIssue[] = [];

  // Check geometric table overlaps
  for (const t of venue.tables) {
    const m = tableMetrics.get(t.id)!;
    if (m.overlapWarning) {
      const issue: ConflictIssue = {
        type: 'overlap',
        severity: 'hard',
        message: `${t.label} overlaps Mandap, wall boundary, or another table`,
        tableId: t.id,
        guestIds: [],
      };
      m.issues.push(issue);
      issues.push(issue);
    }
  }

  // Evaluate per-table guest constraints
  for (const t of venue.tables) {
    const m = tableMetrics.get(t.id)!;
    const seated = guestsByTable.get(t.id) ?? [];

    // Overcapacity
    if (seated.length > t.capacity) {
      const issue: ConflictIssue = {
        type: 'overcapacity',
        severity: 'hard',
        message: `${t.label} has ${seated.length}/${t.capacity} guests`,
        tableId: t.id,
        guestIds: seated.map((g) => g.id),
      };
      m.issues.push(issue);
      issues.push(issue);
    }

    // Wheelchair accessibility
    const wcGuests = seated.filter((g) => g.mobility === 'wheelchair');
    if (wcGuests.length > 0) {
      if (!t.wheelchairAccessible || !m.wheelchairPathClear || wcGuests.length > t.wheelchairSlots) {
        const reason = !t.wheelchairAccessible
          ? 'not marked wheelchair-accessible'
          : !m.wheelchairPathClear
            ? 'wheelchair aisle clearance blocked (<1.05m)'
            : `only ${t.wheelchairSlots} wheelchair slot(s)`;
        const issue: ConflictIssue = {
          type: 'wheelchair',
          severity: 'hard',
          message: `${wcGuests.map((g) => g.name).join(', ')} at ${t.label}: ${reason}`,
          tableId: t.id,
          guestIds: wcGuests.map((g) => g.id),
        };
        m.issues.push(issue);
        issues.push(issue);
      }
    }

    // Elders / Grandparents cold or draught exposure
    const coldElders = seated.filter(
      (g) => g.warmthNeed === 'critical' && m.effectiveTempC < ELDER_MIN_TEMP_C,
    );
    if (coldElders.length > 0) {
      const issue: ConflictIssue = {
        type: 'cold-elder',
        severity: 'hard',
        message: `${coldElders[0].name}${coldElders.length > 1 ? ` +${coldElders.length - 1}` : ''} at ${t.label} is too cold (${m.effectiveTempC.toFixed(1)}°C < ${ELDER_MIN_TEMP_C}°C)`,
        tableId: t.id,
        guestIds: coldElders.map((g) => g.id),
      };
      m.issues.push(issue);
      issues.push(issue);
    }

    const draughtElders = seated.filter(
      (g) => g.warmthNeed === 'critical' && m.maxDraught > ELDER_MAX_DRAUGHT,
    );
    if (draughtElders.length > 0) {
      const issue: ConflictIssue = {
        type: 'draught-elder',
        severity: 'hard',
        message: `${draughtElders[0].name} at ${t.label} exposed to ${m.maxDraught.toFixed(2)} m/s winter draught`,
        tableId: t.id,
        guestIds: draughtElders.map((g) => g.id),
      };
      m.issues.push(issue);
      issues.push(issue);
    }

    // Same-table rivalry check
    for (let i = 0; i < seated.length; i++) {
      for (let j = i + 1; j < seated.length; j++) {
        const a = seated[i];
        const b = seated[j];
        if (a.conflictsWith.includes(b.id) || b.conflictsWith.includes(a.id)) {
          const issue: ConflictIssue = {
            type: 'rivalry',
            severity: 'hard',
            message: `Conflict at ${t.label}: ${a.name} & ${b.name} seated together`,
            tableId: t.id,
            guestIds: [a.id, b.id],
          };
          m.issues.push(issue);
          issues.push(issue);
        }
      }
    }
  }

  // Check rivalry pairs across the whole venue (same table vs adjacent tables)
  const seenPairs = new Set<string>();
  let rivalryPairsTotal = 0;
  let rivalryPairsSeparated = 0;
  const guestById = new Map<string, Guest>();
  for (const g of guests) guestById.set(g.id, g);

  for (const g of guests) {
    for (const rivalId of g.conflictsWith) {
      const pairKey = g.id < rivalId ? `${g.id}|${rivalId}` : `${rivalId}|${g.id}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      const rival = guestById.get(rivalId);
      if (!rival) continue;
      rivalryPairsTotal++;

      if (g.assignedTableId && rival.assignedTableId) {
        if (g.assignedTableId !== rival.assignedTableId) {
          rivalryPairsSeparated++;
          const ta = tableMap.get(g.assignedTableId);
          const tb = tableMap.get(rival.assignedTableId);
          if (ta && tb && distance(ta.x, ta.y, tb.x, tb.y) < ADJACENT_RIVALRY_DIST_M) {
            const issue: ConflictIssue = {
              type: 'adjacent-rivalry',
              severity: 'soft',
              message: `${g.name} (${ta.label}) & ${rival.name} (${tb.label}) are at adjacent tables`,
              tableId: ta.id,
              guestIds: [g.id, rival.id],
            };
            tableMetrics.get(ta.id)?.issues.push(issue);
            issues.push(issue);
          }
        }
      }
    }
  }

  // Aggregate guest thermal & accessibility metrics
  let elderTempSum = 0;
  let elderCount = 0;
  let minElderTempC = Infinity;
  let guestTempSum = 0;
  let seatedGuests = 0;
  let wheelchairTotal = 0;
  let wheelchairSatisfied = 0;

  const familyTables = new Map<string, Set<string>>();

  for (const g of guests) {
    if (!familyTables.has(g.familyId)) familyTables.set(g.familyId, new Set());
    if (g.mobility === 'wheelchair') wheelchairTotal++;

    if (!g.assignedTableId || !tableMetrics.has(g.assignedTableId)) continue;
    seatedGuests++;
    const tm = tableMetrics.get(g.assignedTableId)!;
    guestTempSum += tm.effectiveTempC;
    familyTables.get(g.familyId)!.add(g.assignedTableId);

    if (g.warmthNeed === 'critical') {
      elderCount++;
      elderTempSum += tm.effectiveTempC;
      if (tm.effectiveTempC < minElderTempC) minElderTempC = tm.effectiveTempC;
    }
    if (g.mobility === 'wheelchair') {
      const table = tableMap.get(g.assignedTableId)!;
      const wcAtTable = (guestsByTable.get(table.id) ?? []).filter(
        (x) => x.mobility === 'wheelchair',
      ).length;
      if (table.wheelchairAccessible && tm.wheelchairPathClear && wcAtTable <= table.wheelchairSlots) {
        wheelchairSatisfied++;
      }
    }
  }

  let familiesIntact = 0;
  for (const tSet of familyTables.values()) {
    if (tSet.size <= 1) familiesIntact++;
  }

  const hardViolations =
    issues.filter((i) => i.severity === 'hard').length + Math.max(0, guests.length - seatedGuests);
  const softViolations =
    issues.filter((i) => i.severity === 'soft').length + (familyTables.size - familiesIntact);

  const avgGuestTempC = seatedGuests > 0 ? guestTempSum / seatedGuests : venue.room.baseAmbientC;
  const avgElderTempC = elderCount > 0 ? elderTempSum / elderCount : avgGuestTempC;

  // Overall 0..100 comfort score
  const warmthSatisfaction = clamp((avgGuestTempC - 14.5) / 8.0, 0, 1);
  const elderSatisfaction = clamp((avgElderTempC - 17.5) / 6.0, 0, 1);
  const familyCohesion = familyTables.size > 0 ? familiesIntact / familyTables.size : 1;
  const hardPenalty = hardViolations * 12;
  const softPenalty = softViolations * 1.4;
  const comfortScore = Math.round(
    clamp(
      (warmthSatisfaction * 0.42 + elderSatisfaction * 0.38 + familyCohesion * 0.2) * 100 -
        hardPenalty -
        softPenalty,
      0,
      100,
    ),
  );

  return {
    tableMetrics,
    issues,
    hardViolations,
    softViolations,
    comfortScore,
    avgElderTempC: Number(avgElderTempC.toFixed(1)),
    avgGuestTempC: Number(avgGuestTempC.toFixed(1)),
    minElderTempC: Number((minElderTempC === Infinity ? avgElderTempC : minElderTempC).toFixed(1)),
    wheelchairSatisfied,
    wheelchairTotal,
    rivalryPairsSeparated,
    rivalryPairsTotal,
    familiesIntact,
    familiesTotal: familyTables.size,
    seatedGuests,
  };
}

export function detectAffectedPartitions(
  prevSnapshots: PartitionSnapshot[] | null,
  nextSnapshots: PartitionSnapshot[],
  evalAfterEnvChange: EvaluationResult,
): PartitionDelta[] {
  if (!prevSnapshots || prevSnapshots.length !== nextSnapshots.length) {
    return nextSnapshots.map((s) => ({
      partitionId: s.id,
      label: s.label,
      deltaTempC: 0,
      deltaDraught: 0,
      clearanceChanged: false,
      fixtureChanged: true,
      affected: true,
      reason: 'Initial full arena thermal partition sweep',
    }));
  }

  const prevMap = new Map<string, PartitionSnapshot>();
  for (const p of prevSnapshots) prevMap.set(p.id, p);

  const violatedPartitions = new Set<string>();
  for (const issue of evalAfterEnvChange.issues) {
    if (issue.severity === 'hard') {
      const tm = evalAfterEnvChange.tableMetrics.get(issue.tableId);
      if (tm) violatedPartitions.add(tm.partitionId);
    }
  }

  return nextSnapshots.map((next) => {
    const prev = prevMap.get(next.id)!;
    const deltaTempC = Number((next.avgEffectiveTempC - prev.avgEffectiveTempC).toFixed(2));
    const deltaDraught = Number((next.maxDraught - prev.maxDraught).toFixed(2));
    const clearanceChanged = Math.abs(next.wheelchairClearRatio - prev.wheelchairClearRatio) >= 0.1;
    const fixtureChanged = next.fixtureHash !== prev.fixtureHash;
    const hasViolation = violatedPartitions.has(next.id);
    const thermalShift = Math.abs(deltaTempC) >= 0.65 || Math.abs(deltaDraught) >= 0.07;

    const affected = thermalShift || clearanceChanged || fixtureChanged || hasViolation;

    const reasons: string[] = [];
    if (Math.abs(deltaTempC) >= 0.65) {
      reasons.push(`${deltaTempC > 0 ? '+' : ''}${deltaTempC.toFixed(1)}°C thermal shift`);
    }
    if (Math.abs(deltaDraught) >= 0.07) {
      reasons.push(`${deltaDraught > 0 ? '+' : ''}${deltaDraught.toFixed(2)} m/s draught delta`);
    }
    if (clearanceChanged) reasons.push('wheelchair clearance changed');
    if (fixtureChanged && reasons.length === 0) reasons.push('fixture/table moved in zone');
    if (hasViolation) reasons.push('constraint alert triggered');

    return {
      partitionId: next.id,
      label: next.label,
      deltaTempC,
      deltaDraught,
      clearanceChanged,
      fixtureChanged,
      affected,
      reason: reasons.length > 0 ? reasons.join(', ') : 'unchanged',
    };
  });
}

export interface SolveSeatingParams {
  venue: VenueState;
  guests: Guest[];
  field: HeatmapField;
  mode: 'full' | 'incremental';
  prevSnapshots: PartitionSnapshot[] | null;
  triggerReason: string;
}

export interface SolveSeatingOutput {
  guests: Guest[];
  snapshots: PartitionSnapshot[];
  evaluation: EvaluationResult;
  report: SolveReport;
}

export function solveSeating({
  venue,
  guests,
  field,
  mode,
  prevSnapshots,
  triggerReason,
}: SolveSeatingParams): SolveSeatingOutput {
  const t0 = performance.now();
  const nextSnapshots = buildPartitionSnapshots(venue, field);
  const preEval = evaluateArenaState(venue, guests, field);

  const prevAssignments = new Map<string, string | null>();
  for (const g of guests) prevAssignments.set(g.id, g.assignedTableId);

  const tableMap = new Map<string, BanquetTable>();
  for (const t of venue.tables) tableMap.set(t.id, t);

  const unseatedCount = guests.filter(
    (g) => !g.assignedTableId || !tableMap.has(g.assignedTableId),
  ).length;

  const partitionDeltas = detectAffectedPartitions(prevSnapshots, nextSnapshots, preEval);
  const affectedPartitionSet = new Set(
    partitionDeltas.filter((d) => d.affected).map((d) => d.partitionId),
  );

  // Escalate to full solve if explicit full mode, >65% partitions dirty, or >35% guests unassigned
  const useFullSolve =
    mode === 'full' ||
    !prevSnapshots ||
    affectedPartitionSet.size >= Math.ceil(nextSnapshots.length * 0.7) ||
    unseatedCount > guests.length * 0.35;

  const effectiveMode: 'full' | 'incremental' = useFullSolve ? 'full' : 'incremental';

  // Clone working guests
  const workingGuests: Guest[] = guests.map((g) => ({ ...g }));

  // Build neighbor list for adjacent-table rivalry deterrence
  const neighborTables = new Map<string, string[]>();
  for (const t of venue.tables) {
    const near: string[] = [];
    for (const o of venue.tables) {
      if (o.id !== t.id && distance(t.x, t.y, o.x, o.y) < ADJACENT_RIVALRY_DIST_M) {
        near.push(o.id);
      }
    }
    neighborTables.set(t.id, near);
  }

  // Decide which guests are anchored (kept untouched) vs active relocation pool
  const activeGuestIds = new Set<string>();
  const lockedTableIds = new Set(venue.tables.filter((t) => t.locked).map((t) => t.id));

  if (effectiveMode === 'full') {
    for (const g of workingGuests) {
      const tableMissing = !g.assignedTableId || !tableMap.has(g.assignedTableId);
      if (tableMissing || (!g.locked && !(g.assignedTableId && lockedTableIds.has(g.assignedTableId)))) {
        activeGuestIds.add(g.id);
      }
    }
  } else {
    // Incremental repair:
    // 1. Always include unassigned guests (e.g. Last-Minute RSVP)
    // 2. Include guests on tables inside affected partitions IF their table has an issue OR lost warmth OR overlaps
    // 3. Include guests anywhere directly involved in a hard violation
    // 4. If new guests need seats or elders need warm spots, we can selectively release
    //    lowest-priority flexible guests in clean partitions as buffer if needed (two-pass).
    const hardIssueGuestIds = new Set<string>();
    const hardIssueTableIds = new Set<string>();
    for (const iss of preEval.issues) {
      if (iss.severity === 'hard') {
        hardIssueTableIds.add(iss.tableId);
        for (const gid of iss.guestIds) hardIssueGuestIds.add(gid);
      }
    }

    for (const g of workingGuests) {
      const tableMissing = !g.assignedTableId || !tableMap.has(g.assignedTableId);
      if (tableMissing) {
        activeGuestIds.add(g.id);
        continue;
      }
      if (g.locked || lockedTableIds.has(g.assignedTableId!)) continue;

      const tm = preEval.tableMetrics.get(g.assignedTableId!);
      const inAffectedPartition = tm ? affectedPartitionSet.has(tm.partitionId) : true;

      if (hardIssueGuestIds.has(g.id) || hardIssueTableIds.has(g.assignedTableId!)) {
        activeGuestIds.add(g.id);
        continue;
      }

      if (inAffectedPartition && tm) {
        // Release guests in affected partitions whose comfort changed significantly or who sit in newly chilled tables
        const delta = partitionDeltas.find((d) => d.partitionId === tm.partitionId);
        const significantDrop = delta && (delta.deltaTempC <= -0.8 || delta.deltaDraught >= 0.08);
        if (
          (g.warmthNeed === 'critical' && (tm.effectiveTempC < 20.0 || tm.maxDraught > 0.28 || significantDrop)) ||
          significantDrop ||
          delta?.fixtureChanged
        ) {
          activeGuestIds.add(g.id);
        }
      }
    }

    // Also include whole families of any active unlocked member so families don't get unnecessarily torn apart
    const activeFamilies = new Set(
      workingGuests.filter((g) => activeGuestIds.has(g.id)).map((g) => g.familyId),
    );
    for (const g of workingGuests) {
      if (
        activeFamilies.has(g.familyId) &&
        !g.locked &&
        !(g.assignedTableId && lockedTableIds.has(g.assignedTableId))
      ) {
        activeGuestIds.add(g.id);
      }
    }

    // If we have unassigned RSVP guests, ensure there is at least one table (wheelchair-warm if needed)
    // with enough room to seat the incoming family intact by unlocking at most 1-3 flexible tables.
    if (unseatedCount > 0) {
      const unassigned = workingGuests.filter((g) => !g.assignedTableId || !tableMap.has(g.assignedTableId));
      const needWc = unassigned.filter((g) => g.mobility === 'wheelchair').length;
      const needCritical = unassigned.filter((g) => g.warmthNeed === 'critical').length;

      let availableActiveCapacity = 0;
      let availableWcSlots = 0;
      let maxFreeOnSingleWarmWcTable = 0;

      for (const t of venue.tables) {
        let lockedOnTable = 0;
        let lockedWcOnTable = 0;
        for (const g of workingGuests) {
          if (g.assignedTableId === t.id && !activeGuestIds.has(g.id)) {
            lockedOnTable++;
            if (g.mobility === 'wheelchair') lockedWcOnTable++;
          }
        }
        const free = Math.max(0, t.capacity - lockedOnTable);
        availableActiveCapacity += free;
        const tm = preEval.tableMetrics.get(t.id);
        if (t.wheelchairAccessible && tm?.wheelchairPathClear) {
          availableWcSlots += Math.max(0, Math.min(free, t.wheelchairSlots - lockedWcOnTable));
          if (tm.effectiveTempC >= ELDER_MIN_TEMP_C && tm.maxDraught <= ELDER_MAX_DRAUGHT) {
            if (free > maxFreeOnSingleWarmWcTable) maxFreeOnSingleWarmWcTable = free;
          }
        }
      }

      const needMoreRoom =
        availableActiveCapacity < activeGuestIds.size + 2 ||
        availableWcSlots < needWc ||
        (needCritical > 0 && maxFreeOnSingleWarmWcTable < Math.min(unassigned.length, 6));

      if (needMoreRoom) {
        const tableScoreForRsvp = (t: BanquetTable) => {
          const tm = preEval.tableMetrics.get(t.id);
          const residents = workingGuests.filter((g) => g.assignedTableId === t.id);
          const critCount = residents.filter(
            (g) => g.warmthNeed === 'critical' || g.mobility === 'wheelchair',
          ).length;
          const youthCount = residents.filter((g) => g.warmthNeed === 'normal').length;
          const isWarmSafe =
            !!tm && tm.effectiveTempC >= ELDER_MIN_TEMP_C && tm.maxDraught <= ELDER_MAX_DRAUGHT;
          const isWcOk = t.wheelchairAccessible && !!tm?.wheelchairPathClear;
          return { critCount, youthCount, isWarmSafe, isWcOk, len: residents.length };
        };

        const unlockTable = (t: BanquetTable): boolean => {
          let added = false;
          for (const g of workingGuests) {
            if (g.assignedTableId === t.id && !g.locked && !activeGuestIds.has(g.id)) {
              activeGuestIds.add(g.id);
              added = true;
            }
          }
          return added;
        };

        let released = 0;
        // Step 1: If RSVP includes wheelchair or critical-warmth elder, unlock 1 warm & wheelchair-clear table first
        if (needWc > 0 || needCritical > 0) {
          const warmWcHost = [...venue.tables]
            .filter((t) => !t.locked)
            .sort((a, b) => {
              const sa = tableScoreForRsvp(a);
              const sb = tableScoreForRsvp(b);
              const fitA = (sa.isWcOk ? 2 : 0) + (sa.isWarmSafe ? 2 : 0);
              const fitB = (sb.isWcOk ? 2 : 0) + (sb.isWarmSafe ? 2 : 0);
              if (fitA !== fitB) return fitB - fitA;
              if (sa.critCount !== sb.critCount) return sa.critCount - sb.critCount;
              return sb.youthCount - sa.youthCount;
            })[0];
          if (warmWcHost && unlockTable(warmWcHost)) released++;
        }

        // Step 2: Unlock 2 flexible non-critical tables so displaced guests consolidate into existing empty slots
        const flexTables = [...venue.tables]
          .filter((t) => !t.locked)
          .sort((a, b) => {
            const sa = tableScoreForRsvp(a);
            const sb = tableScoreForRsvp(b);
            if (sa.critCount !== sb.critCount) return sa.critCount - sb.critCount;
            if (sa.youthCount !== sb.youthCount) return sb.youthCount - sa.youthCount;
            return sa.len - sb.len;
          });

        for (const t of flexTables) {
          if (released >= 3) break;
          if (unlockTable(t)) released++;
        }
      }
    }
  }

  // Run placement + local swap optimization
  runConstraintSolver({
    venue,
    guests: workingGuests,
    activeGuestIds,
    tableMetrics: preEval.tableMetrics,
    neighborTables,
    prevAssignments,
    stabilityWeight: effectiveMode === 'incremental' ? 8 : 0.4,
  });

  // Check if incremental mode left any hard violations; escalate surgically before widening further
  let postEval = evaluateArenaState(venue, workingGuests, field);
  if (effectiveMode === 'incremental' && postEval.hardViolations > 0) {
    // Pass A: unlock violated guests + up to 4 warm/accessible tables holding non-critical guests
    for (const iss of postEval.issues) {
      if (iss.severity === 'hard') {
        for (const gid of iss.guestIds) {
          const g = workingGuests.find((x) => x.id === gid);
          if (g && !g.locked) activeGuestIds.add(g.id);
        }
      }
    }
    const warmHelperTables = [...venue.tables]
      .filter((t) => !t.locked)
      .sort((a, b) => {
        const tmA = preEval.tableMetrics.get(a.id);
        const tmB = preEval.tableMetrics.get(b.id);
        return (tmB?.effectiveTempC ?? 0) - (tmA?.effectiveTempC ?? 0);
      });
    let helperCount = 0;
    for (const t of warmHelperTables) {
      if (helperCount >= 4) break;
      const residents = workingGuests.filter((g) => g.assignedTableId === t.id);
      if (residents.some((g) => g.warmthNeed === 'critical' || g.mobility === 'wheelchair')) continue;
      let added = false;
      for (const g of residents) {
        if (!g.locked && !activeGuestIds.has(g.id)) {
          activeGuestIds.add(g.id);
          added = true;
        }
      }
      if (added) helperCount++;
    }
    runConstraintSolver({
      venue,
      guests: workingGuests,
      activeGuestIds,
      tableMetrics: preEval.tableMetrics,
      neighborTables,
      prevAssignments,
      stabilityWeight: 12,
    });
    postEval = evaluateArenaState(venue, workingGuests, field);

    // Pass B: only if severe venue-wide shift still has hard violations, widen to all non-critical guests
    if (postEval.hardViolations > 0) {
      for (const g of workingGuests) {
        if (g.locked || (g.assignedTableId && lockedTableIds.has(g.assignedTableId))) continue;
        if (g.warmthNeed !== 'critical' && g.mobility === 'standard') {
          activeGuestIds.add(g.id);
        }
      }
      runConstraintSolver({
        venue,
        guests: workingGuests,
        activeGuestIds,
        tableMetrics: preEval.tableMetrics,
        neighborTables,
        prevAssignments,
        stabilityWeight: 12,
      });
      postEval = evaluateArenaState(venue, workingGuests, field);
    }
  }

  // Compute relocation log & explanations
  const relocations: RelocationEvent[] = [];
  let guestsMoved = 0;
  let guestsUntouched = 0;

  for (const g of workingGuests) {
    const prevTid = prevAssignments.get(g.id) ?? null;
    if (prevTid === g.assignedTableId) {
      guestsUntouched++;
    } else {
      guestsMoved++;
      if (g.assignedTableId) {
        const fromLabel = prevTid ? tableMap.get(prevTid)?.label ?? prevTid : 'Unseated / RSVP';
        const toTable = tableMap.get(g.assignedTableId);
        const tm = postEval.tableMetrics.get(g.assignedTableId);
        let reason = triggerReason;
        if (!prevTid) {
          reason = g.isLastMinuteRsvp
            ? `Seated last-minute RSVP (${tm?.effectiveTempC.toFixed(1) ?? '?'}°C)`
            : 'Initial constraint seating';
        } else if (g.mobility === 'wheelchair') {
          reason = 'Wheelchair accessible warm corridor';
        } else if (g.warmthNeed === 'critical') {
          reason = `Moved to draught-safe warm spot (${tm?.effectiveTempC.toFixed(1) ?? '?'}°C)`;
        } else if (g.conflictsWith.length > 0) {
          reason = 'Conflict-safe table separation';
        }
        relocations.push({
          guestId: g.id,
          guestName: g.name,
          familyName: g.familyName,
          fromTableId: prevTid,
          fromTableLabel: fromLabel,
          toTableId: g.assignedTableId,
          toTableLabel: toTable?.label ?? g.assignedTableId,
          reason,
        });
      }
    }
  }

  // Mark affected partitions cleanly for UI diff display (include partitions receiving moved guests too)
  const touchedPartitionIds = new Set(
    partitionDeltas.filter((d) => d.affected).map((d) => d.partitionId),
  );

  const explanations = buildExplanations({
    mode: effectiveMode,
    triggerReason,
    affectedCount: touchedPartitionIds.size,
    totalPartitions: nextSnapshots.length,
    guestsMoved,
    guestsUntouched,
    evaluation: postEval,
    guests: workingGuests,
    tableMap,
    partitionDeltas,
  });

  const durationMs = Number((performance.now() - t0).toFixed(1));

  return {
    guests: workingGuests,
    snapshots: nextSnapshots,
    evaluation: postEval,
    report: {
      mode: effectiveMode,
      triggerReason,
      timestamp: Date.now(),
      durationMs,
      heatmapDurationMs: Number(field.computedAtMs.toFixed(1)),
      affectedPartitionIds: Array.from(touchedPartitionIds),
      totalPartitions: nextSnapshots.length,
      partitionDeltas,
      guestsMoved,
      guestsUntouched,
      totalGuests: workingGuests.length,
      seatedGuests: postEval.seatedGuests,
      hardViolations: postEval.hardViolations,
      softViolations: postEval.softViolations,
      comfortScore: postEval.comfortScore,
      avgElderTempC: postEval.avgElderTempC,
      avgGuestTempC: postEval.avgGuestTempC,
      minElderTempC: postEval.minElderTempC,
      wheelchairSatisfied: postEval.wheelchairSatisfied,
      wheelchairTotal: postEval.wheelchairTotal,
      rivalryPairsSeparated: postEval.rivalryPairsSeparated,
      rivalryPairsTotal: postEval.rivalryPairsTotal,
      familiesIntact: postEval.familiesIntact,
      familiesTotal: postEval.familiesTotal,
      issues: postEval.issues,
      relocations: relocations.slice(0, 60),
      explanations,
    },
  };
}

interface InternalSolverArgs {
  venue: VenueState;
  guests: Guest[];
  activeGuestIds: Set<string>;
  tableMetrics: Map<string, TableMetrics>;
  neighborTables: Map<string, string[]>;
  prevAssignments: Map<string, string | null>;
  stabilityWeight: number;
}

function runConstraintSolver({
  venue,
  guests,
  activeGuestIds,
  tableMetrics,
  neighborTables,
  prevAssignments,
  stabilityWeight,
}: InternalSolverArgs): void {
  const tableOccupancy = new Map<string, Guest[]>();
  for (const t of venue.tables) tableOccupancy.set(t.id, []);

  // Unassign active guests; keep anchored guests seated
  const activeGuests: Guest[] = [];
  for (const g of guests) {
    if (activeGuestIds.has(g.id)) {
      g.assignedTableId = null;
      activeGuests.push(g);
    } else if (g.assignedTableId && tableOccupancy.has(g.assignedTableId)) {
      tableOccupancy.get(g.assignedTableId)!.push(g);
    } else {
      g.assignedTableId = null;
      activeGuests.push(g);
    }
  }

  // Group active guests into family units
  const familyMap = new Map<string, Guest[]>();
  for (const g of activeGuests) {
    if (!familyMap.has(g.familyId)) familyMap.set(g.familyId, []);
    familyMap.get(g.familyId)!.push(g);
  }

  // Check if any anchored family member already lives at a table (preferred anchor)
  const anchoredFamilyTable = new Map<string, string>();
  for (const g of guests) {
    if (!activeGuestIds.has(g.id) && g.assignedTableId) {
      anchoredFamilyTable.set(g.familyId, g.assignedTableId);
    }
  }

  // Sort family units by constraint tightness
  const familyUnits = Array.from(familyMap.entries()).map(([familyId, members]) => {
    const hasWheelchair = members.some((m) => m.mobility === 'wheelchair');
    const hasCritical = members.some((m) => m.warmthNeed === 'critical');
    const hasConflict = members.some((m) => m.conflictsWith.length > 0);
    const hasVip = members.some((m) => m.vipTier === 'elder-vip');
    const hasRsvp = members.some((m) => m.isLastMinuteRsvp);
    const tightness =
      (hasWheelchair ? 1000 : 0) +
      (hasCritical ? 400 : 0) +
      (hasConflict ? 250 : 0) +
      (hasVip ? 150 : 0) +
      (hasRsvp ? 80 : 0) +
      members.length * 6;
    return { familyId, members, tightness };
  });

  familyUnits.sort((a, b) => b.tightness - a.tightness);

  const tableById = new Map<string, BanquetTable>();
  for (const t of venue.tables) tableById.set(t.id, t);

  const scoreTableForGuest = (guest: Guest, table: BanquetTable): number => {
    const m = tableMetrics.get(table.id)!;
    const seated = tableOccupancy.get(table.id)!;

    // Capacity guard
    if (seated.length >= table.capacity) return -1e9;
    if (m.overlapWarning) return -5e7;

    let score = 0;

    // Hard conflict guard
    for (const other of seated) {
      if (guest.conflictsWith.includes(other.id) || other.conflictsWith.includes(guest.id)) {
        return -1e8;
      }
    }

    // Adjacent table rivalry soft penalty
    const adjIds = neighborTables.get(table.id) ?? [];
    for (const adjId of adjIds) {
      const adjGuests = tableOccupancy.get(adjId) ?? [];
      for (const other of adjGuests) {
        if (guest.conflictsWith.includes(other.id) || other.conflictsWith.includes(guest.id)) {
          score -= 420;
        }
      }
    }

    // Wheelchair hard requirements
    const currentWc = seated.filter((x) => x.mobility === 'wheelchair').length;
    if (guest.mobility === 'wheelchair') {
      if (!table.wheelchairAccessible || !m.wheelchairPathClear || currentWc >= table.wheelchairSlots) {
        return -8e7;
      }
      score += 420;
    } else if (table.wheelchairAccessible && table.wheelchairSlots > currentWc && seated.length >= table.capacity - 1) {
      // Slightly reserve wheelchair tables for wheelchair families unless needed
      score -= 18;
    }

    // Thermal & draught matching
    if (guest.warmthNeed === 'critical') {
      if (m.effectiveTempC < ELDER_MIN_TEMP_C) {
        score -= 50000 + (ELDER_MIN_TEMP_C - m.effectiveTempC) * 4000;
      } else {
        score += (m.effectiveTempC - ELDER_MIN_TEMP_C) * 45;
      }
      if (m.maxDraught > ELDER_MAX_DRAUGHT) {
        score -= 45000 + (m.maxDraught - ELDER_MAX_DRAUGHT) * 30000;
      } else {
        score += (ELDER_MAX_DRAUGHT - m.maxDraught) * 140;
      }
    } else if (guest.warmthNeed === 'high') {
      // Everyone wants warm tables!
      score += (m.effectiveTempC - 16) * 14 - m.maxDraught * 40;
    } else {
      // Youth / tolerant guests handle cooler edges gracefully so warm spots stay free
      score += (m.effectiveTempC - 14) * 3;
    }

    // Mandap sightline for VIPs/elders
    if (guest.vipTier === 'elder-vip') {
      score += m.mandapScore * 160;
    } else if (guest.vipTier === 'family-vip') {
      score += m.mandapScore * 75;
    } else {
      score += m.mandapScore * 20;
    }

    // Family affinity bonus
    const sameFamHere = seated.filter((x) => x.familyId === guest.familyId).length;
    score += sameFamHere * 110;

    // Stability bonus (for incremental re-solve minimal disruption)
    if (prevAssignments.get(guest.id) === table.id) {
      score += stabilityWeight * 16;
    }

    return score;
  };

  // Phase 1: Family-level greedy placement with single-guest fallback
  for (const unit of familyUnits) {
    const members = [...unit.members].sort((a, b) => {
      const aw = (a.mobility === 'wheelchair' ? 4 : 0) + (a.warmthNeed === 'critical' ? 2 : 0);
      const bw = (b.mobility === 'wheelchair' ? 4 : 0) + (b.warmthNeed === 'critical' ? 2 : 0);
      return bw - aw;
    });

    const wcNeeded = members.filter((m) => m.mobility === 'wheelchair').length;
    const anchorTid = anchoredFamilyTable.get(unit.familyId);

    // Check if entire family fits cleanly at a single table
    let bestWholeTable: BanquetTable | null = null;
    let bestWholeScore = -Infinity;

    for (const table of venue.tables) {
      const seated = tableOccupancy.get(table.id)!;
      if (seated.length + members.length > table.capacity) continue;
      if (wcNeeded > 0) {
        const tm = tableMetrics.get(table.id)!;
        const usedWc = seated.filter((x) => x.mobility === 'wheelchair').length;
        if (!table.wheelchairAccessible || !tm.wheelchairPathClear || usedWc + wcNeeded > table.wheelchairSlots) {
          continue;
        }
      }

      // Compute combined score for all family members
      let unitScore = anchorTid === table.id ? 600 : 0;
      let hasHardConflict = false;
      for (const m of members) {
        const s = scoreTableForGuest(m, table);
        if (s < -1e7) {
          hasHardConflict = true;
          break;
        }
        unitScore += s;
      }
      if (hasHardConflict) continue;

      // Bonus for filling table cleanly without leaving tiny 1-seat fragmentation
      const remAfter = table.capacity - (seated.length + members.length);
      if (remAfter === 0 || remAfter >= 3) unitScore += 25;

      if (unitScore > bestWholeScore) {
        bestWholeScore = unitScore;
        bestWholeTable = table;
      }
    }

    if (bestWholeTable && bestWholeScore > -5e4) {
      const list = tableOccupancy.get(bestWholeTable.id)!;
      for (const m of members) {
        m.assignedTableId = bestWholeTable.id;
        list.push(m);
      }
      continue;
    }

    // Fallback: place member-by-member preferring already-started family table or adjacent tables
    for (const m of members) {
      let bestTable: BanquetTable | null = null;
      let bestScore = -Infinity;

      for (const table of venue.tables) {
        const s = scoreTableForGuest(m, table);
        if (s > bestScore) {
          bestScore = s;
          bestTable = table;
        }
      }

      if (bestTable) {
        m.assignedTableId = bestTable.id;
        tableOccupancy.get(bestTable.id)!.push(m);
      }
    }
  }

  // Phase 2: Fast Min-Conflict & Thermal-Fairness Swap Refinement among active guests
  // Zero-allocation evaluation using representative guest buckets per table (<35ms for 400 guests).
  const evaluateGuestAtTable = (guest: Guest, table: BanquetTable, ignoreGuestId?: string): number => {
    const m = tableMetrics.get(table.id)!;
    const seated = tableOccupancy.get(table.id)!;
    let effectiveLen = seated.length;
    if (ignoreGuestId) {
      for (let i = 0; i < seated.length; i++) {
        if (seated[i].id === ignoreGuestId) {
          effectiveLen--;
          break;
        }
      }
    }
    if (effectiveLen >= table.capacity) return -1e9;
    if (m.overlapWarning) return -5e7;

    let wcHere = 0;
    let sameFam = 0;
    const gHasConflicts = guest.conflictsWith.length > 0;
    for (let i = 0; i < seated.length; i++) {
      const other = seated[i];
      if (other.id === ignoreGuestId) continue;
      if (
        (gHasConflicts && guest.conflictsWith.includes(other.id)) ||
        (other.conflictsWith.length > 0 && other.conflictsWith.includes(guest.id))
      ) {
        return -1e8;
      }
      if (other.mobility === 'wheelchair') wcHere++;
      if (other.familyId === guest.familyId) sameFam++;
    }

    if (guest.mobility === 'wheelchair') {
      if (!table.wheelchairAccessible || !m.wheelchairPathClear || wcHere >= table.wheelchairSlots) {
        return -8e7;
      }
    }

    let score = 0;
    if (gHasConflicts) {
      const adjIds = neighborTables.get(table.id) ?? [];
      for (let a = 0; a < adjIds.length; a++) {
        const adjList = tableOccupancy.get(adjIds[a])!;
        for (let j = 0; j < adjList.length; j++) {
          const other = adjList[j];
          if (
            other.id !== ignoreGuestId &&
            (guest.conflictsWith.includes(other.id) || other.conflictsWith.includes(guest.id))
          ) {
            score -= 420;
          }
        }
      }
    }

    if (guest.warmthNeed === 'critical') {
      if (m.effectiveTempC < ELDER_MIN_TEMP_C) {
        score -= 50000 + (ELDER_MIN_TEMP_C - m.effectiveTempC) * 4000;
      } else {
        score += (m.effectiveTempC - ELDER_MIN_TEMP_C) * 45;
      }
      if (m.maxDraught > ELDER_MAX_DRAUGHT) {
        score -= 45000 + (m.maxDraught - ELDER_MAX_DRAUGHT) * 30000;
      } else {
        score += (ELDER_MAX_DRAUGHT - m.maxDraught) * 140;
      }
    } else if (guest.warmthNeed === 'high') {
      score += (m.effectiveTempC - 16) * 14 - m.maxDraught * 40;
    } else {
      score += (m.effectiveTempC - 14) * 3;
    }

    if (guest.vipTier === 'elder-vip') score += m.mandapScore * 160;
    else if (guest.vipTier === 'family-vip') score += m.mandapScore * 75;
    else score += m.mandapScore * 20;

    score += sameFam * 110;

    if (prevAssignments.get(guest.id) === table.id) {
      score += stabilityWeight * 16;
    }

    return score;
  };

  // Up to 3 deterministic refinement sweeps over active guests
  for (let pass = 0; pass < 3; pass++) {
    let improved = false;

    for (let idx = 0; idx < activeGuests.length; idx++) {
      const ga = activeGuests[idx];
      if (!ga.assignedTableId) continue;
      const ta = tableById.get(ga.assignedTableId);
      if (!ta) continue;

      const curScoreA = evaluateGuestAtTable(ga, ta, ga.id);

      // First try direct move to an empty slot on a better table
      let bestMoveTable: BanquetTable | null = null;
      let bestMoveDelta = 10;

      for (let ti = 0; ti < venue.tables.length; ti++) {
        const tb = venue.tables[ti];
        if (tb.id === ta.id) continue;
        if (tableOccupancy.get(tb.id)!.length < tb.capacity) {
          const candScore = evaluateGuestAtTable(ga, tb);
          const delta = candScore - curScoreA;
          if (delta > bestMoveDelta) {
            bestMoveDelta = delta;
            bestMoveTable = tb;
          }
        }
      }

      if (bestMoveTable) {
        const listA = tableOccupancy.get(ta.id)!;
        const idxA = listA.findIndex((x) => x.id === ga.id);
        if (idxA !== -1) listA.splice(idxA, 1);
        ga.assignedTableId = bestMoveTable.id;
        tableOccupancy.get(bestMoveTable.id)!.push(ga);
        improved = true;
        continue;
      }

      // Otherwise scan active swap partners across other tables (deduped per profile on each table)
      let bestSwapTarget: Guest | null = null;
      let bestSwapDelta = 15;

      for (let ti = 0; ti < venue.tables.length; ti++) {
        const tb = venue.tables[ti];
        if (tb.id === ta.id) continue;
        const occB = tableOccupancy.get(tb.id)!;
        const seenSignature = new Set<string>();

        for (let j = 0; j < occB.length; j++) {
          const gb = occB[j];
          if (!activeGuestIds.has(gb.id)) continue;
          const sig = `${gb.familyId}|${gb.mobility}|${gb.warmthNeed}|${gb.conflictsWith.length > 0 ? 1 : 0}`;
          if (seenSignature.has(sig)) continue;
          seenSignature.add(sig);

          const curScoreB = evaluateGuestAtTable(gb, tb, gb.id);
          const newScoreA = evaluateGuestAtTable(ga, tb, gb.id);
          const newScoreB = evaluateGuestAtTable(gb, ta, ga.id);

          const delta = newScoreA + newScoreB - (curScoreA + curScoreB);
          if (delta > bestSwapDelta) {
            bestSwapDelta = delta;
            bestSwapTarget = gb;
          }
        }
      }

      if (bestSwapTarget && bestSwapTarget.assignedTableId) {
        const tb = tableById.get(bestSwapTarget.assignedTableId)!;
        const listA = tableOccupancy.get(ta.id)!;
        const listB = tableOccupancy.get(tb.id)!;
        const idxA = listA.findIndex((x) => x.id === ga.id);
        const idxB = listB.findIndex((x) => x.id === bestSwapTarget.id);
        if (idxA !== -1 && idxB !== -1) {
          listA[idxA] = bestSwapTarget;
          listB[idxB] = ga;
          ga.assignedTableId = tb.id;
          bestSwapTarget.assignedTableId = ta.id;
          improved = true;
        }
      }
    }

    if (!improved) break;
  }
}

function buildExplanations(args: {
  mode: 'full' | 'incremental';
  triggerReason: string;
  affectedCount: number;
  totalPartitions: number;
  guestsMoved: number;
  guestsUntouched: number;
  evaluation: EvaluationResult;
  guests: Guest[];
  tableMap: Map<string, BanquetTable>;
  partitionDeltas: PartitionDelta[];
}): string[] {
  const {
    mode,
    triggerReason,
    affectedCount,
    totalPartitions,
    guestsMoved,
    guestsUntouched,
    evaluation,
    guests,
    tableMap,
    partitionDeltas,
  } = args;

  const lines: string[] = [];

  if (mode === 'incremental') {
    const labels = partitionDeltas
      .filter((d) => d.affected)
      .map((d) => d.label)
      .slice(0, 6)
      .join(', ');
    lines.push(
      `Partition Diff (${triggerReason}): ${affectedCount}/${totalPartitions} sectors affected (${labels || 'RSVP intake'}). Relocated ${guestsMoved} guests while preserving ${guestsUntouched} anchored seats.`,
    );
  } else {
    lines.push(
      `Full Arena Solve (${triggerReason}): Evaluated all ${totalPartitions} thermal partitions and seated ${evaluation.seatedGuests}/${guests.length} guests.`,
    );
  }

  // Highlight featured grandparent & uncle check
  const dada = guests.find((g) => g.name.includes('Dada Harihar'));
  if (dada?.assignedTableId) {
    const tm = evaluation.tableMetrics.get(dada.assignedTableId);
    const tbl = tableMap.get(dada.assignedTableId);
    if (tm && tbl) {
      lines.push(
        `Grandparents Anchor: ${dada.name} at ${tbl.label} (${tm.effectiveTempC.toFixed(1)}°C perceived, ${tm.maxDraught.toFixed(2)} m/s draught, wheelchair ${tm.wheelchairPathClear ? 'clear' : 'alert'}).`,
      );
    }
  }

  const chacha = guests.find((g) => g.name.includes('Chacha Ramesh'));
  const mama = guests.find((g) => g.name.includes('Mama Suresh'));
  if (chacha?.assignedTableId && mama?.assignedTableId) {
    const ta = tableMap.get(chacha.assignedTableId);
    const tb = tableMap.get(mama.assignedTableId);
    if (ta && tb) {
      const dist = distance(ta.x, ta.y, tb.x, tb.y).toFixed(1);
      lines.push(
        `Rivalry Buffer: Chacha Ramesh (${ta.label}) & Mama Suresh (${tb.label}) placed ${dist}m apart.`,
      );
    }
  }

  lines.push(
    `Verification: ${evaluation.wheelchairSatisfied}/${evaluation.wheelchairTotal} wheelchair seats clear, ${evaluation.rivalryPairsSeparated}/${evaluation.rivalryPairsTotal} rival pairs separated, ${evaluation.familiesIntact}/${evaluation.familiesTotal} families seated together.`,
  );

  return lines;
}
