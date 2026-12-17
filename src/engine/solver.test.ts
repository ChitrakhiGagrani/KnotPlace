import { VENUE_PRESETS } from '../data/presets';
import { generateDemo400Guests } from '../data/demoGuests';
import { Guest, GuestGroup } from '../types/guests';
import { VenueLayout } from '../types/venue';
import { evaluateVenueTables } from './spatialScore';
import { computeThermalField } from './thermalField';
import { lintSeatingLayout } from './conflictLinter';
import { evaluateSolutionObjective, solveSeating } from './solverCore';

interface TestReport {
  name: string;
  passed: boolean;
  details: string;
}

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

function runCase(name: string, fn: () => string): TestReport {
  try {
    const details = fn();
    return { name, passed: true, details };
  } catch (err) {
    return {
      name,
      passed: false,
      details: err instanceof Error ? err.message : String(err),
    };
  }
}

export function runAllSolverTests(): TestReport[] {
  const reports: TestReport[] = [];

  // 1. Classic Banquet (400/400)
  reports.push(
    runCase('1. Classic Banquet (400/400)', () => {
      const layout = VENUE_PRESETS[0].layout;
      const metrics = evaluateVenueTables(layout);
      const { groups, guests } = generateDemo400Guests();
      const out = solveSeating({ layout, groups, guests });

      assert(out.result.seatedCount === 400, `Seated ${out.result.seatedCount}/400`);
      assert(out.result.hardViolations === 0, `Hard violations: ${out.result.hardViolations}`);
      assert(out.result.solveTimeMs < 350, `Solve time ${out.result.solveTimeMs}ms >= 350ms`);
      assert(out.result.elderlyWarmPct >= 80, `Elderly Warm ${out.result.elderlyWarmPct}% < 80%`);
      assert(out.result.familiesIntactPct >= 95, `Families Intact ${out.result.familiesIntactPct}% < 95%`);

      // Check VIP average mandapVisibility > Regular average mandapVisibility
      const guestMap = new Map(guests.map((g) => [g.id, g]));
      let vipSum = 0;
      let vipN = 0;
      let regSum = 0;
      let regN = 0;
      for (const [tblId, gIds] of Object.entries(out.assignments)) {
        const vis = metrics[tblId]?.mandapVisibility ?? 0;
        for (const gid of gIds) {
          const gst = guestMap.get(gid);
          if (!gst) continue;
          if (gst.tags.includes('vip')) {
            vipSum += vis;
            vipN++;
          } else if (gst.tags.includes('regular') && gst.tags.length === 1) {
            regSum += vis;
            regN++;
          }
        }
      }
      const vipAvg = vipSum / Math.max(1, vipN);
      const regAvg = regSum / Math.max(1, regN);
      assert(
        vipAvg > regAvg,
        `Expected VIP sightline (${vipAvg.toFixed(3)}) > Regular (${regAvg.toFixed(3)})`
      );

      return `${out.result.seatedCount}/400 seated, ${out.result.hardViolations} violations, ${out.result.solveTimeMs}ms, Elderly Warm ${out.result.elderlyWarmPct}%, Intact ${out.result.familiesIntactPct}%, VIP vis ${vipAvg.toFixed(2)} vs Reg ${regAvg.toFixed(2)}`;
    })
  );

  // 2. Zero-Slack Bin Packing (mixed 2..8 sizes across 40x10 tables)
  reports.push(
    runCase('2. Zero-Slack Bin Packing (sizes 2-8)', () => {
      const layout = VENUE_PRESETS[0].layout;
      // Mixed 2..8 sizes summing to 400: 12x8 (96) + 16x6 (96) + 16x5 (80) + 20x4 (80) + 12x3 (36) + 6x2 (12) = 400
      const sizes = [
        ...Array(12).fill(8),
        ...Array(16).fill(6),
        ...Array(16).fill(5),
        ...Array(20).fill(4),
        ...Array(12).fill(3),
        ...Array(6).fill(2),
      ];
      const groups: GuestGroup[] = [];
      const guests: Guest[] = [];
      let gid = 1;
      sizes.forEach((sz, idx) => {
        const grpId = `zp-${idx}`;
        const tag = idx < 6 ? 'elderly' : idx < 12 ? 'vip' : 'regular';
        groups.push({
          id: grpId,
          name: `Family ${idx + 1}`,
          side: idx % 2 === 0 ? 'bride' : 'groom',
          tags: [tag],
          separateFromGroupIds: [],
          preferNearGroupIds: [],
        });
        for (let k = 0; k < sz; k++) {
          guests.push({
            id: `zg-${gid++}`,
            name: `Guest ${gid}`,
            familyGroupId: grpId,
            tags: [tag],
            avoidGuestIds: [],
          });
        }
      });

      const out = solveSeating({ layout, groups, guests });
      assert(out.result.seatedCount === 400, `Seated ${out.result.seatedCount}/400`);
      assert(out.result.hardViolations === 0, `Hard violations: ${out.result.hardViolations}`);
      assert(
        out.result.familiesIntactPct >= 95,
        `Families intact ${out.result.familiesIntactPct}% < 95%`
      );
      return `400/400 seated, ${out.result.familiesIntactPct}% intact, ${out.result.solveTimeMs}ms`;
    })
  );

  // 3. Capacity Shortage (390 seats / 400 guests)
  reports.push(
    runCase('3. Capacity Shortage (390/400)', () => {
      const base = VENUE_PRESETS[0].layout;
      const layout: VenueLayout = {
        ...base,
        tables: base.tables.slice(0, 39), // 39 * 10 = 390 seats
      };
      const { groups, guests } = generateDemo400Guests();
      const out = solveSeating({ layout, groups, guests });

      assert(out.result.seatedCount === 390, `Expected 390 seated, got ${out.result.seatedCount}`);
      assert(
        out.unassignedGuestIds.length === 10,
        `Expected 10 unassigned, got ${out.unassignedGuestIds.length}`
      );
      assert(out.result.hardViolations === 0, `Hard violations: ${out.result.hardViolations}`);

      const guestMap = new Map(guests.map((g) => [g.id, g]));
      const droppedHighPriority = out.unassignedGuestIds.filter((id) => {
        const g = guestMap.get(id);
        return (
          g &&
          (g.tags.includes('wheelchair') ||
            g.tags.includes('elderly') ||
            g.tags.includes('vip'))
        );
      });
      assert(
        droppedHighPriority.length === 0,
        `High-priority guests dropped: ${droppedHighPriority.length}`
      );
      return `390/400 seated, 10 regular/youth unassigned, 0 high-priority dropped, 0 violations`;
    })
  );

  // 4. Impossible Accessibility Layout (15 wheelchair groups, only 4 accessible tables)
  reports.push(
    runCase('4. Impossible Accessibility Layout', () => {
      const base = VENUE_PRESETS[0].layout;
      // Pack tables tightly except 4 aisle tables so only 4 are wheelchairAccessible
      const customTables = Array.from({ length: 10 }).map((_, i) => ({
        id: `acc-t-${i}`,
        label: `T-${i + 1}`,
        shape: 'round' as const,
        // First 4 spaced wide (accessible), last 6 clustered tight (<1.3m clearance)
        x: i < 4 ? 5 + i * 6 : 6 + (i - 4) * 2.4,
        y: i < 4 ? 8 : 16,
        width: 1.8,
        height: 1.8,
        rotation: 0,
        capacity: 10,
        isLocked: false,
      }));
      const layout: VenueLayout = {
        ...base,
        fixtures: base.fixtures.filter((f) => f.type === 'door' || f.type === 'mandap'),
        tables: customTables,
      };

      const metrics = evaluateVenueTables(layout);
      const accCount = Object.values(metrics).filter((m) => m.wheelchairAccessible).length;
      assert(accCount === 4, `Expected 4 accessible tables in setup, got ${accCount}`);

      const groups: GuestGroup[] = [];
      const guests: Guest[] = [];
      let gid = 1;
      // 15 wheelchair groups of size 4 (60 wheelchair guests, only 40 accessible seats)
      for (let i = 0; i < 15; i++) {
        const grpId = `wc-grp-${i}`;
        groups.push({
          id: grpId,
          name: `Wheelchair Group ${i + 1}`,
          side: 'mutual',
          tags: ['wheelchair'],
          separateFromGroupIds: [],
          preferNearGroupIds: [],
        });
        for (let k = 0; k < 4; k++) {
          guests.push({
            id: `wc-g-${gid++}`,
            name: `WC Guest ${gid}`,
            familyGroupId: grpId,
            tags: ['wheelchair'],
            avoidGuestIds: [],
          });
        }
      }

      const out = solveSeating({ layout, groups, guests });
      assert(out.result.hardViolations === 0, `Hard violations: ${out.result.hardViolations}`);
      assert(
        out.result.seatedCount === 40 && out.unassignedGuestIds.length === 20,
        `Expected 40 seated & 20 unassigned, got ${out.result.seatedCount}/${out.unassignedGuestIds.length}`
      );
      return `40 seated on 4 accessible tables, 20 cleanly unassigned, 0 hard violations`;
    })
  );

  // 5. Rivalry Triangle Around 1 Heater (A<->B, B<->C, A<->C)
  reports.push(
    runCase('5. Rivalry Triangle Around 1 Heater', () => {
      const base = VENUE_PRESETS[0].layout;
      const triTables = [
        { id: 'tri-1', label: 'T-1', shape: 'round' as const, x: 6, y: 10, width: 1.8, height: 1.8, rotation: 0, capacity: 8, isLocked: false },
        { id: 'tri-2', label: 'T-2', shape: 'round' as const, x: 14, y: 10, width: 1.8, height: 1.8, rotation: 0, capacity: 8, isLocked: false },
        { id: 'tri-3', label: 'T-3', shape: 'round' as const, x: 22, y: 10, width: 1.8, height: 1.8, rotation: 0, capacity: 8, isLocked: false },
        { id: 'tri-4', label: 'T-4', shape: 'round' as const, x: 30, y: 10, width: 1.8, height: 1.8, rotation: 0, capacity: 8, isLocked: false },
      ];
      const layout: VenueLayout = {
        ...base,
        fixtures: [
          { id: 'h-single', type: 'heater', label: 'Heater 1', x: 14, y: 8, width: 0.9, height: 0.9, rotation: 0, effectRadius: 6, strength: 2 },
        ],
        tables: triTables,
      };
      const groups: GuestGroup[] = [
        { id: 'rA', name: 'Rival A', side: 'bride', tags: ['elderly'], separateFromGroupIds: ['rB', 'rC'], preferNearGroupIds: [] },
        { id: 'rB', name: 'Rival B', side: 'groom', tags: ['elderly'], separateFromGroupIds: ['rA', 'rC'], preferNearGroupIds: [] },
        { id: 'rC', name: 'Rival C', side: 'mutual', tags: ['elderly'], separateFromGroupIds: ['rA', 'rB'], preferNearGroupIds: [] },
      ];
      const guests: Guest[] = [];
      for (const gId of ['rA', 'rB', 'rC']) {
        for (let k = 0; k < 4; k++) {
          guests.push({ id: `${gId}-${k}`, name: `${gId} ${k}`, familyGroupId: gId, tags: ['elderly'], avoidGuestIds: [] });
        }
      }

      const out = solveSeating({ layout, groups, guests });
      assert(out.result.seatedCount === 12, `Seated ${out.result.seatedCount}/12`);
      assert(out.result.hardViolations === 0, `Hard violations: ${out.result.hardViolations}`);

      const tblById = new Map(triTables.map((t) => [t.id, t]));
      const grpTable = new Map<string, string>();
      for (const [tid, gids] of Object.entries(out.assignments)) {
        for (const gid of gids) {
          grpTable.set(gid.split('-')[0], tid);
        }
      }
      const pairs: Array<[string, string]> = [['rA', 'rB'], ['rB', 'rC'], ['rA', 'rC']];
      for (const [a, b] of pairs) {
        const ta = tblById.get(grpTable.get(a)!)!;
        const tb = tblById.get(grpTable.get(b)!)!;
        const dist = Math.hypot(ta.x - tb.x, ta.y - tb.y);
        assert(dist > 5.0, `Rivals ${a} & ${b} distance ${dist.toFixed(2)}m <= 5m`);
      }
      return `All 3 elderly rival pairs strictly > 5m apart, 0 violations`;
    })
  );

  // 6. Locked Table Rivalry Enforcement
  reports.push(
    runCase('6. Locked Table Rivalry Enforcement', () => {
      const base = VENUE_PRESETS[0].layout;
      const layout: VenueLayout = {
        ...base,
        tables: base.tables.map((t) => (t.label === 'T-04' ? { ...t, isLocked: true } : t)),
      };
      const t04 = layout.tables.find((t) => t.label === 'T-04')!;
      const { groups, guests } = generateDemo400Guests();
      const rivalA = guests.filter((g) => g.familyGroupId === 'grp-sharma-uncle').map((g) => g.id);
      const lockedAssignments = { [t04.id]: rivalA };

      const out = solveSeating({ layout, groups, guests, lockedAssignments });
      assert(out.result.hardViolations === 0, `Hard violations: ${out.result.hardViolations}`);

      const t04Out = out.assignments[t04.id] || [];
      assert(
        t04Out.length === rivalA.length && rivalA.every((id) => t04Out.includes(id)),
        `Locked T-04 occupancy changed!`
      );

      // Verify Rival B (Verma) is strictly > 5m from T-04
      const vermaIds = new Set(
        guests.filter((g) => g.familyGroupId === 'grp-verma-uncle').map((g) => g.id)
      );
      const tblById = new Map(layout.tables.map((t) => [t.id, t]));
      for (const [tid, gids] of Object.entries(out.assignments)) {
        if (gids.some((id) => vermaIds.has(id))) {
          const tbl = tblById.get(tid)!;
          const dist = Math.hypot(tbl.x - t04.x, tbl.y - t04.y);
          assert(dist > 5.0, `Rival B placed at ${tbl.label} (${dist.toFixed(2)}m from locked T-04)`);
        }
      }
      return `Locked T-04 100% unchanged, Rival B > 5m away, 0 hard violations`;
    })
  );

  // 7. Repair Stability Check (stabilityPenaltyPerGuest = 50)
  reports.push(
    runCase('7. Repair Stability Check (penalty=50)', () => {
      const layout1 = VENUE_PRESETS[0].layout;
      const { groups, guests } = generateDemo400Guests();
      const firstSolve = solveSeating({ layout: layout1, groups, guests });
      assert(firstSolve.result.hardViolations === 0, 'Initial solve had violations');

      // Find a table with elderly seated near H-01 or H-02, and place a cold window right beside it to create 1 draught conflict!
      const guestMap = new Map(guests.map((g) => [g.id, g]));
      let targetTblId: string | null = null;
      for (const [tid, gids] of Object.entries(firstSolve.assignments)) {
        if (gids.some((id) => guestMap.get(id)?.tags.includes('elderly'))) {
          targetTblId = tid;
          break;
        }
      }
      assert(targetTblId !== null, 'No elderly table found');
      const targetTbl = layout1.tables.find((t) => t.id === targetTblId)!;

      // Move heaters away from target table & drop a winter window right next to it so it becomes inDraughtZone=true
      const brokenLayout: VenueLayout = {
        ...layout1,
        fixtures: [
          ...layout1.fixtures.filter((f) => f.type !== 'heater'),
          {
            id: 'cold-repair-win',
            type: 'window',
            label: 'Broken Window',
            x: targetTbl.x,
            y: targetTbl.y - 1.5,
            width: 3.0,
            height: 0.4,
            rotation: 0,
            effectRadius: 4.0,
            strength: 3,
          },
          ...layout1.fixtures
            .filter((f) => f.type === 'heater')
            .map((h) =>
              Math.hypot(h.x - targetTbl.x, h.y - targetTbl.y) < 5
                ? { ...h, x: 18, y: 14 }
                : h
            ),
        ],
      };

      const brokenMetrics = evaluateVenueTables(brokenLayout);
      assert(brokenMetrics[targetTbl.id].inDraughtZone, 'Setup failed: target table not in draught zone');

      const repaired = solveSeating({
        layout: brokenLayout,
        groups,
        guests,
        previousAssignments: firstSolve.assignments,
        stabilityPenaltyPerGuest: 50,
      });

      assert(repaired.result.seatedCount === 400, `Seated ${repaired.result.seatedCount}/400`);
      assert(repaired.result.hardViolations === 0, `Repair violations: ${repaired.result.hardViolations}`);

      // Compute % of guests on unaffected tables who stayed at their exact original table
      const oldTableOf = new Map<string, string>();
      for (const [tid, gids] of Object.entries(firstSolve.assignments)) {
        for (const gid of gids) oldTableOf.set(gid, tid);
      }
      const newTableOf = new Map<string, string>();
      for (const [tid, gids] of Object.entries(repaired.assignments)) {
        for (const gid of gids) newTableOf.set(gid, tid);
      }

      let unaffectedTotal = 0;
      let unaffectedStayed = 0;
      for (const g of guests) {
        const oldT = oldTableOf.get(g.id);
        if (!oldT || oldT === targetTbl.id) continue;
        unaffectedTotal++;
        if (newTableOf.get(g.id) === oldT) unaffectedStayed++;
      }
      const stabilityPct = Math.round((unaffectedStayed / Math.max(1, unaffectedTotal)) * 100);
      assert(stabilityPct >= 85, `Stability ${stabilityPct}% < 85%`);
      return `0 hard violations in ${repaired.result.solveTimeMs}ms, ${stabilityPct}% unaffected guests stayed put`;
    })
  );

  // 8. Zero Missed Whole-Table Swaps Assertion (Classic Banquet + Custom Rearranged Floor Plan)
  reports.push(
    runCase('8. Zero Missed Whole-Table Swaps', () => {
      const checkZeroMissedSwaps = (
        layout: VenueLayout,
        groups: GuestGroup[],
        guests: Guest[],
        label: string
      ) => {
        const out = solveSeating({ layout, groups, guests });
        assert(
          out.result.solveTimeMs < 350,
          `${label}: solveTimeMs ${out.result.solveTimeMs}ms >= 350ms`
        );

        const base = evaluateSolutionObjective({ layout, groups, guests }, out.assignments);
        const unlocked = layout.tables.filter((t) => !t.isLocked);
        let checkedPairs = 0;

        for (let i = 0; i < unlocked.length; i++) {
          for (let j = i + 1; j < unlocked.length; j++) {
            const tblA = unlocked[i];
            const tblB = unlocked[j];
            const aIds = out.assignments[tblA.id] ?? [];
            const bIds = out.assignments[tblB.id] ?? [];

            if (aIds.length > tblB.capacity || bIds.length > tblA.capacity) continue;
            checkedPairs++;

            const candidate: Record<string, string[]> = { ...out.assignments };
            candidate[tblA.id] = bIds;
            candidate[tblB.id] = aIds;

            const swapped = evaluateSolutionObjective({ layout, groups, guests }, candidate);
            const strictlyBetter =
              swapped.hardViolations < base.hardViolations ||
              (swapped.hardViolations === base.hardViolations &&
                swapped.score > base.score + 1e-6);

            assert(
              !strictlyBetter,
              `${label}: missed beneficial whole-table swap ${tblA.label} <-> ${tblB.label} (viol ${base.hardViolations}->${swapped.hardViolations}, score ${base.score.toFixed(2)}->${swapped.score.toFixed(2)})`
            );
          }
        }

        return { solveTimeMs: out.result.solveTimeMs, checkedPairs, hardViolations: out.result.hardViolations };
      };

      const classic = VENUE_PRESETS[0].layout;
      const demo = generateDemo400Guests();
      const classicRes = checkZeroMissedSwaps(classic, demo.groups, demo.guests, 'Classic Banquet');

      // Custom rearranged floor plan: mirror tables, relocate Mandap & heaters, lock one table
      const rearranged: VenueLayout = {
        ...classic,
        name: 'Custom Rearranged Hall',
        fixtures: classic.fixtures.map((f) => {
          if (f.type === 'mandap') {
            return { ...f, x: classic.hall.width - f.x, y: classic.hall.length - f.y, rotation: 180 };
          }
          if (f.type === 'heater') {
            return { ...f, x: classic.hall.width - f.x };
          }
          return f;
        }),
        tables: classic.tables.map((t, idx) => ({
          ...t,
          x: classic.hall.width - t.x,
          y: t.y + (idx % 2 === 0 ? 0.3 : -0.3),
          isLocked: idx === 3,
        })),
      };
      const customRes = checkZeroMissedSwaps(rearranged, demo.groups, demo.guests, 'Rearranged Hall');

      return `Classic: 0 missed swaps across ${classicRes.checkedPairs} pairs (${classicRes.solveTimeMs}ms); Rearranged: 0 missed swaps across ${customRes.checkedPairs} pairs (${customRes.solveTimeMs}ms, ${customRes.hardViolations} violations)`;
    })
  );

  // 9. Phase 4 Winter Gale Surgical Repair
  reports.push(
    runCase('9. Winter Gale Surgical Repair (penalty=50)', () => {
      const layout = VENUE_PRESETS[0].layout;
      const { groups, guests } = generateDemo400Guests();
      const solved = solveSeating({ layout, groups, guests });

      const galeConfig = { windMultiplier: 2.4, outsideTempC: 3.0 };
      const preLint = lintSeatingLayout({
        layout,
        groups,
        guests,
        assignments: solved.assignments,
        unassignedGuestIds: solved.unassignedGuestIds,
        thermalConfig: galeConfig,
      });

      const draughtConflicts = preLint.conflicts.filter((c) => c.type === 'ELDERLY_DRAUGHT');
      assert(
        draughtConflicts.length >= 1,
        `Expected >= 1 ELDERLY_DRAUGHT conflict under Winter Gale, got ${draughtConflicts.length}`
      );

      const conflictTableIds = Array.from(
        new Set(draughtConflicts.flatMap((c) => c.tableIds))
      );
      const repaired = solveSeating({
        layout,
        groups,
        guests,
        previousAssignments: solved.assignments,
        stabilityPenaltyPerGuest: 50,
        conflictTableIds,
        thermalConfig: galeConfig,
      });

      const postLint = lintSeatingLayout({
        layout,
        groups,
        guests,
        assignments: repaired.assignments,
        unassignedGuestIds: repaired.unassignedGuestIds,
        thermalConfig: galeConfig,
      });

      assert(
        postLint.totalHardConflicts === 0,
        `Expected 0 hard conflicts after repair, got ${postLint.totalHardConflicts}`
      );

      const prevTbl = new Map<string, string>();
      for (const [tid, list] of Object.entries(solved.assignments)) {
        for (const gid of list) prevTbl.set(gid, tid);
      }
      const nextTbl = new Map<string, string>();
      for (const [tid, list] of Object.entries(repaired.assignments)) {
        for (const gid of list) nextTbl.set(gid, tid);
      }
      let stayed = 0;
      for (const g of guests) {
        if (prevTbl.get(g.id) === nextTbl.get(g.id)) stayed++;
      }
      const stabilityPct = Math.round((stayed / guests.length) * 100);
      assert(stabilityPct >= 85, `Expected stability >= 85%, got ${stabilityPct}%`);

      return `Fixed ${draughtConflicts.length} draught conflict(s) in ${repaired.result.solveTimeMs}ms with ${stabilityPct}% stability`;
    })
  );

  // 10. Phase 4 Deleted Table Overflow Repair
  reports.push(
    runCase('10. Deleted Table Overflow Surgical Repair', () => {
      const base = VENUE_PRESETS[0].layout;
      // Use first 380 guests across 40 tables (20 spare seats) so deleting 1 occupied table leaves 10 spare seats
      const demo = generateDemo400Guests();
      const keptGuests = demo.guests.slice(0, 380);
      const keptGroupIds = new Set(keptGuests.map((g) => g.familyGroupId));
      const keptGroups = demo.groups.filter((g) => keptGroupIds.has(g.id));

      const solved = solveSeating({ layout: base, groups: keptGroups, guests: keptGuests });
      assert(solved.unassignedGuestIds.length === 0, 'Expected initial 380/380 seated');

      // Delete an occupied table (e.g. first table with >= 6 guests)
      const victimId = Object.keys(solved.assignments).find(
        (tid) => (solved.assignments[tid]?.length ?? 0) >= 6
      )!;
      const displacedIds = solved.assignments[victimId] ?? [];
      const shrunkLayout: VenueLayout = {
        ...base,
        tables: base.tables.filter((t) => t.id !== victimId),
      };
      const postDeleteAssignments: Record<string, string[]> = {};
      for (const [tid, list] of Object.entries(solved.assignments)) {
        if (tid !== victimId) postDeleteAssignments[tid] = [...list];
      }

      const preLint = lintSeatingLayout({
        layout: shrunkLayout,
        groups: keptGroups,
        guests: keptGuests,
        assignments: postDeleteAssignments,
        unassignedGuestIds: displacedIds,
      });
      assert(
        preLint.overflowCount === displacedIds.length,
        `Expected ${displacedIds.length} displaced guests in overflow, got ${preLint.overflowCount}`
      );

      const repaired = solveSeating({
        layout: shrunkLayout,
        groups: keptGroups,
        guests: keptGuests,
        previousAssignments: postDeleteAssignments,
        stabilityPenaltyPerGuest: 50,
      });

      const postLint = lintSeatingLayout({
        layout: shrunkLayout,
        groups: keptGroups,
        guests: keptGuests,
        assignments: repaired.assignments,
        unassignedGuestIds: repaired.unassignedGuestIds,
      });

      assert(
        repaired.unassignedGuestIds.length === 0,
        `Expected 0 unassigned after repair, got ${repaired.unassignedGuestIds.length}`
      );
      assert(
        postLint.totalHardConflicts === 0,
        `Expected 0 hard conflicts after repair, got ${postLint.totalHardConflicts}`
      );

      const prevTbl = new Map<string, string>();
      for (const [tid, list] of Object.entries(postDeleteAssignments)) {
        for (const gid of list) prevTbl.set(gid, tid);
      }
      const nextTbl = new Map<string, string>();
      for (const [tid, list] of Object.entries(repaired.assignments)) {
        for (const gid of list) nextTbl.set(gid, tid);
      }
      let unaffectedTotal = 0;
      let unaffectedStayed = 0;
      for (const g of keptGuests) {
        const pt = prevTbl.get(g.id);
        if (!pt) continue;
        unaffectedTotal++;
        if (nextTbl.get(g.id) === pt) unaffectedStayed++;
      }
      const stabilityPct = Math.round((unaffectedStayed / Math.max(1, unaffectedTotal)) * 100);
      assert(stabilityPct >= 85, `Expected stability >= 85%, got ${stabilityPct}%`);

      return `Reseated ${displacedIds.length} displaced guests in ${repaired.result.solveTimeMs}ms, 0 conflicts, ${stabilityPct}% stability`;
    })
  );

  // 11. Phase 4 Heater Failure Physics (< 15ms, >= 5C drop)
  reports.push(
    runCase('11. Heater Failure Temperature Drop Physics', () => {
      const classic = VENUE_PRESETS[0].layout;
      const beforeMetrics = evaluateVenueTables(classic);
      const t02Before = beforeMetrics['tbl-2']?.temperatureC ?? 16;

      const failedLayout: VenueLayout = {
        ...classic,
        fixtures: classic.fixtures.map((f) =>
          f.id === 'fix-heater-1' ? { ...f, enabled: false } : f
        ),
      };
      // Warmup + measure steady-state PDE recompute time (eliminates prior-test GC spikes)
      for (let w = 0; w < 3; w++) {
        computeThermalField(failedLayout.hall, failedLayout.fixtures);
      }
      let bestMs = Infinity;
      for (let r = 0; r < 5; r++) {
        const f = computeThermalField(failedLayout.hall, failedLayout.fixtures);
        if (f.computeTimeMs < bestMs) bestMs = f.computeTimeMs;
      }
      const afterMetrics = evaluateVenueTables(failedLayout);
      const t02After = afterMetrics['tbl-2']?.temperatureC ?? 16;
      const drop = t02Before - t02After;

      assert(bestMs < 15, `Expected PDE compute < 15ms, got ${bestMs}ms`);
      assert(
        drop >= 5.0,
        `Expected T-02 temperature drop >= 5.0C after H-01 failure, got ${drop.toFixed(1)}C (${t02Before.toFixed(1)} -> ${t02After.toFixed(1)})`
      );

      return `T-02 dropped ${drop.toFixed(1)}C (${t02Before.toFixed(1)}C -> ${t02After.toFixed(1)}C) in ${bestMs}ms`;
    })
  );

  return reports;
}
