import { Fixture, Hall, Table } from '../types/venue';

export interface ChairTransform {
  x: number; // world-2D meters (0..hall.width)
  y: number; // world-2D meters (0..hall.length)
  rotationRad: number; // radians clockwise in 2D (facing table center)
}

export type SolidCollider =
  | { kind: 'circle'; id: string; x: number; y: number; r: number }
  | {
      kind: 'obb';
      id: string;
      x: number;
      y: number;
      halfW: number;
      halfH: number;
      rotationDeg: number;
    };

export interface OverlapCandidate {
  id: string;
  entityKind: 'table' | 'fixture';
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  shape?: 'round' | 'rect';
  fixtureType?: Fixture['type'];
}

export interface OverlapResult {
  overlaps: boolean;
  hitIds: string[];
}

const COLLISION_EPS = 0.015;

/**
 * Default physical table dimensions (in meters) for a given shape & capacity.
 */
export function getDefaultTableDimensions(
  shape: 'round' | 'rect',
  capacity: number
): { width: number; height: number } {
  if (shape === 'round') {
    const diameter = capacity <= 6 ? 1.5 : capacity <= 8 ? 1.7 : capacity <= 10 ? 1.85 : 2.05;
    return { width: diameter, height: diameter };
  }
  const sideSeats = Math.max(2, Math.ceil((capacity - 2) / 2));
  const width = Math.max(1.8, sideSeats * 0.68);
  const height = 1.05;
  return { width, height };
}

/**
 * Computes exact 2D meter coordinates and inward-facing angles for every chair
 * around a table. Shared identically between the 2D Konva layer and 3D InstancedMesh.
 */
export function getTableChairTransforms(table: Table): ChairTransform[] {
  const chairs: ChairTransform[] = [];
  const cap = Math.max(1, Math.round(table.capacity));
  const tableRad = (table.rotation * Math.PI) / 180;
  const cos = Math.cos(tableRad);
  const sin = Math.sin(tableRad);

  const pushLocal = (lx: number, ly: number, localFacingAngle: number) => {
    const wx = table.x + lx * cos - ly * sin;
    const wy = table.y + lx * sin + ly * cos;
    chairs.push({
      x: wx,
      y: wy,
      rotationRad: tableRad + localFacingAngle,
    });
  };

  if (table.shape === 'round') {
    const r = Math.max(table.width, table.height) / 2;
    const chairDist = r + 0.34;
    for (let i = 0; i < cap; i++) {
      const theta = (i / cap) * Math.PI * 2 - Math.PI / 2;
      const lx = Math.cos(theta) * chairDist;
      const ly = Math.sin(theta) * chairDist;
      pushLocal(lx, ly, theta - Math.PI / 2);
    }
    return chairs;
  }

  const halfW = table.width / 2;
  const halfH = table.height / 2;
  const offset = 0.34;

  const hasEnds = cap >= 7;
  const endSeats = hasEnds ? (cap % 2 === 1 ? 1 : 2) : 0;
  const remaining = cap - endSeats;
  const topCount = Math.ceil(remaining / 2);
  const bottomCount = remaining - topCount;

  for (let i = 0; i < topCount; i++) {
    const frac = topCount === 1 ? 0.5 : (i + 0.5) / topCount;
    const lx = -halfW + frac * table.width;
    pushLocal(lx, -(halfH + offset), Math.PI);
  }

  for (let i = 0; i < bottomCount; i++) {
    const frac = bottomCount === 1 ? 0.5 : (i + 0.5) / bottomCount;
    const lx = -halfW + frac * table.width;
    pushLocal(lx, halfH + offset, 0);
  }

  if (endSeats >= 1) {
    pushLocal(-(halfW + offset), 0, Math.PI / 2);
  }
  if (endSeats === 2) {
    pushLocal(halfW + offset, 0, -Math.PI / 2);
  }

  return chairs;
}

/**
 * Returns the clockwise polygon vertices (in meters) for the hall perimeter.
 */
export function getHallPolygon(hall: Hall): Array<{ x: number; y: number }> {
  if (hall.shape === 'l-shaped' && hall.cutoutWidth > 1 && hall.cutoutLength > 1) {
    const cw = Math.min(hall.cutoutWidth, hall.width - 4);
    const cl = Math.min(hall.cutoutLength, hall.length - 4);
    return [
      { x: 0, y: 0 },
      { x: hall.width - cw, y: 0 },
      { x: hall.width - cw, y: cl },
      { x: hall.width, y: cl },
      { x: hall.width, y: hall.length },
      { x: 0, y: hall.length },
    ];
  }
  return [
    { x: 0, y: 0 },
    { x: hall.width, y: 0 },
    { x: hall.width, y: hall.length },
    { x: 0, y: hall.length },
  ];
}

/**
 * Checks whether a point (x, y) in meters lies inside the hall boundary.
 */
export function isPointInsideHall(x: number, y: number, hall: Hall): boolean {
  if (x < 0 || y < 0 || x > hall.width || y > hall.length) return false;
  if (hall.shape === 'l-shaped') {
    const cw = Math.min(hall.cutoutWidth, hall.width - 4);
    const cl = Math.min(hall.cutoutLength, hall.length - 4);
    if (x > hall.width - cw && y < cl) return false;
  }
  return true;
}

/**
 * Returns the 4 rotated corner points (in meters) for an oriented rectangle.
 */
export function getRotatedCorners(
  x: number,
  y: number,
  width: number,
  height: number,
  rotationDeg: number
): Array<{ x: number; y: number }> {
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hw = width / 2;
  const hh = height / 2;

  const local: Array<[number, number]> = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ];
  return local.map(([lx, ly]) => ({
    x: x + lx * cos - ly * sin,
    y: y + lx * sin + ly * cos,
  }));
}

/**
 * Clamps an item (table or fixture) so all 4 rotated corners (or circle radius)
 * stay strictly inside getHallPolygon(hall).
 */
export function clampItemToHall(
  item: {
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: number;
    shape?: 'round' | 'rect';
    entityKind?: 'table' | 'fixture';
    fixtureType?: Fixture['type'];
  },
  hall: Hall
): { x: number; y: number } {
  const isRound = item.shape === 'round';
  const chairPad = item.entityKind === 'table' ? 0.45 : 0;

  let x = item.x;
  let y = item.y;

  const cw =
    hall.shape === 'l-shaped' && hall.cutoutWidth > 1 && hall.cutoutLength > 1
      ? Math.min(hall.cutoutWidth, hall.width - 4)
      : 0;
  const cl =
    hall.shape === 'l-shaped' && hall.cutoutWidth > 1 && hall.cutoutLength > 1
      ? Math.min(hall.cutoutLength, hall.length - 4)
      : 0;
  const cutX = hall.width - cw;
  const cutY = cl;

  if (isRound) {
    const r = item.width / 2 + chairPad + 0.02;
    x = Math.max(r, Math.min(hall.width - r, x));
    y = Math.max(r, Math.min(hall.length - r, y));

    if (cw > 0 && cl > 0) {
      // Check circle overlap with top-right cutout rect [cutX, hall.width] x [0, cutY]
      const closestX = Math.max(cutX, Math.min(hall.width, x));
      const closestY = Math.max(0, Math.min(cutY, y));
      const dx = x - closestX;
      const dy = y - closestY;
      const distSq = dx * dx + dy * dy;
      if (distSq < r * r) {
        if (x >= cutX && y <= cutY) {
          // Deep inside cutout: push along shortest exit
          const pushLeft = x - cutX + r;
          const pushDown = cutY - y + r;
          if (pushLeft <= pushDown) x -= pushLeft;
          else y += pushDown;
        } else {
          const dist = Math.sqrt(distSq) || 0.001;
          x += (dx / dist) * (r - dist);
          y += (dy / dist) * (r - dist);
        }
        x = Math.max(r, Math.min(hall.width - r, x));
        y = Math.max(r, Math.min(hall.length - r, y));
      }
    }
    return { x, y };
  }

  // Oriented rectangle: test all 4 rotated corners
  const pad = chairPad * 2 + 0.02;
  const w = item.width + pad;
  const h = item.height + pad;
  const rad = (item.rotation * Math.PI) / 180;
  const absCos = Math.abs(Math.cos(rad));
  const absSin = Math.abs(Math.sin(rad));
  const halfExtX = (w * absCos + h * absSin) / 2;
  const halfExtY = (w * absSin + h * absCos) / 2;

  const clampOuter = () => {
    x = Math.max(halfExtX, Math.min(hall.width - halfExtX, x));
    y = Math.max(halfExtY, Math.min(hall.length - halfExtY, y));
  };

  clampOuter();

  if (cw > 0 && cl > 0) {
    // Check all 4 rotated corners against top-right cutout (cx > cutX && cy < cutY)
    const corners = getRotatedCorners(x, y, w, h, item.rotation);
    let maxPenX = 0;
    let maxPenY = 0;
    for (const c of corners) {
      if (c.x > cutX && c.y < cutY) {
        maxPenX = Math.max(maxPenX, c.x - cutX);
        maxPenY = Math.max(maxPenY, cutY - c.y);
      }
    }
    if (maxPenX > 0 && maxPenY > 0) {
      if (maxPenX <= maxPenY) x -= maxPenX;
      else y += maxPenY;
      clampOuter();
    }
  }

  return { x, y };
}

/**
 * Builds the solid collision footprint for a table or fixture.
 * Environmental radii (heat rings, draught zones, acoustic arcs) are ignored.
 */
export function buildSolidCollider(
  item: OverlapCandidate,
  hall: Hall
): SolidCollider {
  if (item.entityKind === 'table') {
    if (item.shape === 'round') {
      return {
        kind: 'circle',
        id: item.id,
        x: item.x,
        y: item.y,
        r: item.width / 2 + 0.55,
      };
    }
    return {
      kind: 'obb',
      id: item.id,
      x: item.x,
      y: item.y,
      halfW: (item.width + 1.1) / 2,
      halfH: (item.height + 1.1) / 2,
      rotationDeg: item.rotation,
    };
  }

  // Door reserves an inward door-swing clearance zone (doorWidth x 1.2m projecting inside hall)
  if (item.fixtureType === 'door') {
    const span = Math.max(item.width, item.height);
    const thick = Math.min(item.width, item.height);
    const baseAngle = item.height > item.width ? item.rotation + 90 : item.rotation;
    const rad = (baseAngle * Math.PI) / 180;
    // Perpendicular unit normal to door span
    const nx = -Math.sin(rad);
    const ny = Math.cos(rad);

    // Choose direction pointing into the hall interior
    const hallCenterX = hall.width / 2;
    const hallCenterY = hall.length / 2;
    const p1x = item.x + nx * 0.8;
    const p1y = item.y + ny * 0.8;
    const p2x = item.x - nx * 0.8;
    const p2y = item.y - ny * 0.8;
    const in1 = isPointInsideHall(p1x, p1y, hall);
    const in2 = isPointInsideHall(p2x, p2y, hall);
    const d1 = (p1x - hallCenterX) ** 2 + (p1y - hallCenterY) ** 2;
    const d2 = (p2x - hallCenterX) ** 2 + (p2y - hallCenterY) ** 2;
    const sign = in1 && !in2 ? 1 : !in1 && in2 ? -1 : d1 <= d2 ? 1 : -1;

    const clearanceDepth = 1.2;
    const shift = clearanceDepth / 2 - thick / 2;
    return {
      kind: 'obb',
      id: item.id,
      x: item.x + sign * nx * shift,
      y: item.y + sign * ny * shift,
      halfW: span / 2,
      halfH: clearanceDepth / 2,
      rotationDeg: baseAngle,
    };
  }

  // Standard physical fixture footprint + 0.15m margin
  const margin = 0.15;
  return {
    kind: 'obb',
    id: item.id,
    x: item.x,
    y: item.y,
    halfW: (item.width + margin * 2) / 2,
    halfH: (item.height + margin * 2) / 2,
    rotationDeg: item.rotation,
  };
}

function circleVsCircle(
  ax: number,
  ay: number,
  ar: number,
  bx: number,
  by: number,
  br: number
): boolean {
  const dx = ax - bx;
  const dy = ay - by;
  const minDist = ar + br - COLLISION_EPS;
  return minDist > 0 && dx * dx + dy * dy < minDist * minDist;
}

function circleVsObb(
  cx: number,
  cy: number,
  cr: number,
  obb: Extract<SolidCollider, { kind: 'obb' }>
): boolean {
  const rad = -(obb.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = cx - obb.x;
  const dy = cy - obb.y;
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;

  const clampedX = Math.max(-obb.halfW, Math.min(obb.halfW, lx));
  const clampedY = Math.max(-obb.halfH, Math.min(obb.halfH, ly));
  const distX = lx - clampedX;
  const distY = ly - clampedY;
  const rAdj = Math.max(0, cr - COLLISION_EPS);
  return distX * distX + distY * distY < rAdj * rAdj;
}

function obbVsObb(
  a: Extract<SolidCollider, { kind: 'obb' }>,
  b: Extract<SolidCollider, { kind: 'obb' }>
): boolean {
  const aRad = (a.rotationDeg * Math.PI) / 180;
  const bRad = (b.rotationDeg * Math.PI) / 180;

  const axes: Array<[number, number]> = [
    [Math.cos(aRad), Math.sin(aRad)],
    [-Math.sin(aRad), Math.cos(aRad)],
    [Math.cos(bRad), Math.sin(bRad)],
    [-Math.sin(bRad), Math.cos(bRad)],
  ];

  const aAxes: Array<[number, number]> = [axes[0], axes[1]];
  const bAxes: Array<[number, number]> = [axes[2], axes[3]];
  const tx = b.x - a.x;
  const ty = b.y - a.y;

  for (const [ax, ay] of axes) {
    const dist = Math.abs(tx * ax + ty * ay);
    const projA =
      a.halfW * Math.abs(aAxes[0][0] * ax + aAxes[0][1] * ay) +
      a.halfH * Math.abs(aAxes[1][0] * ax + aAxes[1][1] * ay);
    const projB =
      b.halfW * Math.abs(bAxes[0][0] * ax + bAxes[0][1] * ay) +
      b.halfH * Math.abs(bAxes[1][0] * ax + bAxes[1][1] * ay);

    if (dist >= projA + projB - COLLISION_EPS) {
      return false; // Separating axis found
    }
  }
  return true;
}

export function collidersIntersect(a: SolidCollider, b: SolidCollider): boolean {
  if (a.kind === 'circle' && b.kind === 'circle') {
    return circleVsCircle(a.x, a.y, a.r, b.x, b.y, b.r);
  }
  if (a.kind === 'circle' && b.kind === 'obb') {
    return circleVsObb(a.x, a.y, a.r, b);
  }
  if (a.kind === 'obb' && b.kind === 'circle') {
    return circleVsObb(b.x, b.y, b.r, a);
  }
  if (a.kind === 'obb' && b.kind === 'obb') {
    return obbVsObb(a, b);
  }
  return false;
}

export function tableToCandidate(t: Table): OverlapCandidate {
  return {
    id: t.id,
    entityKind: 'table',
    x: t.x,
    y: t.y,
    width: t.width,
    height: t.height,
    rotation: t.rotation,
    shape: t.shape,
  };
}

export function fixtureToCandidate(f: Fixture): OverlapCandidate {
  return {
    id: f.id,
    entityKind: 'fixture',
    x: f.x,
    y: f.y,
    width: f.width,
    height: f.height,
    rotation: f.rotation,
    fixtureType: f.type,
  };
}

/**
 * Checks whether a candidate table or fixture overlaps any other solid table
 * or fixture in the hall (ignoring environmental heat/draught/acoustic radii).
 */
export function checkOverlap(
  candidate: OverlapCandidate,
  tables: Table[],
  fixtures: Fixture[],
  hall: Hall,
  ignoreIds: Set<string> = new Set()
): OverlapResult {
  const candCollider = buildSolidCollider(candidate, hall);
  const hitIds: string[] = [];

  for (const t of tables) {
    if (t.id === candidate.id || ignoreIds.has(t.id)) continue;
    const other = buildSolidCollider(tableToCandidate(t), hall);
    if (collidersIntersect(candCollider, other)) {
      hitIds.push(t.id);
    }
  }

  for (const f of fixtures) {
    if (f.id === candidate.id || ignoreIds.has(f.id)) continue;
    const other = buildSolidCollider(fixtureToCandidate(f), hall);
    if (collidersIntersect(candCollider, other)) {
      hitIds.push(f.id);
    }
  }

  return { overlaps: hitIds.length > 0, hitIds };
}

/**
 * Searches concentric grid offsets up to maxRadius (default 1.5m) for the nearest
 * valid hall-clamped, non-overlapping coordinate. Returns null if none exists.
 */
export function findNearestValidPosition(
  candidate: OverlapCandidate,
  tables: Table[],
  fixtures: Fixture[],
  hall: Hall,
  ignoreIds: Set<string> = new Set(),
  step = 0.5,
  maxRadius = 1.5
): { x: number; y: number } | null {
  const clampedStart = clampItemToHall(candidate, hall);
  const startCand = { ...candidate, x: clampedStart.x, y: clampedStart.y };
  if (!checkOverlap(startCand, tables, fixtures, hall, ignoreIds).overlaps) {
    return clampedStart;
  }

  const offsets: Array<{ dx: number; dy: number; distSq: number }> = [];
  const searchStep = Math.max(0.25, Math.min(step, 0.5));
  const steps = Math.ceil(maxRadius / searchStep);

  for (let ix = -steps; ix <= steps; ix++) {
    for (let iy = -steps; iy <= steps; iy++) {
      if (ix === 0 && iy === 0) continue;
      const dx = ix * searchStep;
      const dy = iy * searchStep;
      const distSq = dx * dx + dy * dy;
      if (distSq <= maxRadius * maxRadius + 0.001) {
        offsets.push({ dx, dy, distSq });
      }
    }
  }

  offsets.sort((a, b) => a.distSq - b.distSq);

  for (const off of offsets) {
    const trialRaw = {
      ...candidate,
      x: candidate.x + off.dx,
      y: candidate.y + off.dy,
    };
    const clamped = clampItemToHall(trialRaw, hall);
    const trial = { ...trialRaw, x: clamped.x, y: clamped.y };
    if (!checkOverlap(trial, tables, fixtures, hall, ignoreIds).overlaps) {
      return clamped;
    }
  }

  return null;
}

/**
 * Computes the unit normal pointing into the hall interior for a door or window fixture.
 */
export function getOpeningInwardNormal(
  f: Fixture,
  hall: Hall
): { nx: number; ny: number } {
  const baseAngle = f.height > f.width ? f.rotation + 90 : f.rotation;
  const rad = (baseAngle * Math.PI) / 180;
  const nx = -Math.sin(rad);
  const ny = Math.cos(rad);

  const hallCx = hall.width / 2;
  const hallCy = hall.length / 2;
  const p1x = f.x + nx * 0.8;
  const p1y = f.y + ny * 0.8;
  const p2x = f.x - nx * 0.8;
  const p2y = f.y - ny * 0.8;
  const in1 = isPointInsideHall(p1x, p1y, hall);
  const in2 = isPointInsideHall(p2x, p2y, hall);
  const d1 = (p1x - hallCx) ** 2 + (p1y - hallCy) ** 2;
  const d2 = (p2x - hallCx) ** 2 + (p2y - hallCy) ** 2;
  const sign = in1 && !in2 ? 1 : !in1 && in2 ? -1 : d1 <= d2 ? 1 : -1;

  return { nx: sign * nx, ny: sign * ny };
}
