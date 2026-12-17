# KnotPlace — Shaadi Seating Solver: Technical & Design Idea

## 1. The Core Problem

Seating **400+ guests at an Indian winter wedding** is not a standard bin-packing puzzle—it is a coupled **spatial physics + multi-constraint optimization + dynamic stability** problem:

1. **Everyone wants the warm tables**: Outdoor night temperatures drop to `5°C–8°C`, while brass heaters, tower blowers, sigri braziers, and the sacred Mandap Havan create uneven pockets of warmth across the hall.
2. **Invisible cold draughts punish elders**: Grandparents (`warmthNeed: 'critical'`) cannot sit near leaky winter windows or directly inside the inward cold air plume of an open Baraat entry door, even if the raw air temperature looks borderline acceptable.
3. **Physical geometry matters for accessibility**: Wheelchair guests need tables marked wheelchair-accessible with reserved slots **and** verified `≥1.05m` clear turning/aisle paths back to ramped entrances—while remaining seated with their families.
4. **Social graph conflicts ("those two uncles")**: Rival pairs (e.g., *Chacha Ramesh Verma* vs *Mama Suresh Kapoor*, *Tauji Mahendra* vs *Fufaji Harbans*) must never share a table and should be buffered beyond adjacent-table proximity (`4.6m`).
5. **The hardest real-world failure mode — Mid-event edits & Last-Minute RSVPs**: Wedding planners change doors, shift heaters, adjust room size, manually pin/swap guests, or receive an unexpected `+8` family RSVP hours before the Baraat arrives. Naive solvers scramble all 400 seats from scratch, destroying already-printed place cards and planner edits.

---

## 2. Physics-Informed 2D Spatial Field Engine (`src/engine/thermalField.ts`)

Instead of assigning abstract quality scores to tables, KnotPlace simulates the physical hall on a `56 × 38` spatial grid (`2,128` cells):

- **Perimeter Wall Conduction**: Exterior walls pull boundary cells toward `room.outdoorTempC` with exponential decay inward.
- **Window Chill & Infiltration**: Windows reduce local cell temperature proportional to `(baseAmbient - outdoorTemp) * chillFactor`; drafty windows add a directional cold infiltration stream.
- **Door Cold Draught Plumes**: Open doors inject an inward directional air-velocity jet along the wall normal `(inwardNx, inwardNy)` with lateral Gaussian spread (`jetSpread`) and streamwise decay (`jetReach`).
- **Heater Radiative & Convective Models**:
  - *Brass Patio Mushroom (`brass-patio`)*: Balanced isotropic radiant umbrella.
  - *Tower Air Blower (`tower-blower`)*: Wider convective throw that slightly disperses stagnant cold air.
  - *Heritage Sigri Brazier (`sigri-brazier`)*: High-intensity close-range radiant comfort.
- **Mandap Havan & Sightline Field**: Models radiant heat from the sacred ceremonial fire plus unobstructed proximity/sightline scoring (`mandapScore`) for elder VIPs.
- **2D Finite-Difference Heat Diffusion**: Runs 6 Jacobi Laplacian relaxation iterations across the grid so thermal gradients blend realistically around fixtures.
- **Wind-Chill Perceived Comfort**:
  $$\text{effectiveTempC} = T_{\text{air}} - 4.4 \sqrt{\max(0, v_{\text{draught}} - 0.03)}$$
  So a `21°C` table sitting directly in a `0.6 m/s` gate draught feels like `17.7°C`, automatically triggering elder relocation.
- **Wheelchair Corridor Clearance**: Samples inter-table gaps, wall clearance, heater clearance, and distance from accessible doors (`wheelchairPathClear`).

---

## 3. Dirty-Partition Incremental Re-Solver (`src/engine/seatingSolver.ts`)

To support live editing of heaters, doors, windows, tables, and late RSVPs at interactive speed **without scrambling unaffected guests**:

### Step 1: Spatial Partition Snapshots & Delta Detection
The hall is divided into a `4 × 3` grid of **12 named sectors (`A1..C4`)**. After each solve, KnotPlace stores a `PartitionSnapshot` per sector:
- `avgEffectiveTempC`, `minEffectiveTempC`
- `maxDraught`
- `wheelchairClearRatio`
- `fixtureHash` (fingerprint of all fixtures within `4.5m` of the sector boundary and tables inside the sector)

Whenever the user drags a heater, opens a door, moves a window, or triggers an outage, `detectAffectedPartitions()` diffs each sector against its previous snapshot. A sector is flagged **Dirty / Affected** only if:
- `|ΔeffectiveTempC| ≥ 0.65°C`, OR
- `|Δdraught| ≥ 0.07 m/s`, OR
- `|ΔwheelchairClearRatio| ≥ 0.10`, OR
- `fixtureHash` changed, OR
- A table inside that sector now violates a hard constraint.

### Step 2: Anchor-Preserving Scoped Repair
- **Clean sectors stay anchored**: Guests in unaffected sectors remain pinned in place (`stabilityWeight = 8..12`), preserving printed table cards and manual overrides.
- **Active Relocation Pool**: Only unassigned guests (e.g., `+8` Last-Minute RSVP), guests in dirty sectors whose comfort dropped or whose fixture changed, and guests involved in active violations enter the repair pool (along with their intact family units).
- **Surgical Buffer Expansion for Late RSVPs**: If a `+8` RSVP family includes a wheelchair elder and existing empty slots are fragmented across tables, the solver selectively unlocks 1 warm wheelchair-accessible host table plus 2 low-sensitivity youth tables—so displaced youth fold into existing open seats while the new clan sits together intact (`~93%+` of guests untouched).
- **Two-Stage Solver**:
  1. *Constraint-Tightness Greedy Family Packing*: Places wheelchair+elder families first, then warm-critical elders, conflicted uncle families, VIPs, and flexible youth groups.
  2. *Zero-Allocation Min-Conflict Swap Refinement*: Evaluates direct moves and cross-table swaps across representative guest profiles per table to eliminate any residual thermal, wheelchair, or rivalry penalties while consolidating split families.

### Step 3: Manual Override Freedom + Live Guardrails
Users can drag any table, pin/lock individual guests or whole tables (`guest.locked`, `table.locked`), or manually move any guest via the Inspector dropdown. Manual moves never get silently overwritten—if a planner manually seats *Mama Suresh* next to *Chacha Ramesh*, the 2D canvas and 3D scene immediately raise a live crimson conflict alert and offer one-click **Auto-Repair**.

---

## 4. Dual 2D CAD Blueprint & 3D WebGL Walkthrough

- **2D Arena Canvas (`Arena2DEditor.tsx`)**: Smooth bilinear thermal heatmap, `A1..C4` dirty-partition diff overlays, animated-style draught arrows, wheelchair access trails, curved rivalry arcs, per-seat color dots (`Elder`, `Wheelchair`, `Rival`, `Late RSVP`), and a live cursor thermal probe (`Air°C`, `Feels°C`, `Draught m/s`).
- **3D Three.js Scene (`Venue3DVisualizer.tsx`)**: Real-time thermal floor texture projected onto the banquet floor, ornate 4-pillar Shaadi Mandap with flickering Havan kund, distinct 3D heater models, open/closed doors with animated cold draught particles drifting inward, 400+ color-coded guest tokens around round tables, overhead 3D rivalry arcs, raycast selection, and 1-click camera presets (*Aerial Arena*, *Mandap Stage*, *Grandparents Zone*, *Baraat Draught*).
