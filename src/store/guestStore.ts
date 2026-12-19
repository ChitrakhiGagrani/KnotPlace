import { create } from 'zustand';
import {
  DEFAULT_SOLVER_WEIGHTS,
  Guest,
  GuestGroup,
  GuestSide,
  GuestTag,
  HeatmapMode,
  RepairDiffSummary,
  SolverResult,
  SolverWeights,
  TableCapacityExpansion,
} from '../types/guests';
import { Table, VenueLayout } from '../types/venue';
import { ThermalConfig } from '../engine/thermalField';
import { sanitizeGuestBackup } from '../engine/exportUtils';
import { applyRsvpEntriesToState } from '../engine/rsvpBatch';
import { computeRepairDiffSummary } from '../engine/repairDiff';
import { generateDemo400Guests } from '../data/demoGuests';
import { useVenueStore } from './venueStore';

export function computeVenueLayoutSignature(layout: VenueLayout): string {
  const tSig = layout.tables
    .map(
      (t) =>
        `${t.id}:${t.capacity}:${t.x.toFixed(2)}:${t.y.toFixed(2)}:${t.isLocked ? 1 : 0}`
    )
    .join('|');
  const fSig = layout.fixtures
    .map(
      (f) =>
        `${f.id}:${f.type}:${f.x.toFixed(2)}:${f.y.toFixed(2)}:${f.effectRadius}:${f.enabled !== false ? 1 : 0}`
    )
    .join('|');
  return `${layout.hall.width}x${layout.hall.length}#${tSig}#${fSig}`;
}

export function shouldShowSurgicalRepair(params: {
  seatedCount: number;
  overflowCount: number;
  conflictCount: number;
  isLayoutDirty: boolean;
}): boolean {
  const { seatedCount, overflowCount, conflictCount, isLayoutDirty } = params;
  if (seatedCount <= 0) return false;
  return overflowCount > 0 || conflictCount > 0 || isLayoutDirty;
}

interface GuestStoreState {
  groups: GuestGroup[];
  guests: Guest[];
  assignments: Record<string, string[]>; // tableId -> guestIds[]
  unassignedGuestIds: string[];
  heatmapMode: HeatmapMode;
  weights: SolverWeights;
  isSolving: boolean;
  lastResult: SolverResult | null;
  lastSolvedSignature: string | null;
  showSolverSummary: boolean;
  isGuestModalOpen: boolean;
  isConflictDrawerOpen: boolean;
  conflictDrawerTab: 'conflicts' | 'overflow';
  isQuickRsvpOpen: boolean;
  spotlightTableId: string | null;
  highlightOverflowGroupId: string | null;
  recentRsvpGroupIds: string[];
  lastRepairDiff: RepairDiffSummary | null;
  previousRepairSnapshot: {
    assignments: Record<string, string[]>;
    unassignedGuestIds: string[];
    lastResult: SolverResult | null;
    lastSolvedSignature: string | null;
    previousTableCapacities?: Array<{ tableId: string; capacity: number }>;
  } | null;

  setHeatmapMode: (mode: HeatmapMode) => void;
  setWeight: (key: keyof SolverWeights, value: number) => void;
  resetWeights: () => void;
  setGuestModalOpen: (open: boolean) => void;
  setConflictDrawerOpen: (open: boolean, tab?: 'conflicts' | 'overflow') => void;
  setQuickRsvpOpen: (open: boolean) => void;
  triggerTableSpotlight: (tableId: string) => void;
  setHighlightOverflowGroupId: (groupId: string | null) => void;
  dismissSolverSummary: () => void;
  dismissRepairDiff: () => void;
  resetForPresetSwitch: () => void;
  importGuestState: (payload: {
    guests: Guest[];
    groups: GuestGroup[];
    assignments?: Record<string, string[]>;
    unassignedGuestIds?: string[];
    tables?: Table[];
    weights?: Partial<SolverWeights>;
  }) => void;
  applyCloudRepairResult: (payload: {
    groups: GuestGroup[];
    guests: Guest[];
    assignments: Record<string, string[]>;
    unassignedGuestIds: string[];
    result: SolverResult;
    repairDiff: RepairDiffSummary;
    layout: VenueLayout;
  }) => void;
  syncAssignmentsWithTables: (tables: Table[]) => void;
  seatGuestsAtTable: (guestIds: string[], tableId: string) => void;
  importRsvpBatch: (
    entries: Array<{
      tempId: string;
      name: string;
      side: GuestSide;
      headcount: number;
      tagCounts: Partial<Record<GuestTag, number>>;
      separateFromGroupIds: string[];
      separateFromTempIds: string[];
    }>
  ) => string[];
  undoLastRepair: () => void;

  loadDemo400Guests: () => void;
  clearGuests: () => void;

  addGroupWithGuests: (input: {
    name: string;
    side: GuestSide;
    size: number;
    tags: GuestTag[];
    separateFromGroupIds?: string[];
  }) => void;
  updateGroup: (groupId: string, patch: Partial<GuestGroup>) => void;
  setGroupTags: (groupId: string, tags: GuestTag[]) => void;
  toggleGroupRivalry: (groupAId: string, groupBId: string) => void;
  deleteGroup: (groupId: string) => void;

  runAutoSeat: (layout: VenueLayout, thermalConfig?: Partial<ThermalConfig>) => void;
  runSurgicalRepair: (
    layout: VenueLayout,
    options?: {
      thermalConfig?: Partial<ThermalConfig>;
      conflictTableIds?: string[];
      violationsBefore?: number;
      addedRsvpGroupIds?: string[];
    }
  ) => void;
}

let activeWorker: Worker | null = null;
let spotlightTimer: ReturnType<typeof setTimeout> | null = null;

export const useGuestStore = create<GuestStoreState>((set, get) => ({
  groups: [],
  guests: [],
  assignments: {},
  unassignedGuestIds: [],
  heatmapMode: 'off',
  weights: { ...DEFAULT_SOLVER_WEIGHTS },
  isSolving: false,
  lastResult: null,
  lastSolvedSignature: null,
  showSolverSummary: false,
  isGuestModalOpen: false,
  isConflictDrawerOpen: false,
  conflictDrawerTab: 'conflicts',
  isQuickRsvpOpen: false,
  spotlightTableId: null,
  highlightOverflowGroupId: null,
  recentRsvpGroupIds: [],
  lastRepairDiff: null,
  previousRepairSnapshot: null,

  setHeatmapMode: (heatmapMode) => set({ heatmapMode }),
  setWeight: (key, value) =>
    set((s) => ({
      weights: { ...s.weights, [key]: Math.max(0, Math.min(200, value)) },
    })),
  resetWeights: () => set({ weights: { ...DEFAULT_SOLVER_WEIGHTS } }),
  setGuestModalOpen: (isGuestModalOpen) => set({ isGuestModalOpen }),
  setConflictDrawerOpen: (isConflictDrawerOpen, tab) =>
    set((s) => ({
      isConflictDrawerOpen,
      conflictDrawerTab: tab ?? s.conflictDrawerTab,
    })),
  setQuickRsvpOpen: (isQuickRsvpOpen) => set({ isQuickRsvpOpen }),
  triggerTableSpotlight: (tableId) => {
    if (spotlightTimer) clearTimeout(spotlightTimer);
    set({ spotlightTableId: tableId });
    spotlightTimer = setTimeout(() => {
      set((s) => (s.spotlightTableId === tableId ? { spotlightTableId: null } : s));
    }, 3000);
  },
  setHighlightOverflowGroupId: (highlightOverflowGroupId) => set({ highlightOverflowGroupId }),
  dismissSolverSummary: () => set({ showSolverSummary: false }),
  dismissRepairDiff: () => set({ lastRepairDiff: null }),
  resetForPresetSwitch: () =>
    set((s) => ({
      assignments: {},
      unassignedGuestIds: s.guests.map((g) => g.id),
      lastResult: null,
      lastSolvedSignature: null,
      showSolverSummary: false,
      lastRepairDiff: null,
      previousRepairSnapshot: null,
      recentRsvpGroupIds: [],
    })),
  importGuestState: (payload) => {
    const tables = payload.tables ?? useVenueStore.getState().venue.tables;
    const sanitized = sanitizeGuestBackup({
      guests: payload.guests,
      groups: payload.groups,
      assignments: payload.assignments,
      unassignedGuestIds: payload.unassignedGuestIds,
      tables,
    });
    set((s) => ({
      guests: sanitized.guests,
      groups: sanitized.groups,
      assignments: sanitized.assignments,
      unassignedGuestIds: sanitized.unassignedGuestIds,
      weights: payload.weights ? { ...DEFAULT_SOLVER_WEIGHTS, ...payload.weights } : s.weights,
      isSolving: false,
      lastResult: null,
      lastSolvedSignature: null,
      showSolverSummary: false,
      lastRepairDiff: null,
      previousRepairSnapshot: null,
      highlightOverflowGroupId: null,
    }));
  },
  syncAssignmentsWithTables: (tables) =>
    set((s) => {
      if (s.guests.length === 0 && Object.keys(s.assignments).length === 0) return s;
      const tableCapMap = new Map(tables.map((t) => [t.id, Math.max(0, Math.round(t.capacity))]));
      const nextAssignments: Record<string, string[]> = {};
      const seatedSet = new Set<string>();
      const displaced: string[] = [];

      for (const [tblId, gIds] of Object.entries(s.assignments)) {
        const cap = tableCapMap.get(tblId);
        if (cap === undefined) {
          for (const gid of gIds) displaced.push(gid);
          continue;
        }
        const kept = gIds.slice(0, cap);
        const overflowed = gIds.slice(cap);
        if (kept.length > 0) {
          nextAssignments[tblId] = kept;
          for (const gid of kept) seatedSet.add(gid);
        }
        for (const gid of overflowed) displaced.push(gid);
      }

      const validGuestIds = new Set(s.guests.map((g) => g.id));
      const existingUnassigned = new Set(
        s.unassignedGuestIds.filter((id) => validGuestIds.has(id) && !seatedSet.has(id))
      );
      for (const gid of displaced) {
        if (validGuestIds.has(gid) && !seatedSet.has(gid)) {
          existingUnassigned.add(gid);
        }
      }
      for (const g of s.guests) {
        if (!seatedSet.has(g.id)) existingUnassigned.add(g.id);
      }

      const prevUnassigned = s.unassignedGuestIds;
      const nextUnassigned = Array.from(existingUnassigned);
      const changedAssignments =
        Object.keys(nextAssignments).length !== Object.keys(s.assignments).length ||
        Object.entries(nextAssignments).some(
          ([k, v]) => (s.assignments[k]?.length ?? -1) !== v.length
        );
      const changedUnassigned =
        prevUnassigned.length !== nextUnassigned.length ||
        prevUnassigned.some((id, i) => id !== nextUnassigned[i]);

      if (!changedAssignments && !changedUnassigned) return s;

      return {
        assignments: nextAssignments,
        unassignedGuestIds: nextUnassigned,
      };
    }),
  seatGuestsAtTable: (guestIds, tableId) =>
    set((s) => {
      if (guestIds.length === 0) return s;
      const moveSet = new Set(guestIds);
      const nextAssignments: Record<string, string[]> = {};
      for (const [tid, list] of Object.entries(s.assignments)) {
        const filtered = list.filter((id) => !moveSet.has(id));
        if (filtered.length > 0) nextAssignments[tid] = filtered;
      }
      nextAssignments[tableId] = [...(nextAssignments[tableId] ?? []), ...guestIds];
      const nextUnassigned = s.unassignedGuestIds.filter((id) => !moveSet.has(id));
      return {
        assignments: nextAssignments,
        unassignedGuestIds: nextUnassigned,
      };
    }),
  importRsvpBatch: (entries) => {
    if (entries.length === 0) return [];
    let addedIds: string[] = [];
    set((s) => {
      const applied = applyRsvpEntriesToState(
        entries,
        s.groups,
        s.guests,
        s.unassignedGuestIds
      );
      addedIds = applied.addedGroupIds;
      return {
        groups: applied.groups,
        guests: applied.guests,
        unassignedGuestIds: applied.unassignedGuestIds,
        recentRsvpGroupIds: Array.from(
          new Set([...s.recentRsvpGroupIds, ...applied.addedGroupIds])
        ),
      };
    });
    return addedIds;
  },
  applyCloudRepairResult: (payload) =>
    set((s) => {
      const prevSnapshotAssign: Record<string, string[]> = {};
      for (const [k, v] of Object.entries(s.assignments)) {
        prevSnapshotAssign[k] = [...v];
      }
      return {
        groups: payload.groups,
        guests: payload.guests,
        assignments: payload.assignments,
        unassignedGuestIds: payload.unassignedGuestIds,
        lastResult: payload.result,
        lastSolvedSignature: computeVenueLayoutSignature(payload.layout),
        showSolverSummary: false,
        lastRepairDiff: payload.repairDiff,
        previousRepairSnapshot: {
          assignments: prevSnapshotAssign,
          unassignedGuestIds: [...s.unassignedGuestIds],
          lastResult: s.lastResult,
          lastSolvedSignature: s.lastSolvedSignature,
        },
        isSolving: false,
      };
    }),
  undoLastRepair: () => {
    const prevSnapshot = get().previousRepairSnapshot;
    if (!prevSnapshot) return;
    set({
      assignments: prevSnapshot.assignments,
      unassignedGuestIds: prevSnapshot.unassignedGuestIds,
      lastResult: prevSnapshot.lastResult,
      lastSolvedSignature: prevSnapshot.lastSolvedSignature,
      lastRepairDiff: null,
      previousRepairSnapshot: null,
      showSolverSummary: false,
    });
    if (prevSnapshot.previousTableCapacities?.length) {
      useVenueStore.getState().applyTableCapacities(prevSnapshot.previousTableCapacities);
    }
  },

  loadDemo400Guests: () => {
    const { groups, guests } = generateDemo400Guests();
    set({
      groups,
      guests,
      assignments: {},
      unassignedGuestIds: guests.map((g) => g.id),
      lastResult: null,
      lastSolvedSignature: null,
      showSolverSummary: false,
    });
  },

  clearGuests: () => {
    set({
      groups: [],
      guests: [],
      assignments: {},
      unassignedGuestIds: [],
      lastResult: null,
      lastSolvedSignature: null,
      showSolverSummary: false,
      recentRsvpGroupIds: [],
    });
  },

  addGroupWithGuests: ({ name, side, size, tags, separateFromGroupIds = [] }) => {
    const count = Math.max(1, Math.min(12, Math.round(size)));
    const uid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const groupId = `grp-custom-${uid}`;
    const cleanTags: GuestTag[] = tags.length > 0 ? tags : ['regular'];

    const newGroup: GuestGroup = {
      id: groupId,
      name: name.trim() || 'New Family',
      side,
      tags: cleanTags,
      separateFromGroupIds: [...separateFromGroupIds],
      preferNearGroupIds: [],
    };

    const baseName = newGroup.name.split(' ')[0];
    const newGuests: Guest[] = Array.from({ length: count }).map((_, i) => ({
      id: `gst-custom-${uid}-${i + 1}`,
      name: `${baseName} Member ${i + 1}`,
      familyGroupId: groupId,
      tags: [...cleanTags],
      avoidGuestIds: [],
    }));

    set((s) => {
      const updatedGroups = s.groups.map((g) =>
        separateFromGroupIds.includes(g.id)
          ? { ...g, separateFromGroupIds: [...g.separateFromGroupIds, groupId] }
          : g
      );
      return {
        groups: [newGroup, ...updatedGroups],
        guests: [...newGuests, ...s.guests],
        unassignedGuestIds: [...newGuests.map((g) => g.id), ...s.unassignedGuestIds],
        recentRsvpGroupIds: Array.from(new Set([...s.recentRsvpGroupIds, groupId])),
      };
    });
  },

  updateGroup: (groupId, patch) => {
    set((s) => ({
      groups: s.groups.map((g) => (g.id === groupId ? { ...g, ...patch } : g)),
    }));
  },

  setGroupTags: (groupId, tags) => {
    const cleanTags: GuestTag[] = tags.length > 0 ? tags : ['regular'];
    set((s) => ({
      groups: s.groups.map((g) => (g.id === groupId ? { ...g, tags: cleanTags } : g)),
      guests: s.guests.map((gst) =>
        gst.familyGroupId === groupId ? { ...gst, tags: [...cleanTags] } : gst
      ),
    }));
  },

  toggleGroupRivalry: (groupAId, groupBId) => {
    if (groupAId === groupBId) return;
    set((s) => {
      const grpA = s.groups.find((g) => g.id === groupAId);
      if (!grpA) return s;
      const alreadyRival = grpA.separateFromGroupIds.includes(groupBId);
      return {
        groups: s.groups.map((g) => {
          if (g.id === groupAId) {
            return {
              ...g,
              separateFromGroupIds: alreadyRival
                ? g.separateFromGroupIds.filter((id) => id !== groupBId)
                : [...g.separateFromGroupIds, groupBId],
            };
          }
          if (g.id === groupBId) {
            return {
              ...g,
              separateFromGroupIds: alreadyRival
                ? g.separateFromGroupIds.filter((id) => id !== groupAId)
                : [...g.separateFromGroupIds, groupAId],
            };
          }
          return g;
        }),
      };
    });
  },

  deleteGroup: (groupId) => {
    set((s) => {
      const removedIds = new Set(
        s.guests.filter((g) => g.familyGroupId === groupId).map((g) => g.id)
      );
      const nextAssignments: Record<string, string[]> = {};
      for (const [tblId, gIds] of Object.entries(s.assignments)) {
        nextAssignments[tblId] = gIds.filter((id) => !removedIds.has(id));
      }
      return {
        groups: s.groups
          .filter((g) => g.id !== groupId)
          .map((g) => ({
            ...g,
            separateFromGroupIds: g.separateFromGroupIds.filter((id) => id !== groupId),
            preferNearGroupIds: g.preferNearGroupIds.filter((id) => id !== groupId),
          })),
        guests: s.guests.filter((g) => g.familyGroupId !== groupId),
        assignments: nextAssignments,
        unassignedGuestIds: s.unassignedGuestIds.filter((id) => !removedIds.has(id)),
      };
    });
  },

  runAutoSeat: (layout, thermalConfig) => {
    const state = get();
    if (state.guests.length === 0) {
      const demo = generateDemo400Guests();
      set({
        groups: demo.groups,
        guests: demo.guests,
        unassignedGuestIds: demo.guests.map((g) => g.id),
      });
    }

    const { groups, guests, assignments, weights } = get();
    if (layout.tables.length === 0) return;

    if (activeWorker) {
      activeWorker.terminate();
      activeWorker = null;
    }

    const solveSig = computeVenueLayoutSignature(layout);
    set({ isSolving: true });

    const lockedAssignments: Record<string, string[]> = {};
    for (const t of layout.tables) {
      if (t.isLocked && assignments[t.id]?.length) {
        lockedAssignments[t.id] = assignments[t.id].slice(0, t.capacity);
      }
    }

    const worker = new Worker(new URL('../engine/solver.worker.ts', import.meta.url), {
      type: 'module',
    });
    activeWorker = worker;

    worker.onmessage = (
      e: MessageEvent<{
        assignments: Record<string, string[]>;
        unassignedGuestIds: string[];
        result: SolverResult;
      }>
    ) => {
      const { assignments: nextAssign, unassignedGuestIds, result } = e.data;
      set({
        assignments: nextAssign,
        unassignedGuestIds,
        lastResult: result,
        lastSolvedSignature: solveSig,
        showSolverSummary: true,
        lastRepairDiff: null,
        recentRsvpGroupIds: [],
        isSolving: false,
      });
      worker.terminate();
      if (activeWorker === worker) activeWorker = null;
    };

    worker.onerror = () => {
      set({ isSolving: false });
      worker.terminate();
      if (activeWorker === worker) activeWorker = null;
    };

    worker.postMessage({
      layout,
      groups,
      guests,
      lockedAssignments,
      weights,
      thermalConfig,
    });
  },

  runSurgicalRepair: (layout, options) => {
    const state = get();
    if (state.guests.length === 0 || layout.tables.length === 0) return;

    if (activeWorker) {
      activeWorker.terminate();
      activeWorker = null;
    }

    const {
      groups,
      guests,
      assignments,
      unassignedGuestIds,
      weights,
      lastResult,
      lastSolvedSignature,
      recentRsvpGroupIds,
    } = state;
    const prevSnapshotAssign: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(assignments)) prevSnapshotAssign[k] = [...v];

    const prevCaps = layout.tables.map((t) => ({ tableId: t.id, capacity: t.capacity }));
    const initialSolveSig = computeVenueLayoutSignature(layout);
    const mergedRsvpGroupIds = Array.from(
      new Set([...recentRsvpGroupIds, ...(options?.addedRsvpGroupIds ?? [])])
    );

    set({
      isSolving: true,
      previousRepairSnapshot: {
        assignments: prevSnapshotAssign,
        unassignedGuestIds: [...unassignedGuestIds],
        lastResult,
        lastSolvedSignature,
        previousTableCapacities: prevCaps,
      },
    });

    const lockedAssignments: Record<string, string[]> = {};
    for (const t of layout.tables) {
      if (t.isLocked && assignments[t.id]?.length) {
        lockedAssignments[t.id] = assignments[t.id].slice(0, t.capacity);
      }
    }

    const worker = new Worker(new URL('../engine/solver.worker.ts', import.meta.url), {
      type: 'module',
    });
    activeWorker = worker;

    worker.onmessage = (
      e: MessageEvent<{
        assignments: Record<string, string[]>;
        unassignedGuestIds: string[];
        result: SolverResult;
        expandedTables?: TableCapacityExpansion[];
      }>
    ) => {
      const {
        assignments: nextAssign,
        unassignedGuestIds: nextUnassigned,
        result,
        expandedTables,
      } = e.data;

      if (expandedTables && expandedTables.length > 0) {
        useVenueStore.getState().applyTableCapacities(
          expandedTables.map((ex) => ({
            tableId: ex.tableId,
            capacity: ex.toCapacity,
          }))
        );
      }

      const activeLayout = useVenueStore.getState().venue;
      const effectiveTables =
        expandedTables && expandedTables.length > 0 ? activeLayout.tables : layout.tables;
      const finalSolveSig =
        expandedTables && expandedTables.length > 0
          ? computeVenueLayoutSignature(activeLayout)
          : initialSolveSig;

      const repairDiff = computeRepairDiffSummary({
        prevAssignments: prevSnapshotAssign,
        nextAssignments: nextAssign,
        tables: effectiveTables,
        groups,
        guests,
        solveTimeMs: result.solveTimeMs,
        violationsBefore: options?.violationsBefore,
        violationsAfter: result.hardViolations,
        addedRsvpGroupIds: mergedRsvpGroupIds,
        expandedTables,
      });

      set({
        assignments: nextAssign,
        unassignedGuestIds: nextUnassigned,
        lastResult: result,
        lastSolvedSignature: finalSolveSig,
        showSolverSummary: false,
        lastRepairDiff: repairDiff,
        recentRsvpGroupIds: [],
        isSolving: false,
      });

      worker.terminate();
      if (activeWorker === worker) activeWorker = null;
    };

    worker.onerror = () => {
      set({ isSolving: false });
      worker.terminate();
      if (activeWorker === worker) activeWorker = null;
    };

    worker.postMessage({
      layout,
      groups,
      guests,
      lockedAssignments,
      weights,
      previousAssignments: prevSnapshotAssign,
      stabilityPenaltyPerGuest: 50,
      conflictTableIds: options?.conflictTableIds ?? [],
      thermalConfig: options?.thermalConfig,
    });
  },
}));

// Keep guest assignments synchronized whenever tables are deleted, shrunk, undone, or preset-switched
useVenueStore.subscribe((state, prevState) => {
  if (state.presetLoadNonce !== prevState.presetLoadNonce) {
    useGuestStore.getState().resetForPresetSwitch();
  } else if (state.venue.tables !== prevState.venue.tables) {
    useGuestStore.getState().syncAssignmentsWithTables(state.venue.tables);
  }
});
