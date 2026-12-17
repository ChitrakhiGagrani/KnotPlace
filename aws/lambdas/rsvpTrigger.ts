import { DescribeExecutionCommand, StartExecutionCommand } from '@aws-sdk/client-sfn';
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import {
  getSfnClient,
  isLocalStackRuntime,
  jsonResponse,
  parseJsonBody,
  RSVP_STATE_MACHINE_ARN,
} from './shared';

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const method = event.httpMethod?.toUpperCase() || 'POST';
  if (method === 'OPTIONS') {
    return jsonResponse(200, { ok: true });
  }
  if (method !== 'POST') {
    return jsonResponse(405, { error: `Method ${method} not supported on /rsvp.` });
  }

  if (!RSVP_STATE_MACHINE_ARN) {
    return jsonResponse(500, { error: 'RSVP_STATE_MACHINE_ARN is not configured.' });
  }

  const body = parseJsonBody<Record<string, unknown>>(event.body);
  if (!body) {
    return jsonResponse(400, { error: 'Invalid JSON request body.' });
  }

  const startedAt = Date.now();
  const sfn = getSfnClient();

  try {
    const startRes = await sfn.send(
      new StartExecutionCommand({
        stateMachineArn: RSVP_STATE_MACHINE_ARN,
        name: `rsvp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        input: JSON.stringify(body),
      })
    );

    const executionArn = startRes.executionArn;
    if (!executionArn) {
      return jsonResponse(500, { error: 'Step Functions did not return an executionArn.' });
    }

    const deadline = Date.now() + 26_000;
    while (Date.now() < deadline) {
      const desc = await sfn.send(
        new DescribeExecutionCommand({ executionArn })
      );

      if (desc.status === 'SUCCEEDED') {
        const parsedOutput = desc.output ? JSON.parse(desc.output) : {};
        return jsonResponse(200, {
          ...parsedOutput,
          executionArn,
          stateMachineStatus: desc.status,
          durationMs: Math.max(1, Date.now() - startedAt),
          cloudBackend: isLocalStackRuntime() ? 'localstack' : 'aws',
        });
      }

      if (
        desc.status === 'FAILED' ||
        desc.status === 'TIMED_OUT' ||
        desc.status === 'ABORTED'
      ) {
        return jsonResponse(500, {
          error: desc.cause || desc.error || `Step Functions execution ${desc.status}`,
          executionArn,
          stateMachineStatus: desc.status,
        });
      }

      await sleep(140);
    }

    return jsonResponse(202, {
      status: 'RUNNING',
      executionArn,
      message: 'Step Functions workflow is still running.',
    });
  } catch (err) {
    console.error('rsvpTrigger failed', err);
    return jsonResponse(500, {
      error: err instanceof Error ? err.message : 'Failed to start Step Functions workflow.',
    });
  }
}
