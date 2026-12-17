import { VENUE_PRESETS } from '../data/presets';
import { useGuestStore } from '../store/guestStore';
import {
  hydrateWorkspaceFromStorage,
  saveWorkspaceNow,
  StorageLike,
  WORKSPACE_STORAGE_KEY,
} from '../store/persistence';
import { useVenueStore } from '../store/venueStore';
import {
  buildPrintBanquetHtml,
  buildVenueBackupPayload,
  parseVenueBackupJson,
} from './exportUtils';

interface PersistenceTestReport {
  name: string;
  passed: boolean;
  details: string;
}

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

function runCase(name: string, fn: () => string): PersistenceTestReport {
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

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

export function runAllPersistenceTests(): PersistenceTestReport[] {
  const reports: PersistenceTestReport[] = [];

  // 1. Full JSON Export -> Import Round-Trip
  reports.push(
    runCase('1. Full JSON Export -> Import Round-Trip', () => {
      useVenueStore.getState().loadPreset('classic-banquet');
      useGuestStore.getState().clearGuests();

      const venue0 = useVenueStore.getState().venue;
      const win = venue0.fixtures.find((f) => f.type === 'window');
      const heater = venue0.fixtures.find((f) => f.type === 'heater');
      assert(Boolean(win && heater), 'Preset should include window and heater fixtures');

      useVenueStore.getState().updateFixture(win!.id, { isOpen: false });
      useVenueStore.getState().updateFixture(heater!.id, { enabled: false });
      useVenueStore.getState().setThermalConfig({ windMultiplier: 2.4, outsideTempC: 3.0 });

      useGuestStore.getState().addGroupWithGuests({
        name: 'Custom Chopra Family',
        side: 'bride',
        size: 4,
        tags: ['elderly', 'vip'],
      });
      useGuestStore.getState().addGroupWithGuests({
        name: 'Overflow Kapoor Duo',
        side: 'groom',
        size: 2,
        tags: ['youth'],
      });

      const chopraGroup = useGuestStore
        .getState()
        .groups.find((g) => g.name === 'Custom Chopra Family')!;
      const chopraGuests = useGuestStore
        .getState()
        .guests.filter((g) => g.familyGroupId === chopraGroup.id);
      const t0 = useVenueStore.getState().venue.tables[0];
      useGuestStore.getState().seatGuestsAtTable(
        chopraGuests.map((g) => g.id),
        t0.id
      );

      const exported = buildVenueBackupPayload({
        venue: useVenueStore.getState().venue,
        thermalConfig: useVenueStore.getState().thermalConfig,
        groups: useGuestStore.getState().groups,
        guests: useGuestStore.getState().guests,
        assignments: useGuestStore.getState().assignments,
        unassignedGuestIds: useGuestStore.getState().unassignedGuestIds,
      });
      const jsonText = JSON.stringify(exported);

      // Wipe in-memory state via another preset
      useVenueStore.getState().loadPreset('open-lawn');
      useGuestStore.getState().clearGuests();

      const parsed = parseVenueBackupJson(jsonText);
      assert(Boolean(parsed && parsed.hasGuestData), 'Backup JSON should parse with guest data');
      useVenueStore.getState().importVenue(parsed!.venue, { thermalConfig: parsed!.thermalConfig });
      useGuestStore.getState().importGuestState({
        guests: parsed!.guests,
        groups: parsed!.groups,
        assignments: parsed!.assignments,
        unassignedGuestIds: parsed!.unassignedGuestIds,
        tables: parsed!.venue.tables,
      });

      const vAfter = useVenueStore.getState();
      const gAfter = useGuestStore.getState();
      const restoredWin = vAfter.venue.fixtures.find((f) => f.id === win!.id);
      const restoredHeater = vAfter.venue.fixtures.find((f) => f.id === heater!.id);

      assert(restoredWin?.isOpen === false, 'Window isOpen=false should be restored');
      assert(restoredHeater?.enabled === false, 'Heater enabled=false should be restored');
      assert(
        vAfter.thermalConfig.windMultiplier === 2.4 && vAfter.thermalConfig.outsideTempC === 3.0,
        'Thermal config should be restored'
      );
      assert(gAfter.guests.length === 6, `Expected 6 guests restored, got ${gAfter.guests.length}`);
      assert(gAfter.groups.length === 2, `Expected 2 groups restored, got ${gAfter.groups.length}`);
      assert(
        (gAfter.assignments[t0.id]?.length ?? 0) === 4,
        'Expected 4 seated guests at first table'
      );
      assert(
        gAfter.unassignedGuestIds.length === 2,
        `Expected 2 overflow guests restored, got ${gAfter.unassignedGuestIds.length}`
      );

      return 'Restored window isOpen=false, heater enabled=false, thermalConfig, 6 guests & 4/2 seating split';
    })
  );

  // 2. Layout-Only Import Preserves Guests in Overflow
  reports.push(
    runCase('2. Layout-Only Import Keeps Guests in Overflow', () => {
      useVenueStore.getState().loadPreset('classic-banquet');
      useGuestStore.getState().clearGuests();
      useGuestStore.getState().addGroupWithGuests({
        name: 'Mehta Clan',
        side: 'bride',
        size: 5,
        tags: ['elderly'],
      });
      const mehtaIds = useGuestStore.getState().guests.map((g) => g.id);
      const firstTableId = useVenueStore.getState().venue.tables[0].id;
      useGuestStore.getState().seatGuestsAtTable(mehtaIds, firstTableId);

      // Import a different preset JSON as layout-only
      const lHallJson = JSON.stringify(VENUE_PRESETS[2].layout);
      const parsed = parseVenueBackupJson(lHallJson);
      assert(Boolean(parsed && !parsed.hasGuestData), 'Layout JSON should parse cleanly');

      useVenueStore.getState().importVenue(parsed!.venue, { preserveThermal: true });
      useGuestStore.getState().resetForPresetSwitch();

      const gState = useGuestStore.getState();
      assert(
        useVenueStore.getState().venue.name === VENUE_PRESETS[2].layout.name,
        'Venue layout should update to imported floor plan'
      );
      assert(gState.guests.length === 5, `Expected 5 guests kept intact, got ${gState.guests.length}`);
      assert(
        Object.keys(gState.assignments).length === 0,
        'Expected assignments cleared on floor plan swap'
      );
      assert(
        gState.unassignedGuestIds.length === 5,
        `Expected all 5 guests moved to unassignedGuestIds, got ${gState.unassignedGuestIds.length}`
      );

      return `Swapped to ${VENUE_PRESETS[2].layout.name} while keeping all 5 guests in unassignedGuestIds`;
    })
  );

  // 3. localStorage Hydrate Round-Trip & Corrupted Fallback
  reports.push(
    runCase('3. localStorage Hydrate Round-Trip & Corrupted Fallback', () => {
      const storage = createMemoryStorage();
      useVenueStore.getState().loadPreset('classic-banquet');
      useGuestStore.getState().clearGuests();

      const win = useVenueStore.getState().venue.fixtures.find((f) => f.type === 'window')!;
      useVenueStore.getState().updateFixture(win.id, { isOpen: false });
      useVenueStore.getState().setVenueName('Saved Winter Gala');
      useGuestStore.getState().setWeight('vipSightline', 175);
      useGuestStore.getState().addGroupWithGuests({
        name: 'Singhania VIP',
        side: 'groom',
        size: 3,
        tags: ['vip'],
      });
      const vipIds = useGuestStore.getState().guests.map((g) => g.id);
      const tId = useVenueStore.getState().venue.tables[1].id;
      useGuestStore.getState().seatGuestsAtTable(vipIds, tId);

      assert(saveWorkspaceNow(storage), 'saveWorkspaceNow should write snapshot');

      // Reset memory stores to a blank/different state
      useVenueStore.getState().loadPreset('open-lawn');
      useGuestStore.getState().clearGuests();
      useGuestStore.getState().resetWeights();

      const ok = hydrateWorkspaceFromStorage(storage);
      assert(ok, 'hydrateWorkspaceFromStorage should return true for valid payload');
      assert(
        useVenueStore.getState().venue.name === 'Saved Winter Gala',
        'Venue name should hydrate from storage'
      );
      assert(
        useVenueStore.getState().venue.fixtures.find((f) => f.id === win.id)?.isOpen === false,
        'Window isOpen=false should hydrate'
      );
      assert(
        useGuestStore.getState().weights.vipSightline === 175,
        'Custom solver weight should hydrate'
      );
      assert(
        (useGuestStore.getState().assignments[tId]?.length ?? 0) === 3,
        'Table assignments should hydrate'
      );

      // Corrupted JSON & version mismatch fallback
      storage.setItem(WORKSPACE_STORAGE_KEY, '{not-valid-json');
      assert(
        hydrateWorkspaceFromStorage(storage) === false,
        'Corrupted JSON should fall back cleanly without throwing'
      );
      storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({ version: 99, venue: {} }));
      assert(
        hydrateWorkspaceFromStorage(storage) === false,
        'Version mismatch should fall back cleanly'
      );

      return 'Hydrated custom venue, closed window, weights & seating; corrupted/v99 payloads fell back cleanly';
    })
  );

  // 4. Print Chart Seated Count & Page-Break CSS
  reports.push(
    runCase('4. Print Chart Seated X/Y & Page-Break CSS', () => {
      useVenueStore.getState().loadPreset('classic-banquet');
      useGuestStore.getState().clearGuests();
      useGuestStore.getState().addGroupWithGuests({
        name: 'Bansal Family',
        side: 'bride',
        size: 4,
        tags: ['regular'],
      });
      const html = buildPrintBanquetHtml({
        venue: useVenueStore.getState().venue,
        groups: useGuestStore.getState().groups,
        guests: useGuestStore.getState().guests,
        assignments: useGuestStore.getState().assignments,
        unassignedGuestIds: useGuestStore.getState().unassignedGuestIds,
        thermalConfig: useVenueStore.getState().thermalConfig,
      });
      assert(html.includes('<strong>Seated:</strong> 0/4'), 'Seated count should use guests.length (0/4)');
      assert(html.includes('page-break-inside: avoid;'), 'Table cards should include page-break-inside: avoid');
      assert(html.includes('break-inside: avoid;'), 'Table cards should include break-inside: avoid');
      return 'Verified Seated: 0/4 and page-break-inside/break-inside rules';
    })
  );

  return reports;
}
