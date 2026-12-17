import { ParsedRsvpEntry, parseRsvpMessages } from '../../src/engine/rsvpParser';
import { applyRsvpEntriesToState } from '../../src/engine/rsvpBatch';
import {
  createShortPlanId,
  loadPlanRecord,
  sanitizePlanPayload,
  StoredPlanRecord,
} from './shared';

export interface ParseRsvpStepInput {
  planId?: string;
  rawText?: string;
  entries?: ParsedRsvpEntry[];
  snapshot?: Record<string, unknown>;
}

export interface ParsedWorkflowState extends Omit<StoredPlanRecord, 'updatedAt' | 'expiresAt'> {
  addedGroupIds: string[];
  addedGroupNames: string[];
  parsedEntriesCount: number;
  rawTextUsed: string;
}

/**
 * AWS Step Functions State 1 (`ParseAndValidateRsvp`):
 * Loads existing seating snapshot from DynamoDB (or accepts an inline Studio snapshot),
 * parses WhatsApp/RSVP lines when needed, creates symmetric rivalry links, and forwards
 * the updated state into `ThermalRepairAndPersist`.
 */
export async function handler(input: ParseRsvpStepInput): Promise<ParsedWorkflowState> {
  let basePlan: Omit<StoredPlanRecord, 'planId' | 'updatedAt' | 'expiresAt'> | null = null;
  let planId = typeof input.planId === 'string' && input.planId.trim() ? input.planId.trim() : '';

  if (input.snapshot && typeof input.snapshot === 'object') {
    basePlan = sanitizePlanPayload(input.snapshot);
  }

  if (!basePlan && planId) {
    const existing = await loadPlanRecord(planId);
    if (!existing) {
      throw new Error(`Plan "${planId}" was not found in DynamoDB.`);
    }
    basePlan = existing;
  }

  if (!basePlan) {
    throw new Error('Provide either a valid planId stored in DynamoDB or an inline plan snapshot.');
  }

  if (!planId) {
    planId = createShortPlanId();
  }

  const rawText = typeof input.rawText === 'string' ? input.rawText : '';
  const entries =
    Array.isArray(input.entries) && input.entries.length > 0
      ? input.entries
      : rawText.trim()
      ? parseRsvpMessages(rawText, basePlan.groups)
      : [];

  if (entries.length === 0) {
    throw new Error('No valid RSVP entries could be parsed from the request.');
  }

  const applied = applyRsvpEntriesToState(
    entries,
    basePlan.groups,
    basePlan.guests,
    basePlan.unassignedGuestIds
  );

  return {
    planId,
    venue: basePlan.venue,
    thermalConfig: basePlan.thermalConfig,
    groups: applied.groups,
    guests: applied.guests,
    assignments: basePlan.assignments,
    unassignedGuestIds: applied.unassignedGuestIds,
    weights: basePlan.weights,
    lastResult: basePlan.lastResult,
    lastRepairDiff: basePlan.lastRepairDiff,
    addedGroupIds: applied.addedGroupIds,
    addedGroupNames: applied.newGroups.map((g) => g.name),
    parsedEntriesCount: entries.length,
    rawTextUsed: rawText,
  };
}
