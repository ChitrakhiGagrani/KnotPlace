<div align="center">
  <img src="./public/images/logo-mark.png" alt="KnotPlace Logo" width="76" />
  <h1>KnotPlace — Shaadi Seating Solver</h1>
  <p>
    <strong>Live App:</strong> <a href="https://knotplace.amplify.app">https://knotplace.amplify.app</a>
  </p>
  <p>
    An interactive <strong>2D Konva CAD + 3D Three.js (<code>@react-three/fiber</code>) Winter Wedding Seating Simulator, AI Room Scanner &amp; Constraint Solver</strong> built to seat <strong>400+ guests</strong> across thermal comfort, cold draughts, wheelchair accessibility, Mandap sightlines, acoustics, and family-rivalry constraints.
  </p>
</div>

---

## The Problem

At an outdoor or semi-enclosed Indian winter wedding:
- **Everyone wants the warm tables** near patio heaters and the Shaadi Mandap.
- **Grandparents and elders** must be shielded from open entry-door draught plumes and cold window perimeters.
- **Wheelchair guests** require accessible spacing (`≥ 1.3m` clear corridors) while staying seated with their families.
- **Feuding relatives** (*Sharma Uncle* vs *Verma Uncle*, etc.) must never share a table and must stay separated beyond `5.0m`.
- **Last-minute chaos strikes**: Someone leaves the main gate open during a winter gale, a patio heater fails, tables get moved, or a family RSVPs at the last minute over WhatsApp.

**KnotPlace** pairs a real-time `56 × 42` advection-diffusion thermal PDE with a non-blocking **Web Worker Simulated Annealing + Surgical Repair solver** that resolves chaos triggers and late RSVPs while keeping **~90%+** of unaffected guests anchored at their original tables.

---

## Product Features

### 1. 2D Konva CAD + 3D Walkthrough Studio
- **Seamless View Modes (`2D`, `Split`, `3D`):** Edit floor plans on the 2D Konva canvas while watching live updates in a synchronized Three.js 3D hall (`src/components/editor2d/`, `src/components/simulator3d/`).
- **2D CAD Floor Plan Editor:**
  - Drag, rotate, lock, and resize **Round** & **Rectangular** banquet tables plus **8 fixture types** (`mandap`, `heater`, `door`, `window`, `pillar`, `dj`, `buffet`, `exit`).
  - Solid-object overlap prevention, `0.5m` snap-to-grid, `Shift+Click` / `Shift+Drag` marquee box multi-select, batch align/rotate/duplicate/capacity edits, and full undo/redo history.
  - Table overlay heatmap modes (**Off**, **Warmth**, **Groups**) and visual thermal/draught/acoustic effect zones.
  - Dockable **Tool Palette** and **Properties Inspector** (left, right, or bottom) with a floating canvas control dock (`src/components/CanvasFloatingDock.tsx`).
- **3D Walkthrough & First-Person Seat POV:**
  - `@react-three/fiber` + `@react-three/drei` scene featuring an ornate **Shaadi Mandap**, glowing brass heaters, animated 3D cold-draught particle streams (`DraughtParticles3D`), instanced banquet chairs (`ChairsInstanced3D`), thermal floor texture overlay, 3D dashed crimson rivalry arcs, and a live FPS + chair count HUD.
  - `WASD` / Arrow-key floor glide and toggleable **Move / Orbit** mouse controls.
  - **First-Person Seat POV (`y = 1.25m`):** Drop to guest eye-level facing the Mandap with a live *"Sitting as..."* guest nameplate, Mandap visibility `%` & `perceivedTempC` badge, 1-click **Worst View** jump (teleports to the most occluded seat in the hall), seat/table cycling, and 360° look-around.

### 2. AI Room Scanner via Google Gemini Vision
- **Photo-to-Floor-Plan Pipeline (`src/components/ScanRoomModal.tsx`, `aws/lambdas/scan-room/index.mjs`):**
  - Upload a venue photo, capture live via device camera (`getUserMedia` / mobile environment capture), or test immediately with the built-in **Sample Winter Banquet Hall** photo.
  - Compresses images client-side (`1024px` JPEG) and invokes `POST /scan-room` powered by **Google Gemini (`gemini-3.5-flash-lite`)** structured JSON output.
  - Automatically detects **doors, windows, patio heaters, structural pillars, and the Mandap**, estimates room shape (`rectangular` / `L-shaped`) and dimensions, snaps openings to the nearest walls, and shows per-object confidence scores.
  - Interactive review checklist with 3 apply modes: **Update Room Shell** (updates windows, pillars, heaters & optional Mandap/doors while preserving tables, buffet & DJ), **Merge with Hall**, or **Replace All Fixtures**.

### 3. 2D Advection-Diffusion Thermal PDE & Spatial Scoring
- **Physics-Driven Comfort (`src/engine/thermalField.ts`, `src/engine/spatialScore.ts`):**
  - `56 × 42` grid (`40` Jacobi iterations) with zero-GC `Float32Array` scratch buffers, structural `pillarMask` heat shadows, L-shaped hall cutouts, heater radii/strengths/toggles, open/closed door & window draught vectors, and wind-chill `perceivedTempC`.
  - Evaluates every table for thermal warmth, cold draught exposure, Mandap sightline occlusion, DJ acoustic intensity, and wheelchair clearance.
- **Tunable Solver Priority Weights:** Fine-tune 6 solver sliders in the Inspector (`VIP Sightline`, `Elderly Warmth`, `Family Cohesion`, `Wheelchair Entrance`, `Elderly Quietness`, `Youth DJ Proximity`).

### 4. Non-Blocking Web Worker Solver & Surgical Repair
- **Fast Background Optimization (`src/engine/solverCore.ts`, `src/engine/solver.worker.ts`):**
  - Deterministic seeded Simulated Annealing + Large Neighborhood Search seats **400 guests across 40 tables in `< 350 ms`** on a Web Worker so the UI stays at `60 FPS`.
- **1-Click Surgical Repair & Diff Card (`src/engine/repairDiff.ts`):**
  - Pins clean unaffected tables and applies a move penalty (`stabilityPenaltyPerGuest`) to fix conflicts and late RSVPs while keeping **~90%+** of seated guests untouched.
  - Automatically expands eligible unlocked table capacities (up to `12` seats, `+2` max per table) when late RSVPs push total headcount past existing capacity.
  - Displays a **Surgical Repair Complete** diff summary (before/after violations, stability `%`, expanded tables, and per-family moves) with 1-click **Undo Repair** rollback.

### 5. Real-Time Conflict Linter, Overflow Dock & WhatsApp RSVP Parser
- **Instant Constraint Linting (`src/engine/conflictLinter.ts`, `src/components/ConflictOverflowDrawer.tsx`):**
  - Audits same-table & `≤ 5.0m` rivalries, elderly draught exposure, wheelchair corridor blockages (`< 1.3m`), overcapacity, and unassigned overflow in `< 2 ms`, rendering crimson 2D & 3D alert arcs and 1-click manual seat placement from the Overflow tab.
- **WhatsApp / Natural-Language RSVP Parser (`src/engine/rsvpParser.ts`, `src/components/QuickRsvpModal.tsx`):**
  - Paste multi-line raw RSVP texts (e.g., *"Sharma ji + 4, 2 elderly, 1 wheelchair, VIP, bride side"* or *"Kulkarni Uncle family 4 guests, 1 wheelchair, 1 elderly, separate from Gupta"*) to extract headcounts, bride/groom side, tags, and symmetric rival links.
  - Includes editable family chips, sample winter RSVP fixtures, and both **Local Instant Repair** and **Cloud Async Step Functions Repair**.

### 6. Guest Roster, Search, Chaos Testing, Guided Tours & Responsive UI
- **Guest Roster & Rivalry Matrix (`src/components/GuestManagerModal.tsx`):** Includes a 400-guest winter wedding generator (`src/data/demoGuests.ts`), tag filters (`Elderly`, `Wheelchair`, `VIP`, `Youth`, `Rivals`), and interactive family separation rules.
- **Command Palette Search (`src/components/GuestSearchBar.tsx`):** Press `Ctrl+K` / `Cmd+K` or `/` to jump to any guest or family and spotlight their table (or highlight them in Overflow).
- **Built-In Chaos Scenarios & Dual Guided Tours (`TopBar.tsx`, `DemoTourOverlay.tsx`, `StudioTour.tsx`):**
  - **Chaos Triggers:** *Fail Nearest Elderly Heater*, *Open Doors + Winter Gale (2.4x @ 3.0°C)*, *Remove 1 Table (Overflow Stress)*, and *Reset Environment*.
  - **4-Step Judge Demo Tour:** Walks step-by-step through 400-guest Auto-Seat → Winter Gale + Heater Outage → Surgical Repair → First-Person 3D Seat POV.
  - **5-Step Spotlight Studio Tour:** Interactive onboarding spotlight across Venue/AI Scan, Auto-Seat, 2D/3D Views, RSVP/Chaos, and AWS Sync.
- **Multi-Viewport Adaptation & Error Isolation (`useViewportTier.ts`, `ModalErrorBoundary.tsx`):** Automatically adapts across desktop (`Split / 2D / 3D`), tablet (`< 1100px`), and mobile preview (`< 768px`) with a slide-over Inspector drawer, mobile Room Scan shortcut, and resilient modal error boundaries.

### 7. Persistence, Exports & Serverless AWS / LocalStack Cloud Sync
- **Local Persistence & Exports (`persistence.ts`, `exportUtils.ts`):**
  - `400 ms` debounced `localStorage` auto-save, **Full JSON Backup Restore**, **Floor-Plan-Only Import**, **CSV Seating Directory Export**, and **Printable Banquet Chart**.
- **Shareable Cloud Plans & Security (`awsClient.ts`, `cloudStore.ts`, `aws/lambdas/`):**
  - Save plans to **Amazon DynamoDB** (`KnotPlacePlans`) and share via `/studio?planId=<id>`.
  - Protected by 128-bit `editToken` (stored as SHA-256 `editTokenHash`), optimistic `version` locking (`409 Conflict` detection), 30-day Unix-seconds TTL, and **Shared View-Only Mode** with 1-click **Save as My Copy (Fork)**.
- **Async `202` Step Functions RSVP Pipeline:**
  - `POST /rsvp` returns `202 Accepted` immediately and triggers the **Claim-Check AWS Step Functions** workflow (`ParseAndValidateRsvp` → `Choice` branch → `ThermalRepairAndPersist` with `Catch` fallback), while the UI polls `GET /rsvp/{executionId}` every `500 ms` with live progress stages (`Starting Workflow` → `Parsing RSVP` → `Running Thermal Repair` → `Saved to DynamoDB`) and `AbortController` cancellation.
  - Runs completely offline inside **LocalStack + Docker** with zero AWS account required (see setup below).

---

## Starter Venue Presets

Deep-link directly into the studio from the landing page (`src/landing/LandingPage.tsx`) via `/studio?preset=<id>`:

| Preset | Dimensions | Tables | Capacity | Highlights |
| --- | --- | --- | --- | --- |
| **Classic Banquet (`classic-banquet`)** | `36m × 28m` | 40 | **400 seats** | Grand winter banquet hall with VIP rectangular front tables & royal central aisle |
| **Open Lawn Tent (`open-lawn-tent`)** | `32m × 26m` | 24 | **192 seats** | Starlight Shamiana marquee with floral arch entry & extra high-output patio heaters |
| **L-Shaped Heritage Hall (`l-shaped-hall`)** | L-shaped | 21 | **168 seats** | Asymmetric corner-cutout hall testing non-rectangular PDE diffusion & corner pillar occlusion |

---

## Keyboard & Canvas Shortcuts

| Context | Shortcut | Action |
| --- | --- | --- |
| **Global Studio** | `Ctrl+K` / `Cmd+K` or `/` | Open Guest & Table Command Palette Search |
| **Global Studio** | `Ctrl+Z` / `Ctrl+Y` | Undo / Redo floor plan changes |
| **Global Studio** | `Ctrl+A` / `Ctrl+D` | Select all items / Duplicate selected items |
| **Global Studio** | `Delete` / `Backspace` | Delete selected tables or fixtures |
| **2D Canvas** | `Shift+Drag` | Marquee box multi-select |
| **3D Walkthrough** | `WASD` / Arrow Keys | Glide camera across hall floor plane (`Shift` to boost) |
| **3D Seat POV** | `[` / `]` | Cycle previous / next chair around the table |
| **3D Seat POV** | `R` / `Esc` | Re-center gaze on Shaadi Mandap / Exit Seat POV |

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
  ScanRoomFn["Lambda: knotplace-scan-room (Node 22 + X-Ray, POST /scan-room)"]
  Gemini["Google Gemini Vision API (gemini-3.5-flash-lite)"]
  Sfn["AWS Step Functions: knotplace-rsvp-repair (X-Ray)"]
  ParseFn["Lambda: knotplace-parse-rsvp (Claim-Check Parse)"]
  Choice{"CheckValidRsvpEntries (validEntries > 0)"}
  RepairFn["Lambda: knotplace-repair-plan (Thermal + SA Repair)"]
  NoChanges["Pass: NoValidRsvpChanges (NO_CHANGES)"]
  Failed["Pass: WorkflowFailed (Catch Fallback)"]
  Ddb[("Amazon DynamoDB: KnotPlacePlans (TTL + version Locking + editTokenHash)")]

  Amplify -->|"GET/POST/PUT /plans, POST /rsvp, GET /rsvp/{executionId}"| ApiGw
  Amplify -->|"POST /scan-room (Compressed JPEG)"| ApiGw
  ApiGw --> PlansFn
  ApiGw --> TriggerFn
  ApiGw --> ScanRoomFn
  ScanRoomFn <-->|"Structured JSON Schema"| Gemini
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

- **Frontend & State:** React 19, TypeScript, React Router v7, Zustand, Tailwind CSS v4, Lucide Icons
- **2D CAD:** Konva + `react-konva`
- **3D Visualizer:** Three.js + `@react-three/fiber` + `@react-three/drei`
- **AI Vision:** Google Gemini Vision (`gemini-3.5-flash-lite`) via AWS Lambda
- **Serverless Backend:** AWS SAM, API Gateway, AWS Lambda (Node.js 22), AWS Step Functions, Amazon DynamoDB, AWS X-Ray, LocalStack
- **Build & Testing:** Vite 6 (`manualChunks` code splitting), Web Workers, Vitest

---

## Project Structure

```text
src/
├── landing/LandingPage.tsx          # Editorial landing page + preset launchers
├── App.tsx                          # Studio workbench (/studio) with 2D / Split / 3D & repair diff HUD
├── store/
│   ├── venueStore.ts                # Venue layout, undo/redo history, multi-select, POV & UI state
│   ├── guestStore.ts                # 400-guest roster, Web Worker solver & surgical repair state
│   ├── cloudStore.ts                # DynamoDB sync, edit tokens, view-only fork & async RSVP polling
│   └── persistence.ts               # Debounced localStorage auto-save & hydration
├── engine/
│   ├── thermalField.ts              # 56×42 advection-diffusion PDE + pillar masks + wind-chill
│   ├── spatialScore.ts              # Per-table comfort, Mandap sightline & wheelchair corridor scoring
│   ├── solverCore.ts                # Seeded SA / LNS optimization, surgical repair & capacity expansion
│   ├── solver.worker.ts             # Background Web Worker wrapper
│   ├── conflictLinter.ts            # Real-time <2ms constraint & 5m rivalry linter
│   ├── rsvpParser.ts & rsvpBatch.ts # Natural-language / WhatsApp RSVP parser & batch applicator
│   ├── repairDiff.ts                # Stability %, table expansion & per-family move diff calculator
│   ├── exportUtils.ts               # JSON backup/layout import, CSV directory & printable chart
│   └── vitestSuites.test.ts         # Unified Vitest suite (engine, persistence, POV, scan & AWS security)
├── components/
│   ├── editor2d/                    # Konva 2D floor plan, tables, fixtures & thermal overlay
│   ├── simulator3d/                 # R3F 3D hall, Mandap, heaters, instanced chairs & draught particles
│   ├── TopBar.tsx                   # Venue/Scan/Import/Export menus, Cloud Sync, Chaos triggers & Auto-Seat
│   ├── ToolPalette.tsx              # Dockable table & fixture placement palette
│   ├── PropertiesPanel.tsx          # Live inspector for hall, tables, fixtures & solver weights
│   ├── CanvasFloatingDock.tsx       # Heatmap modes, zone toggles, grid snap, zoom & shortcut help
│   ├── ScanRoomModal.tsx            # Camera/photo capture & Gemini Vision room scanner UI
│   ├── GuestManagerModal.tsx        # 400-guest roster, tags & family-rivalry editor
│   ├── QuickRsvpModal.tsx           # WhatsApp RSVP parser modal + local/cloud repair actions
│   ├── GuestSearchBar.tsx           # Ctrl+K / '/' Command Palette search for guests & tables
│   ├── ConflictOverflowDrawer.tsx   # Live conflict breakdown & 1-click Overflow seating dock
│   ├── DemoTourOverlay.tsx          # 4-step Judge Demo Tour walkthrough
│   ├── StudioTour.tsx               # 5-step interactive spotlight onboarding tour
│   └── ModalErrorBoundary.tsx       # Isolated error recovery boundaries for modals
├── services/awsClient.ts            # REST API client, edit-token store, scan-room & Step Functions poller
├── utils/                           # Geometry, heatmap colors, seatPov.ts, roomScanMapper.ts & viewport tiers
└── data/                            # 3 starter venue presets & 400-guest winter wedding generator

aws/
├── template.yaml                     # SAM template (API Gateway, DynamoDB, 5 Lambdas, Step Functions, X-Ray)
├── statemachine/rsvp-repair.asl.json # Claim-Check ASL workflow with Choice & Catch states
├── lambdas/                          # plans, rsvpTrigger, parseRsvp, repairPlan, scan-room, security, shared
└── scripts/                          # LocalStack Docker bundler, deployer & 6-fixture integration runner
```

---

## Getting Started

```bash
# Install dependencies
npm install

# Run all engine, persistence, POV, room-scan & AWS security tests via Vitest
npm test

# Start development server
npm run dev

# Type-check and build production bundle
npm run build
```

### Run AWS Serverless Backend Locally (LocalStack + Docker)

Run **API Gateway + DynamoDB + Lambdas + AWS Step Functions** completely offline in Docker without needing an AWS account:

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

### Deploy to AWS Production (SAM + Amplify)

```bash
# Deploy API Gateway, DynamoDB, 5 Lambdas & Step Functions via AWS SAM
sam build --template-file aws/template.yaml
sam deploy --guided --stack-name knotplace-winter-hacks
```

Set `VITE_AWS_API_URL` in AWS Amplify to the SAM `ApiUrl` output and configure an SPA rewrite (`/index.html`, `200`). See [`aws/template.yaml`](./aws/template.yaml), [`amplify.yml`](./amplify.yml), and [`idea.md`](./idea.md) for architecture details.
