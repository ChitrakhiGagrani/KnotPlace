import { VENUE_PRESETS } from '../data/presets';
import { Fixture, Hall, Table, VenueLayout } from '../types/venue';
import { evaluateVenueTables, getCachedThermalField } from './spatialScore';
import { computeThermalField, sampleThermalAt } from './thermalField';

interface ThermalTestReport {
  name: string;
  passed: boolean;
  details: string;
}

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

function runCase(name: string, fn: () => string): ThermalTestReport {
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

export function runAllThermalTests(): ThermalTestReport[] {
  const reports: ThermalTestReport[] = [];

  // 1. Compute time < 15ms on 36m x 28m Classic Banquet hall
  reports.push(
    runCase('1. Classic Banquet PDE Speed (< 15ms)', () => {
      const classic = VENUE_PRESETS[0].layout;
      // Warm up V8 JIT, then measure steady-state compute time
      for (let w = 0; w < 3; w++) {
        computeThermalField(classic.hall, classic.fixtures);
      }
      const field = computeThermalField(classic.hall, classic.fixtures);
      assert(field.cols === 56 && field.rows === 42, 'Expected 56x42 grid');
      assert(
        field.computeTimeMs < 15,
        `Expected computeTimeMs < 15ms, got ${field.computeTimeMs}ms`
      );
      return `Computed 56x42 PDE in ${field.computeTimeMs}ms`;
    })
  );

  // 2. Heater-adjacent table >= 22C (warmthScore >= 0.70) & ambient interior ~16C
  reports.push(
    runCase('2. Heater Warmth vs Ambient Interior', () => {
      const classic = VENUE_PRESETS[0].layout;
      const heater = classic.fixtures.find((f) => f.type === 'heater')!;
      // Place a test table directly beside Heater H-01 (1.5m south of heater)
      const nearTable: Table = {
        id: 'test-warm',
        label: 'Test-Warm',
        shape: 'round',
        x: heater.x,
        y: heater.y + 1.5,
        width: 1.85,
        height: 1.85,
        rotation: 0,
        capacity: 10,
        isLocked: false,
      };
      const ambientTable: Table = {
        id: 'test-ambient',
        label: 'Test-Ambient',
        shape: 'round',
        x: 18.0,
        y: 14.0,
        width: 1.85,
        height: 1.85,
        rotation: 0,
        capacity: 10,
        isLocked: false,
      };
      const layout: VenueLayout = {
        ...classic,
        tables: [nearTable, ambientTable],
      };
      const metrics = evaluateVenueTables(layout);
      const warmM = metrics[nearTable.id];
      const ambM = metrics[ambientTable.id];

      assert(
        warmM.temperatureC >= 22.0,
        `Heater-adjacent temp ${warmM.temperatureC}C < 22.0C`
      );
      assert(
        warmM.warmthScore >= 0.7,
        `Heater-adjacent warmthScore ${warmM.warmthScore.toFixed(2)} < 0.70`
      );
      assert(
        ambM.temperatureC >= 15.3 && ambM.temperatureC <= 17.2,
        `Ambient interior temp ${ambM.temperatureC}C not near 16C`
      );
      return `Heater-adjacent ${warmM.temperatureC.toFixed(1)}C (${Math.round(warmM.warmthScore * 100)}%), interior ${ambM.temperatureC.toFixed(1)}C`;
    })
  );

  // 3. Window/door-adjacent table: draught >= 0.7 m/s, perceived < 14C, inDraughtZone === true
  reports.push(
    runCase('3. Window/Door Cold Plume & Wind-Chill', () => {
      const classic = VENUE_PRESETS[0].layout;
      const win = classic.fixtures.find((f) => f.type === 'window')!;
      const draughtTable: Table = {
        id: 'test-draught',
        label: 'Test-Draught',
        shape: 'round',
        x: win.x + 1.9,
        y: win.y,
        width: 1.85,
        height: 1.85,
        rotation: 0,
        capacity: 10,
        isLocked: false,
      };
      const layout: VenueLayout = {
        ...classic,
        tables: [draughtTable],
      };
      const m = evaluateVenueTables(layout)[draughtTable.id];

      assert(
        m.draughtSpeedMs >= 0.7,
        `Draught speed ${m.draughtSpeedMs.toFixed(2)} m/s < 0.70 m/s`
      );
      assert(
        m.perceivedTempC < 14.0,
        `Perceived temp ${m.perceivedTempC.toFixed(1)}C >= 14.0C`
      );
      assert(
        m.inDraughtZone === true,
        `Expected inDraughtZone === true (draughtRisk=${m.draughtRisk.toFixed(2)})`
      );
      return `Draught ${m.draughtSpeedMs.toFixed(2)} m/s, feels ${m.perceivedTempC.toFixed(1)}C, risk ${Math.round(m.draughtRisk * 100)}%`;
    })
  );

  // 4. Pillar occlusion between window/heater and test point
  reports.push(
    runCase('4. Pillar Blocks Heat & Draught Propagation', () => {
      const hall: Hall = {
        width: 24,
        length: 18,
        shape: 'rect',
        cutoutWidth: 0,
        cutoutLength: 0,
        ceilingHeight: 4.5,
        venueType: 'banquet',
      };
      const heater: Fixture = {
        id: 'h1',
        type: 'heater',
        label: 'Heater',
        x: 8,
        y: 9,
        width: 0.9,
        height: 0.9,
        rotation: 0,
        effectRadius: 5.5,
        strength: 2,
      };
      const win: Fixture = {
        id: 'w1',
        type: 'window',
        label: 'West Window',
        x: 0.25,
        y: 9,
        width: 0.4,
        height: 3.0,
        rotation: 0,
        effectRadius: 5.0,
        strength: 2,
      };
      const baseField = computeThermalField(hall, [heater, win]);
      const clearHeat = sampleThermalAt(baseField, 10.6, 9.0);
      const clearDraught = sampleThermalAt(baseField, 2.8, 9.0);

      const pillarHeat: Fixture = {
        id: 'p-heat',
        type: 'pillar',
        label: 'Pillar Heat',
        x: 9.3,
        y: 9.0,
        width: 0.9,
        height: 1.4,
        rotation: 0,
        effectRadius: 0,
      };
      const pillarDraught: Fixture = {
        id: 'p-draught',
        type: 'pillar',
        label: 'Pillar Draught',
        x: 1.5,
        y: 9.0,
        width: 0.9,
        height: 1.6,
        rotation: 0,
        effectRadius: 0,
      };
      const blockedField = computeThermalField(hall, [heater, win, pillarHeat, pillarDraught]);
      const blockedHeat = sampleThermalAt(blockedField, 10.6, 9.0);
      const blockedDraught = sampleThermalAt(blockedField, 2.8, 9.0);

      assert(
        blockedHeat.tempC < clearHeat.tempC - 0.8,
        `Expected pillar to reduce heat (${blockedHeat.tempC.toFixed(2)}C vs ${clearHeat.tempC.toFixed(2)}C)`
      );
      assert(
        blockedDraught.draughtMs < clearDraught.draughtMs * 0.5,
        `Expected pillar to block draught (${blockedDraught.draughtMs.toFixed(2)} vs ${clearDraught.draughtMs.toFixed(2)} m/s)`
      );
      return `Behind pillar: temp ${clearHeat.tempC.toFixed(1)}C -> ${blockedHeat.tempC.toFixed(1)}C; draught ${clearDraught.draughtMs.toFixed(2)} -> ${blockedDraught.draughtMs.toFixed(2)} m/s`;
    })
  );

  // 5. L-shaped hall cutout cells stay masked cleanly with no NaN values + caching check
  reports.push(
    runCase('5. L-Shaped Cutout Mask & Zero NaNs', () => {
      const lHall: Hall = {
        width: 34,
        length: 26,
        shape: 'l-shaped',
        cutoutWidth: 12,
        cutoutLength: 10,
        ceilingHeight: 5,
        venueType: 'l-hall',
      };
      const fixtures: Fixture[] = [
        {
          id: 'lh1',
          type: 'heater',
          label: 'Heater',
          x: 10,
          y: 10,
          width: 0.9,
          height: 0.9,
          rotation: 0,
          effectRadius: 5,
          strength: 2,
        },
        {
          id: 'ld1',
          type: 'door',
          label: 'Door',
          x: 10,
          y: 25.75,
          width: 3.0,
          height: 0.45,
          rotation: 0,
          effectRadius: 4.5,
          strength: 2,
        },
      ];
      const field = getCachedThermalField({ hall: lHall, fixtures });
      let cutoutCells = 0;
      let maskedZeroTempOk = true;

      for (let r = 0; r < field.rows; r++) {
        const y = (r + 0.5) * field.cellH;
        for (let c = 0; c < field.cols; c++) {
          const x = (c + 0.5) * field.cellW;
          const idx = r * field.cols + c;
          assert(!Number.isNaN(field.tempC[idx]), `NaN in tempC at (${c},${r})`);
          assert(!Number.isNaN(field.draughtSpeedMs[idx]), `NaN in draughtSpeedMs at (${c},${r})`);
          assert(!Number.isNaN(field.perceivedTempC[idx]), `NaN in perceivedTempC at (${c},${r})`);

          if (x > lHall.width - lHall.cutoutWidth && y < lHall.cutoutLength) {
            cutoutCells++;
            if (field.mask[idx] !== 0 || field.draughtSpeedMs[idx] !== 0) {
              maskedZeroTempOk = false;
            }
          }
        }
      }

      assert(cutoutCells > 0, 'Expected non-zero L-shaped cutout cells');
      assert(maskedZeroTempOk, 'Cutout cells were not masked cleanly');

      // Verify memoized cache hit returns exact same reference
      const field2 = getCachedThermalField({ hall: lHall, fixtures });
      assert(field === field2, 'Expected getCachedThermalField to return cached instance');

      return `${cutoutCells} cutout cells masked cleanly, 0 NaNs, cache hit verified`;
    })
  );

  // 6. Closed window/door (isOpen = false) drops draught to 0 m/s & clears inDraughtZone; reopening restores plume
  reports.push(
    runCase('6. Closed vs Open Window/Door Draught Toggle', () => {
      const classic = VENUE_PRESETS[0].layout;
      const win = classic.fixtures.find((f) => f.type === 'window')!;
      const testTable: Table = {
        id: 'test-open-close',
        label: 'Test-OpenClose',
        shape: 'round',
        x: win.x + 1.9,
        y: win.y,
        width: 1.85,
        height: 1.85,
        rotation: 0,
        capacity: 10,
        isLocked: false,
      };

      const openLayout: VenueLayout = {
        ...classic,
        fixtures: classic.fixtures.map((f) => (f.id === win.id ? { ...f, isOpen: true } : f)),
        tables: [testTable],
      };
      const openMetrics = evaluateVenueTables(openLayout)[testTable.id];
      assert(openMetrics.inDraughtZone === true, 'Expected open window table inDraughtZone === true');
      assert(openMetrics.draughtSpeedMs >= 0.7, `Expected open draught >= 0.7 m/s, got ${openMetrics.draughtSpeedMs}`);

      const closedLayout: VenueLayout = {
        ...classic,
        fixtures: classic.fixtures.map((f) => (f.id === win.id ? { ...f, isOpen: false } : f)),
        tables: [testTable],
      };
      const closedMetrics = evaluateVenueTables(closedLayout)[testTable.id];
      assert(
        closedMetrics.draughtSpeedMs === 0,
        `Expected closed window draught === 0 m/s, got ${closedMetrics.draughtSpeedMs}`
      );
      assert(
        closedMetrics.inDraughtZone === false,
        'Expected closed window table inDraughtZone === false'
      );

      const reopenedMetrics = evaluateVenueTables(openLayout)[testTable.id];
      assert(reopenedMetrics.inDraughtZone === true, 'Expected reopened window to restore draught zone');

      return `Open ${openMetrics.draughtSpeedMs.toFixed(2)} m/s -> Closed ${closedMetrics.draughtSpeedMs.toFixed(2)} m/s -> Reopened ${reopenedMetrics.draughtSpeedMs.toFixed(2)} m/s`;
    })
  );

  return reports;
}
