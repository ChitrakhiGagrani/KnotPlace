import { create } from 'zustand';
import {
  CloudRsvpResponse,
  forkCloudPlan,
  getConfiguredAwsEndpoint,
  hasEditTokenForPlan,
  loadCloudPlan,
  RsvpWorkflowStage,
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
  planVersion: number | null;
  isViewOnly: boolean;
  isRsvpRunning: boolean;
  rsvpStage: RsvpWorkflowStage | null;
  rsvpAbortController: AbortController | null;
  lastSavedAt: string | null;
  lastExecutionArn: string | null;
  lastExecutionMs: number | null;
  cloudBackend: 'localstack' | 'aws' | null;
  syncStatus: CloudSyncStatus;
  lastError: string | null;

  refreshEndpoint: () => void;
  setEndpoint: (url: string | null) => void;
  saveCurrentPlanToCloud: () => Promise<SaveCloudPlanResponse | null>;
  forkCurrentPlanToCloud: () => Promise<SaveCloudPlanResponse | null>;
  hydratePlanFromCloud: (planId: string) => Promise<boolean>;
  runCloudRsvpRepair: (input: {
    rawText: string;
    entries: ParsedRsvpEntry[];
  }) => Promise<CloudRsvpResponse | null>;
  cancelCloudRsvpRepair: () => void;
}

function deriveInitialStatus(endpoint: string | null): CloudSyncStatus {
  return endpoint ? 'ready' : 'local';
}

const initialEndpoint = getConfiguredAwsEndpoint();

export const useCloudStore = create<CloudStoreState>((set, get) => ({
  apiEndpoint: initialEndpoint,
  planId: null,
  planVersion: null,
  isViewOnly: false,
  isRsvpRunning: false,
  rsvpStage: null,
  rsvpAbortController: null,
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
    if (get().isRsvpRunning) {
      set({
        lastError: 'Wait for active Step Functions RSVP repair to finish before saving.',
      });
      return null;
    }

    const endpoint = get().apiEndpoint ?? getConfiguredAwsEndpoint();
    if (!endpoint) {
      set({
        syncStatus: 'local',
        lastError: 'Configure AWS API Gateway URL (or start LocalStack) first.',
      });
      return null;
    }

    const currentPlanId = get().planId;
    if (currentPlanId && get().isViewOnly) {
      set({
        syncStatus: 'error',
        lastError: 'Shared View-Only plan: click "Save as My Copy" to fork before saving edits.',
      });
      return null;
    }

    const venueState = useVenueStore.getState();
    const guestState = useGuestStore.getState();

    set({ syncStatus: 'syncing', lastError: null });
    try {
      const res = await saveCloudPlan(
        {
          planId: currentPlanId,
          expectedVersion: currentPlanId ? get().planVersion : undefined,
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
        planVersion: res.version ?? 1,
        isViewOnly: !hasEditTokenForPlan(res.planId),
        lastSavedAt: res.updatedAt,
        cloudBackend:
          res.cloudBackend ?? (endpoint.includes('localhost:4566') ? 'localstack' : 'aws'),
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

  forkCurrentPlanToCloud: async () => {
    if (get().isRsvpRunning) {
      return null;
    }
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
      const res = await forkCloudPlan(
        {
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
        planVersion: res.version ?? 1,
        isViewOnly: false,
        lastSavedAt: res.updatedAt,
        cloudBackend:
          res.cloudBackend ?? (endpoint.includes('localhost:4566') ? 'localstack' : 'aws'),
        syncStatus: 'synced',
        lastError: null,
      });
      return res;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fork plan copy.';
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
        planVersion: snap.version ?? 1,
        isViewOnly: !hasEditTokenForPlan(snap.planId),
        lastSavedAt: snap.updatedAt,
        lastExecutionArn: snap.lastExecutionArn ?? null,
        cloudBackend:
          snap.cloudBackend ?? (endpoint.includes('localhost:4566') ? 'localstack' : 'aws'),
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
    if (get().isRsvpRunning) return null;

    const endpoint = get().apiEndpoint ?? getConfiguredAwsEndpoint();
    if (!endpoint) {
      set({
        syncStatus: 'local',
        lastError: 'Configure AWS API Gateway URL (or LocalStack) to run Step Functions.',
      });
      return null;
    }

    const currentPlanId = get().planId;
    if (currentPlanId && get().isViewOnly) {
      set({
        syncStatus: 'error',
        lastError: 'Shared View-Only plan: click "Save as My Copy" in TopBar before cloud repair.',
      });
      return null;
    }

    const venueState = useVenueStore.getState();
    const guestState = useGuestStore.getState();
    const controller = new AbortController();

    set({
      syncStatus: 'syncing',
      isRsvpRunning: true,
      rsvpStage: 'Starting Workflow',
      rsvpAbortController: controller,
      lastError: null,
    });

    try {
      const res = await triggerCloudRsvpWorkflow(
        {
          planId: currentPlanId,
          rawRsvpText: rawText,
          entries,
          expectedVersion: currentPlanId ? get().planVersion : undefined,
          snapshot: currentPlanId
            ? undefined
            : {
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
        endpoint,
        {
          signal: controller.signal,
          onStageChange: (stage) => set({ rsvpStage: stage }),
        }
      );

      if (res.noChanges) {
        set({
          apiEndpoint: endpoint,
          planId: res.planId,
          planVersion: res.version,
          isViewOnly: !hasEditTokenForPlan(res.planId),
          lastExecutionArn: res.executionArn,
          lastExecutionMs: res.durationMs,
          isRsvpRunning: false,
          rsvpStage: null,
          rsvpAbortController: null,
          syncStatus: 'synced',
          lastError: null,
        });
        return res;
      }

      if (res.result && res.repairDiff) {
        useGuestStore.getState().applyCloudRepairResult({
          groups: res.groups,
          guests: res.guests,
          assignments: res.assignments,
          unassignedGuestIds: res.unassignedGuestIds,
          result: res.result,
          repairDiff: res.repairDiff,
          layout: res.venue ?? venueState.venue,
        });
      } else {
        useGuestStore.getState().importGuestState({
          guests: res.guests,
          groups: res.groups,
          assignments: res.assignments,
          unassignedGuestIds: res.unassignedGuestIds,
          tables: (res.venue ?? venueState.venue).tables,
        });
      }

      set({
        apiEndpoint: endpoint,
        planId: res.planId,
        planVersion: res.version,
        isViewOnly: !hasEditTokenForPlan(res.planId),
        lastSavedAt: res.updatedAt,
        lastExecutionArn: res.executionArn,
        lastExecutionMs: res.durationMs,
        cloudBackend:
          res.cloudBackend ?? (endpoint.includes('localhost:4566') ? 'localstack' : 'aws'),
        isRsvpRunning: false,
        rsvpStage: null,
        rsvpAbortController: null,
        syncStatus: 'synced',
        lastError: null,
      });

      return res;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Step Functions RSVP workflow failed.';
      set({
        syncStatus: 'error',
        isRsvpRunning: false,
        rsvpStage: null,
        rsvpAbortController: null,
        lastError: message,
      });
      return null;
    }
  },

  cancelCloudRsvpRepair: () => {
    const controller = get().rsvpAbortController;
    if (controller) {
      controller.abort();
    }
    set((s) => ({
      isRsvpRunning: false,
      rsvpStage: null,
      rsvpAbortController: null,
      syncStatus: s.planId ? 'synced' : deriveInitialStatus(s.apiEndpoint),
    }));
  },
}));
