import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import AdmZip from 'adm-zip';
import {
  CreateTableCommand,
  DescribeTableCommand,
  DynamoDBClient,
  waitUntilTableExists,
} from '@aws-sdk/client-dynamodb';
import {
  AddPermissionCommand,
  CreateFunctionCommand,
  GetFunctionCommand,
  LambdaClient,
  UpdateFunctionCodeCommand,
  UpdateFunctionConfigurationCommand,
} from '@aws-sdk/client-lambda';
import {
  CreateStateMachineCommand,
  ListStateMachinesCommand,
  SFNClient,
  UpdateStateMachineCommand,
} from '@aws-sdk/client-sfn';
import {
  APIGatewayClient,
  CreateDeploymentCommand,
  CreateResourceCommand,
  CreateRestApiCommand,
  DeleteRestApiCommand,
  GetResourcesCommand,
  GetRestApisCommand,
  PutIntegrationCommand,
  PutMethodCommand,
} from '@aws-sdk/client-api-gateway';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const AWS_DIR = path.join(ROOT_DIR, 'aws');
const BUILD_DIR = path.join(AWS_DIR, '.build');

const ENDPOINT = process.env.LOCALSTACK_ENDPOINT || 'http://localhost:4566';
const LAMBDA_INTERNAL_ENDPOINT =
  process.env.LAMBDA_INTERNAL_ENDPOINT || 'http://localstack:4566';
const REGION = process.env.AWS_REGION || 'us-east-1';
const TABLE_NAME = 'KnotPlacePlans';
const API_NAME = 'knotplace-api';
const STATE_MACHINE_NAME = 'knotplace-rsvp-repair';
const DUMMY_ROLE_ARN = 'arn:aws:iam::000000000000:role/knotplace-lambda-role';

const LAMBDA_SPECS = [
  {
    key: 'plans',
    functionName: 'knotplace-plans',
    entry: path.join(AWS_DIR, 'lambdas', 'plans.ts'),
    memorySize: 512,
    timeout: 29,
  },
  {
    key: 'parseRsvp',
    functionName: 'knotplace-parse-rsvp',
    entry: path.join(AWS_DIR, 'lambdas', 'parseRsvp.ts'),
    memorySize: 512,
    timeout: 29,
  },
  {
    key: 'repairPlan',
    functionName: 'knotplace-repair-plan',
    entry: path.join(AWS_DIR, 'lambdas', 'repairPlan.ts'),
    memorySize: 1024,
    timeout: 29,
  },
  {
    key: 'rsvpTrigger',
    functionName: 'knotplace-rsvp-trigger',
    entry: path.join(AWS_DIR, 'lambdas', 'rsvpTrigger.ts'),
    memorySize: 512,
    timeout: 29,
  },
];

const awsConfig = {
  region: REGION,
  endpoint: ENDPOINT,
  credentials: {
    accessKeyId: 'test',
    secretAccessKey: 'test',
  },
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function bundleLambdas() {
  mkdirSync(BUILD_DIR, { recursive: true });
  const bundles = {};

  for (const spec of LAMBDA_SPECS) {
    const outDir = path.join(BUILD_DIR, spec.key);
    mkdirSync(outDir, { recursive: true });
    const outfile = path.join(outDir, 'index.js');

    await esbuild.build({
      entryPoints: [spec.entry],
      outfile,
      bundle: true,
      minify: true,
      platform: 'node',
      target: 'node22',
      format: 'cjs',
      sourcemap: false,
      logLevel: 'warning',
    });

    const zip = new AdmZip();
    zip.addLocalFile(outfile, '', 'index.js');
    const zipBuffer = zip.toBuffer();
    writeFileSync(path.join(BUILD_DIR, `${spec.functionName}.zip`), zipBuffer);
    bundles[spec.key] = zipBuffer;
    console.log(
      `[aws:build] Bundled ${spec.functionName} (${Math.round(zipBuffer.length / 1024)} KB zip)`
    );
  }

  return bundles;
}

async function assertLocalStackReachable() {
  const healthUrl = `${ENDPOINT}/_localstack/health`;
  try {
    const res = await fetch(healthUrl, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    const services = data?.services || {};
    console.log('[localstack] Connected:', JSON.stringify(services));
  } catch (err) {
    throw new Error(
      `Cannot reach LocalStack at ${ENDPOINT}. Start it first with:\n` +
        `  docker compose -f docker-compose.localstack.yml up -d\n` +
        `(${err instanceof Error ? err.message : String(err)})`
    );
  }
}

async function ensureDynamoTable(ddb) {
  try {
    await ddb.send(new DescribeTableCommand({ TableName: TABLE_NAME }));
    console.log(`[dynamodb] Table ${TABLE_NAME} already exists.`);
    return;
  } catch {
    // create below
  }

  await ddb.send(
    new CreateTableCommand({
      TableName: TABLE_NAME,
      BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: [{ AttributeName: 'planId', AttributeType: 'S' }],
      KeySchema: [{ AttributeName: 'planId', KeyType: 'HASH' }],
    })
  );
  await waitUntilTableExists({ client: ddb, maxWaitTime: 30 }, { TableName: TABLE_NAME });
  console.log(`[dynamodb] Created table ${TABLE_NAME}.`);
}

async function waitForLambdaReady(lambda, functionName) {
  let lastState = '';
  for (let i = 0; i < 180; i++) {
    const info = await lambda.send(new GetFunctionCommand({ FunctionName: functionName }));
    const cfg = info.Configuration;
    lastState = `${cfg?.State ?? 'unknown'} (${cfg?.StateReason ?? cfg?.LastUpdateStatus ?? 'initializing'})`;
    if (cfg?.State === 'Failed') {
      throw new Error(`Lambda ${functionName} failed: ${cfg.StateReason || 'unknown error'}`);
    }
    if (
      cfg?.State !== 'Pending' &&
      cfg?.LastUpdateStatus !== 'InProgress'
    ) {
      return cfg?.FunctionArn;
    }
    if (i > 0 && i % 15 === 0) {
      console.log(`[lambda] Waiting for ${functionName} (state: ${lastState})...`);
    }
    await sleep(500);
  }
  throw new Error(`Timed out waiting for Lambda ${functionName} to become Active. Last state: ${lastState}`);
}

async function upsertLambda(lambda, spec, zipBuffer, extraEnv = {}) {
  const Environment = {
    Variables: {
      PLANS_TABLE_NAME: TABLE_NAME,
      AWS_ENDPOINT_URL: LAMBDA_INTERNAL_ENDPOINT,
      ...extraEnv,
    },
  };

  let exists = false;
  try {
    await lambda.send(new GetFunctionCommand({ FunctionName: spec.functionName }));
    exists = true;
  } catch {
    exists = false;
  }

  if (!exists) {
    await lambda.send(
      new CreateFunctionCommand({
        FunctionName: spec.functionName,
        Runtime: 'nodejs22.x',
        Role: DUMMY_ROLE_ARN,
        Handler: 'index.handler',
        Code: { ZipFile: zipBuffer },
        Runtime: 'nodejs22.x',
        Timeout: spec.timeout,
        MemorySize: spec.memorySize,
        Environment,
      })
    );
  } else {
    await waitForLambdaReady(lambda, spec.functionName);
    await lambda.send(
      new UpdateFunctionCodeCommand({
        FunctionName: spec.functionName,
        ZipFile: zipBuffer,
      })
    );
    await waitForLambdaReady(lambda, spec.functionName);
    await lambda.send(
      new UpdateFunctionConfigurationCommand({
        FunctionName: spec.functionName,
        Runtime: 'nodejs22.x',
        Timeout: spec.timeout,
        MemorySize: spec.memorySize,
        Environment,
      })
    );
  }

  const arn = await waitForLambdaReady(lambda, spec.functionName);
  console.log(`[lambda] Ready: ${spec.functionName} -> ${arn}`);
  return arn;
}

async function upsertStateMachine(sfn, parseArn, repairArn) {
  const rawAsl = readFileSync(
    path.join(AWS_DIR, 'statemachine', 'rsvp-repair.asl.json'),
    'utf8'
  );
  const definition = rawAsl
    .replaceAll('${ParseRsvpFunctionArn}', parseArn)
    .replaceAll('${RepairPlanFunctionArn}', repairArn);

  const list = await sfn.send(new ListStateMachinesCommand({}));
  const existing = (list.stateMachines || []).find(
    (sm) => sm.name === STATE_MACHINE_NAME
  );

  if (existing?.stateMachineArn) {
    await sfn.send(
      new UpdateStateMachineCommand({
        stateMachineArn: existing.stateMachineArn,
        definition,
        roleArn: DUMMY_ROLE_ARN,
      })
    );
    console.log(`[sfn] Updated state machine: ${existing.stateMachineArn}`);
    return existing.stateMachineArn;
  }

  const created = await sfn.send(
    new CreateStateMachineCommand({
      name: STATE_MACHINE_NAME,
      definition,
      roleArn: DUMMY_ROLE_ARN,
      type: 'STANDARD',
    })
  );
  console.log(`[sfn] Created state machine: ${created.stateMachineArn}`);
  return created.stateMachineArn;
}

async function recreateApiGateway(apigw, lambda, plansArn, rsvpTriggerArn) {
  const apis = await apigw.send(new GetRestApisCommand({}));
  for (const api of apis.items || []) {
    if (api.name === API_NAME && api.id) {
      await apigw.send(new DeleteRestApiCommand({ restApiId: api.id }));
      console.log(`[apigw] Removed previous ${API_NAME} (${api.id}) for clean routes.`);
    }
  }

  const created = await apigw.send(
    new CreateRestApiCommand({
      name: API_NAME,
      description: 'KnotPlace Winter Wedding Seating API (LocalStack)',
      tags: { _custom_id_: 'knotplace' },
    })
  );
  const restApiId = created.id;
  const resources = await apigw.send(new GetResourcesCommand({ restApiId }));
  const rootId = (resources.items || []).find((r) => r.path === '/')?.id;
  if (!rootId) {
    throw new Error('API Gateway root resource "/" not found.');
  }

  const plansRes = await apigw.send(
    new CreateResourceCommand({ restApiId, parentId: rootId, pathPart: 'plans' })
  );
  const planIdRes = await apigw.send(
    new CreateResourceCommand({
      restApiId,
      parentId: plansRes.id,
      pathPart: '{planId}',
    })
  );
  const rsvpRes = await apigw.send(
    new CreateResourceCommand({ restApiId, parentId: rootId, pathPart: 'rsvp' })
  );
  const rsvpExecutionIdRes = await apigw.send(
    new CreateResourceCommand({
      restApiId,
      parentId: rsvpRes.id,
      pathPart: '{executionId}',
    })
  );

  const wireRoute = async (resourceId, httpMethod, targetArn) => {
    await apigw.send(
      new PutMethodCommand({
        restApiId,
        resourceId,
        httpMethod,
        authorizationType: 'NONE',
      })
    );
    await apigw.send(
      new PutIntegrationCommand({
        restApiId,
        resourceId,
        httpMethod,
        type: 'AWS_PROXY',
        integrationHttpMethod: 'POST',
        uri: `arn:aws:apigateway:${REGION}:lambda:path/2015-03-31/functions/${targetArn}/invocations`,
      })
    );
  };

  await wireRoute(plansRes.id, 'POST', plansArn);
  await wireRoute(plansRes.id, 'OPTIONS', plansArn);
  await wireRoute(planIdRes.id, 'GET', plansArn);
  await wireRoute(planIdRes.id, 'PUT', plansArn);
  await wireRoute(planIdRes.id, 'OPTIONS', plansArn);
  await wireRoute(rsvpRes.id, 'POST', rsvpTriggerArn);
  await wireRoute(rsvpRes.id, 'OPTIONS', rsvpTriggerArn);
  await wireRoute(rsvpExecutionIdRes.id, 'GET', rsvpTriggerArn);
  await wireRoute(rsvpExecutionIdRes.id, 'OPTIONS', rsvpTriggerArn);

  for (const [idx, fn] of ['knotplace-plans', 'knotplace-rsvp-trigger'].entries()) {
    try {
      await lambda.send(
        new AddPermissionCommand({
          FunctionName: fn,
          StatementId: `apigw-invoke-${restApiId}-${idx}`,
          Action: 'lambda:InvokeFunction',
          Principal: 'apigateway.amazonaws.com',
          SourceArn: `arn:aws:execute-api:${REGION}:000000000000:${restApiId}/*/*/*`,
        })
      );
    } catch {
      // ignore duplicate statement in LocalStack
    }
  }

  await apigw.send(
    new CreateDeploymentCommand({
      restApiId,
      stageName: 'prod',
    })
  );

  const apiUrl = `${ENDPOINT}/restapis/${restApiId}/prod/_user_request_`;
  console.log(`[apigw] Deployed ${API_NAME} -> ${apiUrl}`);
  return { restApiId, apiUrl };
}

function upsertEnvLocal(apiUrl) {
  const envPath = path.join(ROOT_DIR, '.env.local');
  const line = `VITE_AWS_API_URL=${apiUrl}`;
  if (!existsSync(envPath)) {
    writeFileSync(envPath, `${line}\n`, 'utf8');
    return;
  }
  const existing = readFileSync(envPath, 'utf8');
  const lines = existing.split(/\r?\n/).filter((l) => !l.startsWith('VITE_AWS_API_URL='));
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  lines.push(line);
  writeFileSync(envPath, `${lines.join('\n')}\n`, 'utf8');
}

async function main() {
  const buildOnly = process.argv.includes('--build-only');
  const bundles = await bundleLambdas();

  if (buildOnly) {
    console.log('[aws:build] Build-only complete (skipped LocalStack deploy).');
    return;
  }

  await assertLocalStackReachable();

  const ddb = new DynamoDBClient(awsConfig);
  const lambda = new LambdaClient(awsConfig);
  const sfn = new SFNClient(awsConfig);
  const apigw = new APIGatewayClient(awsConfig);

  await ensureDynamoTable(ddb);

  const plansArn = await upsertLambda(lambda, LAMBDA_SPECS[0], bundles.plans);
  const parseArn = await upsertLambda(lambda, LAMBDA_SPECS[1], bundles.parseRsvp);
  const repairArn = await upsertLambda(lambda, LAMBDA_SPECS[2], bundles.repairPlan);
  const stateMachineArn = await upsertStateMachine(sfn, parseArn, repairArn);
  const rsvpTriggerArn = await upsertLambda(
    lambda,
    LAMBDA_SPECS[3],
    bundles.rsvpTrigger,
    { RSVP_STATE_MACHINE_ARN: stateMachineArn }
  );

  const { restApiId, apiUrl } = await recreateApiGateway(
    apigw,
    lambda,
    plansArn,
    rsvpTriggerArn
  );

  const outputs = {
    endpoint: ENDPOINT,
    region: REGION,
    tableName: TABLE_NAME,
    stateMachineArn,
    restApiId,
    apiUrl,
    deployedAt: new Date().toISOString(),
  };

  writeFileSync(
    path.join(BUILD_DIR, 'localstack-outputs.json'),
    JSON.stringify(outputs, null, 2),
    'utf8'
  );
  upsertEnvLocal(apiUrl);

  console.log('\nLocalStack deployment complete:');
  console.log(`  VITE_AWS_API_URL = ${apiUrl}`);
  console.log(`  Saved to .env.local and aws/.build/localstack-outputs.json`);
}

main().catch((err) => {
  console.error('\n[deploy-localstack] FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
