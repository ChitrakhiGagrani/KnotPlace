import { Fixture, Hall, Table } from '../types/venue';
import { getOpeningInwardNormal, isPointInsideHall } from '../utils/geometry';

export interface ThermalConfig {
  ambientTempC: number;
  outsideTempC: number;
  heaterSourceTempC: number;
  baseDraughtMs: number;
  windMultiplier: number;
}

export const DEFAULT_THERMAL_CONFIG: ThermalConfig = {
  ambientTempC: 16.0,
  outsideTempC: 7.0,
  heaterSourceTempC: 34.0,
  baseDraughtMs: 1.8,
  windMultiplier: 1.0,
};

export interface ThermalField {
  cols: number;
  rows: number;
  hallWidth: number;
  hallLength: number;
  cellW: number;
  cellH: number;
  mask: Uint8Array;
  pillarMask: Uint8Array;
  vx: Float32Array;
  vy: Float32Array;
  draughtSpeedMs: Float32Array;
  tempC: Float32Array;
  perceivedTempC: Float32Array;
  config: ThermalConfig;
  computeTimeMs: number;
}

export interface ThermalSample {
  tempC: number;
  draughtMs: number;
  perceivedTempC: number;
}

type OptionalEnabledFixture = Fixture & { enabled?: boolean };

const GRID_COLS = 56;
const GRID_ROWS = 42;
const GRID_TOTAL = GRID_COLS * GRID_ROWS;
const JACOBI_ITERS = 40;
const HEAT_LOSS_DECAY = 0.035;

// Reusable internal scratch buffers (zero GC churn on PDE recompute)
const SCRATCH_TEMP_B = new Float32Array(GRID_TOTAL);
const SCRATCH_HEATER_TARGET = new Float32Array(GRID_TOTAL);
const SCRATCH_HEATER_FORCE = new Float32Array(GRID_TOTAL);
const SCRATCH_RAD_SOURCE = new Float32Array(GRID_TOTAL);
const SCRATCH_INLET_FORCE = new Float32Array(GRID_TOTAL);

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function isPointInsideRotatedPillarPre(
  px: number,
  py: number,
  cx: number,
  cy: number,
  cos: number,
  sin: number,
  minHalfW: number,
  minHalfH: number
): boolean {
  const dx = px - cx;
  const dy = py - cy;
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  return Math.abs(lx) <= minHalfW && Math.abs(ly) <= minHalfH;
}

function segmentNearAnyPillar(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  pillars: Fixture[]
): boolean {
  const abx = x1 - x0;
  const aby = y1 - y0;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-6) return false;
  for (let i = 0; i < pillars.length; i++) {
    const p = pillars[i];
    const r = Math.max(p.width, p.height) * 0.6 + 0.45;
    let t = ((p.x - x0) * abx + (p.y - y0) * aby) / lenSq;
    if (t < 0.05) t = 0.05;
    else if (t > 0.98) t = 0.98;
    const dx = x0 + t * abx - p.x;
    const dy = y0 + t * aby - p.y;
    if (dx * dx + dy * dy <= r * r) return true;
  }
  return false;
}

/**
 * Ray-march from (x0, y0) toward (x1, y1) checking whether intermediate air cells
 * hit a pillar or exterior L-wall cutout. Returns an attenuation factor in (0, 1].
 */
function traceObstacleOcclusion(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  cols: number,
  rows: number,
  cellW: number,
  cellH: number,
  mask: Uint8Array,
  pillarMask: Uint8Array,
  skipWalls = false
): number {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const stepLen = Math.min(cellW, cellH) * 0.65;
  const steps = Math.max(2, Math.ceil(dist / Math.max(0.15, stepLen)));
  let hits = 0;

  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    if (t < 0.08 || t > 0.96) continue;
    const sx = x0 + (x1 - x0) * t;
    const sy = y0 + (y1 - y0) * t;
    const c = Math.max(0, Math.min(cols - 1, Math.floor(sx / cellW)));
    const r = Math.max(0, Math.min(rows - 1, Math.floor(sy / cellH)));
    const idx = r * cols + c;
    if (pillarMask[idx] === 1) {
      hits++;
    } else if (!skipWalls && t > 0.18 && mask[idx] === 0) {
      hits++;
    }
  }

  if (hits === 0) return 1.0;
  return hits === 1 ? 0.14 : 0.05;
}

/**
 * Computes a steady-state 2D advection-diffusion thermal & draught field
 * over a 56x42 grid matching the rectangular or L-shaped hall and pillars.
 */
export function computeThermalField(
  hall: Hall,
  fixtures: Fixture[],
  partialConfig?: Partial<ThermalConfig>
): ThermalField {
  const tStart = nowMs();
  const config: ThermalConfig = { ...DEFAULT_THERMAL_CONFIG, ...partialConfig };

  const cols = GRID_COLS;
  const rows = GRID_ROWS;
  const total = GRID_TOTAL;
  const hallWidth = Math.max(4, hall.width);
  const hallLength = Math.max(4, hall.length);
  const cellW = hallWidth / cols;
  const cellH = hallLength / rows;

  const mask = new Uint8Array(total);
  const pillarMask = new Uint8Array(total);
  const vx = new Float32Array(total);
  const vy = new Float32Array(total);
  const draughtSpeedMs = new Float32Array(total);
  const tempA = new Float32Array(total);
  const tempB = SCRATCH_TEMP_B;
  const perceivedTempC = new Float32Array(total);

  const heaterTarget = SCRATCH_HEATER_TARGET;
  const heaterForce = SCRATCH_HEATER_FORCE;
  const radSource = SCRATCH_RAD_SOURCE;
  const inletForce = SCRATCH_INLET_FORCE;
  tempB.fill(0);
  heaterTarget.fill(0);
  heaterForce.fill(0);
  radSource.fill(0);
  inletForce.fill(0);

  const pillars = fixtures.filter((f) => f.type === 'pillar');
  const heaters = fixtures.filter(
    (f) => f.type === 'heater' && (f as OptionalEnabledFixture).enabled !== false
  );
  const openings = fixtures.filter(
    (f) =>
      (f.type === 'door' || f.type === 'window') &&
      (f as OptionalEnabledFixture).enabled !== false &&
      f.isOpen !== false
  );
  const closedOpenings = fixtures.filter(
    (f) =>
      (f.type === 'door' || f.type === 'window') &&
      (f as OptionalEnabledFixture).enabled !== false &&
      f.isOpen === false
  );
  const hasObstaclesForOpenings = pillars.length > 0;
  const hasObstaclesForHeaters = pillars.length > 0 || hall.shape === 'l-shaped';

  const pillarPre = pillars.map((p) => {
    const rad = -(p.rotation * Math.PI) / 180;
    return {
      x: p.x,
      y: p.y,
      cos: Math.cos(rad),
      sin: Math.sin(rad),
      hw: Math.max(p.width / 2, cellW * 0.52),
      hh: Math.max(p.height / 2, cellH * 0.52),
    };
  });

  // 1. Domain mask (L-shaped interior & Neumann zero-flux pillar footprints)
  for (let r = 0; r < rows; r++) {
    const y = (r + 0.5) * cellH;
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * cellW;
      const idx = r * cols + c;
      if (!isPointInsideHall(x, y, hall)) {
        mask[idx] = 0;
        continue;
      }
      let hitPillar = false;
      for (let pi = 0; pi < pillarPre.length; pi++) {
        const p = pillarPre[pi];
        if (isPointInsideRotatedPillarPre(x, y, p.x, p.y, p.cos, p.sin, p.hw, p.hh)) {
          hitPillar = true;
          break;
        }
      }
      if (hitPillar) {
        pillarMask[idx] = 1;
        mask[idx] = 0;
      } else {
        mask[idx] = 1;
      }
      tempA[idx] = config.ambientTempC;
    }
  }

  // 2. Directional draught velocity field & opening inlet boundary forcing
  for (let oi = 0; oi < openings.length; oi++) {
    const f = openings[oi];
    const { nx, ny } = getOpeningInwardNormal(f, hall);
    const tx = -ny;
    const ty = nx;
    const spanHalf = Math.max(f.width, f.height) * 0.5;
    const reachScale = 1 + (config.windMultiplier - 1) * 0.45;
    const effR = Math.max(1.5, f.effectRadius * reachScale);
    const effRSq = effR * effR;
    const strScale = 0.7 + ((f.strength ?? 2) - 1) * 0.35;
    const peakSpeed = config.baseDraughtMs * config.windMultiplier * strScale;

    const minC = Math.max(0, Math.floor((f.x - effR - spanHalf) / cellW));
    const maxC = Math.min(cols - 1, Math.ceil((f.x + effR + spanHalf) / cellW));
    const minR = Math.max(0, Math.floor((f.y - effR - spanHalf) / cellH));
    const maxR = Math.min(rows - 1, Math.ceil((f.y + effR + spanHalf) / cellH));

    for (let r = minR; r <= maxR; r++) {
      const y = (r + 0.5) * cellH;
      const relY = y - f.y;
      for (let c = minC; c <= maxC; c++) {
        const idx = r * cols + c;
        if (mask[idx] === 0) continue;
        const x = (c + 0.5) * cellW;

        const relX = x - f.x;
        const tang = Math.max(-spanHalf, Math.min(spanHalf, relX * tx + relY * ty));
        const sx = f.x + tx * tang;
        const sy = f.y + ty * tang;

        const dx = x - sx;
        const dy = y - sy;
        const distSq = dx * dx + dy * dy;
        if (distSq >= effRSq) continue;
        const dist = Math.sqrt(distSq);

        const proj = dx * nx + dy * ny;
        const cosTheta = dist > 1e-4 ? proj / dist : 1;
        if (cosTheta < -0.15) continue;

        const dirFactor =
          cosTheta >= 0 ? 0.42 + 0.58 * cosTheta : Math.max(0, 0.42 + cosTheta * (0.42 / 0.15));
        const distFactor = Math.max(0, 1 - dist / effR);
        const occ =
          hasObstaclesForOpenings && segmentNearAnyPillar(sx + nx * 0.2, sy + ny * 0.2, x, y, pillars)
            ? traceObstacleOcclusion(
                sx + nx * 0.2,
                sy + ny * 0.2,
                x,
                y,
                cols,
                rows,
                cellW,
                cellH,
                mask,
                pillarMask,
                true
              )
            : 1.0;

        const spd = peakSpeed * distFactor * dirFactor * occ;
        if (spd > 0.005) {
          const dirX = dist > 1e-4 ? dx / dist : nx;
          const dirY = dist > 1e-4 ? dy / dist : ny;
          const flowX = 0.72 * nx + 0.28 * dirX;
          const flowY = 0.72 * ny + 0.28 * dirY;
          const flowMag = Math.hypot(flowX, flowY) || 1;
          vx[idx] += (flowX / flowMag) * spd;
          vy[idx] += (flowY / flowMag) * spd;
        }

        const inletRadius = Math.max(cellW * 1.35, 0.95);
        if (dist <= inletRadius && proj >= -0.35 && occ > 0.5) {
          const fIn = clamp01(1 - dist / inletRadius) * 0.78;
          if (fIn > inletForce[idx]) inletForce[idx] = fIn;
        }
      }
    }
  }

  // 2b. Closed openings emit 0 m/s draught and apply negligible insulated boundary cooling
  const sealedGlassTargetTemp = config.ambientTempC - 1.0;
  const closedLossForce = new Float32Array(total);
  for (let oi = 0; oi < closedOpenings.length; oi++) {
    const f = closedOpenings[oi];
    const rMax = Math.max(cellW, cellH) * 1.1;
    const spanHalf = Math.max(f.width, f.height) * 0.5;
    const minC = Math.max(0, Math.floor((f.x - spanHalf - rMax) / cellW));
    const maxC = Math.min(cols - 1, Math.ceil((f.x + spanHalf + rMax) / cellW));
    const minR = Math.max(0, Math.floor((f.y - spanHalf - rMax) / cellH));
    const maxR = Math.min(rows - 1, Math.ceil((f.y + spanHalf + rMax) / cellH));
    for (let r = minR; r <= maxR; r++) {
      const y = (r + 0.5) * cellH;
      for (let c = minC; c <= maxC; c++) {
        const idx = r * cols + c;
        if (mask[idx] === 0) continue;
        const x = (c + 0.5) * cellW;
        const d = Math.hypot(x - f.x, y - f.y);
        if (d <= spanHalf + rMax) {
          closedLossForce[idx] = Math.max(closedLossForce[idx], 0.18);
        }
      }
    }
  }

  for (let i = 0; i < total; i++) {
    if (mask[i] === 0) continue;
    draughtSpeedMs[i] = Math.hypot(vx[i], vy[i]);
  }

  // 3. Heater cores & obstacle-occluded radiative warmth
  for (let hi = 0; hi < heaters.length; hi++) {
    const h = heaters[hi];
    const effR = Math.max(1.5, h.effectRadius);
    const effRSq = effR * effR;
    const strFactor = 0.78 + ((h.strength ?? 2) - 1) * 0.22;
    const targetTemp =
      config.ambientTempC + (config.heaterSourceTempC - config.ambientTempC) * strFactor;
    const coreR = Math.max(0.75, Math.max(h.width, h.height) * 0.65);

    const minC = Math.max(0, Math.floor((h.x - effR) / cellW));
    const maxC = Math.min(cols - 1, Math.ceil((h.x + effR) / cellW));
    const minR = Math.max(0, Math.floor((h.y - effR) / cellH));
    const maxR = Math.min(rows - 1, Math.ceil((h.y + effR) / cellH));

    for (let r = minR; r <= maxR; r++) {
      const y = (r + 0.5) * cellH;
      const dy = y - h.y;
      const dySq = dy * dy;
      for (let c = minC; c <= maxC; c++) {
        const idx = r * cols + c;
        if (mask[idx] === 0) continue;
        const x = (c + 0.5) * cellW;
        const dx = x - h.x;
        const distSq = dx * dx + dySq;
        if (distSq >= effRSq) continue;
        const dist = Math.sqrt(distSq);

        const occ =
          hasObstaclesForHeaters &&
          (hall.shape === 'l-shaped' || segmentNearAnyPillar(h.x, h.y, x, y, pillars))
            ? traceObstacleOcclusion(
                h.x,
                h.y,
                x,
                y,
                cols,
                rows,
                cellW,
                cellH,
                mask,
                pillarMask,
                false
              )
            : 1.0;

        if (dist <= coreR) {
          const cf = clamp01(1 - (dist / coreR) * 0.35) * 0.9;
          if (cf > heaterForce[idx]) {
            heaterForce[idx] = cf;
            heaterTarget[idx] = targetTemp;
          }
          tempA[idx] = targetTemp;
        }

        const t = Math.max(0, 1 - dist / effR);
        radSource[idx] += 0.54 * t * Math.sqrt(t) * strFactor * occ;
      }
    }
  }

  // 4. Steady-state advection-diffusion Jacobi relaxation
  let src = tempA;
  let dst = tempB;
  const keepLoss = 1 - HEAT_LOSS_DECAY;
  const ambLoss = config.ambientTempC * HEAT_LOSS_DECAY;

  for (let iter = 0; iter < JACOBI_ITERS; iter++) {
    for (let r = 0; r < rows; r++) {
      const rowOffset = r * cols;
      for (let c = 0; c < cols; c++) {
        const idx = rowOffset + c;
        if (mask[idx] === 0) continue;

        const tc = src[idx];
        const tL = c > 0 && mask[idx - 1] === 1 ? src[idx - 1] : tc;
        const tR = c < cols - 1 && mask[idx + 1] === 1 ? src[idx + 1] : tc;
        const tU = r > 0 && mask[idx - cols] === 1 ? src[idx - cols] : tc;
        const tD = r < rows - 1 && mask[idx + cols] === 1 ? src[idx + cols] : tc;

        const tDiff = 0.25 * (tL + tR + tU + tD);

        const ux = vx[idx];
        const uy = vy[idx];
        let tAdv = tDiff;
        if (ux !== 0 || uy !== 0) {
          const ax = Math.min(0.45, Math.abs(ux) * 0.24);
          const ay = Math.min(0.45, Math.abs(uy) * 0.24);
          const wSum = ax + ay;
          if (wSum > 1e-4) {
            const upX = ux >= 0 ? tL : tR;
            const upY = uy >= 0 ? tU : tD;
            const upTemp = (ax * upX + ay * upY) / wSum;
            const blend = Math.min(0.68, wSum);
            tAdv = (1 - blend) * tDiff + blend * upTemp;
          }
        }

        let tNext = tAdv * keepLoss + ambLoss + radSource[idx];

        const hf = heaterForce[idx];
        if (hf > 0) {
          tNext = tNext * (1 - hf) + heaterTarget[idx] * hf;
        }
        const inf = inletForce[idx];
        if (inf > 0) {
          tNext = tNext * (1 - inf) + config.outsideTempC * inf;
        }
        const cl = closedLossForce[idx];
        if (cl > 0 && inf === 0) {
          tNext = tNext * (1 - cl) + sealedGlassTargetTemp * cl;
        }

        dst[idx] = tNext;
      }
    }
    const swap = src;
    src = dst;
    dst = swap;
  }

  const finalTemp = src === tempA ? tempA : new Float32Array(src);

  // 5. Wind-chill perceived temperature
  for (let i = 0; i < total; i++) {
    if (mask[i] === 0) {
      finalTemp[i] = config.ambientTempC;
      perceivedTempC[i] = config.ambientTempC;
      continue;
    }
    const spd = draughtSpeedMs[i];
    // spd^0.75 computed with native sqrt instructions
    const spd075 = spd > 0 ? Math.sqrt(spd * Math.sqrt(spd)) : 0;
    perceivedTempC[i] = finalTemp[i] - 2.4 * spd075;
  }

  return {
    cols,
    rows,
    hallWidth,
    hallLength,
    cellW,
    cellH,
    mask,
    pillarMask,
    vx,
    vy,
    draughtSpeedMs,
    tempC: finalTemp,
    perceivedTempC,
    config,
    computeTimeMs: Number((nowMs() - tStart).toFixed(2)),
  };
}

/**
 * Bilinearly samples temperature, draught speed, and perceived temperature at world (x, y) meters.
 */
export function sampleThermalAt(field: ThermalField, x: number, y: number): ThermalSample {
  const { cols, rows, cellW, cellH, mask, tempC, draughtSpeedMs, perceivedTempC, config } = field;

  const gx = Math.max(0, Math.min(cols - 1, x / cellW - 0.5));
  const gy = Math.max(0, Math.min(rows - 1, y / cellH - 0.5));

  const c0 = Math.floor(gx);
  const r0 = Math.floor(gy);
  const c1 = Math.min(cols - 1, c0 + 1);
  const r1 = Math.min(rows - 1, r0 + 1);
  const fx = gx - c0;
  const fy = gy - r0;

  const idxs = [r0 * cols + c0, r0 * cols + c1, r1 * cols + c0, r1 * cols + c1];
  const weights = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];

  let wTotal = 0;
  let sumT = 0;
  let sumD = 0;
  let sumP = 0;

  for (let i = 0; i < 4; i++) {
    const idx = idxs[i];
    if (mask[idx] === 1) {
      const w = weights[i];
      wTotal += w;
      sumT += tempC[idx] * w;
      sumD += draughtSpeedMs[idx] * w;
      sumP += perceivedTempC[idx] * w;
    }
  }

  if (wTotal <= 1e-5) {
    return {
      tempC: config.ambientTempC,
      draughtMs: 0,
      perceivedTempC: config.ambientTempC,
    };
  }

  return {
    tempC: sumT / wTotal,
    draughtMs: sumD / wTotal,
    perceivedTempC: sumP / wTotal,
  };
}

/**
 * Samples center + 4 perimeter edge points of a table (honoring rotation)
 * so large tables beside a heater or window get accurate edge thermal readings.
 */
export function sampleTableThermal(field: ThermalField, table: Table): ThermalSample {
  const rx = table.width / 2;
  const ry = table.shape === 'round' ? table.width / 2 : table.height / 2;
  const rad = (table.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const offsets: Array<[number, number]> = [
    [0, 0],
    [rx, 0],
    [-rx, 0],
    [0, ry],
    [0, -ry],
  ];

  let maxTemp = -Infinity;
  let pairedDraught = 0;
  let minPerceived = Infinity;

  for (let i = 0; i < offsets.length; i++) {
    const [lx, ly] = offsets[i];
    const wx = Math.max(0.05, Math.min(field.hallWidth - 0.05, table.x + lx * cos - ly * sin));
    const wy = Math.max(0.05, Math.min(field.hallLength - 0.05, table.y + lx * sin + ly * cos));
    const s = sampleThermalAt(field, wx, wy);
    if (s.tempC > maxTemp) maxTemp = s.tempC;
    if (
      s.perceivedTempC < minPerceived - 1e-4 ||
      (Math.abs(s.perceivedTempC - minPerceived) <= 1e-4 && s.draughtMs > pairedDraught)
    ) {
      minPerceived = s.perceivedTempC;
      pairedDraught = s.draughtMs;
    }
  }

  return {
    tempC: maxTemp === -Infinity ? field.config.ambientTempC : maxTemp,
    draughtMs: pairedDraught,
    perceivedTempC: minPerceived === Infinity ? field.config.ambientTempC : minPerceived,
  };
}

/**
 * Renders the 56x42 perceivedTempC field onto an offscreen HTMLCanvasElement
 * with smooth cold-blue -> transparent neutral -> warm amber/orange gradients,
 * leaving solid pillars and L-shaped cutouts transparent.
 */
export function renderThermalCanvas(field: ThermalField): HTMLCanvasElement {
  const outW = field.cols * 4;
  const outH = field.rows * 4;
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(outW, outH);
  const data = img.data;
  const { cols, rows, mask, perceivedTempC } = field;

  for (let py = 0; py < outH; py++) {
    const gy = ((py + 0.5) / outH) * rows - 0.5;
    const r0 = Math.max(0, Math.min(rows - 1, Math.floor(gy)));
    const r1 = Math.min(rows - 1, r0 + 1);
    const fy = Math.max(0, Math.min(1, gy - r0));
    const nr = Math.max(0, Math.min(rows - 1, Math.round(gy)));

    for (let px = 0; px < outW; px++) {
      const gx = ((px + 0.5) / outW) * cols - 0.5;
      const c0 = Math.max(0, Math.min(cols - 1, Math.floor(gx)));
      const c1 = Math.min(cols - 1, c0 + 1);
      const fx = Math.max(0, Math.min(1, gx - c0));
      const nc = Math.max(0, Math.min(cols - 1, Math.round(gx)));

      const outIdx = (py * outW + px) * 4;
      if (mask[nr * cols + nc] === 0) {
        data[outIdx + 3] = 0;
        continue;
      }

      const idxs = [r0 * cols + c0, r0 * cols + c1, r1 * cols + c0, r1 * cols + c1];
      const ws = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
      let wSum = 0;
      let pSum = 0;
      for (let k = 0; k < 4; k++) {
        if (mask[idxs[k]] === 1) {
          wSum += ws[k];
          pSum += perceivedTempC[idxs[k]] * ws[k];
        }
      }
      if (wSum <= 0.15) {
        data[outIdx + 3] = 0;
        continue;
      }

      const pTemp = pSum / wSum;
      let r = 0;
      let g = 0;
      let b = 0;
      let alpha = 0;

      if (pTemp < 15.3) {
        // Cold winter draught blue (strongest <= 12C)
        const t = clamp01((15.3 - pTemp) / 4.0);
        r = Math.round(96 + (37 - 96) * t);
        g = Math.round(165 + (99 - 165) * t);
        b = Math.round(250 + (235 - 250) * t);
        alpha = Math.round((0.12 + 0.46 * Math.pow(t, 0.85)) * 255);
      } else if (pTemp > 18.2) {
        // Warm heater amber -> ember orange (>= 24C)
        const t = clamp01((pTemp - 18.2) / 6.5);
        r = Math.round(251 + (234 - 251) * t);
        g = Math.round(191 + (88 - 191) * t);
        b = Math.round(36 + (12 - 36) * t);
        alpha = Math.round((0.10 + 0.44 * Math.pow(t, 0.85)) * 255);
      }

      data[outIdx] = r;
      data[outIdx + 1] = g;
      data[outIdx + 2] = b;
      data[outIdx + 3] = alpha;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}
