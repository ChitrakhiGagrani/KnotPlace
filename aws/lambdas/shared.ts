import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { SFNClient } from '@aws-sdk/client-sfn';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import {
  DEFAULT_SOLVER_WEIGHTS,
  Guest,
  GuestGroup,
  RepairDiffSummary,
  SolverResult,
  SolverWeights,
} from '../../src/types/guests';
import { VenueLayout } from '../../src/types/venue';
import {
  normalizeThermalConfig,
  normalizeVenueLayout,
  sanitizeGuestBackup,
} from '../../src/engine/exportUtils';
import {
  computeTtlSeconds,
  createEditToken,
  createShortPlanId,
  getHeaderCaseInsensitive,
  hashEditToken,
  MAX_RSVP_BYTES,
  MAX_RSVP_LINES,
  PLAN_TTL_SECONDS,
  validateRsvpPayloadSize,
  verifyEditToken,
} from './security';

export {
  computeTtlSeconds,
  createEditToken,
  createShortPlanId,
  getHeaderCaseInsensitive,
  hashEditToken,
  MAX_RSVP_BYTES,
  MAX_RSVP_LINES,
  PLAN_TTL_SECONDS,
  validateRsvpPayloadSize,
  verifyEditToken,
};

export const PLANS_TABLE_NAME = process.env.PLANS_TABLE_NAME || 'KnotPlacePlans';
export const RSVP_STATE_MACHINE_ARN = process.env.RSVP_STATE_MACHINE_ARN || '';
export const CORS_ALLOWED_ORIGIN = process.env.CORS_ALLOWED_ORIGIN || '*';

export const CORS_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': CORS_ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Amz-Date,X-Api-Key,X-Edit-Token',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
};

export interface StoredPlanRecord {
  planId: string;
  version: number;
  editTokenHash?: string;
  updatedAt: string;
  expiresAt: number;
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

export type PublicPlanRecord = Omit<StoredPlanRecord, 'editTokenHash'>;

export function toPublicPlanRecord(record: StoredPlanRecord): PublicPlanRecord {
  const clone: StoredPlanRecord = { ...record };
  delete clone.editTokenHash;
  return clone;
}

export function logEvent(payload: {
  event: string;
  planId?: string;
  executionId?: string;
  durationMs?: number;
  status?: string | number;
  [key: string]: unknown;
}): void {
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      ...payload,
    })
  );
}

export function resolveAwsEndpoint(): string | undefined {
  if (process.env.AWS_ENDPOINT_URL) {
    return process.env.AWS_ENDPOINT_URL;
  }
  if (process.env.LOCALSTACK_HOSTNAME) {
    return `http://${process.env.LOCALSTACK_HOSTNAME}:4566`;
  }
  return undefined;
}

export function isLocalStackRuntime(): boolean {
  return Boolean(process.env.LOCALSTACK_HOSTNAME || process.env.AWS_ENDPOINT_URL);
}

function buildAwsClientConfig() {
  const endpoint = resolveAwsEndpoint();
  const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'us-east-1';
  return endpoint
    ? {
        region,
        endpoint,
        credentials: {
          accessKeyId: process.env.AWS_ACCESS_KEY_ID || 'test',
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'test',
        },
      }
    : { region };
}

let cachedDocClient: DynamoDBDocumentClient | null = null;
let cachedSfnClient: SFNClient | null = null;

export function getDocClient(): DynamoDBDocumentClient {
  if (!cachedDocClient) {
    const ddb = new DynamoDBClient(buildAwsClientConfig());
    cachedDocClient = DynamoDBDocumentClient.from(ddb, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }
  return cachedDocClient;
}

export function getSfnClient(): SFNClient {
  if (!cachedSfnClient) {
    cachedSfnClient = new SFNClient(buildAwsClientConfig());
  }
  return cachedSfnClient;
}

export function jsonResponse(statusCode: number, body: unknown) {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  };
}

export function parseJsonBody<T = Record<string, unknown>>(
  rawBody: string | null | undefined
): T | null {
  if (!rawBody) return {} as T;
  try {
    return JSON.parse(rawBody) as T;
  } catch {
    return null;
  }
}

export function sanitizePlanPayload(raw: Record<string, unknown>): Omit<
  StoredPlanRecord,
  'planId' | 'version' | 'editTokenHash' | 'updatedAt' | 'expiresAt'
> | null {
  const venue = normalizeVenueLayout(raw.venue);
  if (!venue) return null;

  const thermalConfig = normalizeThermalConfig(raw.thermalConfig);
  const rawGuests = Array.isArray(raw.guests) ? (raw.guests as Guest[]) : [];
  const rawGroups = Array.isArray(raw.groups) ? (raw.groups as GuestGroup[]) : [];
  const rawAssignments =
    raw.assignments && typeof raw.assignments === 'object'
      ? (raw.assignments as Record<string, string[]>)
      : undefined;
  const rawUnassigned = Array.isArray(raw.unassignedGuestIds)
    ? (raw.unassignedGuestIds as string[])
    : undefined;

  const sanitized = sanitizeGuestBackup({
    guests: rawGuests,
    groups: rawGroups,
    assignments: rawAssignments,
    unassignedGuestIds: rawUnassigned,
    tables: venue.tables,
  });

  const weightsRaw =
    raw.weights && typeof raw.weights === 'object'
      ? (raw.weights as Partial<SolverWeights>)
      : {};

  return {
    venue,
    thermalConfig,
    guests: sanitized.guests,
    groups: sanitized.groups,
    assignments: sanitized.assignments,
    unassignedGuestIds: sanitized.unassignedGuestIds,
    weights: { ...DEFAULT_SOLVER_WEIGHTS, ...weightsRaw },
    lastResult: (raw.lastResult as SolverResult | null) ?? null,
    lastRepairDiff: (raw.lastRepairDiff as RepairDiffSummary | null) ?? null,
    lastExecutionArn:
      typeof raw.lastExecutionArn === 'string' ? raw.lastExecutionArn : null,
  };
}

export function isConditionalCheckFailure(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name;
  return name === 'ConditionalCheckFailedException';
}

export async function loadPlanRecord(planId: string): Promise<StoredPlanRecord | null> {
  const res = await getDocClient().send(
    new GetCommand({
      TableName: PLANS_TABLE_NAME,
      Key: { planId },
    })
  );
  return (res.Item as StoredPlanRecord | undefined) ?? null;
}

export async function createNewPlanRecord(record: StoredPlanRecord): Promise<void> {
  await getDocClient().send(
    new PutCommand({
      TableName: PLANS_TABLE_NAME,
      Item: record,
      ConditionExpression: 'attribute_not_exists(planId)',
    })
  );
}

export async function savePlanRecordWithLock(
  record: StoredPlanRecord,
  expectedVersion?: number
): Promise<void> {
  if (typeof expectedVersion === 'number') {
    await getDocClient().send(
      new PutCommand({
        TableName: PLANS_TABLE_NAME,
        Item: record,
        ConditionExpression: 'attribute_not_exists(planId) OR #v = :expectedVersion',
        ExpressionAttributeNames: { '#v': 'version' },
        ExpressionAttributeValues: { ':expectedVersion': expectedVersion },
      })
    );
    return;
  }

  await getDocClient().send(
    new PutCommand({
      TableName: PLANS_TABLE_NAME,
      Item: record,
    })
  );
}
