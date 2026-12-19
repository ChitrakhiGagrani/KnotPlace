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
const STORAGE_EDIT_TOKENS_KEY = 'knotplace-edit-tokens';

export type RsvpWorkflowStage =
  | 'Starting Workflow'
  | 'Parsing RSVP'
  | 'Running Thermal Repair'
  | 'Saved to DynamoDB';

export type RsvpStepFnStatus =
  | 'RUNNING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'TIMED_OUT'
  | 'ABORTED';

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

function readEditTokenMap(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_EDIT_TOKENS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, string>;
  } catch {
    return {};
  }
}

export function getEditTokenForPlan(planId: string | null | undefined): string | null {
  const clean = planId?.trim();
  if (!clean) return null;
  const map = readEditTokenMap();
  const token = map[clean];
  return typeof token === 'string' && token.trim() ? token.trim() : null;
}

export function hasEditTokenForPlan(planId: string | null | undefined): boolean {
  return Boolean(getEditTokenForPlan(planId));
}

export function setEditTokenForPlan(planId: string, token: string): void {
  const cleanId = planId.trim();
  const cleanToken = token.trim();
  if (!cleanId || !cleanToken || typeof window === 'undefined') return;
  try {
    const map = readEditTokenMap();
    map[cleanId] = cleanToken;
    window.localStorage.setItem(STORAGE_EDIT_TOKENS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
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
  expectedVersion?: number | null;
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
  version: number;
  editToken?: string;
  updatedAt: string;
  expiresAt?: number;
  sharePath: string;
  shareUrl: string;
  tableCount: number;
  guestCount: number;
  cloudBackend?: 'localstack' | 'aws';
}

export interface CloudPlanSnapshot {
  planId: string;
  version?: number;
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
  rawRsvpText?: string;
  entries?: ParsedRsvpEntry[];
  expectedVersion?: number | null;
  snapshot?: SaveCloudPlanInput;
}

export interface RsvpAcceptedResponse {
  executionId: string;
  executionArn: string;
  status: 'RUNNING';
  planId: string;
  version: number;
  editToken?: string;
  cloudBackend?: 'localstack' | 'aws';
}

export interface RsvpExecutionStatusResponse {
  executionId: string;
  executionArn: string;
  status: RsvpStepFnStatus;
  durationMs: number;
  output?: {
    planId?: string;
    status?: string;
    version?: number;
    hardViolations?: number;
    validEntries?: number;
    skippedLines?: number;
    message?: string;
    repairDiff?: RepairDiffSummary;
    result?: SolverResult;
    [key: string]: unknown;
  };
  error?: string;
  cloudBackend?: 'localstack' | 'aws';
}

export type ScannedFixtureKind = 'door' | 'window' | 'heater' | 'pillar' | 'mandap';
export type ScannedWall = 'north' | 'south' | 'east' | 'west' | 'interior';

export interface ScannedRoomObject {
  id: string;
  kind: ScannedFixtureKind;
  label: string;
  normX: number;
  normY: number;
  x: number;
  y: number;
  wall: ScannedWall;
  confidence: number;
}

export interface ScanRoomRequest {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  roomWidth?: number;
  roomDepth?: number;
}

export interface ScanRoomResponse {
  estimatedRoomShape: 'rectangular' | 'L-shaped';
  estimatedWidthM: number;
  estimatedLengthM: number;
  model: string;
  durationMs?: number;
  objects: ScannedRoomObject[];
}

export interface CloudRsvpResponse {
  planId: string;
  version: number;
  updatedAt: string;
  sharePath: string;
  cloudBackend?: 'localstack' | 'aws';
  executionId: string;
  executionArn: string;
  stateMachineStatus: RsvpStepFnStatus;
  workflowStatus: string;
  durationMs: number;
  noChanges?: boolean;
  message?: string;
  result: SolverResult | null;
  repairDiff: RepairDiffSummary | null;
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

function waitAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new Error('RSVP workflow polling cancelled.'));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      cleanup();
      reject(new Error('RSVP workflow polling cancelled.'));
    };
    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function pollRsvpExecution(options: {
  fetchStatus: () => Promise<RsvpExecutionStatusResponse>;
  intervalMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  onStageChange?: (stage: RsvpWorkflowStage) => void;
}): Promise<RsvpExecutionStatusResponse> {
  const intervalMs = options.intervalMs ?? 500;
  const timeoutMs = options.timeoutMs ?? 30_000;
  const startedAt = Date.now();
  let pollCount = 0;

  options.onStageChange?.('Parsing RSVP');

  while (Date.now() - startedAt < timeoutMs) {
    if (options.signal?.aborted) {
      throw new Error('RSVP workflow polling cancelled.');
    }

    const res = await options.fetchStatus();
    pollCount += 1;

    if (res.status === 'SUCCEEDED') {
      return res;
    }

    if (res.status === 'FAILED' || res.status === 'TIMED_OUT' || res.status === 'ABORTED') {
      throw new Error(res.error || `Step Functions execution ${res.status}`);
    }

    if (pollCount >= 1) {
      options.onStageChange?.('Running Thermal Repair');
    }

    const remaining = timeoutMs - (Date.now() - startedAt);
    if (remaining <= 0) break;
    await waitAbortable(Math.min(intervalMs, remaining), options.signal);
  }

  throw new Error('Timed out waiting for AWS Step Functions execution after 30s.');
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

  const headers: Record<string, string> = {};
  if (existingId) {
    const token = getEditTokenForPlan(existingId);
    if (token) {
      headers['X-Edit-Token'] = token;
    }
  }

  const data = await requestJson<Omit<SaveCloudPlanResponse, 'shareUrl'>>(url, {
    method,
    headers,
    body: JSON.stringify(input),
  });

  if (data.editToken) {
    setEditTokenForPlan(data.planId, data.editToken);
  }

  return {
    ...data,
    shareUrl: buildCloudShareUrl(data.planId),
  };
}

export async function forkCloudPlan(
  input: SaveCloudPlanInput,
  endpointOverride?: string | null
): Promise<SaveCloudPlanResponse> {
  return saveCloudPlan(
    {
      ...input,
      planId: null,
      expectedVersion: undefined,
    },
    endpointOverride
  );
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

export async function getCloudRsvpStatus(
  executionId: string,
  endpointOverride?: string | null,
  signal?: AbortSignal
): Promise<RsvpExecutionStatusResponse> {
  const baseUrl = requireEndpoint(endpointOverride);
  return requestJson<RsvpExecutionStatusResponse>(
    `${baseUrl}/rsvp/${encodeURIComponent(executionId.trim())}`,
    { method: 'GET', signal }
  );
}

export async function triggerCloudRsvpWorkflow(
  input: CloudRsvpRequest,
  endpointOverride?: string | null,
  options?: {
    signal?: AbortSignal;
    onStageChange?: (stage: RsvpWorkflowStage) => void;
  }
): Promise<CloudRsvpResponse> {
  const baseUrl = requireEndpoint(endpointOverride);
  options?.onStageChange?.('Starting Workflow');

  const headers: Record<string, string> = {};
  const existingId = input.planId?.trim();
  if (existingId) {
    const token = getEditTokenForPlan(existingId);
    if (token) {
      headers['X-Edit-Token'] = token;
    }
  }

  const accepted = await requestJson<RsvpAcceptedResponse>(`${baseUrl}/rsvp`, {
    method: 'POST',
    headers,
    signal: options?.signal,
    body: JSON.stringify({
      planId: existingId || undefined,
      rawRsvpText: input.rawRsvpText ?? input.rawText ?? '',
      entries: input.entries,
      expectedVersion: input.expectedVersion ?? undefined,
      snapshot: input.snapshot,
    }),
  });

  if (accepted.editToken) {
    setEditTokenForPlan(accepted.planId, accepted.editToken);
  }

  const terminal = await pollRsvpExecution({
    fetchStatus: () => getCloudRsvpStatus(accepted.executionId, baseUrl, options?.signal),
    intervalMs: 500,
    timeoutMs: 30_000,
    signal: options?.signal,
    onStageChange: options?.onStageChange,
  });

  if (terminal.output?.status === 'NO_CHANGES') {
    const currentSnapshot = await loadCloudPlan(accepted.planId, baseUrl);
    return {
      planId: currentSnapshot.planId,
      version: currentSnapshot.version ?? accepted.version,
      updatedAt: currentSnapshot.updatedAt,
      sharePath: `/studio?planId=${encodeURIComponent(currentSnapshot.planId)}`,
      cloudBackend: terminal.cloudBackend ?? accepted.cloudBackend,
      executionId: accepted.executionId,
      executionArn: accepted.executionArn,
      stateMachineStatus: terminal.status,
      workflowStatus: 'NO_CHANGES',
      durationMs: terminal.durationMs,
      noChanges: true,
      message: terminal.output.message || 'No valid RSVP updates found.',
      result: currentSnapshot.lastResult ?? null,
      repairDiff: currentSnapshot.lastRepairDiff ?? null,
      groups: currentSnapshot.groups,
      guests: currentSnapshot.guests,
      assignments: currentSnapshot.assignments,
      unassignedGuestIds: currentSnapshot.unassignedGuestIds,
      venue: currentSnapshot.venue,
      thermalConfig: currentSnapshot.thermalConfig,
    };
  }

  options?.onStageChange?.('Saved to DynamoDB');
  const refreshed = await loadCloudPlan(accepted.planId, baseUrl);

  return {
    planId: refreshed.planId,
    version: refreshed.version ?? terminal.output?.version ?? accepted.version,
    updatedAt: refreshed.updatedAt,
    sharePath: `/studio?planId=${encodeURIComponent(refreshed.planId)}`,
    cloudBackend: refreshed.cloudBackend ?? terminal.cloudBackend ?? accepted.cloudBackend,
    executionId: accepted.executionId,
    executionArn: accepted.executionArn,
    stateMachineStatus: terminal.status,
    workflowStatus: String(terminal.output?.status || 'REPAIRED'),
    durationMs: terminal.durationMs,
    result: refreshed.lastResult ?? terminal.output?.result ?? null,
    repairDiff: refreshed.lastRepairDiff ?? terminal.output?.repairDiff ?? null,
    groups: refreshed.groups,
    guests: refreshed.guests,
    assignments: refreshed.assignments,
    unassignedGuestIds: refreshed.unassignedGuestIds,
    venue: refreshed.venue,
    thermalConfig: refreshed.thermalConfig,
  };
}

export async function scanRoomWithGemini(
  input: ScanRoomRequest,
  endpointOverride?: string | null,
  signal?: AbortSignal
): Promise<ScanRoomResponse> {
  const baseUrl = requireEndpoint(endpointOverride);
  return requestJson<ScanRoomResponse>(`${baseUrl}/scan-room`, {
    method: 'POST',
    signal,
    body: JSON.stringify(input),
  });
}
