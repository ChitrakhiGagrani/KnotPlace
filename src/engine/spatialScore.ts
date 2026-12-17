import { Fixture, Hall, Table, VenueLayout } from '../types/venue';
import {
  computeThermalField,
  DEFAULT_THERMAL_CONFIG,
  sampleTableThermal,
  ThermalConfig,
  ThermalField,
} from './thermalField';

export interface TableSpatialMetrics {
  tableId: string;
  draughtRisk: number; // 0..1
  inDraughtZone: boolean; // draughtRisk >= 0.35
  warmthScore: number; // 0..1
  temperatureC: number; // peak ambient/heated air °C at table
  draughtSpeedMs: number; // peak draught air speed m/s at table
  perceivedTempC: number; // worst-case wind-chill perceived °C at table
  mandapVisibility: number; // 0..1
  noiseLevel: number; // 0..1
  entranceProximity: number; // 0..1
  wheelchairAccessible: boolean;
  minClearanceMeters: number;
}

const MAX_THERMAL_CACHE = 12;
const thermalFieldCache = new Map<string, ThermalField>();
const MAX_METRICS_CACHE = 8;
const metricsCache = new Map<string, Record<string, TableSpatialMetrics>>();

function buildLayoutMetricsSignature(
  layout: VenueLayout,
  config: ThermalConfig
): string {
  const { hall, fixtures, tables } = layout;
  const parts: string[] = [
    `${hall.width}:${hall.length}:${hall.shape}:${hall.cutoutWidth}:${hall.cutoutLength}`,
    `${config.ambientTempC}:${config.outsideTempC}:${config.heaterSourceTempC}:${config.baseDraughtMs}:${config.windMultiplier}`,
  ];
  for (let i = 0; i < fixtures.length; i++) {
    const f = fixtures[i] as Fixture & { enabled?: boolean };
    parts.push(
      `F:${f.id},${f.type},${f.x.toFixed(3)},${f.y.toFixed(3)},${f.width.toFixed(3)},${f.height.toFixed(3)},${f.rotation.toFixed(2)},${f.effectRadius.toFixed(2)},${f.strength ?? 2},${f.enabled !== false ? 1 : 0},${f.isOpen !== false ? 1 : 0}`
    );
  }
  for (let i = 0; i < tables.length; i++) {
    const t = tables[i];
    parts.push(
      `T:${t.id},${t.shape},${t.x.toFixed(3)},${t.y.toFixed(3)},${t.width.toFixed(3)},${t.height.toFixed(3)},${t.rotation.toFixed(2)},${t.capacity}`
    );
  }
  return parts.join('|');
}

function buildThermalSignature(
  hall: Hall,
  fixtures: Fixture[],
  config: ThermalConfig
): string {
  const parts: string[] = [
    `${hall.width}:${hall.length}:${hall.shape}:${hall.cutoutWidth}:${hall.cutoutLength}`,
    `${config.ambientTempC}:${config.outsideTempC}:${config.heaterSourceTempC}:${config.baseDraughtMs}:${config.windMultiplier}`,
  ];
  for (let i = 0; i < fixtures.length; i++) {
    const f = fixtures[i] as Fixture & { enabled?: boolean };
    if (
      f.type !== 'heater' &&
      f.type !== 'door' &&
      f.type !== 'window' &&
      f.type !== 'pillar'
    ) {
      continue;
    }
    parts.push(
      `${f.id},${f.type},${f.x.toFixed(3)},${f.y.toFixed(3)},${f.width.toFixed(3)},${f.height.toFixed(3)},${f.rotation.toFixed(2)},${f.effectRadius.toFixed(2)},${f.strength ?? 2},${f.enabled !== false ? 1 : 0},${f.isOpen !== false ? 1 : 0}`
    );
  }
  return parts.join('|');
}

/**
 * Returns a memoized ThermalField for the layout, recomputing the 56x42 PDE
 * ONLY when hall dimensions/shape or thermal/obstacle fixtures change.
 */
export function getCachedThermalField(
  layout: Pick<VenueLayout, 'hall' | 'fixtures'>,
  partialConfig?: Partial<ThermalConfig>
): ThermalField {
  const config: ThermalConfig = partialConfig
    ? { ...DEFAULT_THERMAL_CONFIG, ...partialConfig }
    : DEFAULT_THERMAL_CONFIG;
  const key = buildThermalSignature(layout.hall, layout.fixtures, config);
  const existing = thermalFieldCache.get(key);
  if (existing) {
    // Refresh LRU order
    thermalFieldCache.delete(key);
    thermalFieldCache.set(key, existing);
    return existing;
  }

  const computed = computeThermalField(layout.hall, layout.fixtures, config);
  if (thermalFieldCache.size >= MAX_THERMAL_CACHE) {
    const oldestKey = thermalFieldCache.keys().next().value;
    if (oldestKey !== undefined) thermalFieldCache.delete(oldestKey);
  }
  thermalFieldCache.set(key, computed);
  return computed;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Returns true if segment AB intersects a circle centered at (cx, cy) with radius r.
 */
function segmentIntersectsCircle(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  r: number
): boolean {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-6) return false;
  let t = ((cx - ax) * abx + (cy - ay) * aby) / lenSq;
  t = Math.max(0.02, Math.min(0.98, t));
  const px = ax + t * abx;
  const py = ay + t * aby;
  const dx = cx - px;
  const dy = cy - py;
  return dx * dx + dy * dy <= r * r;
}

/**
 * Effective radius of a table (outer edge of table top, or physical footprint)
 */
function getTablePhysicalRadius(t: Table): number {
  return t.shape === 'round' ? t.width / 2 : Math.hypot(t.width / 2, t.height / 2);
}

function distancePointToRotatedRect(
  px: number,
  py: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  rotDeg: number
): number {
  const rad = -(rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = px - rx;
  const dy = py - ry;
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  const cx = Math.max(-rw / 2, Math.min(rw / 2, lx));
  const cy = Math.max(-rh / 2, Math.min(rh / 2, ly));
  return Math.hypot(lx - cx, ly - cy);
}

/**
 * Minimum edge-to-edge distance from a table's physical footprint
 * to neighboring solid tables, fixtures, and walls.
 */
function computeTableClearance(
  table: Table,
  tables: Table[],
  fixtures: Fixture[],
  hall: Hall
): number {
  const rSelf = table.shape === 'round' ? table.width / 2 : Math.min(table.width, table.height) / 2;
  let minClear = Math.min(
    table.x - rSelf,
    hall.width - (table.x + rSelf),
    table.y - rSelf,
    hall.length - (table.y + rSelf)
  );

  if (hall.shape === 'l-shaped' && hall.cutoutWidth > 1 && hall.cutoutLength > 1) {
    const cutX = hall.width - Math.min(hall.cutoutWidth, hall.width - 4);
    const cutY = Math.min(hall.cutoutLength, hall.length - 4);
    const cx = Math.max(cutX, Math.min(hall.width, table.x));
    const cy = Math.max(0, Math.min(cutY, table.y));
    const cutDist = Math.hypot(table.x - cx, table.y - cy) - rSelf;
    minClear = Math.min(minClear, cutDist);
  }

  for (const other of tables) {
    if (other.id === table.id) continue;
    const edgeDist =
      other.shape === 'round'
        ? Math.hypot(table.x - other.x, table.y - other.y) - rSelf - other.width / 2
        : distancePointToRotatedRect(
            table.x,
            table.y,
            other.x,
            other.y,
            other.width,
            other.height,
            other.rotation
          ) - rSelf;
    if (edgeDist < minClear) minClear = edgeDist;
  }

  for (const f of fixtures) {
    if (f.type === 'window') continue;
    const edgeDist =
      distancePointToRotatedRect(table.x, table.y, f.x, f.y, f.width, f.height, f.rotation) -
      rSelf;
    if (edgeDist < minClear) minClear = edgeDist;
  }

  return Math.max(0, minClear);
}

/**
 * Pure deterministic spatial evaluation of every table in a VenueLayout.
 */
export function evaluateVenueTables(
  layout: VenueLayout,
  thermalConfig?: Partial<ThermalConfig>
): Record<string, TableSpatialMetrics> {
  const config: ThermalConfig = thermalConfig
    ? { ...DEFAULT_THERMAL_CONFIG, ...thermalConfig }
    : DEFAULT_THERMAL_CONFIG;
  const metricsKey = buildLayoutMetricsSignature(layout, config);
  const cachedMetrics = metricsCache.get(metricsKey);
  if (cachedMetrics) {
    metricsCache.delete(metricsKey);
    metricsCache.set(metricsKey, cachedMetrics);
    return cachedMetrics;
  }

  const { hall, fixtures, tables } = layout;
  const result: Record<string, TableSpatialMetrics> = {};
  const thermalField = getCachedThermalField(layout, config);

  const openings = fixtures.filter((f) => f.type === 'door' || f.type === 'window');
  const mandaps = fixtures.filter((f) => f.type === 'mandap');
  const pillars = fixtures.filter((f) => f.type === 'pillar');
  const djs = fixtures.filter((f) => f.type === 'dj');
  const doors = fixtures.filter((f) => f.type === 'door');

  const hasEntry = openings.some((f) => f.type === 'door') || fixtures.some((f) => f.type === 'exit');
  const maxHallSpan = Math.max(hall.width, hall.length, 10);
  const hallDiag = Math.hypot(hall.width, hall.length) || 10;

  for (const table of tables) {
    // 1 & 2. Sample cached 2D advection-diffusion PDE at table center + 4 perimeter edge points
    const thermal = sampleTableThermal(thermalField, table);
    const speedRisk =
      thermal.draughtMs <= 0.08 ? 0 : clamp01((thermal.draughtMs - 0.08) / 1.15);
    const chillRisk =
      thermal.perceivedTempC >= 14.8
        ? 0
        : clamp01((14.8 - thermal.perceivedTempC) / 3.5) * 0.85;
    const draughtRisk = clamp01(
      Math.max(speedRisk, chillRisk, 0.65 * speedRisk + 0.35 * chillRisk)
    );
    const inDraughtZone = draughtRisk >= 0.35;

    const rawWarmth = clamp01((thermal.tempC - 16.2) / 8.5);
    const warmthScore = clamp01(rawWarmth - 0.35 * draughtRisk);

    // 3. Mandap Visibility (distance + line-of-sight pillar occlusion check)
    let mandapVisibility = 0.6;
    if (mandaps.length > 0) {
      let bestVis = 0;
      for (const m of mandaps) {
        const dist = Math.hypot(table.x - m.x, table.y - m.y);
        let vis = Math.max(0.15, 1 - dist / (maxHallSpan * 0.95));
        let occluded = false;
        for (const p of pillars) {
          const pRad = Math.max(p.width, p.height) / 2 + 0.18;
          if (segmentIntersectsCircle(table.x, table.y, m.x, m.y, p.x, p.y, pRad)) {
            occluded = true;
            break;
          }
        }
        if (occluded) vis *= 0.25;
        if (vis > bestVis) bestVis = vis;
      }
      mandapVisibility = clamp01(bestVis);
    }

    // 4. DJ Noise Level (inverse-distance falloff)
    let rawNoise = 0;
    for (const dj of djs) {
      const dist = Math.hypot(table.x - dj.x, table.y - dj.y);
      const effR = Math.max(2, dj.effectRadius);
      if (dist <= effR * 1.25) {
        const str = 0.75 + ((dj.strength ?? 2) - 1) * 0.25;
        rawNoise += Math.max(0, 1 - dist / (effR * 1.25)) * str;
      }
    }
    const noiseLevel = clamp01(rawNoise);

    // 5. Entrance Proximity (1 = right by nearest door, 0 = farthest corner)
    let entranceProximity = 0.5;
    if (doors.length > 0) {
      let minDoorDist = Infinity;
      for (const d of doors) {
        const dist = Math.hypot(table.x - d.x, table.y - d.y);
        if (dist < minDoorDist) minDoorDist = dist;
      }
      entranceProximity = clamp01(1 - minDoorDist / (hallDiag * 0.85));
    }

    // 6. Wheelchair Accessibility (>= 1.3m clearance to neighboring solid footprints & path to entry)
    const minClearanceMeters = computeTableClearance(table, tables, fixtures, hall);
    const hasDoorSight =
      !hasEntry ||
      openings.some((op) => {
        if (op.type !== 'door') return false;
        return getTablePhysicalRadius(table) > 0 && Math.hypot(table.x - op.x, table.y - op.y) < maxHallSpan * 1.5;
      }) ||
      fixtures.some((f) => f.type === 'exit');

    const wheelchairAccessible = minClearanceMeters >= 1.3 && hasDoorSight;

    result[table.id] = {
      tableId: table.id,
      draughtRisk,
      inDraughtZone,
      warmthScore,
      temperatureC: Number(thermal.tempC.toFixed(1)),
      draughtSpeedMs: Number(thermal.draughtMs.toFixed(2)),
      perceivedTempC: Number(thermal.perceivedTempC.toFixed(1)),
      mandapVisibility,
      noiseLevel,
      entranceProximity,
      wheelchairAccessible,
      minClearanceMeters,
    };
  }

  if (metricsCache.size >= MAX_METRICS_CACHE) {
    const oldest = metricsCache.keys().next().value;
    if (oldest !== undefined) metricsCache.delete(oldest);
  }
  metricsCache.set(metricsKey, result);
  return result;
}
