# KnotPlace — Shaadi Seating Solver

**Live App:** [https://knotplace.amplify.app](https://knotplace.amplify.app)

An interactive **2D Konva CAD + 3D Three.js (`@react-three/fiber`) Winter Wedding Seating Simulator & Constraint Solver** built to seat **400 guests** across thermal, draught, wheelchair accessibility, Mandap sightline, acoustic, and family-rivalry constraints.

## The Problem

At an outdoor or semi-enclosed Indian winter wedding:
- **Everyone wants the warm tables** near patio heaters and the Shaadi Mandap.
- **Grandparents and elders** must be shielded from open entry-door draught plumes and cold window perimeters.
- **Wheelchair guests** require accessible spacing (`≥1.3m` clear corridors) while staying seated with their families.
- **Feuding relatives** (*Sharma Uncle* vs *Verma Uncle*, etc.) must never share a table and must stay separated beyond `5.0m`.
- **Last-minute chaos strikes**: Someone leaves the main gate open during a winter gale, a patio heater fails, tables get moved, or a family RSVPs at the last minute over WhatsApp.

**KnotPlace** runs a `56 × 42` advection-diffusion thermal PDE together with a non-blocking **Web Worker Simulated Annealing + Surgical Repair solver** that repairs conflicts and late RSVPs while keeping ~90%+ of unaffected guests anchored.

---

## Key Features

- **Cinematic Landing Page & Deep-Linked Venue Blueprints** (`src/landing/LandingPage.tsx`):
  - Full-bleed Ken Burns Shaadi hero, Bento constraint breakdown, and 3 starter venue presets (*Classic Banquet Hall* 400 seats, *Open Lawn Tent* 192 seats, *L-Shaped Heritage Hall* 168 seats) linking directly into `/studio?preset=<id>`.
- **2D Advection-Diffusion Thermal PDE (`src/engine/thermalField.ts`)**:
  - `56 × 42` grid (`40` Jacobi iterations) with zero-GC `Float32Array` scratch buffers, structural `pillarMask` shadows, L-shaped hall cutouts, heater radii/toggles, open/closed door & window draught vectors, and wind-chill `perceivedTempC`.
- **Non-Blocking Web Worker Solver & Surgical Repair (`src/engine/solverCore.ts`, `src/engine/solver.worker.ts`)**:
  - Solves 400 guests across 40 tables in `< 350 ms` on a background Worker (`60 FPS` UI).
  - Supports **1-Click Surgical Repair** with stability penalty (`Undo Last Repair` snapshot rollback) so chaos triggers and late RSVPs keep most guests untouched.
- **Live Conflict Linter & Overflow Dock (`src/engine/conflictLinter.ts`, `src/components/ConflictOverflowDrawer.tsx`)**:
  - Validates same-table & `≤5.0m` rivalries, elderly draught exposure, wheelchair clearances, overcapacity, and unassigned overflow guests in real time (`< 2 ms`), rendering crimson 2D & 3D alert arcs.
- **Offline WhatsApp / Natural-Language RSVP Parser (`src/engine/rsvpParser.ts`, `src/components/QuickRsvpModal.tsx`)**:
  - Paste raw text lines (e.g., family headcount, wheelchair/elderly tags, rival uncle names) to parse and add families cleanly into the studio.
- **2D Konva CAD + 3D R3F Split Studio (`src/components/editor2d/`, `src/components/simulator3d/`)**:
  - **2D Konva**: Drag & rotate round/rectangular tables and fixtures (`mandap`, `door`, `window`, `heater`, `dj`, `pillar`, `buffet`, `exit`) with solid-object overlap checks, multi-select align/duplicate, and thermal/group overlays.
  - **3D Walkthrough**: `@react-three/fiber` + `@react-three/drei` scene featuring an ornate Mandap, glowing brass heaters, animated cold-draught particles, instanced chairs (`ChairsInstanced3D`), thermal floor texture, 3D rivalry arcs, and a dynamic **First-Person Seat POV** (`y = 1.25m` eye-level view facing the Mandap with live guest nameplate, 1-click **Worst View** sightline jump, seat cycling, and 360° look-around).
- **4-Step Judge Demo Walkthrough (`src/components/DemoTourOverlay.tsx`)**:
  - Built-in TopBar **Demo** launcher walking judges step-by-step through 400-guest Auto-Seat → Winter Gale + Heater Outage chaos → Surgical Repair → First-Person 3D Seat POV.
- **Persistence, Backup, Code Splitting & Serverless AWS/LocalStack Sync**:
  - Debounced `localStorage` auto-save (`400 ms`), **Full JSON Backup Restore**, **Layout-Only Import**, **CSV Seating Directory Export**, and **Print Banquet Chart**.
  - Route-level lazy loading for `/studio` + Vite `manualChunks` (`react-vendor`, `konva-vendor`, `three-vendor`) + [`amplify.yml`](./amplify.yml).
  - Full AWS serverless backend ([`aws/template.yaml`](./aws/template.yaml)): **API Gateway (throttled + CORS) + DynamoDB (`KnotPlacePlans` with TTL & optimistic locking) + 4 Node.js 22 Lambdas + AWS Step Functions (`rsvp-repair.asl.json`) + X-Ray tracing**, wired to the Studio TopBar Cloud Sync pill, `/studio?planId=` read-only sharing + fork, and async `202` Quick RSVP **AWS Step Functions Repair**. Works locally inside **LocalStack + Docker** with zero AWS account required (see [next step.md](./next%20step.md)).

---

## Live Deployment

- **Live AWS Amplify URL:** [https://knotplace.amplify.app](https://knotplace.amplify.app)

---

## AWS Serverless Architecture

```mermaid
flowchart LR
  Amplify["AWS Amplify (React + Konva 2D + Three.js 3D)"]
  ApiGw["Amazon API Gateway REST API (Throttled 10/20 + CORS + 4xx/5xx Headers)"]
  PlansFn["Lambda: knotplace-plans (Node 22 + X-Ray)"]
  TriggerFn["Lambda: knotplace-rsvp-trigger (Node 22 + X-Ray, 202 Async + Status)"]
  Sfn["AWS Step Functions: knotplace-rsvp-repair (X-Ray)"]
  ParseFn["Lambda: knotplace-parse-rsvp (Claim-Check Parse)"]
  Choice{"CheckValidRsvpEntries (validEntries > 0)"}
  RepairFn["Lambda: knotplace-repair-plan (Thermal + SA Repair)"]
  NoChanges["Pass: NoValidRsvpChanges (NO_CHANGES)"]
  Failed["Pass: WorkflowFailed (Catch Fallback)"]
  Ddb[("Amazon DynamoDB: KnotPlacePlans (TTL + version Locking + editTokenHash)")]

  Amplify -->|"GET/POST/PUT /plans, POST /rsvp, GET /rsvp/{executionId}"| ApiGw
  ApiGw --> PlansFn
  ApiGw --> TriggerFn
  PlansFn <-->|"X-Edit-Token + Optimistic Lock"| Ddb
  TriggerFn -->|"Create/Verify Plan"| Ddb
  TriggerFn -->|"StartExecution (Compact Payload) / DescribeExecution"| Sfn
  Sfn --> ParseFn
  ParseFn <-->|"Claim-Check Read/Write"| Ddb
  ParseFn --> Choice
  Choice -->|"validEntries > 0"| RepairFn
  Choice -->|"validEntries == 0"| NoChanges
  RepairFn <-->|"Claim-Check Read/Write"| Ddb
  ParseFn -.->|"Catch States.ALL"| Failed
  RepairFn -.->|"Catch States.ALL"| Failed
```

---

## Tech Stack

- **Frontend & State**: React 19, TypeScript, React Router, Zustand, Tailwind CSS v4, Lucide Icons
- **2D CAD**: Konva + `react-konva`
- **3D Visualizer**: Three.js + `@react-three/fiber` + `@react-three/drei`
- **Compute & Testing**: Web Workers, Vite 6, Vitest

---

## Project Structure

```text
src/
├── landing/LandingPage.tsx          # Editorial landing page + preset launchers
├── App.tsx                          # Studio workbench (/studio) with 2D / Split / 3D views
├── store/
│   ├── venueStore.ts                # Venue layout, undo/redo history, multi-select & tool actions
│   ├── guestStore.ts                # 400-guest roster, Web Worker solver & surgical repair state
│   └── persistence.ts               # Debounced localStorage auto-save & hydration
├── engine/
│   ├── thermalField.ts              # 56×42 advection-diffusion PDE + pillar masks + wind-chill
│   ├── spatialScore.ts              # Per-table comfort, Mandap sightline & wheelchair corridor scoring
│   ├── solverCore.ts                # Seeded SA / LNS optimization & stability-preserving repair
│   ├── solver.worker.ts             # Background Web Worker wrapper
│   ├── conflictLinter.ts            # Real-time <2ms constraint & 5m rivalry linter
│   ├── rsvpParser.ts                # Natural-language / WhatsApp RSVP line parser
│   ├── exportUtils.ts               # JSON backup/layout import, CSV directory & printable chart
│   └── *.test.ts                    # Unit test suites wrapped by vitestSuites.test.ts
├── components/
│   ├── editor2d/                    # Konva 2D interactive floor plan & thermal overlay
│   ├── simulator3d/                 # React Three Fiber 3D hall, Mandap, heaters & draught particles
│   ├── TopBar.tsx                   # Venue/Import/Export menus, Chaos triggers & Repair controls
│   ├── ToolPalette.tsx              # Dockable table & fixture placement tools
│   ├── PropertiesPanel.tsx          # Live inspector for tables, fixtures & seating weights
│   └── GuestManagerModal.tsx / QuickRsvpModal.tsx / ConflictOverflowDrawer.tsx
└── data/
    ├── presets.ts                   # Classic Banquet (400), Open Lawn Tent (192), L-Shaped Hall (168)
    └── demoGuests.ts                # 400-guest winter wedding clan & rivalry generator
```

---

## Getting Started

```bash
# Install dependencies
npm install

# Run all engine, persistence, POV & AWS hardening test suites via Vitest
npm test

# Start development server
npm run dev

# Type-check and build production bundle
npm run build
```

### Run AWS Serverless Backend Locally (LocalStack + Docker)

Run **API Gateway + DynamoDB + 4 Lambdas + AWS Step Functions** completely offline in Docker without needing an AWS account:

```bash
# 1. Start LocalStack container
docker compose -f docker-compose.localstack.yml up -d

# 2. Bundle Lambdas and deploy DynamoDB + Lambdas + Step Functions + API Gateway
npm run aws:local:deploy

# 3. Execute all 6 end-to-end integration fixtures (editToken, 403, 409, Choice NO_CHANGES, 202 async poll -> DynamoDB)
npm run aws:local:test

# 4. Run frontend dev server (picks up VITE_AWS_API_URL from .env.local)
npm run dev
```

For real AWS deployment steps (**SAM + Amplify**), see [next step.md](./next%20step.md) and [idea.md](./idea.md).
