import { describe, expect, it } from 'vitest';
import { VENUE_PRESETS } from '../data/presets';
import { computeSeatPovPose, GUEST_EYE_HEIGHT_M, SEAT_POV_ORBIT_RADIUS_M } from '../utils/seatPov';
import {
  buildCloudShareUrl,
  normalizeApiBaseUrl,
  pollRsvpExecution,
  RsvpExecutionStatusResponse,
  RsvpWorkflowStage,
} from '../services/awsClient';
import {
  computeTtlSeconds,
  createEditToken,
  createShortPlanId,
  hashEditToken,
  MAX_RSVP_BYTES,
  MAX_RSVP_LINES,
  PLAN_TTL_SECONDS,
  validateRsvpPayloadSize,
  verifyEditToken,
} from '../../aws/lambdas/security';
import { applyRsvpEntriesToState } from './rsvpBatch';
import { computeRepairDiffSummary } from './repairDiff';
import { runAllLinterTests } from './conflictLinter.test';
import { runAllPersistenceTests } from './persistence.test';
import { runAllRsvpTests } from './rsvpParser.test';
import { runAllSolverTests } from './solver.test';
import { runAllThermalTests } from './thermalField.test';

describe('KnotPlace Unified Engine Test Suites', () => {
  it('passes all 2D advection-diffusion thermal field tests', () => {
    const reports = runAllThermalTests();
    for (const r of reports) {
      expect(r.passed, `${r.name}: ${r.details}`).toBe(true);
    }
  });

  it('passes all solver core & surgical repair tests', () => {
    const reports = runAllSolverTests();
    for (const r of reports) {
      expect(r.passed, `${r.name}: ${r.details}`).toBe(true);
    }
  });

  it('passes all real-time conflict linter tests', () => {
    const reports = runAllLinterTests();
    for (const r of reports) {
      expect(r.passed, `${r.name}: ${r.details}`).toBe(true);
    }
  });

  it('passes all WhatsApp / natural-language RSVP parser tests', () => {
    const reports = runAllRsvpTests();
    for (const r of reports) {
      expect(r.passed, `${r.name}: ${r.details}`).toBe(true);
    }
  });

  it('passes all localStorage persistence & backup restore tests', () => {
    const reports = runAllPersistenceTests();
    for (const r of reports) {
      expect(r.passed, `${r.name}: ${r.details}`).toBe(true);
    }
  });

  it('computes dynamic eye-level Seat POV poses facing the Shaadi Mandap', () => {
    const layout = VENUE_PRESETS[0].layout;
    const mandap = layout.fixtures.find((f) => f.type === 'mandap')!;
    const table = layout.tables[layout.tables.length - 1];

    const pose = computeSeatPovPose(table, null, mandap, layout.hall);
    expect(pose.eyePos[1]).toBe(GUEST_EYE_HEIGHT_M);
    expect(pose.totalSeats).toBe(table.capacity);

    // Orbit target must lie SEAT_POV_ORBIT_RADIUS_M ahead along the gaze vector toward Mandap
    const eyeToTarget = Math.hypot(
      pose.orbitTarget[0] - pose.eyePos[0],
      pose.orbitTarget[1] - pose.eyePos[1],
      pose.orbitTarget[2] - pose.eyePos[2]
    );
    expect(eyeToTarget).toBeCloseTo(SEAT_POV_ORBIT_RADIUS_M, 4);

    // Cycling seat indices wraps deterministically around the table
    const nextPose = computeSeatPovPose(table, pose.seatIndex + 1, mandap, layout.hall);
    expect(nextPose.seatIndex).toBe((pose.seatIndex + 1) % pose.totalSeats);
    expect(nextPose.eyePos[0]).not.toBeCloseTo(pose.eyePos[0], 3);
  });

  it('normalizes AWS/LocalStack endpoints and shares symmetric RSVP/repair helpers', () => {
    expect(normalizeApiBaseUrl('  http://localhost:4566/restapis/abc/prod/_user_request_///  ')).toBe(
      'http://localhost:4566/restapis/abc/prod/_user_request_'
    );
    expect(normalizeApiBaseUrl('   ')).toBeNull();
    expect(buildCloudShareUrl('shaadi-a1b2c3')).toContain('/studio?planId=shaadi-a1b2c3');

    const applied = applyRsvpEntriesToState(
      [
        {
          tempId: 'tmp-1',
          name: 'Kulkarni Family',
          side: 'bride',
          headcount: 3,
          tagCounts: { wheelchair: 1, elderly: 1 },
          separateFromGroupIds: ['grp-existing'],
          separateFromTempIds: [],
        },
      ],
      [
        {
          id: 'grp-existing',
          name: 'Gupta Family',
          side: 'groom',
          tags: ['regular'],
          separateFromGroupIds: [],
          preferNearGroupIds: [],
        },
      ],
      [
        {
          id: 'gst-ex-1',
          name: 'Gupta Guest 1',
          familyGroupId: 'grp-existing',
          tags: ['regular'],
          avoidGuestIds: [],
        },
      ],
      [],
      'teststamp'
    );

    expect(applied.addedGroupIds).toEqual(['grp-rsvp-teststamp-0']);
    expect(applied.newGuests).toHaveLength(3);
    expect(applied.groups.find((g) => g.id === 'grp-existing')?.separateFromGroupIds).toContain(
      'grp-rsvp-teststamp-0'
    );

    const tables = VENUE_PRESETS[0].layout.tables.slice(0, 2);
    const diff = computeRepairDiffSummary({
      prevAssignments: { [tables[0].id]: ['gst-ex-1'] },
      nextAssignments: { [tables[1].id]: ['gst-ex-1'] },
      tables,
      groups: applied.groups,
      guests: [applied.guests[applied.guests.length - 1]],
      solveTimeMs: 12,
      violationsBefore: 2,
      violationsAfter: 0,
    });
    expect(diff.violationsBefore).toBe(2);
    expect(diff.violationsAfter).toBe(0);
    expect(diff.moves).toHaveLength(1);
    expect(diff.moves[0].toTableLabel).toBe(tables[1].label);
  });

  it('generates and verifies editTokens, shaadi-<12-hex> IDs, Unix-seconds TTL, and RSVP payload bounds', () => {
    const planId = createShortPlanId();
    expect(planId).toMatch(/^shaadi-[0-9a-f]{12}$/);

    const token = createEditToken();
    expect(token).toMatch(/^[0-9a-f]{32}$/);

    const hash = hashEditToken(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toBe(token);
    expect(verifyEditToken(token, hash)).toBe(true);
    expect(verifyEditToken(`${token}x`, hash)).toBe(false);
    expect(verifyEditToken(undefined, hash)).toBe(false);

    const fixedNowMs = 1_750_000_000_000;
    const ttl = computeTtlSeconds(fixedNowMs);
    expect(ttl).toBe(Math.floor(fixedNowMs / 1000) + PLAN_TTL_SECONDS);
    expect(ttl).toBeLessThan(10_000_000_000); // strictly Unix seconds, not ms

    expect(
      validateRsvpPayloadSize('Kulkarni Uncle family 4 guests, 1 wheelchair, separate from Gupta')
    ).toEqual({
      ok: true,
      linesCount: 1,
      bytes: 65,
    });

    const overLines = Array.from({ length: MAX_RSVP_LINES + 1 }, (_, i) => `Family ${i}`).join('\n');
    expect(validateRsvpPayloadSize(overLines).ok).toBe(false);

    const overBytes = 'a'.repeat(MAX_RSVP_BYTES + 1);
    expect(validateRsvpPayloadSize(overBytes).ok).toBe(false);

    expect(validateRsvpPayloadSize('Family 1', MAX_RSVP_LINES + 1).ok).toBe(false);
  });

  it('transitions async Step Functions polling stages cleanly and propagates terminal failures/cancellations', async () => {
    const stages: RsvpWorkflowStage[] = [];
    const sequence: RsvpExecutionStatusResponse[] = [
      {
        executionId: 'exec-1',
        executionArn: 'arn:aws:states:us-east-1:123:execution:knotplace-rsvp-repair:exec-1',
        status: 'RUNNING',
        durationMs: 120,
      },
      {
        executionId: 'exec-1',
        executionArn: 'arn:aws:states:us-east-1:123:execution:knotplace-rsvp-repair:exec-1',
        status: 'SUCCEEDED',
        durationMs: 410,
        output: { planId: 'shaadi-1234567890ab', status: 'REPAIRED', version: 2, hardViolations: 0 },
      },
    ];

    let idx = 0;
    const res = await pollRsvpExecution({
      fetchStatus: async () => sequence[Math.min(idx++, sequence.length - 1)],
      intervalMs: 1,
      timeoutMs: 1000,
      onStageChange: (stage) => stages.push(stage),
    });
    expect(res.status).toBe('SUCCEEDED');
    expect(res.output?.hardViolations).toBe(0);
    expect(stages).toEqual(['Parsing RSVP', 'Running Thermal Repair']);

    await expect(
      pollRsvpExecution({
        fetchStatus: async () => ({
          executionId: 'exec-fail',
          executionArn: 'arn:aws:states:us-east-1:123:execution:knotplace-rsvp-repair:exec-fail',
          status: 'FAILED',
          durationMs: 90,
          error: 'Simulated task failure',
        }),
        intervalMs: 1,
        timeoutMs: 1000,
      })
    ).rejects.toThrow('Simulated task failure');

    const controller = new AbortController();
    controller.abort();
    await expect(
      pollRsvpExecution({
        fetchStatus: async () => sequence[0],
        intervalMs: 1,
        timeoutMs: 1000,
        signal: controller.signal,
      })
    ).rejects.toThrow('cancelled');
  });
});
