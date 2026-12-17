import {
  Guest,
  GuestGroup,
  RepairDiffSummary,
  SolverResult,
  SolverWeights,
} from '../types/guests';
import { VenueLayout } from '../types/venue';
import type { ParsedRsvpEntry } from '../engine/rsvpParser';

const STORAGE_ENDPOINT_KEY = 'knotplace-aws-endpoint';

export function normalizeApiBaseUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  return trimmed;
}

export function getConfiguredAwsEndpoint(): string | null {
  if (typeof window !== 'undefined') {
    try {
      const override = normalizeApiBaseUrl(window.localStorage.getItem(STORAGE_ENDPOINT_KEY));
      if (override) return override;
    } catch {
      // ignore storage errors
    }
  }
  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_AWS_API_URL as string | undefined)
      : undefined;
  return normalizeApiBaseUrl(envUrl);
}

export function setCustomAwsEndpoint(url: string | null): string | null {
  const clean = normalizeApiBaseUrl(url);
  if (typeof window !== 'undefined') {
    try {
      if (clean) {
        window.localStorage.setItem(STORAGE_ENDPOINT_KEY, clean);
      } else {
        window.localStorage.removeItem(STORAGE_ENDPOINT_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }
  return clean ?? getConfiguredAwsEndpoint();
}

export function buildCloudShareUrl(planId: string): string {
  const path = `/studio?planId=${encodeURIComponent(planId)}`;
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${path}`;
  }
  return path;
}

export interface SaveCloudPlanInput {
  planId?: string | null;
  venue: VenueLayout;
  thermalConfig: { windMultiplier: number; outsideTempC: number };
  guests: Guest[];
  groups: GuestGroup[];
  assignments: Record<string, string[]>;
  unassignedGuestIds: string[];
  weights: SolverWeights;
  lastResult: SolverResult | null;
  lastRepairDiff: RepairDiffSummary | null;
  lastExecutionArn?: string | null;
}

export interface SaveCloudPlanResponse {
  planId: string;
  updatedAt: string;
  sharePath: string;
  shareUrl: string;
  tableCount: number;
  guestCount: number;
  cloudBackend?: 'localstack' | 'aws';
}

export interface CloudPlanSnapshot {
  planId: string;
  updatedAt: string;
  venue: VenueLayout;
  thermalConfig: { windMultiplier: number; outsideTempC: number };
  guests: Guest[];
  groups: GuestGroup[];
  assignments: Record<string, string[]>;
  unassignedGuestIds: string[];
  weights?: Partial<SolverWeights>;
  lastResult?: SolverResult | null;
  lastRepairDiff?: RepairDiffSummary | null;
  lastExecutionArn?: string | null;
  cloudBackend?: 'localstack' | 'aws';
}

export interface CloudRsvpRequest {
  planId?: string | null;
  rawText?: string;
  entries?: ParsedRsvpEntry[];
  snapshot: SaveCloudPlanInput;
}

export interface CloudRsvpResponse {
  planId: string;
  updatedAt: string;
  sharePath: string;
  cloudBackend?: 'localstack' | 'aws';
  executionArn: string;
  stateMachineStatus: string;
  durationMs: number;
  parsedEntriesCount: number;
  addedGroupIds: string[];
  addedGroupNames: string[];
  result: SolverResult;
  repairDiff: RepairDiffSummary;
  groups: GuestGroup[];
  guests: Guest[];
  assignments: Record<string, string[]>;
  unassignedGuestIds: string[];
  venue: VenueLayout;
  thermalConfig: { windMultiplier: number; outsideTempC: number };
}

function requireEndpoint(override?: string | null): string {
  const endpoint = normalizeApiBaseUrl(override) ?? getConfiguredAwsEndpoint();
  if (!endpoint) {
    throw new Error(
      'No AWS / LocalStack API Gateway URL configured. Set VITE_AWS_API_URL or paste it in the Cloud Sync menu.'
    );
  }
  return endpoint;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    throw new Error(`Unexpected response from server (${res.status}).`);
  }
  if (!res.ok) {
    const msg =
      typeof parsed.error === 'string'
        ? parsed.error
        : `Cloud request failed with status ${res.status}`;
    throw new Error(msg);
  }
  return parsed as T;
}

export async function saveCloudPlan(
  input: SaveCloudPlanInput,
  endpointOverride?: string | null
): Promise<SaveCloudPlanResponse> {
  const baseUrl = requireEndpoint(endpointOverride);
  const existingId = input.planId?.trim();
  const url = existingId
    ? `${baseUrl}/plans/${encodeURIComponent(existingId)}`
    : `${baseUrl}/plans`;
  const method = existingId ? 'PUT' : 'POST';

  const data = await requestJson<Omit<SaveCloudPlanResponse, 'shareUrl'>>(url, {
    method,
    body: JSON.stringify(input),
  });

  return {
    ...data,
    shareUrl: buildCloudShareUrl(data.planId),
  };
}

export async function loadCloudPlan(
  planId: string,
  endpointOverride?: string | null
): Promise<CloudPlanSnapshot> {
  const baseUrl = requireEndpoint(endpointOverride);
  return requestJson<CloudPlanSnapshot>(
    `${baseUrl}/plans/${encodeURIComponent(planId.trim())}`,
    { method: 'GET' }
  );
}

export async function triggerCloudRsvpWorkflow(
  input: CloudRsvpRequest,
  endpointOverride?: string | null
): Promise<CloudRsvpResponse> {
  const baseUrl = requireEndpoint(endpointOverride);
  return requestJson<CloudRsvpResponse>(`${baseUrl}/rsvp`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
