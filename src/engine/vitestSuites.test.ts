import { describe, expect, it } from 'vitest';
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
});
