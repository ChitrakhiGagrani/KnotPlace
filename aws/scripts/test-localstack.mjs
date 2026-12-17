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

async function assertJsonFetch(url, options) {
  const res = await fetch(url, options);
  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Non-JSON response from ${url} (${res.status}): ${text.slice(0, 300)}`);
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}: ${JSON.stringify(json)}`);
  }
  return json;
}

async function main() {
  const apiUrl = resolveApiUrl();
  console.log(`[test:localstack] Testing API Gateway at ${apiUrl}`);

  // 1. POST /plans -> Save plan in DynamoDB via Lambda
  const saveRes = await assertJsonFetch(`${apiUrl}/plans`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(buildSmokePayload()),
  });

  if (!saveRes.planId) {
    throw new Error(`Expected planId from POST /plans, got ${JSON.stringify(saveRes)}`);
  }
  console.log(`[1/4] POST /plans OK -> planId=${saveRes.planId}`);

  // 2. GET /plans/{planId} -> Load back from DynamoDB
  const loaded = await assertJsonFetch(`${apiUrl}/plans/${encodeURIComponent(saveRes.planId)}`, {
    method: 'GET',
  });
  if (loaded.guests?.length !== 4 || loaded.venue?.tables?.length !== 3) {
    throw new Error('GET /plans/{planId} returned unexpected counts.');
  }
  console.log(
    `[2/4] GET /plans/${saveRes.planId} OK -> ${loaded.guests.length} guests across ${loaded.venue.tables.length} tables`
  );

  // 3. POST /rsvp -> Run Step Functions workflow (ParseAndValidateRsvp -> ThermalRepairAndPersist)
  const rsvpRes = await assertJsonFetch(`${apiUrl}/rsvp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      planId: saveRes.planId,
      rawText: 'Kulkarni Uncle family 4 guests, 1 wheelchair, 1 elderly, separate from Gupta',
    }),
  });

  if (rsvpRes.stateMachineStatus !== 'SUCCEEDED' || !rsvpRes.executionArn) {
    throw new Error(`Step Functions execution did not succeed: ${JSON.stringify(rsvpRes)}`);
  }
  if (rsvpRes.guests?.length !== 8 || rsvpRes.unassignedGuestIds?.length !== 0) {
    throw new Error(
      `Expected all 8 guests seated after Step Functions repair, got ${rsvpRes.guests?.length} guests, unassigned=${rsvpRes.unassignedGuestIds?.length}`
    );
  }
  console.log(
    `[3/4] POST /rsvp Step Functions OK -> arn=${rsvpRes.executionArn}, duration=${rsvpRes.durationMs}ms, stability=${rsvpRes.repairDiff?.stabilityPct}%, hardViolations=${rsvpRes.result?.hardViolations}`
  );

  // 4. Re-verify DynamoDB persisted the Step Functions repaired plan
  const reloaded = await assertJsonFetch(`${apiUrl}/plans/${encodeURIComponent(saveRes.planId)}`, {
    method: 'GET',
  });
  if (reloaded.guests?.length !== 8) {
    throw new Error('DynamoDB did not persist the Step Functions RSVP update.');
  }
  console.log(
    `[4/4] DynamoDB persistence verified -> ${reloaded.guests.length} total guests saved.`
  );
  console.log('\nAll LocalStack AWS integration checks passed!');
}

main().catch((err) => {
  console.error('\n[test-localstack] FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
