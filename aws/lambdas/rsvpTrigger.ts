import { randomBytes } from 'node:crypto';
import { DescribeExecutionCommand, StartExecutionCommand } from '@aws-sdk/client-sfn';
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import {
  computeTtlSeconds,
  createEditToken,
  createNewPlanRecord,
  createShortPlanId,
  getHeaderCaseInsensitive,
  getSfnClient,
  hashEditToken,
  isLocalStackRuntime,
  jsonResponse,
  loadPlanRecord,
  logEvent,
  parseJsonBody,
  RSVP_STATE_MACHINE_ARN,
  sanitizePlanPayload,
  StoredPlanRecord,
  validateRsvpPayloadSize,
  verifyEditToken,
} from './shared';

function extractExecutionId(event: APIGatewayProxyEvent): string {
  const fromParams = event.pathParameters?.executionId?.trim();
  if (fromParams) return decodeURIComponent(fromParams);
  const match = event.path?.match(/\/rsvp\/([^/?#]+)$/);
  return match ? decodeURIComponent(match[1]) : '';
}

function buildExecutionArn(executionId: string): string {
  const base = RSVP_STATE_MACHINE_ARN.replace(':stateMachine:', ':execution:');
  return `${base}:${executionId}`;
}

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const startedAt = Date.now();
  const method = event.httpMethod?.toUpperCase() || 'POST';
  if (method === 'OPTIONS') {
    return jsonResponse(200, { ok: true });
  }

  if (!RSVP_STATE_MACHINE_ARN) {
    return jsonResponse(500, { error: 'RSVP_STATE_MACHINE_ARN is not configured.' });
  }

  const sfn = getSfnClient();

  if (method === 'GET') {
    const executionId = extractExecutionId(event);
    if (!executionId || !/^[a-zA-Z0-9_-]{1,80}$/.test(executionId)) {
      return jsonResponse(400, { error: 'Invalid or missing executionId path parameter.' });
    }

    const executionArn = buildExecutionArn(executionId);

    try {
      const desc = await sfn.send(new DescribeExecutionCommand({ executionArn }));
      const startMs = desc.startDate ? desc.startDate.getTime() : Date.now();
      const endMs = desc.stopDate ? desc.stopDate.getTime() : Date.now();
      const durationMs = Math.max(1, endMs - startMs);

      if (desc.status === 'RUNNING') {
        logEvent({
          event: 'rsvp_status',
          executionId,
          durationMs,
          status: 'RUNNING',
        });
        return jsonResponse(200, {
          executionId,
          executionArn,
          status: 'RUNNING',
          durationMs,
          cloudBackend: isLocalStackRuntime() ? 'localstack' : 'aws',
        });
      }

      if (desc.status === 'SUCCEEDED') {
        let parsedOutput: Record<string, unknown> = {};
        if (desc.output) {
          try {
            parsedOutput = JSON.parse(desc.output) as Record<string, unknown>;
          } catch {
            parsedOutput = {};
          }
        }

        if (parsedOutput.status === 'FAILED') {
          const errorInfo = parsedOutput.errorInfo as
            | { Error?: string; Cause?: string }
            | undefined;
          const failureMessage =
            errorInfo?.Cause || errorInfo?.Error || 'Step Functions workflow failed.';
          logEvent({
            event: 'rsvp_status',
            executionId,
            planId: typeof parsedOutput.planId === 'string' ? parsedOutput.planId : undefined,
            durationMs,
            status: 'FAILED',
          });
          return jsonResponse(200, {
            executionId,
            executionArn,
            status: 'FAILED',
            durationMs,
            output: parsedOutput,
            error: failureMessage,
            cloudBackend: isLocalStackRuntime() ? 'localstack' : 'aws',
          });
        }

        logEvent({
          event: 'rsvp_status',
          executionId,
          planId: typeof parsedOutput.planId === 'string' ? parsedOutput.planId : undefined,
          durationMs,
          status: 'SUCCEEDED',
        });
        return jsonResponse(200, {
          executionId,
          executionArn,
          status: 'SUCCEEDED',
          durationMs,
          output: parsedOutput,
          cloudBackend: isLocalStackRuntime() ? 'localstack' : 'aws',
        });
      }

      const terminalStatus = desc.status || 'FAILED';
      const terminalError = desc.cause || desc.error || `Step Functions execution ${terminalStatus}`;
      logEvent({
        event: 'rsvp_status',
        executionId,
        durationMs,
        status: terminalStatus,
      });
      return jsonResponse(200, {
        executionId,
        executionArn,
        status: terminalStatus,
        durationMs,
        error: terminalError,
        cloudBackend: isLocalStackRuntime() ? 'localstack' : 'aws',
      });
    } catch (err) {
      const name = err && typeof err === 'object' ? (err as { name?: string }).name : '';
      if (name === 'ExecutionDoesNotExist') {
        return jsonResponse(404, { error: `Execution "${executionId}" not found.` });
      }
      logEvent({
        event: 'rsvp_status_error',
        executionId,
        durationMs: Date.now() - startedAt,
        status: 500,
        error: err instanceof Error ? err.message : String(err),
      });
      return jsonResponse(500, {
        error: err instanceof Error ? err.message : 'Failed to query Step Functions execution.',
      });
    }
  }

  if (method !== 'POST') {
    return jsonResponse(405, { error: `Method ${method} not supported on /rsvp.` });
  }

  const body = parseJsonBody<Record<string, unknown>>(event.body);
  if (!body) {
    return jsonResponse(400, { error: 'Invalid JSON request body.' });
  }

  const rawRsvpText =
    typeof body.rawRsvpText === 'string'
      ? body.rawRsvpText
      : typeof body.rawText === 'string'
      ? body.rawText
      : '';
  const entries = Array.isArray(body.entries) ? body.entries : undefined;

  const sizeCheck = validateRsvpPayloadSize(rawRsvpText, entries?.length);
  if (!sizeCheck.ok) {
    return jsonResponse(400, { error: sizeCheck.error });
  }

  let planId = typeof body.planId === 'string' ? body.planId.trim() : '';
  let expectedVersion =
    typeof body.expectedVersion === 'number' ? body.expectedVersion : undefined;
  let createdEditToken: string | undefined;

  try {
    if (planId) {
      const existing = await loadPlanRecord(planId);
      if (existing) {
        const providedToken = getHeaderCaseInsensitive(event.headers, 'x-edit-token');
        if (!verifyEditToken(providedToken, existing.editTokenHash)) {
          logEvent({
            event: 'rsvp_forbidden',
            planId,
            durationMs: Date.now() - startedAt,
            status: 403,
          });
          return jsonResponse(403, {
            error:
              'Forbidden: missing or invalid X-Edit-Token header. Fork the shared plan before running cloud RSVP repair.',
          });
        }
        const currentVersion = existing.version ?? 1;
        if (expectedVersion !== undefined && expectedVersion !== currentVersion) {
          return jsonResponse(409, {
            error: `Version conflict before RSVP workflow. Latest version is ${currentVersion}.`,
            version: currentVersion,
            latestVersion: currentVersion,
          });
        }
        expectedVersion = currentVersion;
      } else if (body.snapshot && typeof body.snapshot === 'object') {
        const clean = sanitizePlanPayload(body.snapshot as Record<string, unknown>);
        if (!clean) {
          return jsonResponse(400, { error: 'Invalid inline plan snapshot.' });
        }
        createdEditToken = createEditToken();
        const record: StoredPlanRecord = {
          planId,
          version: 1,
          editTokenHash: hashEditToken(createdEditToken),
          updatedAt: new Date().toISOString(),
          expiresAt: computeTtlSeconds(),
          ...clean,
        };
        await createNewPlanRecord(record);
        expectedVersion = 1;
      } else {
        return jsonResponse(404, { error: `Plan "${planId}" was not found in DynamoDB.` });
      }
    } else {
      if (!body.snapshot || typeof body.snapshot !== 'object') {
        return jsonResponse(400, {
          error: 'Provide an existing planId or an inline plan snapshot.',
        });
      }
      const clean = sanitizePlanPayload(body.snapshot as Record<string, unknown>);
      if (!clean) {
        return jsonResponse(400, { error: 'Invalid inline plan snapshot.' });
      }
      planId = createShortPlanId();
      createdEditToken = createEditToken();
      const record: StoredPlanRecord = {
        planId,
        version: 1,
        editTokenHash: hashEditToken(createdEditToken),
        updatedAt: new Date().toISOString(),
        expiresAt: computeTtlSeconds(),
        ...clean,
      };
      await createNewPlanRecord(record);
      expectedVersion = 1;
    }

    const executionId = `rsvp-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
    const sfnInput: Record<string, unknown> = {
      planId,
      rawRsvpText,
      expectedVersion,
    };
    if (!rawRsvpText.trim() && entries && entries.length > 0) {
      sfnInput.entries = entries;
    }

    const startRes = await sfn.send(
      new StartExecutionCommand({
        stateMachineArn: RSVP_STATE_MACHINE_ARN,
        name: executionId,
        input: JSON.stringify(sfnInput),
      })
    );

    const executionArn = startRes.executionArn || buildExecutionArn(executionId);

    logEvent({
      event: 'rsvp_started',
      planId,
      executionId,
      durationMs: Date.now() - startedAt,
      status: 'RUNNING',
    });

    return jsonResponse(202, {
      executionId,
      executionArn,
      status: 'RUNNING',
      planId,
      version: expectedVersion,
      ...(createdEditToken ? { editToken: createdEditToken } : {}),
      cloudBackend: isLocalStackRuntime() ? 'localstack' : 'aws',
    });
  } catch (err) {
    logEvent({
      event: 'rsvp_start_error',
      planId: planId || undefined,
      durationMs: Date.now() - startedAt,
      status: 500,
      error: err instanceof Error ? err.message : String(err),
    });
    return jsonResponse(500, {
      error: err instanceof Error ? err.message : 'Failed to start Step Functions workflow.',
    });
  }
}
