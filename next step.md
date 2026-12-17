# Next Steps & Changelog: AWS Serverless Deployment (Winter Hacks)

> **Latest Commit (`24454fa` on `main`):** Full AWS SAM + Step Functions + 4 Lambda functions + DynamoDB backend, LocalStack (`4.12`) Docker environment, and Studio Cloud Sync UI are implemented and verified end-to-end locally with **zero AWS account required**.

---

## 1. Everything Completed in Commit `24454fa`

### A. AWS Infrastructure & Step Functions Backend (`aws/`)
- **[`aws/template.yaml`](./aws/template.yaml)** — AWS SAM blueprint defining:
  - `PlansTable` (`KnotPlacePlans` DynamoDB table, Partition Key `planId: S`, `PAY_PER_REQUEST`, TTL `expiresAt`)
  - `KnotPlaceApi` (REST API Gateway with CORS enabled for `/plans`, `/plans/{planId}`, and `/rsvp`)
  - `PlansFunction` (`knotplace-plans`), `ParseRsvpFunction` (`knotplace-parse-rsvp`), `RepairPlanFunction` (`knotplace-repair-plan`), and `RsvpTriggerFunction` (`knotplace-rsvp-trigger`) using Node.js 20
  - `RsvpRepairStateMachine` (`knotplace-rsvp-repair`)
- **[`aws/statemachine/rsvp-repair.asl.json`](./aws/statemachine/rsvp-repair.asl.json)** — Amazon States Language workflow chaining:
  1. `ParseAndValidateRsvp` (`knotplace-parse-rsvp`) with retry backoff
  2. `ThermalRepairAndPersist` (`knotplace-repair-plan`) with retry backoff
- **Lambda Handlers (`aws/lambdas/`):**
  - [`shared.ts`](./aws/lambdas/shared.ts): DynamoDB DocumentClient & Step Functions SDK v3 configuration supporting both real AWS endpoints and LocalStack (`AWS_ENDPOINT_URL` / `LOCALSTACK_HOSTNAME`), payload sanitization via `normalizeVenueLayout`, `normalizeThermalConfig`, and `sanitizeGuestBackup`, plus `KnotPlacePlans` read/write helpers.
  - [`plans.ts`](./aws/lambdas/plans.ts): Handles `POST /plans`, `PUT /plans/{planId}`, `GET /plans/{planId}`, and `OPTIONS` preflight, returning short IDs (`shaadi-<8-hex>`) and share paths (`/studio?planId=<id>`).
  - [`parseRsvp.ts`](./aws/lambdas/parseRsvp.ts): Step Functions Task 1 — loads existing plans from DynamoDB or sanitizes an inline Studio snapshot, parses raw WhatsApp RSVP lines (`parseRsvpMessages`), and applies symmetric rivalry links (`applyRsvpEntriesToState`).
  - [`repairPlan.ts`](./aws/lambdas/repairPlan.ts): Step Functions Task 2 — evaluates thermal/draught/wheelchair/rivalry constraints (`lintSeatingLayout`), runs localized stability-preserving optimization (`solveSeating` with `stabilityPenaltyPerGuest: 50`), builds `computeRepairDiffSummary`, and persists the repaired seating plan to DynamoDB.
  - [`rsvpTrigger.ts`](./aws/lambdas/rsvpTrigger.ts): Handles `POST /rsvp` by starting `RsvpRepairStateMachine` (`StartExecution`), polling `DescribeExecution` until `SUCCEEDED`, and returning `{ executionArn, stateMachineStatus, durationMs, planId, repairDiff, result, ... }`.

### B. LocalStack Docker Environment & Scripts (No AWS Account Needed)
- **[`docker-compose.localstack.yml`](./docker-compose.localstack.yml)** — Pins `localstack/localstack:4.12` (Community Edition, runs without requiring `LOCALSTACK_AUTH_TOKEN`) exposing `127.0.0.1:4566:4566` with `dynamodb,lambda,stepfunctions,apigateway,iam,sts` on dedicated bridge network `knotplace-localstack`.
- **[`aws/scripts/deploy-localstack.mjs`](./aws/scripts/deploy-localstack.mjs)** — Zero-SAM-CLI-required `esbuild` + `adm-zip` bundler and idempotent LocalStack deployer (`npm run aws:build` and `npm run aws:local:deploy`). Bundles all 4 Lambdas, provisions `KnotPlacePlans`, creates the Step Functions state machine, deploys `knotplace-api` (`http://localhost:4566/restapis/knotplace/prod/_user_request_`), and writes `VITE_AWS_API_URL` to `.env.local` (gitignored).
- **[`aws/scripts/test-localstack.mjs`](./aws/scripts/test-localstack.mjs)** — Automated end-to-end integration test (`npm run aws:local:test`) verifying:
  1. `POST /plans` → saves plan to DynamoDB
  2. `GET /plans/{planId}` → reloads plan integrity from DynamoDB
  3. `POST /rsvp` → triggers Step Functions (`ParseAndValidateRsvp` → `ThermalRepairAndPersist`), parses `"Kulkarni Uncle family 4 guests, 1 wheelchair, 1 elderly, separate from Gupta"`, resolves conflicts with `0` hard violations
  4. `GET /plans/{planId}` → confirms repaired seating plan persisted in DynamoDB
- **[`package.json`](./package.json) & [`.gitignore`](./.gitignore)** — Installed `@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`, `@aws-sdk/client-sfn`, `@aws-sdk/client-lambda`, `@aws-sdk/client-api-gateway`, `adm-zip`, and types; added `aws:build`, `aws:local:deploy`, `aws:local:test`; ignored `aws/.build/` and `.aws-sam/`.

### C. Shared Engine Extraction & Studio Cloud Sync Frontend (`src/`)
- **[`src/engine/rsvpBatch.ts`](./src/engine/rsvpBatch.ts)** & **[`src/engine/repairDiff.ts`](./src/engine/repairDiff.ts)** — Extracted pure `applyRsvpEntriesToState` and `computeRepairDiffSummary` from [`src/store/guestStore.ts`](./src/store/guestStore.ts) so both browser Web Workers and AWS Lambdas run identical ID generation, symmetric rivalry updates, and relocation diffs.
- **[`src/services/awsClient.ts`](./src/services/awsClient.ts)** & **[`src/store/cloudStore.ts`](./src/store/cloudStore.ts)** — API Gateway client and reactive Zustand cloud store supporting `VITE_AWS_API_URL`, runtime `localStorage` URL override (`knotplace-aws-endpoint`), plan save/share, `/studio?planId=` hydration, and Step Functions RSVP execution.
- **[`src/components/TopBar.tsx`](./src/components/TopBar.tsx)** — Added interactive **Cloud Sync / LocalStack** status pill & configuration popover (`Save to DynamoDB & Copy Share Link`, API URL override input without restarting Vite, shareable `/studio?planId=...` copy action, and last Step Functions execution ARN/latency readout).
- **[`src/components/QuickRsvpModal.tsx`](./src/components/QuickRsvpModal.tsx)** — Added **AWS Step Functions Repair** action alongside **Local Repair** and **Add to Overflow Dock**.
- **[`src/App.tsx`](./src/App.tsx)** — Added `/studio?planId=<id>` DynamoDB hydration on load and Step Functions `executionArn` + duration pill inside the `Surgical Repair Complete` floating card.
- **[`src/vite-env.d.ts`](./src/vite-env.d.ts)** & **[`src/engine/vitestSuites.test.ts`](./src/engine/vitestSuites.test.ts)** — Typed `VITE_AWS_API_URL` and added Vitest coverage for URL helpers, symmetric RSVP batching, and relocation diff summaries (`7/7` tests passing).

### Verified Locally Before Push
- `npm test`: `7/7` Vitest suites passed (`vitestSuites.test.ts`).
- `npm run build`: `tsc -b && vite build` passed with zero errors.
- `docker compose -f docker-compose.localstack.yml up -d` + `npm run aws:local:deploy` + `npm run aws:local:test`: All `4/4` live LocalStack API Gateway → Step Functions → Lambda → DynamoDB checks passed (`arn:aws:states:us-east-1:000000000000:execution:knotplace-rsvp-repair:...`, `hardViolations=0`).

---

## 2. Run Locally Anytime (Docker + LocalStack)

```bash
# 1. Start LocalStack in Docker Desktop
docker compose -f docker-compose.localstack.yml up -d

# 2. Bundle Lambdas & deploy DynamoDB + Lambdas + Step Functions + API Gateway
npm run aws:local:deploy

# 3. Verify API Gateway -> Step Functions -> Lambda -> DynamoDB end-to-end
npm run aws:local:test

# 4. Run frontend dev server (picks up VITE_AWS_API_URL from .env.local)
npm run dev
```

---

## 3. Next Step: Live AWS Account Deployment (Winter Hacks)

Everything local is done. When you set up your AWS account tomorrow, complete these steps to go live for **Winter Hacks (`wemakedevs.org/aws/winter`)**:

### Step 1: Complete Hackathon Verification
- [ ] Create / verify **AWS Builder Center** profile and complete **SheerID student verification** if needed for AWS credits/hackathon eligibility.
- [ ] Install **AWS CLI** and **AWS SAM CLI**, then run `aws configure` with your IAM user / SSO credentials.

### Step 2: Deploy Real AWS Serverless Backend (`SAM`)
```bash
sam build --template-file aws/template.yaml
sam deploy --guided --stack-name knotplace-winter-hacks
```
- Accept creation of IAM roles when prompted and allow unauthenticated public access on the REST API if asked by SAM.
- Copy the **`ApiUrl`** CloudFormation output (e.g., `https://<api-id>.execute-api.<region>.amazonaws.com/prod`).
- Quick verify: paste that **`ApiUrl`** into the TopBar **Cloud Sync** menu locally, click **Save to DynamoDB & Copy Share Link**, and run an **AWS Step Functions Repair** in `Quick RSVP` to confirm a real `arn:aws:states:...` execution in AWS Console.

### Step 3: Deploy Frontend on AWS Amplify
1. Open **AWS Amplify Console** → **Create new app** → **Host web app** → connect GitHub `RiyanshiVerma-11/KnotPlace` (`main` branch).
2. Amplify automatically uses [`amplify.yml`](./amplify.yml) (`npm ci`, `npm test`, `npm run build`, publishes `dist/`).
3. In Amplify **Environment variables**, add:
   - `VITE_AWS_API_URL` = `<your SAM ApiUrl output>`
4. In Amplify **Hosting → Rewrites and redirects**, add an SPA rewrite rule so direct links/refreshes to `/studio?planId=...` work:
   - **Source address:** `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json)$)([^.]+$)/>`
   - **Target address:** `/index.html`
   - **Type:** `200 (Rewrite)`
5. Trigger a redeploy on Amplify so the production build bakes in `VITE_AWS_API_URL`.

### Step 4: Final Hackathon Submission Polish
- [ ] Test live Amplify URL end-to-end: open **L-Shaped Heritage Hall**, run **Auto-Seat 400 Guests**, save to **DynamoDB**, share `/studio?planId=...` in an incognito tab, and execute **AWS Step Functions Repair** via WhatsApp RSVP.
- [ ] Add the live AWS Amplify URL + an AWS Architecture Mermaid diagram (`Amplify → API Gateway → Step Functions → Lambdas → DynamoDB`) to [`README.md`](./README.md).
- [ ] Record the 2-minute demo video showcasing:
  1. Cinematic landing page & preset launcher
  2. 400-guest Auto-Seat → Winter Gale + Heater Outage → Surgical Repair
  3. Interactive **3D Seat POV** (`Worst View` jump + live pillar clearance)
  4. **AWS Step Functions RSVP Repair** + real `executionArn` + `?planId=` cloud sharing.
