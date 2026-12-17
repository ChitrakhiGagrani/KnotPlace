# Next Steps: AWS Deployment & Serverless Integration (Winter Hacks)

> **Current Local Readiness:** All client-side features—Landing Page, Konva 2D CAD, React-Three-Fiber 3D Walkthrough, First-Person 3D Seat POV (with live guest nameplate & Worst View jump), 4-step Judge Demo Walkthrough, Web Worker solver, `56×42` thermal PDE, WhatsApp RSVP parser, persistence/exports, route code-splitting, and [`amplify.yml`](./amplify.yml)—are built and verified locally.

To meet **Winter Hacks (`wemakedevs.org/aws/winter`)** judging requirements and showcase real AWS integration (**Amplify + API Gateway + DynamoDB + Lambda + Step Functions**), complete these 4 steps once your AWS account is ready.

---

## 1. AWS Amplify Hosting (Live Public URL + SPA Routing)

[`amplify.yml`](./amplify.yml) is already added at the repository root (runs `npm ci`, `npm test`, `npm run build`, and serves `dist/`).

### Setup Steps
1. Open **AWS Amplify Console** → **Create new app** → **Host web app** → connect GitHub repo `RiyanshiVerma-11/KnotPlace` (`main` branch).
2. Amplify will automatically detect [`amplify.yml`](./amplify.yml).
3. Add **Rewrites and redirects** in Amplify → **Hosting** → **Rewrites and redirects** so refreshing `/studio` or `/studio?planId=...` never returns 404:
   - **Source address:** `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json)$)([^.]+$)/>`
   - **Target address:** `/index.html`
   - **Type:** `200 (Rewrite)`
4. Once Step 2 & Step 3 API Gateway URL is deployed, add environment variable in Amplify:
   - `VITE_AWS_API_URL=https://<api-id>.execute-api.<region>.amazonaws.com/prod`

---

## 2. AWS API Gateway + DynamoDB + Lambda (`Save & Share Wedding Plan`)

Lets a planner click **"Save & Share Cloud Plan"** in the Studio TopBar, persist the venue layout + 400-guest seating plan + thermal config in DynamoDB, and generate a shareable link (`/studio?planId=<id>`).

### A. DynamoDB Table (`KnotPlacePlans`)
- **Partition Key:** `planId` (`String`)
- **Optional TTL attribute:** `expiresAt` (`Number`, Unix epoch seconds for 30-day cleanup)
- **Stored Item Shape:**
  ```json
  {
    "planId": "shaadi-a8f3k2",
    "updatedAt": "2026-12-18T00:00:00.000Z",
    "venue": { "...": "VenueLayout" },
    "thermalConfig": { "windMultiplier": 1.0, "outsideTempC": 7.0 },
    "guests": [],
    "groups": [],
    "assignments": {},
    "unassignedGuestIds": [],
    "weights": {},
    "lastRsvpDiff": null
  }
  ```

### B. Lambda Functions (`Node.js 22.x` + AWS SDK v3 `@aws-sdk/lib-dynamodb`)
1. `savePlanHandler` (`POST /plans` & `PUT /plans/{planId}`):
   - Validates payload (`venue.hall`, `venue.tables`, `guests`), generates short `planId` (`crypto.randomUUID().slice(0, 8)`), writes to `KnotPlacePlans`, and returns `{ planId, shareUrl, updatedAt }`.
2. `getPlanHandler` (`GET /plans/{planId}`):
   - Reads `planId` from `KnotPlacePlans` via `GetCommand`; returns `404` if missing or full snapshot JSON (`200`).
3. **Frontend Hook (`src/store/persistence.ts` + `TopBar.tsx`):**
   - On `/studio?planId=...` load, fetch `GET ${VITE_AWS_API_URL}/plans/${planId}` and hydrate `useVenueStore.importVenue(...)` + `useGuestStore.importGuestState(...)`.

---

## 3. AWS Step Functions + Lambda (`WhatsApp / Quick RSVP Serverless Pipeline`)

Implements the hackathon's recommended **Step Functions + Lambda** architecture for last-minute RSVPs (`POST /rsvp`):

### State Machine (`rsvp-repair-workflow.asl.json`)
```json
{
  "Comment": "KnotPlace Winter Wedding Last-Minute RSVP & Surgical Repair Pipeline",
  "StartAt": "ParseAndValidateRsvp",
  "States": {
    "ParseAndValidateRsvp": {
      "Type": "Task",
      "Resource": "arn:aws:lambda:REGION:ACCOUNT:function:knotplace-parse-rsvp",
      "Next": "LoadVenueFromDynamo"
    },
    "LoadVenueFromDynamo": {
      "Type": "Task",
      "Resource": "arn:aws:lambda:REGION:ACCOUNT:function:knotplace-load-plan",
      "Next": "CheckCapacityAndRepair"
    },
    "CheckCapacityAndRepair": {
      "Type": "Task",
      "Resource": "arn:aws:lambda:REGION:ACCOUNT:function:knotplace-surgical-repair",
      "Next": "PersistUpdatedPlan"
    },
    "PersistUpdatedPlan": {
      "Type": "Task",
      "Resource": "arn:aws:lambda:REGION:ACCOUNT:function:knotplace-save-plan",
      "End": true
    }
  }
}
```

### Pipeline Stages
1. **`ParseAndValidateRsvp` Lambda:** Reuses our pure TypeScript parser (`src/engine/rsvpParser.ts`) to extract family size, `elderly`/`wheelchair`/`vip` tags, and fuzzy-matched rivalries from raw WhatsApp text.
2. **`LoadVenueFromDynamo` Lambda:** Fetches the active wedding plan from `KnotPlacePlans`.
3. **`CheckCapacityAndRepair` Lambda:** Evaluates `computeThermalField` + `evaluateVenueTables` + `solveSeating` (`src/engine/solverCore.ts`) with `stabilityPenaltyPerGuest` so unaffected tables stay locked, producing `RepairDiffSummary` + overflow list.
4. **`PersistUpdatedPlan` Lambda:** Atomically updates DynamoDB and returns `{ executionArn, durationMs, repairDiff, updatedAssignments }` to the client (using Step Functions **Express Workflow** or Standard `StartSyncExecution` via API Gateway for sub-second response).

---

## 4. In-App AWS Cloud Sync & Step Functions Telemetry Badge

Add a compact status pill inside `src/components/TopBar.tsx` connected to `VITE_AWS_API_URL`:
- **States:** `Local Mode` (when `VITE_AWS_API_URL` is unset) | `Cloud Synced (planId)` | `Syncing...` | `Step Functions Executed (<ms>, ARN)`.
- **Buttons:**
  - **Cloud Save & Share Link** (copies `/studio?planId=...` to clipboard).
  - **Run Cloud RSVP Workflow** inside `QuickRsvpModal.tsx` when `VITE_AWS_API_URL` is configured, displaying the returned Step Functions `executionArn` and latency in the Studio summary card.

---

## 5. Final Hackathon Submission Checklist (`wemakedevs.org/aws/winter`)

- [ ] Complete **AWS Builder Center** profile & **SheerID student verification**.
- [ ] Deploy frontend via **AWS Amplify** and confirm `/studio?preset=l-shaped-hall` works on hard page refresh.
- [ ] Deploy **API Gateway + DynamoDB + Lambda + Step Functions** (via AWS SAM `template.yaml` or AWS CDK) and set `VITE_AWS_API_URL` in Amplify.
- [ ] Update [`README.md`](./README.md) with the live AWS Amplify URL and an AWS Architecture Mermaid diagram (`Amplify → API Gateway → Step Functions / Lambda → DynamoDB`).
- [ ] Record a 2-minute demo walkthrough:
  1. Show landing page + click **L-Shaped Heritage Hall** preset
  2. Click **Demo** → **Auto-Seat 400 Guests** → **Trigger Winter Gale** → **Surgical Repair**
  3. Click **3D Seat POV** → **Worst View** → **Sitting As** guest nameplate → drag pillar in 2D to clear sightline live
  4. Paste a WhatsApp RSVP → trigger **AWS Step Functions Cloud Repair** → share `?planId=` URL across tabs.
