import { lintSeatingLayout } from '../../src/engine/conflictLinter';
import { computeRepairDiffSummary } from '../../src/engine/repairDiff';
import { solveSeating } from '../../src/engine/solverCore';
import type { ParsedWorkflowState } from './parseRsvp';
import { isLocalStackRuntime, savePlanRecord, StoredPlanRecord } from './shared';

/**
 * AWS Step Functions State 2 (`ThermalRepairAndPersist`):
 * Evaluates thermal/draught/rivalry/wheelchair constraints, executes localized
 * stability-preserving repair (`stabilityPenaltyPerGuest: 50`), computes the
 * relocation diff, and persists the repaired seating plan to DynamoDB.
 */
export async function handler(state: ParsedWorkflowState) {
  const {
    planId,
    venue,
    thermalConfig,
    groups,
    guests,
    assignments: prevAssignments,
    unassignedGuestIds: prevUnassigned,
    weights,
    addedGroupIds,
    addedGroupNames,
    parsedEntriesCount,
  } = state;

  const lintBefore = lintSeatingLayout({
    layout: venue,
    groups,
    guests,
    assignments: prevAssignments,
    unassignedGuestIds: prevUnassigned,
    thermalConfig,
  });

  const conflictTableIds = Array.from(
    new Set(
      lintBefore.conflicts
        .filter((c) => c.type !== 'UNASSIGNED_OVERFLOW')
        .flatMap((c) => c.tableIds)
    )
  );

  const lockedAssignments: Record<string, string[]> = {};
  for (const t of venue.tables) {
    if (t.isLocked && prevAssignments[t.id]?.length) {
      lockedAssignments[t.id] = prevAssignments[t.id].slice(0, t.capacity);
    }
  }

  const solved = solveSeating({
    layout: venue,
    groups,
    guests,
    lockedAssignments,
    weights,
    previousAssignments: prevAssignments,
    stabilityPenaltyPerGuest: 50,
    conflictTableIds,
    thermalConfig,
  });

  const repairDiff = computeRepairDiffSummary({
    prevAssignments,
    nextAssignments: solved.assignments,
    tables: venue.tables,
    groups,
    guests,
    solveTimeMs: solved.result.solveTimeMs,
    violationsBefore: lintBefore.totalHardConflicts,
    violationsAfter: solved.result.hardViolations,
  });

  const updatedAt = new Date().toISOString();
  const expiresAt = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  const record: StoredPlanRecord = {
    planId,
    updatedAt,
    expiresAt,
    venue,
    thermalConfig,
    guests,
    groups,
    assignments: solved.assignments,
    unassignedGuestIds: solved.unassignedGuestIds,
    weights,
    lastResult: solved.result,
    lastRepairDiff: repairDiff,
  };

  await savePlanRecord(record);

  return {
    planId,
    updatedAt,
    sharePath: `/studio?planId=${encodeURIComponent(planId)}`,
    cloudBackend: isLocalStackRuntime() ? 'localstack' : 'aws',
    parsedEntriesCount,
    addedGroupIds,
    addedGroupNames,
    result: solved.result,
    repairDiff,
    groups,
    guests,
    assignments: solved.assignments,
    unassignedGuestIds: solved.unassignedGuestIds,
    venue,
    thermalConfig,
  };
}
