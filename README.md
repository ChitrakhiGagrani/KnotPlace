# KnotPlace — Shaadi Seating Solver

An interactive **2D CAD + 3D Three.js Winter Wedding Seating Simulator & Dirty-Partition Constraint Solver** built to seat **400+ guests** across realistic thermal, draught, accessibility, and social-rivalry constraints.

## The Problem

At an outdoor or semi-enclosed Indian winter wedding:
- **Everyone wants the warm tables** near heaters and the Mandap.
- **Grandparents and infants** must stay warm (`≥19.2°C` perceived) and shielded from door/window draughts (`≤0.34 m/s`).
- **Wheelchair guests** require accessible tables with reserved slots and verified clear aisle paths (`≥1.05m` clearance).
- **Feuding uncles** (*Chacha Ramesh* vs *Mama Suresh*, *Tauji Mahendra* vs *Fufaji Harbans*, etc.) must never share a table—and ideally avoid adjacent tables.
- **Live chaos strikes**: Someone props open the Baraat gate, a west-wing heater fails, a window leaks cold air, or an outstation family RSVPs `+8` at the last minute.

**KnotPlace** solves this with a physics-informed 2D thermal-diffusion & draught field combined with a **dirty-partition incremental re-solver** that repairs only impacted sectors in milliseconds without scrambling unaffected tables.

---

## Key Features

- **Interactive Room & Fixture Simulator**: Configure room width/depth (`24–46m × 18–34m`), outdoor winter temperature (`0–14°C`), and base ambient temperature. Add, drag, resize, or toggle **Heaters** (Brass Patio, Tower Blower, Heritage Sigri), **Doors** (with open/closed draught plumes & wheelchair ramps), **Windows** (drafty vs double-glazed), **Banquet Tables**, and the **Shaadi Mandap**.
- **Real-Time Physics Heatmap**: `56 × 38` finite-difference Jacobi heat-diffusion grid modeling exterior wall cooling, directional door/window cold draught plumes, wind-chill effective temperature, Mandap sightline scores, and wheelchair aisle clearance.
- **Dirty-Partition Incremental Repair**: Compares `4 × 3` sector snapshots (`A1..C4`) after every edit. Clean sectors stay anchored while impacted sectors and late-RSVP families re-optimize in milliseconds with an auditable relocation diff log.
- **Manual Guest & Table Control**: Pin/lock tables or individual guests, drag tables around the hall, toggle wheelchair accessibility, or manually move any guest to any table with instant live constraint alerts.
- **2D Blueprint + 3D Three.js Walkthrough**: Split-screen or full-screen 2D CAD canvas paired with an interactive 3D WebGL venue featuring a dynamic thermal floor texture, ornate Mandap with flickering Havan fire, animated cold-draught mist streams, 400+ seated guest tokens, and overhead rivalry arcs.
- **One-Click Wedding Stress Tests**:
  - `+8 Last-Minute RSVP Family` (includes an elder + wheelchair guest)
  - `Open Doors + Cold Gale`
  - `Fail One West Heater`
  - `Seat Rival Uncles Together` (live conflict alert + one-click Auto-Repair)

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **2D CAD & Heatmap**: High-DPI HTML5 Canvas with bilinear thermal field & pointer dragging
- **3D Visualizer**: Three.js WebGL (`OrbitControls`, raycasting, dynamic `CanvasTexture`, animated draught particles)
- **Testing & Build**: Vitest, Vite 6

---

## Project Structure

```text
src/
├── types/venue.ts                  # Room, fixtures, guests, heatmap, partition diff & report types
├── data/presets.ts                 # 400-guest realistic wedding dataset, late-RSVP packs & 3 venue presets
├── engine/
│   ├── geometry.ts                 # Wall-snapping, Mandap exclusion, partition bounds & auto-table layout
│   ├── thermalField.ts             # 2D heat-diffusion PDE, draught plumes, wind-chill & clearance field
│   ├── seatingSolver.ts            # Dirty-partition detector, family packing & min-conflict swap repair
│   └── __tests__/solver.test.ts    # Vitest suite covering 400-guest solve, outages & +8 RSVP repair
├── utils/thermalColor.ts           # Shared perceptual colormap (9°C glacier teal -> 27°C marigold ember)
├── components/
│   ├── LandingPage.tsx             # Architectural landing page with live interactive hero mini-arena
│   ├── Arena2DEditor.tsx           # Interactive 2D thermal CAD canvas with drag & drop + thermal probe
│   ├── Venue3DVisualizer.tsx       # Three.js 3D venue walkthrough with thermal floor & animated draughts
│   ├── StudioSidebarLeft.tsx       # Placement tools, room/climate sliders, layers & stress tests
│   └── StudioInspectorRight.tsx    # Fixture/table inspector, 400-guest search & partition diff log
└── App.tsx                         # Studio workbench orchestration
```

---

## Getting Started

```bash
# Install dependencies
npm install

# Run unit tests (thermal engine + 400-guest & RSVP incremental solver)
npm test

# Start development server
npm run dev

# Type-check and build production bundle
npm run build
```

---

## Design & Architecture Details

For the full mathematical formulation of the thermal-draught field and dirty-partition incremental algorithm, see [idea.md](./idea.md).
