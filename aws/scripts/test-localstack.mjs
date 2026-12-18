import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const OUTPUTS_PATH = path.join(ROOT_DIR, 'aws', '.build', 'localstack-outputs.json');

function resolveApiUrl() {
  if (process.env.VITE_AWS_API_URL) {
    return process.env.VITE_AWS_API_URL.replace(/\/+$/, '');
  }
  if (existsSync(OUTPUTS_PATH)) {
    const parsed = JSON.parse(readFileSync(OUTPUTS_PATH, 'utf8'));
    if (parsed.apiUrl) return String(parsed.apiUrl).replace(/\/+$/, '');
  }
  throw new Error(
    'No LocalStack API URL found. Run "npm run aws:local:deploy" first or set VITE_AWS_API_URL.'
  );
}

function buildSmokePayload() {
  const venue = {
    version: 1,
    name: 'LocalStack Smoke Banquet Hall',
    hall: {
      width: 24,
      length: 18,
      shape: 'rect',
      cutoutWidth: 0,
      cutoutLength: 0,
      ceilingHeight: 4.8,
      venueType: 'banquet',
    },
    fixtures: [
      {
        id: 'fix-mandap',
        type: 'mandap',
        label: 'Shaadi Mandap',
        x: 12,
        y: 3.5,
        width: 5.5,
        height: 3.8,
        rotation: 0,
        effectRadius: 9,
      },
      {
        id: 'fix-heater-1',
        type: 'heater',
        label: 'North Heater',
        x: 6,
        y: 7,
        width: 0.9,
        height: 0.9,
        rotation: 0,
        effectRadius: 5.5,
        strength: 2.5,
        enabled: true,
      },
      {
        id: 'fix-window-1',
        type: 'window',
        label: 'Cold East Window',
        x: 23.7,
        y: 12,
        width: 0.4,
        height: 4,
        rotation: 0,
        effectRadius: 4.5,
        strength: 2.0,
        isOpen: true,
      },
    ],
    tables: [
      {
        id: 'tbl-warm-1',
        label: 'T-01 Warm',
        shape: 'round',
        x: 7.5,
        y: 8.5,
        width: 1.8,
        height: 1.8,
        rotation: 0,
        capacity: 8,
        isLocked: false,
      },
      {
        id: 'tbl-mid-2',
        label: 'T-02 Center',
        shape: 'round',
        x: 13.5,
        y: 9.5,
        width: 1.8,
        height: 1.8,
        rotation: 0,
        capacity: 8,
        isLocked: false,
      },
      {
        id: 'tbl-east-3',
        label: 'T-03 East',
        shape: 'round',
        x: 17.5,
        y: 13.5,
        width: 1.8,
        height: 1.8,
        rotation: 0,
        capacity: 8,
        isLocked: false,
      },
    ],
  };

  const groups = [
    {
      id: 'grp-gupta',
      name: 'Gupta Uncle Family',
      side: 'bride',
      tags: ['elderly'],
      separateFromGroupIds: [],
      preferNearGroupIds: [],
    },
    {
      id: 'grp-youth',
      name: 'Cousins Crew',
      side: 'groom',
      tags: ['youth'],
      separateFromGroupIds: [],
      preferNearGroupIds: [],
    },
  ];

  const guests = [
    {
      id: 'gst-g1',
      name: 'Dada Gupta',
      familyGroupId: 'grp-gupta',
      tags: ['elderly'],
      avoidGuestIds: [],
    },
    {
      id: 'gst-g2',
      name: 'Dadi Gupta',
      familyGroupId: 'grp-gupta',
      tags: ['elderly'],
      avoidGuestIds: [],
    },
    {
      id: 'gst-y1',
      name: 'Rohan Groom Side',
      familyGroupId: 'grp-youth',
      tags: ['youth'],
      avoidGuestIds: [],
    },
    {
      id: 'gst-y2',
      name: 'Kabir Groom Side',
      familyGroupId: 'grp-youth',
      tags: ['youth'],
      avoidGuestIds: [],
    },
  ];

  return {
    venue,
    thermalConfig: { windMultiplier: 1.0, outsideTempC: 7.0 },
    groups,
    guests,
    assignments: {
      'tbl-warm-1': ['gst-g1', 'gst-g2'],
      'tbl-east-3': ['gst-y1', 'gst-y2'],
    },
    unassignedGuestIds: [],
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function rawJsonFetch(url, options) {
  const res = await fetch(url, options);
  const text = await res.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Non-JSON response from ${url} (${res.status}): ${text.slice(0, 300)}`);
  }
  return { status: res.status, ok: res.ok, json };
}

async function assertJsonFetch(url, options, expectedStatus) {
  const { status, ok, json } = await rawJsonFetch(url, options);
  if (expectedStatus !== undefined && status !== expectedStatus) {
    throw new Error(
      `Expected HTTP ${expectedStatus} from ${url}, got ${status}: ${JSON.stringify(json)}`
    );
  }
  if (expectedStatus === undefined && !ok) {
    throw new Error(`HTTP ${status} from ${url}: ${JSON.stringify(json)}`);
  }
  return { status, json };
}

async function pollExecution(apiUrl, executionId, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const { json } = await assertJsonFetch(
      `${apiUrl}/rsvp/${encodeURIComponent(executionId)}`,
      { method: 'GET' },
      200
    );
    if (json.status === 'SUCCEEDED') return json;
    if (json.status === 'FAILED' || json.status === 'TIMED_OUT' || json.status === 'ABORTED') {
      throw new Error(`Execution ${executionId} ended with ${json.status}: ${json.error}`);
    }
    await sleep(300);
  }
  throw new Error(`Timed out polling GET /rsvp/${executionId}`);
}

async function main() {
  const apiUrl = resolveApiUrl();
  console.log(`[test:localstack] Testing API Gateway at ${apiUrl}`);
  const payload = buildSmokePayload();

  // 1. POST /plans -> returns planId, editToken, version: 1, and Unix-seconds expiresAt
  const { json: saveRes } = await assertJsonFetch(`${apiUrl}/plans`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (
    !saveRes.planId ||
    !saveRes.editToken ||
    saveRes.version !== 1 ||
    typeof saveRes.expiresAt !== 'number' ||
    saveRes.expiresAt < 1_700_000_000 ||
    saveRes.expiresAt > 10_000_000_000
  ) {
    throw new Error(`Unexpected POST /plans response: ${JSON.stringify(saveRes)}`);
  }
  console.log(
    `[1/6] POST /plans OK -> planId=${saveRes.planId}, version=${saveRes.version}, expiresAt=${saveRes.expiresAt} (Unix seconds)`
  );

  // 2. GET /plans/{planId} -> reloads cleanly and never exposes editTokenHash
  const { json: loaded } = await assertJsonFetch(
    `${apiUrl}/plans/${encodeURIComponent(saveRes.planId)}`,
    { method: 'GET' },
    200
  );
  if (loaded.guests?.length !== 4 || loaded.venue?.tables?.length !== 3) {
    throw new Error('GET /plans/{planId} returned unexpected counts.');
  }
  if ('editTokenHash' in loaded) {
    throw new Error('SECURITY VIOLATION: GET /plans/{planId} exposed editTokenHash!');
  }
  console.log(
    `[2/6] GET /plans/${saveRes.planId} OK -> ${loaded.guests.length} guests, editTokenHash stripped`
  );

  // 3. PUT /plans/{planId} without X-Edit-Token -> returns 403
  await assertJsonFetch(
    `${apiUrl}/plans/${encodeURIComponent(saveRes.planId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, expectedVersion: 1 }),
    },
    403
  );
  console.log('[3/6] PUT /plans/{planId} without X-Edit-Token -> 403 Forbidden OK');

  // 4. PUT /plans/{planId} with stale version -> returns 409
  await assertJsonFetch(
    `${apiUrl}/plans/${encodeURIComponent(saveRes.planId)}`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Edit-Token': saveRes.editToken,
      },
      body: JSON.stringify({ ...payload, expectedVersion: 999 }),
    },
    409
  );
  console.log('[4/6] PUT /plans/{planId} with stale version -> 409 Conflict OK');

  // 5. POST /rsvp with empty/unparseable text -> 202 -> poll GET /rsvp/{executionId} -> Choice NO_CHANGES
  const { json: emptyAccepted } = await assertJsonFetch(
    `${apiUrl}/rsvp`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Edit-Token': saveRes.editToken,
      },
      body: JSON.stringify({
        planId: saveRes.planId,
        rawText: '   ',
        expectedVersion: 1,
      }),
    },
    202
  );
  const emptyTerminal = await pollExecution(apiUrl, emptyAccepted.executionId);
  if (emptyTerminal.output?.status !== 'NO_CHANGES') {
    throw new Error(
      `Expected Choice short-circuit NO_CHANGES, got: ${JSON.stringify(emptyTerminal)}`
    );
  }
  console.log(
    `[5/6] POST /rsvp empty -> 202 -> Choice short-circuit NO_CHANGES OK (${emptyTerminal.durationMs}ms)`
  );

  // 6. POST /rsvp with Kulkarni Uncle family -> 202 -> poll GET /rsvp/{executionId} -> SUCCEEDED, hardViolations === 0, incremented version
  const { json: rsvpAccepted } = await assertJsonFetch(
    `${apiUrl}/rsvp`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Edit-Token': saveRes.editToken,
      },
      body: JSON.stringify({
        planId: saveRes.planId,
        rawText: 'Kulkarni Uncle family 4 guests, 1 wheelchair, 1 elderly, separate from Gupta',
        expectedVersion: 1,
      }),
    },
    202
  );
  const rsvpTerminal = await pollExecution(apiUrl, rsvpAccepted.executionId);
  if (rsvpTerminal.output?.hardViolations !== 0 || rsvpTerminal.output?.status !== 'REPAIRED') {
    throw new Error(`Expected REPAIRED with hardViolations=0, got: ${JSON.stringify(rsvpTerminal)}`);
  }

  const { json: reloaded } = await assertJsonFetch(
    `${apiUrl}/plans/${encodeURIComponent(saveRes.planId)}`,
    { method: 'GET' },
    200
  );
  if (
    reloaded.guests?.length !== 8 ||
    reloaded.unassignedGuestIds?.length !== 0 ||
    !(reloaded.version > saveRes.version)
  ) {
    throw new Error(
      `DynamoDB reload mismatch: guests=${reloaded.guests?.length}, unassigned=${reloaded.unassignedGuestIds?.length}, version=${reloaded.version}`
    );
  }
  console.log(
    `[6/6] POST /rsvp -> 202 -> SUCCEEDED (arn=${rsvpTerminal.executionArn}, hardViolations=0, version=${reloaded.version}, guests=${reloaded.guests.length})`
  );
  console.log('\nAll 6/6 LocalStack AWS hardening checks passed!');
}

main().catch((err) => {
  console.error('\n[test-localstack] FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
