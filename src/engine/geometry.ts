import type {
  BanquetTable,
  DoorFixture,
  MandapConfig,
  RoomConfig,
  VenueState,
  WallEdge,
  WindowFixture,
} from '../types/venue';

export interface WallSpan {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  cx: number;
  cy: number;
  /** Unit vector pointing inward into the room */
  inwardNx: number;
  inwardNy: number;
  lengthM: number;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

export function getWallSpan(
  edge: WallEdge,
  offsetRatio: number,
  widthM: number,
  room: RoomConfig,
): WallSpan {
  const clampedRatio = clamp(offsetRatio, 0.06, 0.94);
  const half = widthM / 2;

  switch (edge) {
    case 'north': {
      const cx = clamp(clampedRatio * room.widthM, half + 0.4, room.widthM - half - 0.4);
      return {
        x1: cx - half,
        y1: 0,
        x2: cx + half,
        y2: 0,
        cx,
        cy: 0,
        inwardNx: 0,
        inwardNy: 1,
        lengthM: widthM,
      };
    }
    case 'south': {
      const cx = clamp(clampedRatio * room.widthM, half + 0.4, room.widthM - half - 0.4);
      return {
        x1: cx - half,
        y1: room.heightM,
        x2: cx + half,
        y2: room.heightM,
        cx,
        cy: room.heightM,
        inwardNx: 0,
        inwardNy: -1,
        lengthM: widthM,
      };
    }
    case 'west': {
      const cy = clamp(clampedRatio * room.heightM, half + 0.4, room.heightM - half - 0.4);
      return {
        x1: 0,
        y1: cy - half,
        x2: 0,
        y2: cy + half,
        cx: 0,
        cy,
        inwardNx: 1,
        inwardNy: 0,
        lengthM: widthM,
      };
    }
    case 'east': {
      const cy = clamp(clampedRatio * room.heightM, half + 0.4, room.heightM - half - 0.4);
      return {
        x1: room.widthM,
        y1: cy - half,
        x2: room.widthM,
        y2: cy + half,
        cx: room.widthM,
        cy,
        inwardNx: -1,
        inwardNy: 0,
        lengthM: widthM,
      };
    }
  }
}

export function snapPointToWall(
  x: number,
  y: number,
  room: RoomConfig,
): { edge: WallEdge; offsetRatio: number } {
  const distNorth = y;
  const distSouth = room.heightM - y;
  const distWest = x;
  const distEast = room.widthM - x;
  const minD = Math.min(distNorth, distSouth, distWest, distEast);

  if (minD === distNorth) {
    return { edge: 'north', offsetRatio: clamp(x / room.widthM, 0.08, 0.92) };
  }
  if (minD === distSouth) {
    return { edge: 'south', offsetRatio: clamp(x / room.widthM, 0.08, 0.92) };
  }
  if (minD === distWest) {
    return { edge: 'west', offsetRatio: clamp(y / room.heightM, 0.08, 0.92) };
  }
  return { edge: 'east', offsetRatio: clamp(y / room.heightM, 0.08, 0.92) };
}

export function getPartitionCoords(
  x: number,
  y: number,
  room: RoomConfig,
): { col: number; row: number; id: string; label: string } {
  const col = clamp(
    Math.floor((x / Math.max(1, room.widthM)) * room.partitionCols),
    0,
    room.partitionCols - 1,
  );
  const row = clamp(
    Math.floor((y / Math.max(1, room.heightM)) * room.partitionRows),
    0,
    room.partitionRows - 1,
  );
  const rowLetter = String.fromCharCode(65 + row);
  return {
    col,
    row,
    id: `P-${row}-${col}`,
    label: `${rowLetter}${col + 1}`,
  };
}

export function getPartitionBounds(
  col: number,
  row: number,
  room: RoomConfig,
): { x0: number; y0: number; x1: number; y1: number } {
  const pw = room.widthM / room.partitionCols;
  const ph = room.heightM / room.partitionRows;
  return {
    x0: col * pw,
    y0: row * ph,
    x1: (col + 1) * pw,
    y1: (row + 1) * ph,
  };
}

export function pointToSegmentDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-9) return Math.hypot(px - x1, py - y1);
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY);
}

export function isInsideMandapZone(
  x: number,
  y: number,
  mandap: MandapConfig,
  extraMarginM = 0,
): boolean {
  const halfW = mandap.widthM / 2 + mandap.clearRadiusM + extraMarginM;
  const halfH = mandap.heightM / 2 + mandap.clearRadiusM + extraMarginM;
  return Math.abs(x - mandap.x) < halfW && Math.abs(y - mandap.y) < halfH;
}

export function isNearDoorClearance(
  x: number,
  y: number,
  doors: DoorFixture[],
  room: RoomConfig,
  marginM: number,
): boolean {
  for (const door of doors) {
    const span = getWallSpan(door.edge, door.offsetRatio, door.widthM, room);
    const d = pointToSegmentDistance(x, y, span.x1, span.y1, span.x2, span.y2);
    if (d < marginM) return true;
  }
  return false;
}

/**
 * Generates an obstacle-aware, wheelchair-corridor-ready banquet table layout
 * sized for 400+ guests (default 42 tables * 10 seats = 420 seats, leaving room for
 * last-minute RSVPs without immediate overcrowding).
 */
export function generateTablesForRoom(
  room: RoomConfig,
  mandap: MandapConfig,
  doors: DoorFixture[],
  targetTableCount = 42,
): BanquetTable[] {
  const tableRadius = 1.05;
  const marginWall = 2.05;
  const usableW = Math.max(6, room.widthM - marginWall * 2);
  const usableH = Math.max(6, room.heightM - marginWall * 2);

  // Determine candidate grid spacing dense enough to fit targetTableCount after Mandap/aisle exclusion
  const minSpacing = 3.25;
  const maxCols = Math.max(3, Math.floor(usableW / minSpacing) + 1);
  const maxRows = Math.max(3, Math.floor(usableH / minSpacing) + 1);

  const candidates: Array<{ x: number; y: number; distToMandap: number; aisleBonus: boolean }> = [];

  for (let r = 0; r < maxRows; r++) {
    const y = marginWall + (maxRows === 1 ? usableH / 2 : (r / (maxRows - 1)) * usableH);
    for (let c = 0; c < maxCols; c++) {
      const x = marginWall + (maxCols === 1 ? usableW / 2 : (c / (maxCols - 1)) * usableW);

      // Leave ceremonial central aisle to Mandap from south entrance
      const inCenterAisle =
        Math.abs(x - mandap.x) < 1.35 && y > mandap.y + mandap.heightM / 2;

      if (inCenterAisle) continue;
      if (isInsideMandapZone(x, y, mandap, tableRadius + 0.45)) continue;
      if (isNearDoorClearance(x, y, doors, room, tableRadius + 1.5)) continue;

      const distToMandap = distance(x, y, mandap.x, mandap.y);
      const nearCenterAisle = Math.abs(x - mandap.x) < 4.5 || Math.abs(y - mandap.y) < 3.8;

      candidates.push({
        x: Number(x.toFixed(2)),
        y: Number(y.toFixed(2)),
        distToMandap,
        aisleBonus: nearCenterAisle,
      });
    }
  }

  // Sort candidates radially around Mandap & evenly distributed, preferring clear sightlines
  // If we have more candidates than targetTableCount, sample evenly across the room
  let chosen = candidates;
  if (candidates.length > targetTableCount) {
    // Score each candidate: keep inner-ring & balanced spread
    const step = candidates.length / targetTableCount;
    chosen = [];
    for (let i = 0; i < targetTableCount; i++) {
      chosen.push(candidates[Math.min(candidates.length - 1, Math.floor(i * step))]);
    }
  }

  // Order tables by proximity to Mandap so Table 1..N numbering feels natural like a real venue
  chosen.sort((a, b) => a.distToMandap - b.distToMandap);

  return chosen.map((pos, idx) => {
    const number = idx + 1;
    // Every ~3rd table or aisle-adjacent table is wheelchair-accessible with wider chair spacing
    const nearAccessibleDoor = doors.some((door) => {
      if (!door.accessible) return false;
      const span = getWallSpan(door.edge, door.offsetRatio, door.widthM, room);
      return distance(pos.x, pos.y, span.cx, span.cy) < room.widthM * 0.55;
    });
    const wheelchairAccessible = pos.aisleBonus || nearAccessibleDoor || idx % 3 === 0;
    const partition = getPartitionCoords(pos.x, pos.y, room);
    return {
      id: `T-${number}`,
      number,
      label: `Table ${number}`,
      x: pos.x,
      y: pos.y,
      radiusM: tableRadius,
      capacity: 10,
      wheelchairSlots: wheelchairAccessible ? 2 : 0,
      wheelchairAccessible,
      locked: false,
      partitionId: partition.id,
    };
  });
}

export function updateTablePartitions(venue: VenueState): BanquetTable[] {
  return venue.tables.map((table) => ({
    ...table,
    partitionId: getPartitionCoords(table.x, table.y, venue.room).id,
  }));
}

export function buildPartitionFixtureHash(
  col: number,
  row: number,
  venue: VenueState,
): string {
  const b = getPartitionBounds(col, row, venue.room);
  const pad = 4.5; // fixtures within 4.5m affect thermal boundary of partition

  const heaters = venue.heaters
    .filter((h) => h.x >= b.x0 - pad && h.x <= b.x1 + pad && h.y >= b.y0 - pad && h.y <= b.y1 + pad)
    .map((h) => `${h.id}:${h.x.toFixed(1)},${h.y.toFixed(1)},${h.powerKw},${h.active}`)
    .join('|');

  const doors = venue.doors
    .map((d) => ({ d, span: getWallSpan(d.edge, d.offsetRatio, d.widthM, venue.room) }))
    .filter(
      ({ span }) =>
        span.cx >= b.x0 - pad &&
        span.cx <= b.x1 + pad &&
        span.cy >= b.y0 - pad &&
        span.cy <= b.y1 + pad,
    )
    .map(({ d }) => `${d.id}:${d.edge},${d.offsetRatio.toFixed(2)},${d.isOpen},${d.draughtIntensity}`)
    .join('|');

  const windows = venue.windows
    .map((w) => ({ w, span: getWallSpan(w.edge, w.offsetRatio, w.widthM, venue.room) }))
    .filter(
      ({ span }) =>
        span.cx >= b.x0 - pad &&
        span.cx <= b.x1 + pad &&
        span.cy >= b.y0 - pad &&
        span.cy <= b.y1 + pad,
    )
    .map(({ w }) => `${w.id}:${w.edge},${w.offsetRatio.toFixed(2)},${w.drafty},${w.chillFactor}`)
    .join('|');

  const tables = venue.tables
    .filter((t) => {
      const p = getPartitionCoords(t.x, t.y, venue.room);
      return p.col === col && p.row === row;
    })
    .map((t) => `${t.id}:${t.x.toFixed(1)},${t.y.toFixed(1)},${t.wheelchairAccessible}`)
    .join('|');

  return `${venue.room.widthM}x${venue.room.heightM}|${venue.room.outdoorTempC}|M:${venue.mandap.x.toFixed(1)},${venue.mandap.y.toFixed(1)}|H:${heaters}|D:${doors}|W:${windows}|T:${tables}`;
}

export function serializeDoorOrWindowSummary(fixture: DoorFixture | WindowFixture): string {
  return `${fixture.label} (${fixture.edge} wall)`;
}
