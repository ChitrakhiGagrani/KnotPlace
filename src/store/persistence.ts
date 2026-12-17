import {
  normalizeThermalConfig,
  normalizeVenueLayout,
  NormalizedThermalSettings,
  sanitizeGuestBackup,
} from '../engine/exportUtils';
import { DEFAULT_SOLVER_WEIGHTS, Guest, GuestGroup, SolverWeights } from '../types/guests';
import { VenueLayout } from '../types/venue';
import { useGuestStore } from './guestStore';
import { useVenueStore } from './venueStore';

export const WORKSPACE_STORAGE_KEY = 'shaadi-seater-workspace-v1';
export const WORKSPACE_STORAGE_VERSION = 1;
export const SAVE_DEBOUNCE_MS = 400;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface PersistedWorkspaceV1 {
  version: 1;
  savedAt: number;
  venue: VenueLayout;
  thermalConfig: NormalizedThermalSettings;
  guests: Guest[];
  groups: GuestGroup[];
  assignments: Record<string, string[]>;
  unassignedGuestIds: string[];
  weights: SolverWeights;
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function sanitizeWeights(raw: unknown): SolverWeights {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SOLVER_WEIGHTS };
  const obj = raw as Record<string, unknown>;
  const next: SolverWeights = { ...DEFAULT_SOLVER_WEIGHTS };
  for (const key of Object.keys(DEFAULT_SOLVER_WEIGHTS) as Array<keyof SolverWeights>) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      next[key] = val;
    }
  }
  return next;
}

export function parsePersistedWorkspace(raw: string): PersistedWorkspaceV1 | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== WORKSPACE_STORAGE_VERSION) {
      return null;
    }
    const venue = normalizeVenueLayout(parsed.venue);
    if (!venue) return null;

    if (!Array.isArray(parsed.guests) || !Array.isArray(parsed.groups)) {
      return null;
    }

    const sanitizedGuests = sanitizeGuestBackup({
      guests: parsed.guests as Guest[],
      groups: parsed.groups as GuestGroup[],
      assignments:
        parsed.assignments && typeof parsed.assignments === 'object'
          ? (parsed.assignments as Record<string, string[]>)
          : {},
      unassignedGuestIds: Array.isArray(parsed.unassignedGuestIds)
        ? (parsed.unassignedGuestIds as string[])
        : [],
      tables: venue.tables,
    });

    return {
      version: 1,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
      venue,
      thermalConfig: normalizeThermalConfig(parsed.thermalConfig),
      guests: sanitizedGuests.guests,
      groups: sanitizedGuests.groups,
      assignments: sanitizedGuests.assignments,
      unassignedGuestIds: sanitizedGuests.unassignedGuestIds,
      weights: sanitizeWeights(parsed.weights),
    };
  } catch {
    return null;
  }
}

export function buildPersistedWorkspace(): PersistedWorkspaceV1 {
  const venueState = useVenueStore.getState();
  const guestState = useGuestStore.getState();
  return {
    version: WORKSPACE_STORAGE_VERSION,
    savedAt: Date.now(),
    venue: venueState.venue,
    thermalConfig: normalizeThermalConfig(venueState.thermalConfig),
    guests: guestState.guests,
    groups: guestState.groups,
    assignments: guestState.assignments,
    unassignedGuestIds: guestState.unassignedGuestIds,
    weights: guestState.weights,
  };
}

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let hasPendingWrite = false;
let activeStorage: StorageLike | null = null;

export function saveWorkspaceNow(storage: StorageLike | null = getDefaultStorage()): boolean {
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  hasPendingWrite = false;
  if (!storage) return false;
  try {
    const payload = buildPersistedWorkspace();
    storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function flushWorkspacePersistence(storage?: StorageLike | null): void {
  if (!hasPendingWrite) return;
  saveWorkspaceNow(storage ?? activeStorage ?? getDefaultStorage());
}

export function hydrateWorkspaceFromStorage(
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return false;
    const data = parsePersistedWorkspace(raw);
    if (!data) return false;

    useVenueStore.getState().importVenue(data.venue, {
      thermalConfig: data.thermalConfig,
      recordHistory: false,
    });
    useGuestStore.getState().importGuestState({
      guests: data.guests,
      groups: data.groups,
      assignments: data.assignments,
      unassignedGuestIds: data.unassignedGuestIds,
      tables: data.venue.tables,
      weights: data.weights,
    });
    return true;
  } catch {
    return false;
  }
}

export function initWorkspacePersistence(
  storage: StorageLike | null = getDefaultStorage()
): () => void {
  activeStorage = storage;

  const scheduleSave = () => {
    hasPendingWrite = true;
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
    }
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      hasPendingWrite = false;
      saveWorkspaceNow(storage);
    }, SAVE_DEBOUNCE_MS);
  };

  const unsubVenue = useVenueStore.subscribe((state, prev) => {
    if (state.presetLoadNonce !== prev.presetLoadNonce) {
      // Overwrite saved snapshot immediately on preset switch
      saveWorkspaceNow(storage);
      return;
    }
    if (state.venue !== prev.venue || state.thermalConfig !== prev.thermalConfig) {
      // Also flush immediately when workspace was cleared via Reset Workspace
      if (state.venue.tables.length === 0 && state.venue.fixtures.length === 0) {
        saveWorkspaceNow(storage);
      } else {
        scheduleSave();
      }
    }
  });

  const unsubGuest = useGuestStore.subscribe((state, prev) => {
    if (
      state.guests !== prev.guests ||
      state.groups !== prev.groups ||
      state.assignments !== prev.assignments ||
      state.unassignedGuestIds !== prev.unassignedGuestIds ||
      state.weights !== prev.weights
    ) {
      scheduleSave();
    }
  });

  const onBeforeUnload = () => {
    flushWorkspacePersistence(storage);
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', onBeforeUnload);
  }

  return () => {
    unsubVenue();
    unsubGuest();
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', onBeforeUnload);
    }
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    hasPendingWrite = false;
    activeStorage = null;
  };
}
