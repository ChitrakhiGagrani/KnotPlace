import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import {
  createShortPlanId,
  isLocalStackRuntime,
  jsonResponse,
  loadPlanRecord,
  parseJsonBody,
  savePlanRecord,
  sanitizePlanPayload,
  StoredPlanRecord,
} from './shared';

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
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
        return jsonResponse(404, { error: `Plan "${pathPlanId}" not found in DynamoDB.` });
      }
      return jsonResponse(200, {
        ...record,
        cloudBackend: isLocalStackRuntime() ? 'localstack' : 'aws',
      });
    } catch (err) {
      console.error('getPlan failed', err);
      return jsonResponse(500, {
        error: err instanceof Error ? err.message : 'Failed to load plan from DynamoDB.',
      });
    }
  }

  if (method === 'POST' || method === 'PUT') {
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
    const planId = pathPlanId || bodyPlanId || createShortPlanId();
    const updatedAt = new Date().toISOString();
    const expiresAt = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

    const record: StoredPlanRecord = {
      planId,
      updatedAt,
      expiresAt,
      ...clean,
    };

    try {
      await savePlanRecord(record);
      return jsonResponse(200, {
        planId,
        updatedAt,
        sharePath: `/studio?planId=${encodeURIComponent(planId)}`,
        tableCount: clean.venue.tables.length,
        guestCount: clean.guests.length,
        cloudBackend: isLocalStackRuntime() ? 'localstack' : 'aws',
      });
    } catch (err) {
      console.error('savePlan failed', err);
      return jsonResponse(500, {
        error: err instanceof Error ? err.message : 'Failed to save plan to DynamoDB.',
      });
    }
  }

  return jsonResponse(405, { error: `Method ${method} not supported on /plans.` });
}
