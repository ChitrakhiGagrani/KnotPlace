import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import {
  computeTtlSeconds,
  createEditToken,
  createNewPlanRecord,
  createShortPlanId,
  getHeaderCaseInsensitive,
  hashEditToken,
  isConditionalCheckFailure,
  isLocalStackRuntime,
  jsonResponse,
  loadPlanRecord,
  logEvent,
  parseJsonBody,
  sanitizePlanPayload,
  savePlanRecordWithLock,
  StoredPlanRecord,
  toPublicPlanRecord,
  verifyEditToken,
} from './shared';

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const startedAt = Date.now();
  const method = event.httpMethod?.toUpperCase() || 'GET';
  if (method === 'OPTIONS') {
    return jsonResponse(200, { ok: true });
  }

  const pathPlanId = event.pathParameters?.planId?.trim();

  if (method === 'GET') {
    if (!pathPlanId) {
      return jsonResponse(400, { error: 'Missing planId path parameter.' });
    }
    try {
      const record = await loadPlanRecord(pathPlanId);
      if (!record) {
        logEvent({
          event: 'plan_get',
          planId: pathPlanId,
          durationMs: Date.now() - startedAt,
          status: 404,
        });
        return jsonResponse(404, { error: `Plan "${pathPlanId}" not found in DynamoDB.` });
      }
      const publicRecord = toPublicPlanRecord(record);
      logEvent({
        event: 'plan_get',
        planId: pathPlanId,
        durationMs: Date.now() - startedAt,
        status: 200,
      });
      return jsonResponse(200, {
        ...publicRecord,
        version: record.version ?? 1,
        cloudBackend: isLocalStackRuntime() ? 'localstack' : 'aws',
      });
    } catch (err) {
      logEvent({
        event: 'plan_get_error',
        planId: pathPlanId,
        durationMs: Date.now() - startedAt,
        status: 500,
        error: err instanceof Error ? err.message : String(err),
      });
      return jsonResponse(500, {
        error: err instanceof Error ? err.message : 'Failed to load plan from DynamoDB.',
      });
    }
  }

  if (method === 'POST') {
    const body = parseJsonBody<Record<string, unknown>>(event.body);
    if (!body) {
      return jsonResponse(400, { error: 'Invalid JSON request body.' });
    }

    const clean = sanitizePlanPayload(body);
    if (!clean) {
      return jsonResponse(400, {
        error: 'Invalid plan payload: expected venue.hall, venue.tables, and venue.fixtures.',
      });
    }

    const bodyPlanId = typeof body.planId === 'string' ? body.planId.trim() : '';
    const planId = bodyPlanId || createShortPlanId();
    const editToken = createEditToken();
    const editTokenHash = hashEditToken(editToken);
    const updatedAt = new Date().toISOString();
    const expiresAt = computeTtlSeconds();
    const version = 1;

    const record: StoredPlanRecord = {
      planId,
      version,
      editTokenHash,
      updatedAt,
      expiresAt,
      ...clean,
    };

    try {
      await createNewPlanRecord(record);
      logEvent({
        event: 'plan_create',
        planId,
        durationMs: Date.now() - startedAt,
        status: 201,
      });
      return jsonResponse(201, {
        planId,
        version,
        editToken,
        updatedAt,
        expiresAt,
        sharePath: `/studio?planId=${encodeURIComponent(planId)}`,
        tableCount: clean.venue.tables.length,
        guestCount: clean.guests.length,
        cloudBackend: isLocalStackRuntime() ? 'localstack' : 'aws',
      });
    } catch (err) {
      if (isConditionalCheckFailure(err)) {
        return jsonResponse(409, {
          error: `Plan "${planId}" already exists. Use PUT /plans/${planId} with X-Edit-Token to update it.`,
        });
      }
      logEvent({
        event: 'plan_create_error',
        planId,
        durationMs: Date.now() - startedAt,
        status: 500,
        error: err instanceof Error ? err.message : String(err),
      });
      return jsonResponse(500, {
        error: err instanceof Error ? err.message : 'Failed to create plan in DynamoDB.',
      });
    }
  }

  if (method === 'PUT') {
    if (!pathPlanId) {
      return jsonResponse(400, { error: 'Missing planId path parameter.' });
    }

    const body = parseJsonBody<Record<string, unknown>>(event.body);
    if (!body) {
      return jsonResponse(400, { error: 'Invalid JSON request body.' });
    }

    const clean = sanitizePlanPayload(body);
    if (!clean) {
      return jsonResponse(400, {
        error: 'Invalid plan payload: expected venue.hall, venue.tables, and venue.fixtures.',
      });
    }

    try {
      const existing = await loadPlanRecord(pathPlanId);
      if (!existing) {
        return jsonResponse(404, { error: `Plan "${pathPlanId}" not found in DynamoDB.` });
      }

      const providedToken = getHeaderCaseInsensitive(event.headers, 'x-edit-token');
      if (!verifyEditToken(providedToken, existing.editTokenHash)) {
        logEvent({
          event: 'plan_update_forbidden',
          planId: pathPlanId,
          durationMs: Date.now() - startedAt,
          status: 403,
        });
        return jsonResponse(403, {
          error:
            'Forbidden: missing or invalid X-Edit-Token header. Use "Save as My Copy" to fork shared plans.',
        });
      }

      const currentVersion = existing.version ?? 1;
      const expectedVersion =
        typeof body.expectedVersion === 'number'
          ? body.expectedVersion
          : typeof body.version === 'number'
          ? body.version
          : currentVersion;

      const nextVersion = currentVersion + 1;
      const updatedAt = new Date().toISOString();
      const expiresAt = computeTtlSeconds();

      const record: StoredPlanRecord = {
        planId: pathPlanId,
        version: nextVersion,
        editTokenHash: existing.editTokenHash,
        updatedAt,
        expiresAt,
        ...clean,
      };

      await savePlanRecordWithLock(record, expectedVersion);

      logEvent({
        event: 'plan_update',
        planId: pathPlanId,
        durationMs: Date.now() - startedAt,
        status: 200,
        version: nextVersion,
      });

      return jsonResponse(200, {
        planId: pathPlanId,
        version: nextVersion,
        updatedAt,
        expiresAt,
        sharePath: `/studio?planId=${encodeURIComponent(pathPlanId)}`,
        tableCount: clean.venue.tables.length,
        guestCount: clean.guests.length,
        cloudBackend: isLocalStackRuntime() ? 'localstack' : 'aws',
      });
    } catch (err) {
      if (isConditionalCheckFailure(err)) {
        const latest = await loadPlanRecord(pathPlanId).catch(() => null);
        const latestVersion = latest?.version ?? 1;
        logEvent({
          event: 'plan_update_conflict',
          planId: pathPlanId,
          durationMs: Date.now() - startedAt,
          status: 409,
          latestVersion,
        });
        return jsonResponse(409, {
          error: `Version conflict updating plan "${pathPlanId}". Latest version is ${latestVersion}.`,
          version: latestVersion,
          latestVersion,
        });
      }
      logEvent({
        event: 'plan_update_error',
        planId: pathPlanId,
        durationMs: Date.now() - startedAt,
        status: 500,
        error: err instanceof Error ? err.message : String(err),
      });
      return jsonResponse(500, {
        error: err instanceof Error ? err.message : 'Failed to update plan in DynamoDB.',
      });
    }
  }

  return jsonResponse(405, { error: `Method ${method} not supported on /plans.` });
}
