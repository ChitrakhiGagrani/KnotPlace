import { ParsedRsvpEntry, parseRsvpMessages } from '../../src/engine/rsvpParser';
import { applyRsvpEntriesToState } from '../../src/engine/rsvpBatch';
import {
  computeTtlSeconds,
  loadPlanRecord,
  logEvent,
  savePlanRecordWithLock,
  StoredPlanRecord,
} from './shared';

export interface ParseRsvpStepInput {
  planId: string;
  rawRsvpText?: string;
  rawText?: string;
  entries?: ParsedRsvpEntry[];
  expectedVersion?: number;
}

export interface CompactParsedEntrySummary {
  name: string;
  headcount: number;
  side: ParsedRsvpEntry['side'];
  tags: ParsedRsvpEntry['tags'];
}

export interface ParseRsvpStepOutput {
  planId: string;
  expectedVersion: number;
  validEntries: number;
  skippedLines: number;
  addedGuestsCount: number;
  newRivalriesCount: number;
  parsedEntries: CompactParsedEntrySummary[];
}

/**
 * AWS Step Functions State 1 (`ParseAndValidateRsvp`) — Claim-Check Pattern:
 * Loads the plan from DynamoDB, parses `rawRsvpText`, applies symmetric rivalries,
 * persists updated guests/groups back to DynamoDB with optimistic locking, and
 * emits a compact (< 5 KB) summary to stay well under Step Functions' 256 KB limit.
 */
export async function handler(input: ParseRsvpStepInput): Promise<ParseRsvpStepOutput> {
  const startedAt = Date.now();
  const planId = typeof input.planId === 'string' ? input.planId.trim() : '';
  if (!planId) {
    throw new Error('ParseAndValidateRsvp requires a valid planId in DynamoDB.');
  }

  const existing = await loadPlanRecord(planId);
  if (!existing) {
    throw new Error(`Plan "${planId}" was not found in DynamoDB.`);
  }

  const rawText =
    typeof input.rawRsvpText === 'string'
      ? input.rawRsvpText
      : typeof input.rawText === 'string'
      ? input.rawText
      : '';

  const nonEmptyLines = rawText
    .split(/\r?\n|;/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const entries = rawText.trim()
    ? parseRsvpMessages(rawText, existing.groups)
    : Array.isArray(input.entries) && input.entries.length > 0
    ? input.entries
    : [];

  const validEntries = entries.length;
  const skippedLines = Math.max(0, nonEmptyLines.length - validEntries);
  const currentVersion = existing.version ?? 1;

  if (validEntries === 0) {
    logEvent({
      event: 'rsvp_parse',
      planId,
      durationMs: Date.now() - startedAt,
      status: 'NO_CHANGES',
      validEntries: 0,
      skippedLines,
    });
    return {
      planId,
      expectedVersion: currentVersion,
      validEntries: 0,
      skippedLines,
      addedGuestsCount: 0,
      newRivalriesCount: 0,
      parsedEntries: [],
    };
  }

  const prevRivalryCount = existing.groups.reduce(
    (sum, g) => sum + g.separateFromGroupIds.length,
    0
  );

  const applied = applyRsvpEntriesToState(
    entries,
    existing.groups,
    existing.guests,
    existing.unassignedGuestIds
  );

  const nextRivalryCount = applied.groups.reduce(
    (sum, g) => sum + g.separateFromGroupIds.length,
    0
  );
  const newRivalriesCount = Math.max(0, Math.round((nextRivalryCount - prevRivalryCount) / 2));

  const expectedVersion =
    typeof input.expectedVersion === 'number' ? input.expectedVersion : currentVersion;
  const nextVersion = currentVersion + 1;

  const updatedRecord: StoredPlanRecord = {
    ...existing,
    version: nextVersion,
    updatedAt: new Date().toISOString(),
    expiresAt: computeTtlSeconds(),
    groups: applied.groups,
    guests: applied.guests,
    unassignedGuestIds: applied.unassignedGuestIds,
  };

  await savePlanRecordWithLock(updatedRecord, expectedVersion);

  logEvent({
    event: 'rsvp_parse',
    planId,
    durationMs: Date.now() - startedAt,
    status: 'PARSED',
    validEntries,
    skippedLines,
    addedGuestsCount: applied.newGuests.length,
    newRivalriesCount,
    version: nextVersion,
  });

  return {
    planId,
    expectedVersion: nextVersion,
    validEntries,
    skippedLines,
    addedGuestsCount: applied.newGuests.length,
    newRivalriesCount,
    parsedEntries: entries.map((e) => ({
      name: e.name,
      headcount: e.headcount,
      side: e.side,
      tags: e.tags,
    })),
  };
}
