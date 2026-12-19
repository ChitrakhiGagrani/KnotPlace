import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { VENUE_PRESETS } from '../data/presets';
import { generateDemo400Guests } from '../data/demoGuests';
import { ScanRoomModal } from '../components/ScanRoomModal';
import { STUDIO_TOUR_STEPS, StudioTour } from '../components/StudioTour';
import { TopBar } from '../components/TopBar';
import { shouldShowSurgicalRepair, useGuestStore } from '../store/guestStore';
import { useVenueStore } from '../store/venueStore';
import { computeSeatPovPose, GUEST_EYE_HEIGHT_M, SEAT_POV_ORBIT_RADIUS_M } from '../utils/seatPov';
import {
  buildCloudShareUrl,
  normalizeApiBaseUrl,
  pollRsvpExecution,
  RsvpExecutionStatusResponse,
  RsvpWorkflowStage,
  ScanRoomResponse,
} from '../services/awsClient';
import { mapScannedRoomToVenueLayout } from '../utils/roomScanMapper';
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
import { solveSeating } from './solverCore';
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

  it('maps Gemini Vision scanned room objects with wall snapping, L-shaped dimensions, and merge/replace modes', () => {
    const baseVenue = VENUE_PRESETS[0].layout;
    const scan: ScanRoomResponse = {
      estimatedRoomShape: 'L-shaped',
      estimatedWidthM: 30,
      estimatedLengthM: 24,
      model: 'gemini-3.5-flash-lite',
      objects: [
        {
          id: 'scan-0',
          kind: 'door',
          label: 'Grand Foyer Gate',
          normX: 0.5,
          normY: 0.96,
          x: 15,
          y: 23.04,
          wall: 'south',
          confidence: 0.94,
        },
        {
          id: 'scan-1',
          kind: 'window',
          label: 'West Glass Window',
          normX: 0.04,
          normY: 0.5,
          x: 1.2,
          y: 12,
          wall: 'west',
          confidence: 0.89,
        },
        {
          id: 'scan-2',
          kind: 'heater',
          label: 'Patio Heater',
          normX: 0.25,
          normY: 0.4,
          x: 7.5,
          y: 9.6,
          wall: 'interior',
          confidence: 0.88,
        },
        {
          id: 'scan-3',
          kind: 'pillar',
          label: 'Hall Pillar',
          normX: 0.4,
          normY: 0.55,
          x: 12,
          y: 13.2,
          wall: 'interior',
          confidence: 0.82,
        },
        {
          id: 'scan-4',
          kind: 'mandap',
          label: 'Ceremonial Mandap',
          normX: 0.3,
          normY: 0.16,
          x: 9,
          y: 3.84,
          wall: 'interior',
          confidence: 0.95,
        },
      ],
    };

    const replaced = mapScannedRoomToVenueLayout({
      currentVenue: baseVenue,
      scanResult: scan,
      selectedObjectIds: scan.objects.map((o) => o.id),
      mode: 'replace',
      applyEstimatedHall: true,
    });

    expect(replaced.addedCount).toBe(5);
    expect(replaced.layout.hall.shape).toBe('l-shaped');
    expect(replaced.layout.hall.width).toBe(30);
    expect(replaced.layout.hall.length).toBe(24);
    expect(replaced.layout.hall.cutoutWidth).toBeGreaterThan(0);
    expect(replaced.layout.tables.length).toBe(baseVenue.tables.length);
    expect(replaced.layout.fixtures).toHaveLength(5);

    const door = replaced.layout.fixtures.find((f) => f.type === 'door')!;
    expect(door.width).toBeGreaterThan(door.height);
    expect(Math.abs(door.y - (24 - door.height / 2))).toBeLessThan(0.05);
    expect(door.isOpen).toBe(true);

    const win = replaced.layout.fixtures.find((f) => f.type === 'window')!;
    expect(win.height).toBeGreaterThan(win.width);
    expect(Math.abs(win.x - win.width / 2)).toBeLessThan(0.05);
    expect(win.isOpen).toBe(true);

    const heater = replaced.layout.fixtures.find((f) => f.type === 'heater')!;
    expect(heater.enabled).toBe(true);

    const merged = mapScannedRoomToVenueLayout({
      currentVenue: baseVenue,
      scanResult: scan,
      selectedObjectIds: ['scan-0'],
      mode: 'merge',
      applyEstimatedHall: false,
    });
    expect(merged.addedCount).toBe(1);
    expect(merged.layout.hall.shape).toBe(baseVenue.hall.shape);
    expect(merged.layout.fixtures.length).toBe(baseVenue.fixtures.length + 1);

    // Update Room Shell: empty room scan (no doors, no mandap, 1 window) removes old preset windows/pillars/heaters,
    // preserves existing doors, mandap, buffet, dj, and all tables.
    const shellNoDoor = mapScannedRoomToVenueLayout({
      currentVenue: baseVenue,
      scanResult: {
        ...scan,
        objects: [scan.objects[1]], // only west window, no door/mandap/heater/pillar
      },
      selectedObjectIds: ['scan-1'],
      mode: 'update-shell',
      applyEstimatedHall: false,
    });
    expect(shellNoDoor.keptExistingDoors).toBe(true);
    expect(shellNoDoor.layout.tables.length).toBe(baseVenue.tables.length);
    expect(shellNoDoor.layout.fixtures.filter((f) => f.type === 'window')).toHaveLength(1);
    expect(shellNoDoor.layout.fixtures.filter((f) => f.type === 'pillar')).toHaveLength(0);
    expect(shellNoDoor.layout.fixtures.filter((f) => f.type === 'heater')).toHaveLength(0);
    expect(shellNoDoor.layout.fixtures.some((f) => f.type === 'door')).toBe(true);
    expect(shellNoDoor.layout.fixtures.some((f) => f.type === 'mandap')).toBe(true);
    expect(shellNoDoor.layout.fixtures.some((f) => f.type === 'buffet')).toBe(true);
    expect(shellNoDoor.layout.fixtures.some((f) => f.type === 'dj')).toBe(true);

    // Update Room Shell with detected door & mandap replaces existing door & mandap
    const shellWithDoorAndMandap = mapScannedRoomToVenueLayout({
      currentVenue: baseVenue,
      scanResult: scan,
      selectedObjectIds: ['scan-0', 'scan-4'],
      mode: 'update-shell',
      applyEstimatedHall: false,
    });
    expect(shellWithDoorAndMandap.keptExistingDoors).toBe(false);
    expect(shellWithDoorAndMandap.layout.fixtures.filter((f) => f.type === 'door')).toHaveLength(1);
    expect(
      shellWithDoorAndMandap.layout.fixtures.find((f) => f.type === 'door')?.label
    ).toBe('Grand Foyer Gate');
    expect(shellWithDoorAndMandap.layout.fixtures.filter((f) => f.type === 'mandap')).toHaveLength(
      1
    );
    expect(
      shellWithDoorAndMandap.layout.fixtures.find((f) => f.type === 'mandap')?.label
    ).toBe('Ceremonial Mandap');
  });

  it('renders ScanRoomModal cleanly when opened with scanResult=null and update-shell default', () => {
    useVenueStore.getState().setScanRoomOpen(false);
    expect(useVenueStore.getState().isScanRoomOpen).toBe(false);
    expect(renderToStaticMarkup(React.createElement(ScanRoomModal))).toBe('');

    useVenueStore.getState().setScanRoomOpen(true);
    expect(useVenueStore.getState().isScanRoomOpen).toBe(true);
    const html = renderToStaticMarkup(React.createElement(ScanRoomModal, { forceOpen: true }));
    expect(html).toContain('Scan Room (Camera / Photo)');
    expect(html).toContain('Upload Photo');
    expect(html).toContain('Take Photo / Camera');
    expect(html).toContain('Try Sample Hall Photo');
    useVenueStore.getState().setScanRoomOpen(false);
  });

  it('renders the redesigned 3-zone TopBar cleanly with Simulate, + RSVP, and Auto-Seat', () => {
    const html = renderToStaticMarkup(
      React.createElement(MemoryRouter, null, React.createElement(TopBar))
    );
    expect(html).toContain('KnotPlace');
    expect(html).toContain('Simulate');
    expect(html).toContain('+ RSVP');
    expect(html).toContain('Auto-Seat');
    expect(html).not.toContain('400 Seats');
    for (const step of STUDIO_TOUR_STEPS) {
      expect(html).toContain(`data-tour="${step.id}"`);
    }
    expect(renderToStaticMarkup(React.createElement(StudioTour))).toBe('');
  });

  it('computes accurate repair stability excluding unseated overflow and prioritizes RSVP moves', () => {
    const tables = VENUE_PRESETS[0].layout.tables.slice(0, 3);
    const groups = [
      {
        id: 'grp-seated',
        name: 'Sharma Family',
        side: 'bride' as const,
        tags: ['regular' as const],
        separateFromGroupIds: [],
        preferNearGroupIds: [],
      },
      {
        id: 'grp-overflow',
        name: 'Mehra Family',
        side: 'groom' as const,
        tags: ['regular' as const],
        separateFromGroupIds: [],
        preferNearGroupIds: [],
      },
      {
        id: 'grp-rsvp',
        name: 'Kulkarni Family',
        side: 'bride' as const,
        tags: ['wheelchair' as const],
        separateFromGroupIds: [],
        preferNearGroupIds: [],
      },
    ];
    const guests = [
      { id: 'g-s1', name: 'Sharma 1', familyGroupId: 'grp-seated', tags: ['regular' as const], avoidGuestIds: [] },
      { id: 'g-s2', name: 'Sharma 2', familyGroupId: 'grp-seated', tags: ['regular' as const], avoidGuestIds: [] },
      { id: 'g-o1', name: 'Mehra 1', familyGroupId: 'grp-overflow', tags: ['regular' as const], avoidGuestIds: [] },
      { id: 'g-o2', name: 'Mehra 2', familyGroupId: 'grp-overflow', tags: ['regular' as const], avoidGuestIds: [] },
      { id: 'g-r1', name: 'Kulkarni 1', familyGroupId: 'grp-rsvp', tags: ['wheelchair' as const], avoidGuestIds: [] },
    ];

    // 1. Initial seating (previouslySeatedCount === 0) must set isInitialSeating=true and not claim "X% stable"
    const initialDiff = computeRepairDiffSummary({
      prevAssignments: {},
      nextAssignments: {
        [tables[0].id]: ['g-s1', 'g-s2', 'g-o1', 'g-o2', 'g-r1'],
      },
      tables,
      groups,
      guests,
      solveTimeMs: 42,
      violationsAfter: 0,
    });
    expect(initialDiff.isInitialSeating).toBe(true);
    expect(initialDiff.previouslySeatedCount).toBe(0);
    expect(initialDiff.seatedCount).toBe(5);

    // 2. Partial repair where overflow stays unseated (null -> null): must NOT count null->null as stayed
    const partialDiff = computeRepairDiffSummary({
      prevAssignments: {
        [tables[0].id]: ['g-s1', 'g-s2'],
      },
      nextAssignments: {
        [tables[0].id]: ['g-s1'],
        [tables[1].id]: ['g-s2'],
        [tables[2].id]: ['g-r1'],
      },
      tables,
      groups,
      guests,
      solveTimeMs: 28,
      violationsAfter: 0,
      addedRsvpGroupIds: ['grp-rsvp'],
    });
    expect(partialDiff.isInitialSeating).toBe(false);
    expect(partialDiff.previouslySeatedCount).toBe(2);
    expect(partialDiff.stayedCount).toBe(1); // g-s1 stayed; g-o1/g-o2 (null->null) are excluded
    expect(partialDiff.stabilityPct).toBe(50);
    // New RSVP -> Table must appear ahead of table-to-table move
    expect(partialDiff.moves[0].fromTableLabel).toBe('New RSVP');
    expect(partialDiff.moves[0].toTableLabel).toBe(tables[2].label);
    expect(partialDiff.moves[1].fromTableLabel).toBe(tables[0].label);
    expect(partialDiff.moves[1].toTableLabel).toBe(tables[1].label);
  });

  it('auto-expands unlocked tables up to 12 seats for late RSVP at 100% capacity with high stability and undo rollback', () => {
    const layout = VENUE_PRESETS[0].layout;
    const { groups: baseGroups, guests: baseGuests } = generateDemo400Guests();
    const initial = solveSeating({ layout, groups: baseGroups, guests: baseGuests });
    expect(initial.unassignedGuestIds.length).toBe(0);

    expect(
      shouldShowSurgicalRepair({
        seatedCount: 0,
        overflowCount: 5,
        conflictCount: 0,
        isLayoutDirty: false,
      })
    ).toBe(false);

    // Add a 5-guest late RSVP (405 guests on 400 seats, 0 spare seats)
    const lateBatch = applyRsvpEntriesToState(
      [
        {
          tempId: 'late-1',
          name: 'Patel Late Family',
          side: 'bride',
          headcount: 5,
          tagCounts: { wheelchair: 1, elderly: 1 },
          separateFromGroupIds: [],
          separateFromTempIds: [],
        },
      ],
      baseGroups,
      baseGuests,
      []
    );

    expect(
      shouldShowSurgicalRepair({
        seatedCount: initial.result.seatedCount,
        overflowCount: lateBatch.unassignedGuestIds.length,
        conflictCount: 0,
        isLayoutDirty: false,
      })
    ).toBe(true);

    const repaired = solveSeating({
      layout,
      groups: lateBatch.groups,
      guests: lateBatch.guests,
      previousAssignments: initial.assignments,
      stabilityPenaltyPerGuest: 50,
    });

    expect(repaired.unassignedGuestIds.length).toBe(0);
    expect(repaired.result.seatedCount).toBe(405);
    expect(repaired.result.hardViolations).toBe(0);
    expect(repaired.expandedTables?.length).toBeGreaterThan(0);
    for (const ex of repaired.expandedTables ?? []) {
      expect(ex.toCapacity).toBeLessThanOrEqual(12);
      expect(ex.toCapacity).toBeGreaterThan(ex.fromCapacity);
    }

    const diff = computeRepairDiffSummary({
      prevAssignments: initial.assignments,
      nextAssignments: repaired.assignments,
      tables: layout.tables.map((t) => {
        const exp = repaired.expandedTables?.find((e) => e.tableId === t.id);
        return exp ? { ...t, capacity: exp.toCapacity } : t;
      }),
      groups: lateBatch.groups,
      guests: lateBatch.guests,
      solveTimeMs: repaired.result.solveTimeMs,
      violationsAfter: repaired.result.hardViolations,
      addedRsvpGroupIds: lateBatch.addedGroupIds,
      expandedTables: repaired.expandedTables,
    });
    expect(diff.previouslySeatedCount).toBe(400);
    expect(diff.stabilityPct).toBeGreaterThanOrEqual(90);
    expect(diff.moves[0]?.fromTableLabel).toBe('New RSVP');

    // Verify Undo Repair restores previous table capacities cleanly
    useVenueStore.getState().loadPreset(VENUE_PRESETS[0].id);
    const prevCaps = useVenueStore
      .getState()
      .venue.tables.map((t) => ({ tableId: t.id, capacity: t.capacity }));
    useVenueStore
      .getState()
      .applyTableCapacities(
        (repaired.expandedTables ?? []).map((e) => ({
          tableId: e.tableId,
          capacity: e.toCapacity,
        }))
      );
    useGuestStore.setState({
      groups: lateBatch.groups,
      guests: lateBatch.guests,
      assignments: repaired.assignments,
      unassignedGuestIds: [],
      previousRepairSnapshot: {
        assignments: initial.assignments,
        unassignedGuestIds: [],
        lastResult: initial.result,
        lastSolvedSignature: null,
        previousTableCapacities: prevCaps,
      },
    });
    useGuestStore.getState().undoLastRepair();
    expect(
      useVenueStore.getState().venue.tables.every((t) => t.capacity === 10)
    ).toBe(true);
    expect(Object.values(useGuestStore.getState().assignments).flat().length).toBe(400);
  });
});
