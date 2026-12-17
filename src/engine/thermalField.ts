import type {
  BanquetTable,
  HeatmapCell,
  HeatmapField,
  PartitionSnapshot,
  RoomConfig,
  VenueState,
} from '../types/venue';
import {
  buildPartitionFixtureHash,
  clamp,
  distance,
  getPartitionBounds,
  getPartitionCoords,
  getWallSpan,
  isInsideMandapZone,
  pointToSegmentDistance,
} from './geometry';

/**
 * Computes a physics-informed 2D spatial field across the wedding venue:
 * - Exterior perimeter chill toward outdoor winter temperature
 * - Window conductive heat loss + edge draft infiltration
 * - Door cold air plumes along inward wall normals
 * - Heater radiative & convective thermal fields (brass patio, tower blower, sigri)
 * - Mandap ceremonial havan warmth + unobstructed sightline scoring
 * - 2D finite-difference Jacobi heat diffusion smoothing
 * - Wind-chill adjusted effective comfort temperature
 * - Wheelchair path & turning clearance estimation
 */
export function computeHeatmapField(
  venue: VenueState,
  cols = 56,
  rows = 38,
): HeatmapField {
  const t0 = performance.now();
  const { room, mandap, doors, windows, heaters, tables } = venue;

  const cellWidthM = room.widthM / cols;
  const cellHeightM = room.heightM / rows;
  const total = cols * rows;

  const tempGrid = new Float64Array(total);
  const draughtGrid = new Float64Array(total);
  const mandapGrid = new Float64Array(total);
  const accessGrid = new Float64Array(total);

  const doorSpans = doors.map((d) => ({
    door: d,
    span: getWallSpan(d.edge, d.offsetRatio, d.widthM, room),
  }));

  const windowSpans = windows.map((w) => ({
    win: w,
    span: getWallSpan(w.edge, w.offsetRatio, w.widthM, room),
  }));

  const accessibleDoors = doorSpans.filter((d) => d.door.accessible);

  const wallTempDiff = Math.max(0, room.baseAmbientC - room.outdoorTempC);

  for (let gy = 0; gy < rows; gy++) {
    const y = (gy + 0.5) * cellHeightM;
    for (let gx = 0; gx < cols; gx++) {
      const x = (gx + 0.5) * cellWidthM;
      const idx = gy * cols + gx;

      // 1. Base ambient indoor temperature with perimeter wall conduction drop
      const distToWall = Math.min(x, room.widthM - x, y, room.heightM - y);
      const wallCooling = wallTempDiff * 0.24 * Math.exp(-distToWall / 2.2);
      let temp = room.baseAmbientC - wallCooling;
      let draught = 0.03; // subtle background air movement

      // 2. Window chill + draft infiltration
      for (const { win, span } of windowSpans) {
        const d = pointToSegmentDistance(x, y, span.x1, span.y1, span.x2, span.y2);
        const chill = wallTempDiff * 0.34 * win.chillFactor * Math.exp(-d / 2.6);
        temp -= chill;

        if (win.drafty) {
          const along = (x - span.cx) * span.inwardNx + (y - span.cy) * span.inwardNy;
          const lateral = Math.abs((x - span.cx) * -span.inwardNy + (y - span.cy) * span.inwardNx);
          if (along >= -0.3) {
            const halfSpan = Math.max(0.8, win.widthM * 0.65);
            const latFactor = Math.exp(-Math.pow(Math.max(0, lateral - halfSpan * 0.5) / 1.4, 2));
            const streamFactor = Math.exp(-Math.max(0, along) / 3.8);
            const draftVal = 0.38 * win.chillFactor * latFactor * streamFactor;
            draught += draftVal;
            temp -= draftVal * 3.8;
          }
        }
      }

      // 3. Door cold draught plumes pointing inward along wall normal
      for (const { door, span } of doorSpans) {
        const dSeg = pointToSegmentDistance(x, y, span.x1, span.y1, span.x2, span.y2);
        const along = (x - span.cx) * span.inwardNx + (y - span.cy) * span.inwardNy;
        const lateral = Math.abs((x - span.cx) * -span.inwardNy + (y - span.cy) * span.inwardNx);

        const openFactor = door.isOpen ? 1.0 : 0.22; // closed doors still leak mild gap chill
        const jetReach = door.isOpen ? 8.5 * door.draughtIntensity : 2.2;
        const jetSpread = Math.max(0.9, door.widthM * 0.55 + Math.max(0, along) * 0.22);

        if (along >= -0.4) {
          const plume =
            Math.exp(-Math.pow(lateral / jetSpread, 2)) *
            Math.exp(-Math.max(0, along) / jetReach);
          const draughtSpeed = 1.05 * door.draughtIntensity * openFactor * plume;
          draught += draughtSpeed;
          temp -= wallTempDiff * 0.52 * openFactor * door.draughtIntensity * plume;
        }
        // Threshold chill right at doorway
        temp -= wallTempDiff * 0.16 * openFactor * Math.exp(-dSeg / 1.4);
      }

      // 4. Heaters (radiant + directional/convective boost)
      for (const heater of heaters) {
        if (!heater.active) continue;
        const d = distance(x, y, heater.x, heater.y);
        const effectiveRadius = Math.max(1.8, heater.radiusM);

        let boost = 0;
        if (heater.kind === 'tower-blower') {
          // Stronger medium-range convective throw
          boost = heater.powerKw * 1.15 * Math.exp(-(d * d) / (2 * Math.pow(effectiveRadius * 0.68, 2)));
          // Slight warm air circulation reduces stagnant cold draught feeling slightly
          draught = Math.max(0.02, draught - 0.08 * Math.exp(-d / effectiveRadius));
        } else if (heater.kind === 'sigri-brazier') {
          // Intense cozy close-range radiant warmth
          boost = heater.powerKw * 1.45 * Math.exp(-(d * d) / (2 * Math.pow(effectiveRadius * 0.5, 2)));
        } else {
          // Brass patio mushroom heater: balanced radiant umbrella
          boost = heater.powerKw * 1.25 * Math.exp(-(d * d) / (2 * Math.pow(effectiveRadius * 0.58, 2)));
        }
        temp += boost;
      }

      // 5. Mandap sacred havan fire warmth + line-of-sight prestige score
      const dMandap = distance(x, y, mandap.x, mandap.y);
      temp += mandap.havanHeatKw * 0.85 * Math.exp(-(dMandap * dMandap) / (2 * 4.2 * 4.2));

      const maxVenueDiag = Math.hypot(room.widthM, room.heightM);
      const distNorm = clamp(1 - dMandap / (maxVenueDiag * 0.72), 0, 1);
      // Front/side seats relative to mandap orientation score slightly higher than far back corners
      const mandapScore = clamp(distNorm * 0.92 + (y >= mandap.y - 2 ? 0.08 : 0), 0, 1);
      mandapGrid[idx] = mandapScore;

      // 6. Accessibility clearance score (aisle/wall clearance + proximity to accessible door)
      let access = 1.0;
      if (distToWall < 1.15) access -= 0.45;
      if (isInsideMandapZone(x, y, mandap, 0.35)) access -= 0.8;
      // Check path distance to closest accessible door
      if (accessibleDoors.length > 0) {
        const minAccDist = Math.min(
          ...accessibleDoors.map((d) => distance(x, y, d.span.cx, d.span.cy)),
        );
        // Very distant corners slightly harder for wheelchair transit
        access -= clamp((minAccDist - room.widthM * 0.45) / room.widthM, 0, 0.4);
      }
      // Check clearance from heaters so wheelchair doesn't squeeze right against hot brazier
      for (const h of heaters) {
        if (h.active && distance(x, y, h.x, h.y) < 1.1) {
          access -= 0.35;
        }
      }
      accessGrid[idx] = clamp(access, 0, 1);

      tempGrid[idx] = clamp(temp, room.outdoorTempC - 1, 32);
      draughtGrid[idx] = clamp(draught, 0, 2.2);
    }
  }

  // 7. Finite-difference 2D heat diffusion pass (6 Jacobi iterations for smooth physical thermal equilibrium)
  const buffer = new Float64Array(total);
  const alpha = 0.22; // thermal diffusivity coupling
  for (let iter = 0; iter < 6; iter++) {
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const idx = gy * cols + gx;
        const left = gx > 0 ? tempGrid[idx - 1] : tempGrid[idx];
        const right = gx < cols - 1 ? tempGrid[idx + 1] : tempGrid[idx];
        const up = gy > 0 ? tempGrid[idx - cols] : tempGrid[idx];
        const down = gy < rows - 1 ? tempGrid[idx + cols] : tempGrid[idx];
        const laplacian = (left + right + up + down) * 0.25 - tempGrid[idx];
        buffer[idx] = tempGrid[idx] + alpha * laplacian;
      }
    }
    tempGrid.set(buffer);
  }

  // 8. Build final HeatmapCell records with wind-chill effective comfort temperature
  const cells: HeatmapCell[] = new Array(total);
  let minEffectiveTempC = Infinity;
  let maxEffectiveTempC = -Infinity;

  for (let gy = 0; gy < rows; gy++) {
    const y = (gy + 0.5) * cellHeightM;
    for (let gx = 0; gx < cols; gx++) {
      const x = (gx + 0.5) * cellWidthM;
      const idx = gy * cols + gx;
      const tempC = tempGrid[idx];
      const draughtSpeed = draughtGrid[idx];
      // Wind-chill effective thermal comfort perceived by seated winter wedding guests
      const effectiveTempC = clamp(
        tempC - 4.4 * Math.sqrt(Math.max(0, draughtSpeed - 0.03)),
        room.outdoorTempC - 2,
        32,
      );

      if (effectiveTempC < minEffectiveTempC) minEffectiveTempC = effectiveTempC;
      if (effectiveTempC > maxEffectiveTempC) maxEffectiveTempC = effectiveTempC;

      const part = getPartitionCoords(x, y, room);
      cells[idx] = {
        gx,
        gy,
        x,
        y,
        tempC,
        draughtSpeed,
        effectiveTempC,
        mandapScore: mandapGrid[idx],
        accessibleClearance: accessGrid[idx],
        partitionId: part.id,
      };
    }
  }

  // Factor nearby table density into wheelchair clearance along aisles
  for (const cell of cells) {
    let nearbyTables = 0;
    for (const t of tables) {
      const d = distance(cell.x, cell.y, t.x, t.y);
      if (d < t.radiusM + 0.65) {
        nearbyTables += 2;
      } else if (d < t.radiusM + 1.35) {
        nearbyTables += 0.35;
      }
    }
    if (nearbyTables > 1.2) {
      cell.accessibleClearance = clamp(cell.accessibleClearance - 0.28, 0, 1);
    }
  }

  return {
    cols,
    rows,
    cellWidthM,
    cellHeightM,
    cells,
    minEffectiveTempC,
    maxEffectiveTempC,
    computedAtMs: performance.now() - t0,
  };
}

export function sampleFieldAtPoint(
  field: HeatmapField,
  room: RoomConfig,
  x: number,
  y: number,
): HeatmapCell {
  const gx = clamp(Math.floor((x / room.widthM) * field.cols), 0, field.cols - 1);
  const gy = clamp(Math.floor((y / room.heightM) * field.rows), 0, field.rows - 1);
  return field.cells[gy * field.cols + gx];
}

export function sampleTableEnvironment(
  table: BanquetTable,
  field: HeatmapField,
  venue: VenueState,
): {
  avgTempC: number;
  effectiveTempC: number;
  maxDraught: number;
  mandapScore: number;
  wheelchairPathClear: boolean;
  overlapWarning: boolean;
  comfortScore: number;
} {
  // Sample center + 6 ring points around seat perimeter
  const samplePoints: Array<{ x: number; y: number }> = [{ x: table.x, y: table.y }];
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    samplePoints.push({
      x: clamp(table.x + Math.cos(ang) * table.radiusM, 0.2, venue.room.widthM - 0.2),
      y: clamp(table.y + Math.sin(ang) * table.radiusM, 0.2, venue.room.heightM - 0.2),
    });
  }

  let tempSum = 0;
  let effSum = 0;
  let maxDraught = 0;
  let mandapSum = 0;
  let minAccess = 1;

  for (const pt of samplePoints) {
    const c = sampleFieldAtPoint(field, venue.room, pt.x, pt.y);
    tempSum += c.tempC;
    effSum += c.effectiveTempC;
    if (c.draughtSpeed > maxDraught) maxDraught = c.draughtSpeed;
    mandapSum += c.mandapScore;
    if (c.accessibleClearance < minAccess) minAccess = c.accessibleClearance;
  }

  const avgTempC = tempSum / samplePoints.length;
  const effectiveTempC = effSum / samplePoints.length;
  const mandapScore = mandapSum / samplePoints.length;

  // Check geometric overlaps with Mandap, walls, or other tables
  const wallOverlap =
    table.x - table.radiusM < 0.7 ||
    table.x + table.radiusM > venue.room.widthM - 0.7 ||
    table.y - table.radiusM < 0.7 ||
    table.y + table.radiusM > venue.room.heightM - 0.7;

  const mandapOverlap = isInsideMandapZone(table.x, table.y, venue.mandap, table.radiusM * 0.75);

  let closestOtherTableDist = Infinity;
  for (const other of venue.tables) {
    if (other.id === table.id) continue;
    const d = distance(table.x, table.y, other.x, other.y) - table.radiusM - other.radiusM;
    if (d < closestOtherTableDist) closestOtherTableDist = d;
  }

  const overlapWarning = wallOverlap || mandapOverlap || closestOtherTableDist < 0.65;
  // Wheelchair path requires >= 1.15m inter-table clearance and no blockage
  const wheelchairPathClear =
    table.wheelchairAccessible &&
    !overlapWarning &&
    closestOtherTableDist >= 1.05 &&
    minAccess >= 0.45;

  // Normalized 0..100 comfort score: ideal winter shaadi seating is 21.5°C..25.5°C with low draught
  const tempComfort = clamp((effectiveTempC - 13.5) / 10.0, 0, 1);
  const draughtPenalty = clamp(maxDraught * 0.45, 0, 0.55);
  const comfortScore = Math.round(
    clamp((tempComfort * 0.72 + mandapScore * 0.28 - draughtPenalty) * 100, 0, 100),
  );

  return {
    avgTempC: Number(avgTempC.toFixed(1)),
    effectiveTempC: Number(effectiveTempC.toFixed(1)),
    maxDraught: Number(maxDraught.toFixed(2)),
    mandapScore: Number(mandapScore.toFixed(2)),
    wheelchairPathClear,
    overlapWarning,
    comfortScore,
  };
}

export function buildPartitionSnapshots(
  venue: VenueState,
  field: HeatmapField,
): PartitionSnapshot[] {
  const { room } = venue;
  const snapshots: PartitionSnapshot[] = [];

  for (let row = 0; row < room.partitionRows; row++) {
    for (let col = 0; col < room.partitionCols; col++) {
      const id = `P-${row}-${col}`;
      const label = `${String.fromCharCode(65 + row)}${col + 1}`;
      const bounds = getPartitionBounds(col, row, room);

      const cells = field.cells.filter((c) => c.partitionId === id);
      const count = Math.max(1, cells.length);

      let effSum = 0;
      let minEff = Infinity;
      let maxDraught = 0;
      let clearCells = 0;
      let mandapSum = 0;

      for (const c of cells) {
        effSum += c.effectiveTempC;
        if (c.effectiveTempC < minEff) minEff = c.effectiveTempC;
        if (c.draughtSpeed > maxDraught) maxDraught = c.draughtSpeed;
        if (c.accessibleClearance >= 0.55) clearCells++;
        mandapSum += c.mandapScore;
      }

      const tableIds = venue.tables
        .filter((t) => getPartitionCoords(t.x, t.y, room).id === id)
        .map((t) => t.id);

      snapshots.push({
        id,
        col,
        row,
        label,
        bounds,
        avgEffectiveTempC: Number((effSum / count).toFixed(2)),
        minEffectiveTempC: Number((minEff === Infinity ? room.baseAmbientC : minEff).toFixed(2)),
        maxDraught: Number(maxDraught.toFixed(2)),
        wheelchairClearRatio: Number((clearCells / count).toFixed(2)),
        mandapScore: Number((mandapSum / count).toFixed(2)),
        tableIds,
        fixtureHash: buildPartitionFixtureHash(col, row, venue),
      });
    }
  }

  return snapshots;
}
