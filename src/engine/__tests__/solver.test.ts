import { describe, expect, it } from 'vitest';
import { createLastMinuteRsvpBatch, createVenuePreset, generateInitialGuests } from '../../data/presets';
import { computeHeatmapField } from '../thermalField';
import { evaluateArenaState, solveSeating } from '../seatingSolver';

describe('Shaadi Seating Solver Engine', () => {
  it('generates exactly 400 initial guests with elders, wheelchair users, and uncle rivalries', () => {
    const guests = generateInitialGuests();
    expect(guests).toHaveLength(400);
    const wheelchairGuests = guests.filter((g) => g.mobility === 'wheelchair');
    const criticalElders = guests.filter((g) => g.warmthNeed === 'critical');
    const rivals = guests.filter((g) => g.conflictsWith.length > 0);
    expect(wheelchairGuests.length).toBeGreaterThanOrEqual(4);
    expect(criticalElders.length).toBeGreaterThanOrEqual(20);
    expect(rivals.length).toBeGreaterThanOrEqual(6);
  });

  it('solves all 400 guests across thermal zones with zero hard constraint violations', () => {
    const venue = createVenuePreset('shamiana');
    const guests = generateInitialGuests();
    const field = computeHeatmapField(venue);

    const result = solveSeating({
      venue,
      guests,
      field,
      mode: 'full',
      prevSnapshots: null,
      triggerReason: 'Initial full solve',
    });

    expect(result.evaluation.seatedGuests).toBe(400);
    expect(result.evaluation.hardViolations).toBe(0);
    expect(result.evaluation.wheelchairSatisfied).toBe(result.evaluation.wheelchairTotal);
    expect(result.evaluation.rivalryPairsSeparated).toBe(result.evaluation.rivalryPairsTotal);
    expect(result.evaluation.minElderTempC).toBeGreaterThanOrEqual(19.2);
    expect(result.report.durationMs).toBeLessThan(1500);
  });

  it('detects dirty partitions and performs incremental repair when a heater is disabled or moved', () => {
    const venue = createVenuePreset('shamiana');
    const guests = generateInitialGuests();
    const field1 = computeHeatmapField(venue);

    const initial = solveSeating({
      venue,
      guests,
      field: field1,
      mode: 'full',
      prevSnapshots: null,
      triggerReason: 'Initial setup',
    });

    // Mutate only one heater (turn off H-3 on the west wing)
    const modifiedVenue = {
      ...venue,
      heaters: venue.heaters.map((h) => (h.id === 'H-3' ? { ...h, active: false } : h)),
    };
    const field2 = computeHeatmapField(modifiedVenue);

    const repaired = solveSeating({
      venue: modifiedVenue,
      guests: initial.guests,
      field: field2,
      mode: 'incremental',
      prevSnapshots: initial.snapshots,
      triggerReason: 'Disabled West Hearth Tower',
    });

    expect(repaired.report.mode).toBe('incremental');
    expect(repaired.report.affectedPartitionIds.length).toBeGreaterThan(0);
    expect(repaired.report.affectedPartitionIds.length).toBeLessThan(repaired.report.totalPartitions);
    expect(repaired.report.guestsUntouched).toBeGreaterThan(250);
    expect(repaired.evaluation.hardViolations).toBe(0);
  });

  it('absorbs a last-minute +8 family RSVP with wheelchair & elder via incremental repair', () => {
    const venue = createVenuePreset('shamiana');
    const guests = generateInitialGuests();
    const field = computeHeatmapField(venue);

    const initial = solveSeating({
      venue,
      guests,
      field,
      mode: 'full',
      prevSnapshots: null,
      triggerReason: 'Initial setup',
    });

    const rsvpBatch = createLastMinuteRsvpBatch(1, initial.guests.length, 8);
    const updatedGuests = [...initial.guests, ...rsvpBatch];

    const afterRsvp = solveSeating({
      venue,
      guests: updatedGuests,
      field,
      mode: 'incremental',
      prevSnapshots: initial.snapshots,
      triggerReason: 'Last-minute family RSVP (+8 guests)',
    });

    expect(afterRsvp.evaluation.seatedGuests).toBe(408);
    expect(afterRsvp.evaluation.hardViolations).toBe(0);
    expect(afterRsvp.evaluation.wheelchairSatisfied).toBe(afterRsvp.evaluation.wheelchairTotal);
    expect(afterRsvp.report.guestsUntouched).toBeGreaterThan(340);
  });

  it('detects manual rivalry violations immediately in evaluateArenaState', () => {
    const venue = createVenuePreset('shamiana');
    const guests = generateInitialGuests();
    const field = computeHeatmapField(venue);

    const solved = solveSeating({
      venue,
      guests,
      field,
      mode: 'full',
      prevSnapshots: null,
      triggerReason: 'Initial',
    });

    // Manually move Mama Suresh onto Chacha Ramesh's table
    const chacha = solved.guests.find((g) => g.name.includes('Chacha Ramesh'))!;
    const broken = solved.guests.map((g) =>
      g.name.includes('Mama Suresh') ? { ...g, assignedTableId: chacha.assignedTableId } : g,
    );

    const evalBroken = evaluateArenaState(venue, broken, field);
    expect(evalBroken.hardViolations).toBeGreaterThan(0);
    expect(evalBroken.issues.some((i) => i.type === 'rivalry')).toBe(true);
  });
});
