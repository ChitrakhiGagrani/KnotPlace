import { create } from 'zustand';
import {
  CloudRsvpResponse,
  getConfiguredAwsEndpoint,
  loadCloudPlan,
  saveCloudPlan,
  SaveCloudPlanResponse,
  setCustomAwsEndpoint,
  triggerCloudRsvpWorkflow,
} from '../services/awsClient';
import type { ParsedRsvpEntry } from '../engine/rsvpParser';
import { useGuestStore } from './guestStore';
import { useVenueStore } from './venueStore';

export type CloudSyncStatus = 'local' | 'ready' | 'syncing' | 'synced' | 'error';

interface CloudStoreState {
  apiEndpoint: string | null;
  planId: string | null;
  lastSavedAt: string | null;
  lastExecutionArn: string | null;
  lastExecutionMs: number | null;
  cloudBackend: 'localstack' | 'aws' | null;
  syncStatus: CloudSyncStatus;
  lastError: string | null;

  refreshEndpoint: () => void;
  setEndpoint: (url: string | null) => void;
  saveCurrentPlanToCloud: () => Promise<SaveCloudPlanResponse | null>;
  hydratePlanFromCloud: (planId: string) => Promise<boolean>;
  runCloudRsvpRepair: (input: {
    rawText: string;
    entries: ParsedRsvpEntry[];
  }) => Promise<CloudRsvpResponse | null>;
}

function deriveInitialStatus(endpoint: string | null): CloudSyncStatus {
  return endpoint ? 'ready' : 'local';
}

const initialEndpoint = getConfiguredAwsEndpoint();

export const useCloudStore = create<CloudStoreState>((set, get) => ({
  apiEndpoint: initialEndpoint,
  planId: null,
  lastSavedAt: null,
  lastExecutionArn: null,
  lastExecutionMs: null,
  cloudBackend: initialEndpoint?.includes('localhost:4566') ? 'localstack' : null,
  syncStatus: deriveInitialStatus(initialEndpoint),
  lastError: null,

  refreshEndpoint: () => {
    const endpoint = getConfiguredAwsEndpoint();
    set((s) => ({
      apiEndpoint: endpoint,
      syncStatus: endpoint ? (s.planId ? 'synced' : 'ready') : 'local',
      lastError: null,
    }));
  },

  setEndpoint: (url) => {
    const next = setCustomAwsEndpoint(url);
    set({
      apiEndpoint: next,
      cloudBackend: next?.includes('localhost:4566') ? 'localstack' : next ? 'aws' : null,
      syncStatus: deriveInitialStatus(next),
      lastError: null,
    });
  },

  saveCurrentPlanToCloud: async () => {
    const endpoint = get().apiEndpoint ?? getConfiguredAwsEndpoint();
    if (!endpoint) {
      set({
        syncStatus: 'local',
        lastError: 'Configure AWS API Gateway URL (or start LocalStack) first.',
      });
      return null;
    }

    const venueState = useVenueStore.getState();
    const guestState = useGuestStore.getState();

    set({ syncStatus: 'syncing', lastError: null });
    try {
      const res = await saveCloudPlan(
        {
          planId: get().planId,
          venue: venueState.venue,
          thermalConfig: venueState.thermalConfig,
          guests: guestState.guests,
          groups: guestState.groups,
          assignments: guestState.assignments,
          unassignedGuestIds: guestState.unassignedGuestIds,
          weights: guestState.weights,
          lastResult: guestState.lastResult,
          lastRepairDiff: guestState.lastRepairDiff,
          lastExecutionArn: get().lastExecutionArn,
        },
        endpoint
      );

      set({
        apiEndpoint: endpoint,
        planId: res.planId,
        lastSavedAt: res.updatedAt,
        cloudBackend: res.cloudBackend ?? (endpoint.includes('localhost:4566') ? 'localstack' : 'aws'),
        syncStatus: 'synced',
        lastError: null,
      });
      return res;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save plan to cloud.';
      set({ syncStatus: 'error', lastError: message });
      return null;
    }
  },

  hydratePlanFromCloud: async (planId) => {
    const endpoint = get().apiEndpoint ?? getConfiguredAwsEndpoint();
    if (!endpoint) {
      set({
        syncStatus: 'local',
        lastError: 'Cannot load ?planId= without VITE_AWS_API_URL or LocalStack URL configured.',
      });
      return false;
    }

    set({ syncStatus: 'syncing', lastError: null });
    try {
      const snap = await loadCloudPlan(planId, endpoint);
      useVenueStore.getState().importVenue(snap.venue, {
        thermalConfig: snap.thermalConfig,
        recordHistory: false,
      });
      useGuestStore.getState().importGuestState({
        guests: snap.guests,
        groups: snap.groups,
        assignments: snap.assignments,
        unassignedGuestIds: snap.unassignedGuestIds,
        tables: snap.venue.tables,
        weights: snap.weights,
      });
      set({
        apiEndpoint: endpoint,
        planId: snap.planId,
        lastSavedAt: snap.updatedAt,
        lastExecutionArn: snap.lastExecutionArn ?? null,
        cloudBackend: snap.cloudBackend ?? (endpoint.includes('localhost:4566') ? 'localstack' : 'aws'),
        syncStatus: 'synced',
        lastError: null,
      });
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load plan from DynamoDB.';
      set({ syncStatus: 'error', lastError: message });
      return false;
    }
  },

  runCloudRsvpRepair: async ({ rawText, entries }) => {
    const endpoint = get().apiEndpoint ?? getConfiguredAwsEndpoint();
    if (!endpoint) {
      set({
        syncStatus: 'local',
        lastError: 'Configure AWS API Gateway URL (or LocalStack) to run Step Functions.',
      });
      return null;
    }

    const venueState = useVenueStore.getState();
    const guestState = useGuestStore.getState();

    set({ syncStatus: 'syncing', lastError: null });
    try {
      const res = await triggerCloudRsvpWorkflow(
        {
          planId: get().planId,
          rawText,
          entries,
          snapshot: {
            planId: get().planId,
            venue: venueState.venue,
            thermalConfig: venueState.thermalConfig,
            guests: guestState.guests,
            groups: guestState.groups,
            assignments: guestState.assignments,
            unassignedGuestIds: guestState.unassignedGuestIds,
            weights: guestState.weights,
            lastResult: guestState.lastResult,
            lastRepairDiff: guestState.lastRepairDiff,
          },
        },
        endpoint
      );

      useGuestStore.getState().applyCloudRepairResult({
        groups: res.groups,
        guests: res.guests,
        assignments: res.assignments,
        unassignedGuestIds: res.unassignedGuestIds,
        result: res.result,
        repairDiff: res.repairDiff,
        layout: res.venue ?? venueState.venue,
      });

      set({
        apiEndpoint: endpoint,
        planId: res.planId,
        lastSavedAt: res.updatedAt,
        lastExecutionArn: res.executionArn,
        lastExecutionMs: res.durationMs,
        cloudBackend: res.cloudBackend ?? (endpoint.includes('localhost:4566') ? 'localstack' : 'aws'),
        syncStatus: 'synced',
        lastError: null,
      });

      return res;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Step Functions RSVP workflow failed.';
      set({ syncStatus: 'error', lastError: message });
      return null;
    }
  },
}));
