# KnotPlace — Shaadi Seating Solver: Technical & Design Idea

## 1. The Core Problem

Seating **400 guests at an Indian winter wedding** combines physical thermodynamics, architectural geometry, social graph constraints, and last-minute operational stability:

1. **Thermal Scarcity**: Winter night temperatures drop to `7°C` outside (`16°C` ambient), while patio heaters (`34°C` source) and the sacred Mandap create warm pockets everyone wants.
2. **Draught & Wind-Chill Exposure**: Open doors (`Entrance Door`) and leaky windows (`Arched Window`) inject directional inward cold-air velocity vectors (`vx, vy`, `draughtSpeedMs`), dropping perceived comfort temperature (`perceivedTempC`) for elderly guests.
3. **Architectural Obstacles & L-Shaped Halls**: Structural pillars cast real thermal, airflow, and Mandap line-of-sight shadows; non-rectangular L-shaped halls create insulated walls and tighter corners.
4. **Wheelchair Accessibility**: Wheelchair users need tables with verified clear aisle corridors (`≥1.3m`) and intact family seating.
5. **Social Rivalries ("Those Two Uncles")**: Feuding relatives cannot share a table and must stay buffered beyond `5.0m` across neighboring tables.
6. **Live Wedding Chaos & Late RSVPs**: Moving a table, disabling a heater, opening gates during a gale, or receiving a WhatsApp family RSVP must repair only the impacted assignments without scrambling the rest of the hall.

---

## 2. Physics-Informed 2D Advection-Diffusion PDE (`src/engine/thermalField.ts`)

KnotPlace evaluates the hall floor on a **`56 × 42` spatial grid (`2,352` cells)** using preallocated `Float32Array` scratch buffers (zero GC churn):

- **Domain & Pillar Obstruction Masks (`mask`, `pillarMask`)**: Supports both rectangular and `l-shaped` polygon halls (`cutoutWidth`, `cutoutLength`) plus rotated structural pillars that block radiative heat, draught momentum, and Mandap visibility rays.
- **Velocity Field & Door/Window Plumes**: Open doors and windows project directional air jets along inward wall normals scaled by `windMultiplier`.
- **40-Iteration Jacobi Relaxation**: Iteratively couples exterior wall cooling (`outsideTempC`), heat decay (`HEAT_LOSS_DECAY = 0.035`), heater target warmth/radius forcing, and directional wind advection.
- **Perceived Wind-Chill Temperature**: Derives `perceivedTempC` from `tempC` and local `draughtSpeedMs` so invisible entrance draughts are penalized automatically.

---

## 3. Non-Blocking Web Worker Optimization & Surgical Repair (`src/engine/solverCore.ts`)

To keep 2D Konva and 3D Three.js interactions locked at `60 FPS`, optimization runs inside `src/engine/solver.worker.ts`:

1. **Deterministic Seeded Search (`mulberry32`)**: Evaluates candidate table assignments against weighted hard and soft penalties:
   - Hard violations (`HARD_PENALTY = 10,000`): same-table rivalries, `≤5.0m` adjacent rivalries, elderly in cold/draught zones, blocked wheelchair paths, and overcapacity.
   - Unassigned penalties tiered by priority (`Wheelchair 6,000` > `Elderly 5,000` > `VIP 4,000` > `Regular 2,000`).
   - Soft optimization: warm fairness, Mandap sightline visibility for VIPs/elders, DJ acoustic buffering, and family cohesion (`familiesIntactPct`).
2. **Targeted Surgical Repair (`runSurgicalRepair`)**:
   - Locks pinned tables (`isLocked`) and applies `stabilityPenaltyPerGuest` against `previousAssignments`.
   - Focuses swaps and repacking on conflicting `conflictTableIds` and slack donor tables so ~90%+ of guests remain untouched, storing a full `previousRepairSnapshot` for **1-click Undo Last Repair**.
3. **Real-Time Conflict Linter (`src/engine/conflictLinter.ts`)**:
   - Pure `< 2 ms` validator running reactively on every manual drag, table deletion, or guest move—highlighting conflicts in 2D, 3D rivalry arcs, and the `ConflictOverflowDrawer`.

---

## 4. WhatsApp RSVP Intake, Persistence & Studio UX

- **Natural-Language RSVP Parser (`src/engine/rsvpParser.ts`)**: Parses pasted WhatsApp text lines into headcounts, `elderly`/`wheelchair`/`vip` tags, and fuzzy-matched rivalry links.
- **Dual 2D + 3D Studio**: `react-konva` 2D CAD floor plan paired side-by-side in Split View with `@react-three/fiber` + `@react-three/drei` 3D walkthrough (instanced chairs, animated draught particles, lit Mandap, glowing heaters, and overhead conflict arcs).
- **Backup & Export (`src/store/persistence.ts`, `src/engine/exportUtils.ts`)**: Debounced `localStorage` auto-save (`400 ms`), full JSON backup restore, floor-plan-only import, CSV guest directory export, and printable banquet charts.
