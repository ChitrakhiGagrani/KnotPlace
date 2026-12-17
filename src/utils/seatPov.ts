import { Fixture, Hall, Table } from '../types/venue';
import type { TableSpatialMetrics } from '../engine/spatialScore';
import { getTableChairTransforms } from './geometry';

export const GUEST_EYE_HEIGHT_M = 1.25;
export const MANDAP_GAZE_HEIGHT_M = 1.35;
export const SEAT_POV_ORBIT_RADIUS_M = 0.35;
export const SEAT_POV_FOV = 58;
export const OVERVIEW_FOV = 44;

export interface SeatPovPose {
  eyePos: [number, number, number];
  orbitTarget: [number, number, number];
  gazePoint: [number, number, number];
  seatIndex: number;
  totalSeats: number;
}

/**
 * Picks the chair around `table` closest to the Shaadi Mandap (or hall center if absent),
 * giving a clear forward view over the room without the table centerpiece blocking the lens.
 */
export function resolveBestSeatIndex(
  table: Table,
  mandap: Fixture | null | undefined,
  hall: Hall
): number {
  const chairs = getTableChairTransforms(table);
  if (chairs.length === 0) return 0;

  const targetX = mandap ? mandap.x : hall.width / 2;
  const targetY = mandap ? mandap.y : hall.length / 2;

  let bestIdx = 0;
  let bestDistSq = Infinity;
  for (let i = 0; i < chairs.length; i++) {
    const dx = chairs[i].x - targetX;
    const dy = chairs[i].y - targetY;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Computes the 3D eye-level camera position (y = 1.25m) at a specific chair around `table`,
 * along with a tight 0.35m look-pivot target facing the Shaadi Mandap so OrbitControls lets
 * the user swivel their head freely in place without leaving the seat.
 */
export function computeSeatPovPose(
  table: Table,
  seatIndex: number | null,
  mandap: Fixture | null | undefined,
  hall: Hall
): SeatPovPose {
  const chairs = getTableChairTransforms(table);
  const totalSeats = Math.max(1, chairs.length);
  const resolvedIdx =
    seatIndex === null
      ? resolveBestSeatIndex(table, mandap, hall)
      : ((seatIndex % totalSeats) + totalSeats) % totalSeats;

  const chair = chairs[resolvedIdx] ?? { x: table.x, y: table.y, rotationRad: 0 };

  // Nudge 0.08m forward from chair center toward table center so eye position sits naturally in front of backrest
  const toTableX = table.x - chair.x;
  const toTableY = table.y - chair.y;
  const toTableLen = Math.hypot(toTableX, toTableY) || 1;
  const nudge = chairs.length > 0 ? 0.08 : 0;

  const eyeWorldX = chair.x + (toTableX / toTableLen) * nudge - hall.width / 2;
  const eyeWorldZ = chair.y + (toTableY / toTableLen) * nudge - hall.length / 2;
  const eyePos: [number, number, number] = [eyeWorldX, GUEST_EYE_HEIGHT_M, eyeWorldZ];

  const gazeX = (mandap ? mandap.x : hall.width / 2) - hall.width / 2;
  const gazeZ = (mandap ? mandap.y : hall.length / 2) - hall.length / 2;
  const gazePoint: [number, number, number] = [gazeX, MANDAP_GAZE_HEIGHT_M, gazeZ];

  const dx = gazePoint[0] - eyePos[0];
  const dy = gazePoint[1] - eyePos[1];
  const dz = gazePoint[2] - eyePos[2];
  const dist = Math.hypot(dx, dy, dz) || 1;

  const orbitTarget: [number, number, number] = [
    eyePos[0] + (dx / dist) * SEAT_POV_ORBIT_RADIUS_M,
    eyePos[1] + (dy / dist) * SEAT_POV_ORBIT_RADIUS_M,
    eyePos[2] + (dz / dist) * SEAT_POV_ORBIT_RADIUS_M,
  ];

  return {
    eyePos,
    orbitTarget,
    gazePoint,
    seatIndex: resolvedIdx,
    totalSeats,
  };
}

/**
 * Finds the table with the lowest Mandap visibility (e.g., occluded by a pillar or L-wall),
 * ideal for demonstrating sightline blockage in First-Person 3D Seat POV.
 */
export function findWorstSightlineTable(
  tables: Table[],
  metricsMap: Record<string, TableSpatialMetrics>
): Table | null {
  if (tables.length === 0) return null;
  let worst = tables[0];
  let worstVis = metricsMap[worst.id]?.mandapVisibility ?? 1;
  for (let i = 1; i < tables.length; i++) {
    const t = tables[i];
    const vis = metricsMap[t.id]?.mandapVisibility ?? 1;
    if (vis < worstVis) {
      worstVis = vis;
      worst = t;
    }
  }
  return worst;
}
