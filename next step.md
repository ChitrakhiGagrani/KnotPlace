# Next Steps & Changelog: AWS Serverless Deployment (Winter Hacks)

> **Status:** AWS Serverless Architecture Hardening & Live AWS Deployment are **complete** on `main`. LocalStack Docker (`4.12`) + Node 22 Lambdas + Async Step Functions (`202 Accepted` + Claim-Check + `Choice`/`Catch`) + `editToken` + Optimistic Locking + Amplify CI are verified and deployed live at [https://knotplace.amplify.app](https://knotplace.amplify.app).

---

## 1. Completed Hardening & Architecture Summary

### A. SAM Template, Runtime & Observability ([`aws/template.yaml`](./aws/template.yaml))
- **Node.js 22 Runtime:** Upgraded all 4 Lambdas (`PlansFunction`, `ParseRsvpFunction`, `RepairPlanFunction`, `RsvpTriggerFunction`) from `nodejs20.x` to `nodejs22.x`.
- **SAM Cross-Directory Esbuild Parity:** Set `CodeUri: ..` with `EntryPoints: [aws/lambdas/<fn>.ts]` and added [`.samignore`](./.samignore) so `sam build --template-file aws/template.yaml` cleanly bundles `src/engine/*` and `src/types/*` imports.
- **Dynamic ASL Substitutions:** `RsvpRepairStateMachine` uses `DefinitionSubstitutions` (`ParseRsvpFunctionArn`, `RepairPlanFunctionArn`) with zero hardcoded account IDs.
- **API Gateway Guardrails & CORS:**
  - Added `CorsAllowedOrigin` parameter (default `'*'` for dev/LocalStack; override to your Amplify URL in production).
  - Configured stage throttling (`ThrottlingRateLimit: 10`, `ThrottlingBurstLimit: 20`).
  - Added `GatewayResponses` (`DEFAULT_4XX`, `DEFAULT_5XX`) with `Access-Control-Allow-Origin` and `Access-Control-Allow-Headers` (including `X-Edit-Token`).
- **AWS X-Ray & Structured JSON Logs:** Enabled `Tracing: Active` on all Lambdas, `TracingEnabled: true` on `KnotPlaceApi`, `Tracing: { Enabled: true }` + `AWSXRayDaemonWriteAccess` on `RsvpRepairStateMachine`, and single-line JSON logs (`{ ts, event, planId, executionId, durationMs, status }`) via `logEvent` in [`aws/lambdas/shared.ts`](./aws/lambdas/shared.ts).

### B. Async `202` Step Functions, Claim-Check & `Choice`/`Catch` ([`aws/statemachine/rsvp-repair.asl.json`](./aws/statemachine/rsvp-repair.asl.json), [`aws/lambdas/`](./aws/lambdas/rsvpTrigger.ts))
- **`POST /rsvp` (`202 Accepted`) + `GET /rsvp/{executionId}`:** Removed the synchronous polling loop from `rsvpTrigger.ts`. `POST /rsvp` validates payload bounds (max `50` lines / `8192` bytes), creates/authorizes the DynamoDB record, calls `StartExecution` with a compact Claim-Check input (`{ planId, rawRsvpText, expectedVersion }`), and returns HTTP `202` immediately. `GET /rsvp/{executionId}` reconstructs the execution ARN from `RSVP_STATE_MACHINE_ARN` and queries `DescribeExecution` once.
- **Claim-Check Pattern (< 256 KB Step Functions Limit):** `parseRsvp.ts` reads/writes the full plan in DynamoDB and passes only compact metadata (`{ planId, expectedVersion, validEntries, skippedLines, addedGuestsCount, newRivalriesCount, parsedEntries }`) into `repairPlan.ts`, which writes the repaired plan back to DynamoDB and returns compact repair metrics.
- **`Choice` & `Catch` Orchestration:** Added `CheckValidRsvpEntries` (`$.validEntries > 0` → `ThermalRepairAndPersist`, otherwise → `NoValidRsvpChanges` returning `NO_CHANGES`) and `Catch` (`States.ALL` → `WorkflowFailed`) on both Task states.

### C. Security, TTL & Optimistic Locking ([`aws/lambdas/security.ts`](./aws/lambdas/security.ts), [`plans.ts`](./aws/lambdas/plans.ts))
- **Read-Only Share Links (`editToken`):** Generates `shaadi-<12-hex>` IDs and 128-bit `editToken` on creation, stores only SHA-256 `editTokenHash` in DynamoDB (stripped from `GET /plans/{planId}`), and enforces `X-Edit-Token` (`403 Forbidden`) on `PUT /plans/{planId}` and `POST /rsvp`.
- **Optimistic Locking (`version`):** Enforces DynamoDB `ConditionExpression: attribute_not_exists(planId) OR #v = :expectedVersion`, returning `409 Conflict` with latest `version` on stale writes.
- **Unix-Seconds TTL:** Strictly stores `expiresAt = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60`.

### D. Frontend Async Polling, Hydration Precedence & View-Only Fork (`src/`)
- **Hydration Precedence ([`src/main.tsx`](./src/main.tsx), [`src/App.tsx`](./src/App.tsx)):** When `?planId=<id>` is present, `localStorage` never overwrites DynamoDB hydration.
- **Async Polling & Edit Tokens ([`src/services/awsClient.ts`](./src/services/awsClient.ts), [`src/store/cloudStore.ts`](./src/store/cloudStore.ts)):** Persists `{ [planId]: editToken }` in `localStorage` (`knotplace-edit-tokens`), sends `X-Edit-Token` + `expectedVersion`, polls `GET /rsvp/{executionId}` every `500ms` (30s timeout + `AbortController` cancel) with live stages (`Starting Workflow` → `Parsing RSVP` → `Running Thermal Repair` → `Saved to DynamoDB`), refreshes from `GET /plans/{planId}`, and locks Cloud Save while an async workflow is running.
- **Shared View-Only Mode & Demo Fixture ([`src/components/TopBar.tsx`](./src/components/TopBar.tsx), [`src/components/QuickRsvpModal.tsx`](./src/components/QuickRsvpModal.tsx)):** Visitors without an `editToken` see **Shared View-Only** mode with a 1-click **"Save as My Copy (Fork)"** button; `QuickRsvpModal` includes a 1-click **"Load Sample Winter RSVP"** fixture and live polling stage readout.

---

## 2. Run Locally Anytime (Docker + LocalStack)

```bash
# 1. Start LocalStack in Docker Desktop
docker compose -f docker-compose.localstack.yml up -d

# 2. Bundle Node 22 Lambdas & deploy DynamoDB + Lambdas + Step Functions + API Gateway
npm run aws:local:deploy

# 3. Verify all 6 integration fixtures (POST/GET, 403, 409, Choice NO_CHANGES, 202 async poll -> DynamoDB)
npm run aws:local:test

# 4. Run frontend dev server (picks up VITE_AWS_API_URL from .env.local)
npm run dev
```

---

## 3. Final Live AWS Deployment Commands (SAM + Amplify)

### Step 1: Install & Configure AWS / SAM CLI
- Install **AWS CLI** and **AWS SAM CLI**, then run `aws configure` with your Winter Hacks IAM / SSO credentials.

### Step 2: Build & Deploy Real AWS Serverless Backend (`SAM`)
```bash
sam build --template-file aws/template.yaml
sam deploy --guided --stack-name knotplace-winter-hacks
```
- When prompted:
  - Set `StageName` = `prod`
  - Set `CorsAllowedOrigin` = `*` initially (then re-deploy with `https://knotplace.amplify.app` once Amplify is created)
  - Accept creation of IAM roles and unauthenticated public API access if prompted.
- Copy the **`ApiUrl`** CloudFormation output (e.g., `https://<api-id>.execute-api.<region>.amazonaws.com/prod`).

### Step 3: Deploy Frontend on AWS Amplify
1. Open **AWS Amplify Console** → **Create new app** → **Host web app** → connect GitHub `RiyanshiVerma-11/KnotPlace` (`main` branch).
2. Amplify automatically uses [`amplify.yml`](./amplify.yml) (`npm ci`, `npm test`, `npm run build`, publishes `dist/`).
3. In Amplify **Environment variables**, add:
   - `VITE_AWS_API_URL` = `<your SAM ApiUrl output>`
4. In Amplify **Hosting → Rewrites and redirects**, add an SPA rewrite rule so direct links/refreshes to `/studio?planId=...` work:
   - **Source address:** `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json)$)([^.]+$)/>`
   - **Target address:** `/index.html`
   - **Type:** `200 (Rewrite)`
5. Trigger a redeploy on Amplify so `VITE_AWS_API_URL` is baked into `dist/`, update [`README.md`](./README.md) with `https://knotplace.amplify.app` *(done)*, and lock `CorsAllowedOrigin` on the SAM stack:
```bash
sam deploy --stack-name knotplace-winter-hacks --parameter-overrides CorsAllowedOrigin=https://knotplace.amplify.app
```
