import { lintSeatingLayout } from '../../src/engine/conflictLinter';
import { computeRepairDiffSummary } from '../../src/engine/repairDiff';
import { solveSeating } from '../../src/engine/solverCore';
import type { ParseRsvpStepOutput } from './parseRsvp';
import {
  computeTtlSeconds,
  isLocalStackRuntime,
  loadPlanRecord,
  logEvent,
  savePlanRecordWithLock,
  StoredPlanRecord,
} from './shared';

/**
 * AWS Step Functions State 2 (`ThermalRepairAndPersist`) — Claim-Check Pattern:
 * Reads the latest plan from DynamoDB, runs `lintSeatingLayout` + `solveSeating`
 * (`stabilityPenaltyPerGuest: 50`) + `computeRepairDiffSummary`, persists the repaired
 * plan back to DynamoDB with optimistic locking, and emits compact metrics.
 */
export async function handler(input: ParseRsvpStepOutput) {
  const startedAt = Date.now();
  const planId = typeof input.planId === 'string' ? input.planId.trim() : '';
  if (!planId) {
    throw new Error('ThermalRepairAndPersist requires a valid planId.');
  }

  const existing = await loadPlanRecord(planId);
  if (!existing) {
    throw new Error(`Plan "${planId}" was not found in DynamoDB.`);
  }

  const {
    venue,
    thermalConfig,
    groups,
    guests,
    assignments: prevAssignments,
    unassignedGuestIds: prevUnassigned,
    weights,
  } = existing;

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

  const currentVersion = existing.version ?? 1;
  const expectedVersion =
    typeof input.expectedVersion === 'number' ? input.expectedVersion : currentVersion;
  const nextVersion = currentVersion + 1;
  const updatedAt = new Date().toISOString();
  const expiresAt = computeTtlSeconds();

  const record: StoredPlanRecord = {
    ...existing,
    version: nextVersion,
    updatedAt,
    expiresAt,
    assignments: solved.assignments,
    unassignedGuestIds: solved.unassignedGuestIds,
    lastResult: solved.result,
    lastRepairDiff: repairDiff,
  };

  await savePlanRecordWithLock(record, expectedVersion);

  const durationMs = Date.now() - startedAt;
  logEvent({
    event: 'rsvp_repair',
    planId,
    durationMs,
    status: 'REPAIRED',
    hardViolations: solved.result.hardViolations,
    version: nextVersion,
  });

  return {
    planId,
    status: 'REPAIRED',
    version: nextVersion,
    updatedAt,
    sharePath: `/studio?planId=${encodeURIComponent(planId)}`,
    cloudBackend: isLocalStackRuntime() ? 'localstack' : 'aws',
    validEntries: input.validEntries ?? 0,
    addedGuestsCount: input.addedGuestsCount ?? 0,
    newRivalriesCount: input.newRivalriesCount ?? 0,
    hardViolations: solved.result.hardViolations,
    result: solved.result,
    repairDiff,
  };
}
