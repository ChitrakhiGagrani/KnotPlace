import { describe, expect, it } from 'vitest';
import { VENUE_PRESETS } from '../data/presets';
import { computeSeatPovPose, GUEST_EYE_HEIGHT_M, SEAT_POV_ORBIT_RADIUS_M } from '../utils/seatPov';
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
});
