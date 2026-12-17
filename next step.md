# Next Steps: AWS Account Deployment (Winter Hacks)

> **What is ALREADY Built & Verified Locally (No AWS Account Needed):**
> - **AWS SAM Blueprint ([`aws/template.yaml`](./aws/template.yaml)):** Defines `KnotPlacePlans` DynamoDB table, `KnotPlaceApi` REST API Gateway (`POST /plans`, `GET/PUT /plans/{planId}`, `POST /rsvp`), 4 Node.js 20 Lambda functions (`aws/lambdas/`), and `RsvpRepairStateMachine`.
> - **AWS Step Functions State Machine ([`aws/statemachine/rsvp-repair.asl.json`](./aws/statemachine/rsvp-repair.asl.json)):** Chains `ParseAndValidateRsvp` -> `ThermalRepairAndPersist` using our shared TypeScript engine (`rsvpParser.ts`, `rsvpBatch.ts`, `thermalField.ts`, `spatialScore.ts`, `conflictLinter.ts`, `solverCore.ts`, `repairDiff.ts`).
> - **LocalStack Docker Environment ([`docker-compose.localstack.yml`](./docker-compose.localstack.yml)) + Automated Deployer & Smoke Test:** Runs DynamoDB, Lambda, Step Functions, and API Gateway locally on `http://localhost:4566` via `npm run aws:local:deploy` & `npm run aws:local:test`.
> - **Frontend Cloud Integration (`src/services/awsClient.ts`, `src/store/cloudStore.ts`, `TopBar.tsx`, `QuickRsvpModal.tsx`, `App.tsx`):**
>   - Studio TopBar **Cloud Sync** status pill & configuration popover (`Save to DynamoDB & Copy Share Link`, runtime API Gateway URL override, Step Functions execution telemetry badge).
>   - `/studio?planId=<id>` automatic cloud hydration on page load/refresh.
>   - Quick RSVP **AWS Step Functions Repair** action invoking `POST /rsvp` and rendering the returned `executionArn`, workflow duration, and `RepairDiffSummary`.

---

## Local Test Checklist (Docker + LocalStack)

```bash
# 1. Start LocalStack in Docker Desktop
docker compose -f docker-compose.localstack.yml up -d

# 2. Bundle Lambdas with esbuild & deploy to LocalStack (also writes VITE_AWS_API_URL to .env.local)
npm run aws:local:deploy

# 3. Verify API Gateway -> DynamoDB -> Step Functions -> Lambdas end-to-end
npm run aws:local:test

# 4. Restart Vite so .env.local is loaded (or paste the printed API URL into the TopBar Cloud menu)
npm run dev
```

---

## Real AWS Deployment (When AWS Account Is Ready)

Complete these 3 steps to get your live public URLs for **Winter Hacks (`wemakedevs.org/aws/winter`)**:

### 1. Deploy Backend Stack (`API Gateway + DynamoDB + Lambdas + Step Functions`)
1. Install AWS CLI + AWS SAM CLI and configure credentials (`aws configure`).
2. Build and deploy [`aws/template.yaml`](./aws/template.yaml):
   ```bash
   sam build --template-file aws/template.yaml
   sam deploy --guided --stack-name knotplace-winter-hacks
   ```
3. Copy the **`ApiUrl`** CloudFormation output (e.g. `https://<api-id>.execute-api.<region>.amazonaws.com/prod`).

### 2. Deploy Frontend on AWS Amplify
1. Open **AWS Amplify Console** → **Host web app** → connect GitHub `RiyanshiVerma-11/KnotPlace` (`main` branch).
2. Amplify reads [`amplify.yml`](./amplify.yml) automatically (`npm ci`, `npm test`, `npm run build`, serves `dist/`).
3. Under **Environment variables**, add:
   - `VITE_AWS_API_URL` = `<your SAM ApiUrl output>`
4. Under **Hosting → Rewrites and redirects**, add SPA fallback rule (`200 Rewrite`) so refreshing `/studio` or `/studio?planId=...` works:
   - **Source address:** `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json)$)([^.]+$)/>`
   - **Target address:** `/index.html`
   - **Type:** `200 (Rewrite)`

### 3. Final Hackathon Submission Checklist (`wemakedevs.org/aws/winter`)
- [ ] Complete **AWS Builder Center** profile & **SheerID student verification**.
- [ ] Confirm live Amplify URL + `/studio?planId=...` hard refresh + real AWS Step Functions execution ARN in TopBar.
- [ ] Update [`README.md`](./README.md) with live Amplify demo link and an AWS Architecture Mermaid diagram (`Amplify → API Gateway → Step Functions / Lambda → DynamoDB`).
- [ ] Record 2-minute demo walkthrough covering 400-guest Auto-Seat, Winter Gale + Heater Outage, Surgical Repair, 3D Seat POV, and live AWS Step Functions RSVP Repair + `?planId=` sharing.
