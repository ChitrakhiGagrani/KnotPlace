import { VENUE_PRESETS } from '../data/presets';
import { generateDemo400Guests } from '../data/demoGuests';
import { Guest, GuestGroup } from '../types/guests';
import { VenueLayout } from '../types/venue';
import { lintSeatingLayout } from './conflictLinter';
import { solveSeating } from './solverCore';

interface LinterTestReport {
  name: string;
  passed: boolean;
  details: string;
}

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

function runCase(name: string, fn: () => string): LinterTestReport {
  try {
    return { name, passed: true, details: fn() };
  } catch (err) {
    return {
      name,
      passed: false,
      details: err instanceof Error ? err.message : String(err),
    };
  }
}

export function runAllLinterTests(): LinterTestReport[] {
  const reports: LinterTestReport[] = [];

  // 1. Clean solved 400-guest hall -> 0 conflicts, < 5ms lint time
  reports.push(
    runCase('1. Clean Solved Hall Zero False Positives', () => {
      const layout = VENUE_PRESETS[0].layout;
      const { groups, guests } = generateDemo400Guests();
      const solved = solveSeating({ layout, groups, guests });
      const report = lintSeatingLayout({
        layout,
        groups,
        guests,
        assignments: solved.assignments,
        unassignedGuestIds: solved.unassignedGuestIds,
      });

      assert(report.conflicts.length === 0, `Expected 0 conflicts, got ${report.conflicts.length}`);
      assert(report.totalHardConflicts === 0, `Expected totalHardConflicts=0, got ${report.totalHardConflicts}`);
      assert(report.overflowCount === 0, `Expected overflowCount=0, got ${report.overflowCount}`);
      assert(report.rivalryPairs.length === 0, `Expected 0 rivalry arcs, got ${report.rivalryPairs.length}`);
      return `0 conflicts, 0 false positives, lintTime=${report.lintTimeMs}ms`;
    })
  );

  // 2. Detects all 5 conflict types including locked table rivalry
  reports.push(
    runCase('2. Detects All 5 Hard Conflict Types', () => {
      const base = VENUE_PRESETS[0].layout;
      const win = base.fixtures.find((f) => f.type === 'window')!;

      // Create 4 close/problematic tables:
      // tbl-draught: directly inside NW window plume
      // tbl-wc: too close (1.0m) to tbl-lock so clearance < 1.3m
      // tbl-lock: locked table with Rival A, 2.5m from tbl-rival-b
      const layout: VenueLayout = {
        ...base,
        tables: [
          {
            id: 'tbl-draught',
            label: 'T-Draught',
            shape: 'round',
            x: win.x + 1.8,
            y: win.y,
            width: 1.85,
            height: 1.85,
            rotation: 0,
            capacity: 4,
            isLocked: false,
          },
          {
            id: 'tbl-wc',
            label: 'T-WC',
            shape: 'round',
            x: 15.0,
            y: 14.0,
            width: 1.85,
            height: 1.85,
            rotation: 0,
            capacity: 2,
            isLocked: false,
          },
          {
            id: 'tbl-lock',
            label: 'T-Locked',
            shape: 'round',
            x: 17.5,
            y: 14.0,
            width: 1.85,
            height: 1.85,
            rotation: 0,
            capacity: 4,
            isLocked: true,
          },
          {
            id: 'tbl-rival-b',
            label: 'T-RivalB',
            shape: 'round',
            x: 20.5,
            y: 14.0,
            width: 1.85,
            height: 1.85,
            rotation: 0,
            capacity: 4,
            isLocked: false,
          },
        ],
      };

      const groups: GuestGroup[] = [
        {
          id: 'g-eld',
          name: 'Elders',
          side: 'bride',
          tags: ['elderly'],
          separateFromGroupIds: [],
          preferNearGroupIds: [],
        },
        {
          id: 'g-wc',
          name: 'Wheelchair Clan',
          side: 'bride',
          tags: ['wheelchair'],
          separateFromGroupIds: [],
          preferNearGroupIds: [],
        },
        {
          id: 'g-riv-a',
          name: 'Sharma Clan',
          side: 'groom',
          tags: ['regular'],
          separateFromGroupIds: ['g-riv-b'],
          preferNearGroupIds: [],
        },
        {
          id: 'g-riv-b',
          name: 'Verma Clan',
          side: 'groom',
          tags: ['regular'],
          separateFromGroupIds: ['g-riv-a'],
          preferNearGroupIds: [],
        },
        {
          id: 'g-ovf',
          name: 'Overflow VIPs',
          side: 'mutual',
          tags: ['vip'],
          separateFromGroupIds: [],
          preferNearGroupIds: [],
        },
      ];

      const guests: Guest[] = [
        { id: 'u1', name: 'Dada Ji', familyGroupId: 'g-eld', tags: ['elderly'], avoidGuestIds: [] },
        // Put 3 guests on tbl-wc (capacity 2) to trigger BOTH WHEELCHAIR_BLOCKED and OVER_CAPACITY
        { id: 'u2', name: 'Wheelchair Guest', familyGroupId: 'g-wc', tags: ['wheelchair'], avoidGuestIds: [] },
        { id: 'u3', name: 'WC Helper 1', familyGroupId: 'g-wc', tags: ['regular'], avoidGuestIds: [] },
        { id: 'u4', name: 'WC Helper 2', familyGroupId: 'g-wc', tags: ['regular'], avoidGuestIds: [] },
        // Rivals on tbl-lock and tbl-rival-b (3.0m < 5.0m)
        { id: 'u5', name: 'Sharma Uncle', familyGroupId: 'g-riv-a', tags: ['regular'], avoidGuestIds: ['u6'] },
        { id: 'u6', name: 'Verma Uncle', familyGroupId: 'g-riv-b', tags: ['regular'], avoidGuestIds: ['u5'] },
        // Unassigned overflow
        { id: 'u7', name: 'Late VIP', familyGroupId: 'g-ovf', tags: ['vip'], avoidGuestIds: [] },
      ];

      const assignments: Record<string, string[]> = {
        'tbl-draught': ['u1'],
        'tbl-wc': ['u2', 'u3', 'u4'],
        'tbl-lock': ['u5'],
        'tbl-rival-b': ['u6'],
      };

      const report = lintSeatingLayout({
        layout,
        groups,
        guests,
        assignments,
        unassignedGuestIds: ['u7'],
      });

      const types = new Set(report.conflicts.map((c) => c.type));
      assert(types.has('ELDERLY_DRAUGHT'), 'Missing ELDERLY_DRAUGHT');
      assert(types.has('WHEELCHAIR_BLOCKED'), 'Missing WHEELCHAIR_BLOCKED');
      assert(types.has('OVER_CAPACITY'), 'Missing OVER_CAPACITY');
      assert(types.has('RIVALRY_PROXIMITY'), 'Missing RIVALRY_PROXIMITY (locked table)');
      assert(types.has('UNASSIGNED_OVERFLOW'), 'Missing UNASSIGNED_OVERFLOW');
      assert(report.rivalryPairs.length === 1, `Expected 1 rivalry arc, got ${report.rivalryPairs.length}`);
      assert(
        report.tableConflictMap['tbl-lock']?.length >= 1,
        'Locked table should appear in tableConflictMap for rivalry'
      );

      return `Detected all 5 conflict types (${report.totalHardConflicts} hard + ${report.overflowCount} overflow) in ${report.lintTimeMs}ms`;
    })
  );

  return reports;
}
