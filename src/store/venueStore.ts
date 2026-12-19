import { create } from 'zustand';
import {
  DockPosition,
  EditorTool,
  Fixture,
  FixtureType,
  Hall,
  SelectedItem,
  Table,
  TableShape,
  VenueLayout,
  ViewMode,
} from '../types/venue';
import { VENUE_PRESETS } from '../data/presets';
import {
  checkOverlap,
  clampItemToHall,
  findNearestValidPosition,
  fixtureToCandidate,
  getDefaultTableDimensions,
  tableToCandidate,
} from '../utils/geometry';

function cloneLayout(layout: VenueLayout): VenueLayout {
  return {
    version: 1,
    name: layout.name,
    hall: { ...layout.hall },
    fixtures: layout.fixtures.map((f) => ({ ...f })),
    tables: layout.tables.map((t) => ({ ...t })),
  };
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function isItemSelected(
  items: SelectedItem[],
  kind: 'table' | 'fixture',
  id: string
): boolean {
  return items.some((it) => it.kind === kind && it.id === id);
}

export function getFixtureDefaults(type: FixtureType): Omit<Fixture, 'id' | 'x' | 'y'> {
  switch (type) {
    case 'mandap':
      return {
        type,
        label: 'Shaadi Mandap',
        width: 6.2,
        height: 4.2,
        rotation: 0,
        effectRadius: 9.0,
      };
    case 'door':
      return {
        type,
        label: 'Entrance Door',
        width: 3.0,
        height: 0.45,
        rotation: 0,
        effectRadius: 4.2,
        strength: 2,
      };
    case 'window':
      return {
        type,
        label: 'Arched Window',
        width: 0.4,
        height: 3.0,
        rotation: 0,
        effectRadius: 4.0,
        strength: 2,
      };
    case 'heater':
      return {
        type,
        label: 'Patio Heater',
        width: 0.9,
        height: 0.9,
        rotation: 0,
        effectRadius: 4.8,
        strength: 2,
      };
    case 'dj':
      return {
        type,
        label: 'DJ & Sound',
        width: 4.0,
        height: 1.6,
        rotation: 0,
        effectRadius: 8.0,
        strength: 2,
      };
    case 'pillar':
      return {
        type,
        label: 'Pillar',
        width: 0.85,
        height: 0.85,
        rotation: 0,
        effectRadius: 1.4,
      };
    case 'buffet':
      return {
        type,
        label: 'Buffet Station',
        width: 1.4,
        height: 6.0,
        rotation: 0,
        effectRadius: 2.2,
      };
    case 'exit':
      return {
        type,
        label: 'Exit Sign',
        width: 1.6,
        height: 0.8,
        rotation: 0,
        effectRadius: 2.5,
      };
  }
}

export interface ToastNotice {
  id: number;
  text: string;
  tone: 'warning' | 'info';
}

interface VenueStoreState {
  venue: VenueLayout;

  viewMode: ViewMode;
  activeTool: EditorTool;
  multiPlace: boolean;
  selectedItems: SelectedItem[];
  paletteDock: DockPosition;
  inspectorDock: DockPosition;
  snapToGrid: boolean;
  gridStepMeters: number;
  showEffectZones: boolean;
  zoom2D: number;
  fit2DNonce: number;
  isInspectorOpen: boolean;
  toast: ToastNotice | null;

  past: VenueLayout[];
  future: VenueLayout[];
  thermalConfig: { windMultiplier: number; outsideTempC: number };
  presetLoadNonce: number;

  // First-person 3D "Seat POV" camera state
  seatPovTableId: string | null;
  seatPovChairIndex: number | null;
  seatPovRecenterNonce: number;

  // Guided 4-step judge demo walkthrough state
  isDemoTourOpen: boolean;
  demoTourStep: number;
  studioTourNonce: number;
  isScanRoomOpen: boolean;

  setViewMode: (mode: ViewMode) => void;
  setScanRoomOpen: (open: boolean) => void;
  openDemoTour: () => void;
  closeDemoTour: () => void;
  setDemoTourStep: (step: number) => void;
  openStudioTour: () => void;
  closeStudioTour: () => void;
  enterSeatPov: (tableId: string, chairIndex?: number | null) => void;
  setSeatPovChairIndex: (chairIndex: number) => void;
  recenterSeatPov: () => void;
  exitSeatPov: () => void;
  setThermalConfig: (patch: Partial<{ windMultiplier: number; outsideTempC: number }>) => void;
  resetEnvironment: () => void;
  toggleFixtureOpen: (id: string) => void;
  toggleHeaterEnabled: (id: string) => void;
  setActiveTool: (tool: EditorTool) => void;
  toggleMultiPlace: () => void;
  setPaletteDock: (dock: DockPosition) => void;
  setInspectorDock: (dock: DockPosition) => void;
  toggleSnapToGrid: () => void;
  toggleEffectZones: () => void;
  setZoom2D: (zoom: number) => void;
  triggerFit2D: () => void;
  toggleInspectorOpen: () => void;
  setInspectorOpen: (open: boolean) => void;
  showToast: (text: string, tone?: 'warning' | 'info') => void;
  clearToast: () => void;

  setSelectedItems: (items: SelectedItem[]) => void;
  selectSingle: (item: SelectedItem | null) => void;
  toggleSelectedItem: (item: SelectedItem) => void;
  selectByType: (target: 'table-round' | 'table-rect' | FixtureType, additive?: boolean) => void;
  selectAll: () => void;
  clearSelection: () => void;

  commitHistory: () => void;
  undo: () => void;
  redo: () => void;

  loadPreset: (presetId: string) => void;
  importVenue: (
    layout: VenueLayout,
    options?: {
      thermalConfig?: Partial<{ windMultiplier: number; outsideTempC: number }>;
      preserveThermal?: boolean;
      recordHistory?: boolean;
    }
  ) => void;
  importLayout: (layout: VenueLayout) => void;
  clearItems: () => void;
  updateHall: (patch: Partial<Hall>) => void;
  setVenueName: (name: string) => void;

  addTable: (shape: TableShape, x: number, y: number) => string | null;
  updateTable: (id: string, patch: Partial<Table>, recordHistory?: boolean) => boolean;
  applyTableCapacities: (updates: Array<{ tableId: string; capacity: number }>) => void;
  deleteTable: (id: string) => void;
  duplicateTable: (id: string) => void;

  addFixture: (type: FixtureType, x: number, y: number) => string | null;
  updateFixture: (id: string, patch: Partial<Fixture>, recordHistory?: boolean) => boolean;
  deleteFixture: (id: string) => void;
  duplicateFixture: (id: string) => void;

  // Batch multi-select actions
  moveSelectedBy: (dx: number, dy: number) => boolean;
  batchUpdateTables: (ids: string[], patch: Partial<Table>, recordHistory?: boolean) => void;
  batchSetTableCapacity: (ids: string[], capacity: number) => void;
  batchSetTableShape: (ids: string[], shape: TableShape) => void;
  batchUpdateFixtures: (ids: string[], patch: Partial<Fixture>, recordHistory?: boolean) => void;
  batchRotateSelected: (deltaDeg: number, absolute?: boolean) => void;
  batchAlignSelected: (axis: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom') => void;
  batchDuplicateSelected: () => void;
  batchDeleteSelected: () => void;
}

const initialLayout = cloneLayout(VENUE_PRESETS[0].layout);
let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useVenueStore = create<VenueStoreState>((set, get) => ({
  venue: initialLayout,
  viewMode: 'split',
  activeTool: 'select',
  multiPlace: true,
  selectedItems: [],
  paletteDock: 'left',
  inspectorDock: 'right',
  snapToGrid: true,
  gridStepMeters: 0.5,
  showEffectZones: true,
  zoom2D: 1,
  fit2DNonce: 0,
  isInspectorOpen: true,
  toast: null,
  past: [],
  future: [],
  thermalConfig: { windMultiplier: 1.0, outsideTempC: 7.0 },
  presetLoadNonce: 0,
  seatPovTableId: null,
  seatPovChairIndex: null,
  seatPovRecenterNonce: 0,
  isDemoTourOpen: false,
  demoTourStep: 0,
  studioTourNonce: 0,
  isScanRoomOpen: false,

  setViewMode: (viewMode) => set({ viewMode }),
  setScanRoomOpen: (isScanRoomOpen) => set({ isScanRoomOpen }),
  openDemoTour: () => set({ isDemoTourOpen: true, demoTourStep: 0 }),
  closeDemoTour: () => set({ isDemoTourOpen: false }),
  setDemoTourStep: (demoTourStep) => set({ demoTourStep }),
  openStudioTour: () => set((s) => ({ studioTourNonce: s.studioTourNonce + 1 })),
  closeStudioTour: () => set({}),
  enterSeatPov: (tableId, chairIndex = null) =>
    set((s) => {
      const exists = s.venue.tables.some((t) => t.id === tableId);
      if (!exists) return s;
      return {
        seatPovTableId: tableId,
        seatPovChairIndex: chairIndex,
        seatPovRecenterNonce: s.seatPovRecenterNonce + 1,
        selectedItems: [{ kind: 'table', id: tableId }],
        // Ensure the 3D scene is visible if user triggered Seat POV from 2D-only mode
        viewMode: s.viewMode === '2d' ? 'split' : s.viewMode,
      };
    }),
  setSeatPovChairIndex: (chairIndex) =>
    set((s) => ({
      seatPovChairIndex: chairIndex,
      seatPovRecenterNonce: s.seatPovRecenterNonce + 1,
    })),
  recenterSeatPov: () =>
    set((s) => ({
      seatPovRecenterNonce: s.seatPovRecenterNonce + 1,
    })),
  exitSeatPov: () => set({ seatPovTableId: null, seatPovChairIndex: null }),
  setThermalConfig: (patch) =>
    set((s) => ({
      thermalConfig: { ...s.thermalConfig, ...patch },
    })),
  resetEnvironment: () =>
    set((s) => ({
      thermalConfig: { windMultiplier: 1.0, outsideTempC: 7.0 },
      venue: {
        ...s.venue,
        fixtures: s.venue.fixtures.map((f) =>
          f.type === 'heater' ? { ...f, enabled: true } : f
        ),
      },
    })),
  toggleFixtureOpen: (id) => {
    const f = get().venue.fixtures.find((it) => it.id === id);
    if (!f || (f.type !== 'door' && f.type !== 'window')) return;
    get().commitHistory();
    const nextOpen = f.isOpen === false;
    set((s) => ({
      venue: {
        ...s.venue,
        fixtures: s.venue.fixtures.map((it) =>
          it.id === id ? { ...it, isOpen: nextOpen } : it
        ),
      },
    }));
  },
  toggleHeaterEnabled: (id) => {
    const f = get().venue.fixtures.find((it) => it.id === id);
    if (!f || f.type !== 'heater') return;
    get().commitHistory();
    const nextEnabled = f.enabled === false;
    set((s) => ({
      venue: {
        ...s.venue,
        fixtures: s.venue.fixtures.map((it) =>
          it.id === id ? { ...it, enabled: nextEnabled } : it
        ),
      },
    }));
  },
  setActiveTool: (activeTool) => set({ activeTool }),
  toggleMultiPlace: () => set((s) => ({ multiPlace: !s.multiPlace })),
  setPaletteDock: (paletteDock) => set({ paletteDock }),
  setInspectorDock: (inspectorDock) => set({ inspectorDock }),
  toggleSnapToGrid: () => set((s) => ({ snapToGrid: !s.snapToGrid })),
  toggleEffectZones: () => set((s) => ({ showEffectZones: !s.showEffectZones })),
  setZoom2D: (zoom2D) => set({ zoom2D: Math.min(3, Math.max(0.35, zoom2D)) }),
  triggerFit2D: () => set((s) => ({ fit2DNonce: s.fit2DNonce + 1 })),
  toggleInspectorOpen: () => set((s) => ({ isInspectorOpen: !s.isInspectorOpen })),
  setInspectorOpen: (isInspectorOpen) => set({ isInspectorOpen }),

  showToast: (text, tone = 'warning') => {
    if (toastTimer) clearTimeout(toastTimer);
    const id = Date.now();
    set({ toast: { id, text, tone } });
    toastTimer = setTimeout(() => {
      set((s) => (s.toast?.id === id ? { toast: null } : s));
    }, 2800);
  },

  clearToast: () => set({ toast: null }),

  setSelectedItems: (selectedItems) => set({ selectedItems }),

  selectSingle: (item) => set({ selectedItems: item ? [item] : [] }),

  toggleSelectedItem: (item) =>
    set((s) => {
      const exists = isItemSelected(s.selectedItems, item.kind, item.id);
      if (exists) {
        return {
          selectedItems: s.selectedItems.filter(
            (it) => !(it.kind === item.kind && it.id === item.id)
          ),
        };
      }
      return { selectedItems: [...s.selectedItems, item] };
    }),

  selectByType: (target, additive = false) =>
    set((s) => {
      const matched: SelectedItem[] =
        target === 'table-round'
          ? s.venue.tables
              .filter((t) => t.shape === 'round')
              .map((t) => ({ kind: 'table', id: t.id }))
          : target === 'table-rect'
          ? s.venue.tables
              .filter((t) => t.shape === 'rect')
              .map((t) => ({ kind: 'table', id: t.id }))
          : s.venue.fixtures
              .filter((f) => f.type === target)
              .map((f) => ({ kind: 'fixture', id: f.id }));

      if (!additive) {
        return { selectedItems: matched, activeTool: 'select' };
      }
      const merged = [...s.selectedItems];
      for (const item of matched) {
        if (!isItemSelected(merged, item.kind, item.id)) merged.push(item);
      }
      return { selectedItems: merged, activeTool: 'select' };
    }),

  selectAll: () =>
    set((s) => ({
      selectedItems: [
        ...s.venue.tables.map((t): SelectedItem => ({ kind: 'table', id: t.id })),
        ...s.venue.fixtures.map((f): SelectedItem => ({ kind: 'fixture', id: f.id })),
      ],
    })),

  clearSelection: () => set({ selectedItems: [] }),

  commitHistory: () => {
    const current = cloneLayout(get().venue);
    set((s) => ({
      past: [...s.past.slice(-29), current],
      future: [],
    }));
  },

  undo: () => {
    const { past, venue, future } = get();
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    set({
      venue: cloneLayout(prev),
      past: past.slice(0, -1),
      future: [cloneLayout(venue), ...future.slice(0, 29)],
      selectedItems: [],
    });
  },

  redo: () => {
    const { past, venue, future } = get();
    if (future.length === 0) return;
    const next = future[0];
    set({
      venue: cloneLayout(next),
      past: [...past, cloneLayout(venue)],
      future: future.slice(1),
      selectedItems: [],
    });
  },

  loadPreset: (presetId) => {
    const found = VENUE_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    get().commitHistory();
    const cloned = cloneLayout(found.layout);
    cloned.fixtures = cloned.fixtures.map((f) =>
      f.type === 'heater'
        ? { ...f, enabled: true }
        : f.type === 'door' || f.type === 'window'
        ? { ...f, isOpen: true }
        : f
    );
    set((s) => ({
      venue: cloned,
      selectedItems: [],
      activeTool: 'select',
      seatPovTableId: null,
      seatPovChairIndex: null,
      thermalConfig: { windMultiplier: 1.0, outsideTempC: 7.0 },
      presetLoadNonce: s.presetLoadNonce + 1,
    }));
  },

  importVenue: (layout, options) => {
    const recordHistory = options?.recordHistory !== false;
    if (recordHistory) {
      get().commitHistory();
    }
    set((s) => {
      const nextThermal = options?.preserveThermal
        ? s.thermalConfig
        : {
            windMultiplier:
              typeof options?.thermalConfig?.windMultiplier === 'number' &&
              Number.isFinite(options.thermalConfig.windMultiplier)
                ? options.thermalConfig.windMultiplier
                : 1.0,
            outsideTempC:
              typeof options?.thermalConfig?.outsideTempC === 'number' &&
              Number.isFinite(options.thermalConfig.outsideTempC)
                ? options.thermalConfig.outsideTempC
                : 7.0,
          };
      return {
        venue: cloneLayout(layout),
        thermalConfig: nextThermal,
        selectedItems: [],
        activeTool: 'select',
        seatPovTableId: null,
        seatPovChairIndex: null,
        ...(recordHistory ? {} : { past: [], future: [] }),
      };
    });
  },

  importLayout: (layout) => {
    get().importVenue(layout);
  },

  clearItems: () => {
    get().commitHistory();
    set((s) => ({
      venue: {
        ...s.venue,
        fixtures: [],
        tables: [],
      },
      selectedItems: [],
      seatPovTableId: null,
      seatPovChairIndex: null,
    }));
  },

  updateHall: (patch) => {
    set((s) => ({
      venue: {
        ...s.venue,
        hall: { ...s.venue.hall, ...patch },
      },
    }));
  },

  setVenueName: (name) => {
    set((s) => ({
      venue: { ...s.venue, name },
    }));
  },

  addTable: (shape, x, y) => {
    const { venue, gridStepMeters, showToast } = get();
    const capacity = 8;
    const dims = getDefaultTableDimensions(shape, capacity);
    const id = makeId('tbl');
    const candidate: Table = {
      id,
      label: `T-${String(venue.tables.length + 1).padStart(2, '0')}`,
      shape,
      x,
      y,
      width: dims.width,
      height: dims.height,
      rotation: 0,
      capacity,
      isLocked: false,
    };

    const validPos = findNearestValidPosition(
      tableToCandidate(candidate),
      venue.tables,
      venue.fixtures,
      venue.hall,
      new Set(),
      gridStepMeters,
      1.5
    );

    if (!validPos) {
      showToast('Cannot place table here — overlaps another item or wall.', 'warning');
      return null;
    }

    get().commitHistory();
    const newTable: Table = { ...candidate, x: validPos.x, y: validPos.y };
    set((s) => ({
      venue: {
        ...s.venue,
        tables: [...s.venue.tables, newTable],
      },
      selectedItems: [{ kind: 'table', id }],
      activeTool: s.multiPlace ? s.activeTool : 'select',
    }));
    return id;
  },

  updateTable: (id, patch, recordHistory = false) => {
    const { venue, gridStepMeters, showToast } = get();
    const existing = venue.tables.find((t) => t.id === id);
    if (!existing) return false;

    const updated: Table = { ...existing, ...patch };
    const affectsSpatial =
      patch.x !== undefined ||
      patch.y !== undefined ||
      patch.width !== undefined ||
      patch.height !== undefined ||
      patch.rotation !== undefined ||
      patch.shape !== undefined ||
      patch.capacity !== undefined;

    if (affectsSpatial) {
      const clamped = clampItemToHall(
        {
          x: updated.x,
          y: updated.y,
          width: updated.width,
          height: updated.height,
          rotation: updated.rotation,
          shape: updated.shape,
          entityKind: 'table',
        },
        venue.hall
      );
      updated.x = clamped.x;
      updated.y = clamped.y;

      const cand = tableToCandidate(updated);
      if (checkOverlap(cand, venue.tables, venue.fixtures, venue.hall).overlaps) {
        const snap = findNearestValidPosition(
          cand,
          venue.tables,
          venue.fixtures,
          venue.hall,
          new Set(),
          gridStepMeters,
          1.5
        );
        if (!snap) {
          showToast('Overlap prevented — keeping previous table placement.', 'warning');
          return false;
        }
        updated.x = snap.x;
        updated.y = snap.y;
      }
    }

    if (recordHistory) get().commitHistory();
    set((s) => ({
      venue: {
        ...s.venue,
        tables: s.venue.tables.map((t) => (t.id === id ? updated : t)),
      },
    }));
    return true;
  },

  applyTableCapacities: (updates) => {
    if (updates.length === 0) return;
    const capMap = new Map(
      updates.map((u) => [u.tableId, Math.max(2, Math.min(12, Math.round(u.capacity)))])
    );
    set((s) => ({
      venue: {
        ...s.venue,
        tables: s.venue.tables.map((t) => {
          const nextCap = capMap.get(t.id);
          return nextCap !== undefined && nextCap !== t.capacity
            ? { ...t, capacity: nextCap }
            : t;
        }),
      },
    }));
  },

  deleteTable: (id) => {
    get().commitHistory();
    set((s) => ({
      venue: {
        ...s.venue,
        tables: s.venue.tables.filter((t) => t.id !== id),
      },
      selectedItems: s.selectedItems.filter((it) => !(it.kind === 'table' && it.id === id)),
      ...(s.seatPovTableId === id ? { seatPovTableId: null, seatPovChairIndex: null } : {}),
    }));
  },

  duplicateTable: (id) => {
    const { venue, gridStepMeters, showToast } = get();
    const src = venue.tables.find((t) => t.id === id);
    if (!src) return;
    const newId = makeId('tbl');
    const candidate: Table = {
      ...src,
      id: newId,
      label: `T-${String(venue.tables.length + 1).padStart(2, '0')}`,
      x: src.x + 1.5,
      y: src.y + 1.5,
      isLocked: false,
    };
    const valid = findNearestValidPosition(
      tableToCandidate(candidate),
      venue.tables,
      venue.fixtures,
      venue.hall,
      new Set(),
      gridStepMeters,
      3.5
    );
    if (!valid) {
      showToast('No nearby free space to duplicate table.', 'warning');
      return;
    }
    get().commitHistory();
    const copy: Table = { ...candidate, x: valid.x, y: valid.y };
    set((s) => ({
      venue: {
        ...s.venue,
        tables: [...s.venue.tables, copy],
      },
      selectedItems: [{ kind: 'table', id: newId }],
    }));
  },

  addFixture: (type, x, y) => {
    const { venue, gridStepMeters, showToast } = get();
    const defaults = getFixtureDefaults(type);
    const sameCount = venue.fixtures.filter((f) => f.type === type).length;
    const suffix = sameCount > 0 ? ` ${sameCount + 1}` : '';
    const id = makeId(`fix-${type}`);
    const candidate: Fixture = {
      id,
      ...defaults,
      label: `${defaults.label}${suffix}`,
      x,
      y,
    };

    const validPos = findNearestValidPosition(
      fixtureToCandidate(candidate),
      venue.tables,
      venue.fixtures,
      venue.hall,
      new Set(),
      gridStepMeters,
      1.5
    );

    if (!validPos) {
      showToast(`Cannot place ${defaults.label} here — overlaps another item.`, 'warning');
      return null;
    }

    get().commitHistory();
    const newFixture: Fixture = { ...candidate, x: validPos.x, y: validPos.y };
    set((s) => ({
      venue: {
        ...s.venue,
        fixtures: [...s.venue.fixtures, newFixture],
      },
      selectedItems: [{ kind: 'fixture', id }],
      activeTool: s.multiPlace ? s.activeTool : 'select',
    }));
    return id;
  },

  updateFixture: (id, patch, recordHistory = false) => {
    const { venue, gridStepMeters, showToast } = get();
    const existing = venue.fixtures.find((f) => f.id === id);
    if (!existing) return false;

    const updated: Fixture = { ...existing, ...patch };
    const affectsSpatial =
      patch.x !== undefined ||
      patch.y !== undefined ||
      patch.width !== undefined ||
      patch.height !== undefined ||
      patch.rotation !== undefined;

    if (affectsSpatial) {
      const clamped = clampItemToHall(
        {
          x: updated.x,
          y: updated.y,
          width: updated.width,
          height: updated.height,
          rotation: updated.rotation,
          entityKind: 'fixture',
          fixtureType: updated.type,
        },
        venue.hall
      );
      updated.x = clamped.x;
      updated.y = clamped.y;

      const cand = fixtureToCandidate(updated);
      if (checkOverlap(cand, venue.tables, venue.fixtures, venue.hall).overlaps) {
        const snap = findNearestValidPosition(
          cand,
          venue.tables,
          venue.fixtures,
          venue.hall,
          new Set(),
          gridStepMeters,
          1.5
        );
        if (!snap) {
          showToast('Overlap prevented — keeping previous fixture placement.', 'warning');
          return false;
        }
        updated.x = snap.x;
        updated.y = snap.y;
      }
    }

    if (recordHistory) get().commitHistory();
    set((s) => ({
      venue: {
        ...s.venue,
        fixtures: s.venue.fixtures.map((f) => (f.id === id ? updated : f)),
      },
    }));
    return true;
  },

  deleteFixture: (id) => {
    get().commitHistory();
    set((s) => ({
      venue: {
        ...s.venue,
        fixtures: s.venue.fixtures.filter((f) => f.id !== id),
      },
      selectedItems: s.selectedItems.filter((it) => !(it.kind === 'fixture' && it.id === id)),
    }));
  },

  duplicateFixture: (id) => {
    const { venue, gridStepMeters, showToast } = get();
    const src = venue.fixtures.find((f) => f.id === id);
    if (!src) return;
    const newId = makeId(`fix-${src.type}`);
    const candidate: Fixture = {
      ...src,
      id: newId,
      label: `${src.label} Copy`,
      x: src.x + 1.2,
      y: src.y + 1.2,
    };
    const valid = findNearestValidPosition(
      fixtureToCandidate(candidate),
      venue.tables,
      venue.fixtures,
      venue.hall,
      new Set(),
      gridStepMeters,
      3.5
    );
    if (!valid) {
      showToast('No nearby free space to duplicate fixture.', 'warning');
      return;
    }
    get().commitHistory();
    const copy: Fixture = { ...candidate, x: valid.x, y: valid.y };
    set((s) => ({
      venue: {
        ...s.venue,
        fixtures: [...s.venue.fixtures, copy],
      },
      selectedItems: [{ kind: 'fixture', id: newId }],
    }));
  },

  moveSelectedBy: (dx, dy) => {
    if (dx === 0 && dy === 0) return true;
    const { selectedItems, venue, showToast } = get();
    const tableIds = new Set(selectedItems.filter((i) => i.kind === 'table').map((i) => i.id));
    const fixtureIds = new Set(
      selectedItems.filter((i) => i.kind === 'fixture').map((i) => i.id)
    );
    const groupIgnore = new Set([...tableIds, ...fixtureIds]);

    const nextTables = venue.tables.map((t) => {
      if (!tableIds.has(t.id) || t.isLocked) return t;
      const clamped = clampItemToHall(
        {
          x: t.x + dx,
          y: t.y + dy,
          width: t.width,
          height: t.height,
          rotation: t.rotation,
          shape: t.shape,
          entityKind: 'table',
        },
        venue.hall
      );
      return { ...t, x: clamped.x, y: clamped.y };
    });

    const nextFixtures = venue.fixtures.map((f) => {
      if (!fixtureIds.has(f.id)) return f;
      const clamped = clampItemToHall(
        {
          x: f.x + dx,
          y: f.y + dy,
          width: f.width,
          height: f.height,
          rotation: f.rotation,
          entityKind: 'fixture',
          fixtureType: f.type,
        },
        venue.hall
      );
      return { ...f, x: clamped.x, y: clamped.y };
    });

    // Check every moved item against non-group items
    for (const t of nextTables) {
      if (!tableIds.has(t.id) || t.isLocked) continue;
      if (checkOverlap(tableToCandidate(t), nextTables, nextFixtures, venue.hall, groupIgnore).overlaps) {
        showToast('Group move blocked — one or more items overlap.', 'warning');
        return false;
      }
    }
    for (const f of nextFixtures) {
      if (!fixtureIds.has(f.id)) continue;
      if (
        checkOverlap(fixtureToCandidate(f), nextTables, nextFixtures, venue.hall, groupIgnore)
          .overlaps
      ) {
        showToast('Group move blocked — one or more items overlap.', 'warning');
        return false;
      }
    }

    set({
      venue: {
        ...venue,
        tables: nextTables,
        fixtures: nextFixtures,
      },
    });
    return true;
  },

  batchUpdateTables: (ids, patch, recordHistory = false) => {
    if (ids.length === 0) return;
    if (recordHistory) get().commitHistory();
    const setIds = new Set(ids);
    set((s) => ({
      venue: {
        ...s.venue,
        tables: s.venue.tables.map((t) => (setIds.has(t.id) ? { ...t, ...patch } : t)),
      },
    }));
  },

  batchSetTableCapacity: (ids, capacity) => {
    if (ids.length === 0) return;
    const { venue, showToast } = get();
    const setIds = new Set(ids);
    const trialTables = venue.tables.map((t) => {
      if (!setIds.has(t.id)) return t;
      const dims = getDefaultTableDimensions(t.shape, capacity);
      const clamped = clampItemToHall(
        {
          x: t.x,
          y: t.y,
          width: dims.width,
          height: dims.height,
          rotation: t.rotation,
          shape: t.shape,
          entityKind: 'table',
        },
        venue.hall
      );
      return { ...t, capacity, width: dims.width, height: dims.height, x: clamped.x, y: clamped.y };
    });

    for (const t of trialTables) {
      if (!setIds.has(t.id)) continue;
      if (checkOverlap(tableToCandidate(t), trialTables, venue.fixtures, venue.hall).overlaps) {
        showToast('Capacity resize skipped — causes table overlap.', 'warning');
        return;
      }
    }

    get().commitHistory();
    set((s) => ({
      venue: {
        ...s.venue,
        tables: trialTables,
      },
    }));
  },

  batchSetTableShape: (ids, shape) => {
    if (ids.length === 0) return;
    const { venue, showToast } = get();
    const setIds = new Set(ids);
    const trialTables = venue.tables.map((t) => {
      if (!setIds.has(t.id)) return t;
      const dims = getDefaultTableDimensions(shape, t.capacity);
      const clamped = clampItemToHall(
        {
          x: t.x,
          y: t.y,
          width: dims.width,
          height: dims.height,
          rotation: t.rotation,
          shape,
          entityKind: 'table',
        },
        venue.hall
      );
      return { ...t, shape, width: dims.width, height: dims.height, x: clamped.x, y: clamped.y };
    });

    for (const t of trialTables) {
      if (!setIds.has(t.id)) continue;
      if (checkOverlap(tableToCandidate(t), trialTables, venue.fixtures, venue.hall).overlaps) {
        showToast('Shape change skipped — causes table overlap.', 'warning');
        return;
      }
    }

    get().commitHistory();
    set((s) => ({
      venue: {
        ...s.venue,
        tables: trialTables,
      },
    }));
  },

  batchUpdateFixtures: (ids, patch, recordHistory = false) => {
    if (ids.length === 0) return;
    if (recordHistory) get().commitHistory();
    const setIds = new Set(ids);
    set((s) => ({
      venue: {
        ...s.venue,
        fixtures: s.venue.fixtures.map((f) => (setIds.has(f.id) ? { ...f, ...patch } : f)),
      },
    }));
  },

  batchRotateSelected: (degValue, absolute = false) => {
    const { selectedItems, venue, showToast } = get();
    if (selectedItems.length === 0) return;
    const tableIds = new Set(selectedItems.filter((i) => i.kind === 'table').map((i) => i.id));
    const fixtureIds = new Set(
      selectedItems.filter((i) => i.kind === 'fixture').map((i) => i.id)
    );

    const trialTables = venue.tables.map((t) => {
      if (!tableIds.has(t.id) || t.isLocked) return t;
      const rot = (((absolute ? degValue : t.rotation + degValue) % 360) + 360) % 360;
      const clamped = clampItemToHall(
        {
          x: t.x,
          y: t.y,
          width: t.width,
          height: t.height,
          rotation: rot,
          shape: t.shape,
          entityKind: 'table',
        },
        venue.hall
      );
      return { ...t, rotation: rot, x: clamped.x, y: clamped.y };
    });

    const trialFixtures = venue.fixtures.map((f) => {
      if (!fixtureIds.has(f.id)) return f;
      const rot = (((absolute ? degValue : f.rotation + degValue) % 360) + 360) % 360;
      const clamped = clampItemToHall(
        {
          x: f.x,
          y: f.y,
          width: f.width,
          height: f.height,
          rotation: rot,
          entityKind: 'fixture',
          fixtureType: f.type,
        },
        venue.hall
      );
      return { ...f, rotation: rot, x: clamped.x, y: clamped.y };
    });

    for (const t of trialTables) {
      if (!tableIds.has(t.id) || t.isLocked) continue;
      if (checkOverlap(tableToCandidate(t), trialTables, trialFixtures, venue.hall).overlaps) {
        showToast('Rotation blocked — would cause overlap.', 'warning');
        return;
      }
    }
    for (const f of trialFixtures) {
      if (!fixtureIds.has(f.id)) continue;
      if (checkOverlap(fixtureToCandidate(f), trialTables, trialFixtures, venue.hall).overlaps) {
        showToast('Rotation blocked — would cause overlap.', 'warning');
        return;
      }
    }

    get().commitHistory();
    set((s) => ({
      venue: {
        ...s.venue,
        tables: trialTables,
        fixtures: trialFixtures,
      },
    }));
  },

  batchAlignSelected: (axis) => {
    const { selectedItems, venue, showToast } = get();
    if (selectedItems.length < 2) return;
    const tableIds = new Set(selectedItems.filter((i) => i.kind === 'table').map((i) => i.id));
    const fixtureIds = new Set(
      selectedItems.filter((i) => i.kind === 'fixture').map((i) => i.id)
    );

    const coords: Array<{ x: number; y: number }> = [];
    venue.tables.forEach((t) => {
      if (tableIds.has(t.id)) coords.push({ x: t.x, y: t.y });
    });
    venue.fixtures.forEach((f) => {
      if (fixtureIds.has(f.id)) coords.push({ x: f.x, y: f.y });
    });
    if (coords.length < 2) return;

    const minX = Math.min(...coords.map((c) => c.x));
    const maxX = Math.max(...coords.map((c) => c.x));
    const midX = (minX + maxX) / 2;
    const minY = Math.min(...coords.map((c) => c.y));
    const maxY = Math.max(...coords.map((c) => c.y));
    const midY = (minY + maxY) / 2;

    const mapPos = (x: number, y: number) => {
      switch (axis) {
        case 'left':
          return { x: minX, y };
        case 'centerX':
          return { x: midX, y };
        case 'right':
          return { x: maxX, y };
        case 'top':
          return { x, y: minY };
        case 'centerY':
          return { x, y: midY };
        case 'bottom':
          return { x, y: maxY };
      }
    };

    const trialTables = venue.tables.map((t) => {
      if (!tableIds.has(t.id) || t.isLocked) return t;
      const pos = mapPos(t.x, t.y);
      const clamped = clampItemToHall(
        {
          x: pos.x,
          y: pos.y,
          width: t.width,
          height: t.height,
          rotation: t.rotation,
          shape: t.shape,
          entityKind: 'table',
        },
        venue.hall
      );
      return { ...t, x: clamped.x, y: clamped.y };
    });

    const trialFixtures = venue.fixtures.map((f) => {
      if (!fixtureIds.has(f.id)) return f;
      const pos = mapPos(f.x, f.y);
      const clamped = clampItemToHall(
        {
          x: pos.x,
          y: pos.y,
          width: f.width,
          height: f.height,
          rotation: f.rotation,
          entityKind: 'fixture',
          fixtureType: f.type,
        },
        venue.hall
      );
      return { ...f, x: clamped.x, y: clamped.y };
    });

    for (const t of trialTables) {
      if (!tableIds.has(t.id) || t.isLocked) continue;
      if (checkOverlap(tableToCandidate(t), trialTables, trialFixtures, venue.hall).overlaps) {
        showToast('Alignment blocked — items would overlap.', 'warning');
        return;
      }
    }
    for (const f of trialFixtures) {
      if (!fixtureIds.has(f.id)) continue;
      if (checkOverlap(fixtureToCandidate(f), trialTables, trialFixtures, venue.hall).overlaps) {
        showToast('Alignment blocked — items would overlap.', 'warning');
        return;
      }
    }

    get().commitHistory();
    set((s) => ({
      venue: {
        ...s.venue,
        tables: trialTables,
        fixtures: trialFixtures,
      },
    }));
  },

  batchDuplicateSelected: () => {
    const { selectedItems, venue, gridStepMeters, showToast } = get();
    if (selectedItems.length === 0) return;

    const tableIds = new Set(selectedItems.filter((i) => i.kind === 'table').map((i) => i.id));
    const fixtureIds = new Set(
      selectedItems.filter((i) => i.kind === 'fixture').map((i) => i.id)
    );

    let tblNum = venue.tables.length + 1;
    const allTables = [...venue.tables];
    const allFixtures = [...venue.fixtures];
    const newTables: Table[] = [];
    const newFixtures: Fixture[] = [];
    const nextSel: SelectedItem[] = [];

    for (const t of venue.tables) {
      if (!tableIds.has(t.id)) continue;
      const newId = makeId('tbl');
      const cand: Table = {
        ...t,
        id: newId,
        label: `T-${String(tblNum++).padStart(2, '0')}`,
        x: t.x + 1.5,
        y: t.y + 1.5,
        isLocked: false,
      };
      const valid = findNearestValidPosition(
        tableToCandidate(cand),
        allTables,
        allFixtures,
        venue.hall,
        new Set(),
        gridStepMeters,
        4.0
      );
      if (valid) {
        const copy = { ...cand, x: valid.x, y: valid.y };
        newTables.push(copy);
        allTables.push(copy);
        nextSel.push({ kind: 'table', id: newId });
      }
    }

    for (const f of venue.fixtures) {
      if (!fixtureIds.has(f.id)) continue;
      const newId = makeId(`fix-${f.type}`);
      const cand: Fixture = {
        ...f,
        id: newId,
        label: `${f.label} Copy`,
        x: f.x + 1.2,
        y: f.y + 1.2,
      };
      const valid = findNearestValidPosition(
        fixtureToCandidate(cand),
        allTables,
        allFixtures,
        venue.hall,
        new Set(),
        gridStepMeters,
        4.0
      );
      if (valid) {
        const copy = { ...cand, x: valid.x, y: valid.y };
        newFixtures.push(copy);
        allFixtures.push(copy);
        nextSel.push({ kind: 'fixture', id: newId });
      }
    }

    if (newTables.length === 0 && newFixtures.length === 0) {
      showToast('No free space to duplicate selected items.', 'warning');
      return;
    }

    get().commitHistory();
    set((s) => ({
      venue: {
        ...s.venue,
        tables: [...s.venue.tables, ...newTables],
        fixtures: [...s.venue.fixtures, ...newFixtures],
      },
      selectedItems: nextSel,
    }));
  },

  batchDeleteSelected: () => {
    const sel = get().selectedItems;
    if (sel.length === 0) return;
    get().commitHistory();
    const tableIds = new Set(sel.filter((i) => i.kind === 'table').map((i) => i.id));
    const fixtureIds = new Set(sel.filter((i) => i.kind === 'fixture').map((i) => i.id));
    set((s) => ({
      venue: {
        ...s.venue,
        tables: s.venue.tables.filter((t) => !tableIds.has(t.id)),
        fixtures: s.venue.fixtures.filter((f) => !fixtureIds.has(f.id)),
      },
      selectedItems: [],
      ...(s.seatPovTableId && tableIds.has(s.seatPovTableId)
        ? { seatPovTableId: null, seatPovChairIndex: null }
        : {}),
    }));
  },
}));
