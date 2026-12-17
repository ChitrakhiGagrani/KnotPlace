import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  BanquetTable,
  DoorFixture,
  Guest,
  HeatmapField,
  SelectedEntity,
  TableMetrics,
  VenueState,
  WindowFixture,
} from '../types/venue';
import {
  clamp,
  distance,
  getPartitionBounds,
  getPartitionCoords,
  getWallSpan,
  pointToSegmentDistance,
  snapPointToWall,
} from '../engine/geometry';
import { sampleFieldAtPoint } from '../engine/thermalField';
import { tempToRgb } from '../utils/thermalColor';

export type EditorToolMode = 'select' | 'add-heater' | 'add-door' | 'add-window' | 'add-table';

export interface ArenaLayerFlags {
  heatmap: boolean;
  draughtVectors: boolean;
  partitions: boolean;
  rivalryArcs: boolean;
  wheelchairPaths: boolean;
}

interface Arena2DEditorProps {
  venue: VenueState;
  guests: Guest[];
  field: HeatmapField;
  tableMetrics: Map<string, TableMetrics>;
  selected: SelectedEntity;
  affectedPartitionIds: string[];
  toolMode: EditorToolMode;
  layers: ArenaLayerFlags;
  compact?: boolean;
  theme?: 'dark' | 'light';
  onSelect: (entity: SelectedEntity) => void;
  onLiveVenueUpdate: (nextVenue: VenueState) => void;
  onCommitVenueUpdate: (nextVenue: VenueState, reason: string) => void;
  onPlaceFixture: (tool: EditorToolMode, xM: number, yM: number) => void;
}

type DragTarget =
  | { kind: 'heater'; id: string; offsetX: number; offsetY: number }
  | { kind: 'table'; id: string; offsetX: number; offsetY: number }
  | { kind: 'mandap'; offsetX: number; offsetY: number }
  | { kind: 'door'; id: string }
  | { kind: 'window'; id: string };

export const Arena2DEditor: React.FC<Arena2DEditorProps> = ({
  venue,
  guests,
  field,
  tableMetrics,
  selected,
  affectedPartitionIds,
  toolMode,
  layers,
  compact = false,
  theme = 'dark',
  onSelect,
  onLiveVenueUpdate,
  onCommitVenueUpdate,
  onPlaceFixture,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);

  const [canvasSize, setCanvasSize] = useState({ width: 860, height: 580 });
  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{
    x: number;
    y: number;
    tempC: number;
    effC: number;
    draught: number;
    partition: string;
  } | null>(null);

  // Track latest venue during drag so pointerUp commits accurate change reason
  const latestVenueRef = useRef<VenueState>(venue);
  latestVenueRef.current = venue;
  const dragChangedRef = useRef(false);

  const guestsByTable = useMemo(() => {
    const map = new Map<string, Guest[]>();
    for (const t of venue.tables) map.set(t.id, []);
    for (const g of guests) {
      if (g.assignedTableId && map.has(g.assignedTableId)) {
        map.get(g.assignedTableId)!.push(g);
      }
    }
    return map;
  }, [guests, venue.tables]);

  // Compute viewport transform (padding around room walls)
  const padPx = compact ? 22 : 34;
  const transform = useMemo(() => {
    const availW = Math.max(200, canvasSize.width - padPx * 2);
    const availH = Math.max(160, canvasSize.height - padPx * 2);
    const scale = Math.min(availW / venue.room.widthM, availH / venue.room.heightM);
    const drawW = venue.room.widthM * scale;
    const drawH = venue.room.heightM * scale;
    const originX = (canvasSize.width - drawW) / 2;
    const originY = (canvasSize.height - drawH) / 2;
    return { scale, originX, originY, drawW, drawH };
  }, [canvasSize, padPx, venue.room.widthM, venue.room.heightM]);

  const toWorld = useCallback(
    (px: number, py: number) => ({
      x: (px - transform.originX) / transform.scale,
      y: (py - transform.originY) / transform.scale,
    }),
    [transform],
  );

  // Observe container resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setCanvasSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Build offscreen heatmap bitmap whenever field changes
  useEffect(() => {
    if (!offscreenRef.current) {
      offscreenRef.current = document.createElement('canvas');
    }
    const off = offscreenRef.current;
    off.width = field.cols;
    off.height = field.rows;
    const ctx = off.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(field.cols, field.rows);
    for (let i = 0; i < field.cells.length; i++) {
      const cell = field.cells[i];
      const [r, g, b] = tempToRgb(cell.effectiveTempC);
      const p = i * 4;
      img.data[p] = r;
      img.data[p + 1] = g;
      img.data[p + 2] = b;
      img.data[p + 3] = 220;
    }
    ctx.putImageData(img, 0, 0);
  }, [field]);

  // Render full 2D CAD arena
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = canvasSize.width * dpr;
    canvas.height = canvasSize.height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    const isLight = theme === 'light';

    // Outer drafting background
    ctx.fillStyle = isLight ? '#F1F5F9' : '#0B101B';
    ctx.fillRect(0, 0, canvasSize.width, canvasSize.height);

    const { scale, originX, originY, drawW, drawH } = transform;
    const toPx = (mx: number, my: number) => ({
      px: originX + mx * scale,
      py: originY + my * scale,
    });

    // Room floor base
    ctx.fillStyle = isLight ? '#FFFFFF' : '#131A2A';
    ctx.fillRect(originX, originY, drawW, drawH);

    // 1. Thermal Heatmap layer (smoothly upscaled)
    if (layers.heatmap && offscreenRef.current) {
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.globalAlpha = isLight ? 0.56 : 0.72;
      ctx.drawImage(offscreenRef.current, originX, originY, drawW, drawH);
      ctx.restore();
    }

    // Subtle 2m architectural floor grid
    ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(245, 239, 230, 0.06)';
    ctx.lineWidth = 1;
    for (let mx = 2; mx < venue.room.widthM; mx += 2) {
      const x = originX + mx * scale;
      ctx.beginPath();
      ctx.moveTo(x, originY);
      ctx.lineTo(x, originY + drawH);
      ctx.stroke();
    }
    for (let my = 2; my < venue.room.heightM; my += 2) {
      const y = originY + my * scale;
      ctx.beginPath();
      ctx.moveTo(originX, y);
      ctx.lineTo(originX + drawW, y);
      ctx.stroke();
    }

    // 2. Partition Grid Overlay + Highlighted Dirty Partitions
    if (layers.partitions) {
      const affectedSet = new Set(affectedPartitionIds);
      for (let r = 0; r < venue.room.partitionRows; r++) {
        for (let c = 0; c < venue.room.partitionCols; c++) {
          const pid = `P-${r}-${c}`;
          const label = `${String.fromCharCode(65 + r)}${c + 1}`;
          const b = getPartitionBounds(c, r, venue.room);
          const x0 = originX + b.x0 * scale;
          const y0 = originY + b.y0 * scale;
          const pw = (b.x1 - b.x0) * scale;
          const ph = (b.y1 - b.y0) * scale;
          const isAffected = affectedSet.has(pid);

          if (isAffected) {
            ctx.fillStyle = isLight ? 'rgba(217, 119, 6, 0.16)' : 'rgba(232, 155, 45, 0.11)';
            ctx.fillRect(x0 + 1, y0 + 1, pw - 2, ph - 2);
            ctx.strokeStyle = isLight ? 'rgba(217, 119, 6, 0.85)' : 'rgba(232, 155, 45, 0.75)';
            ctx.lineWidth = 1.6;
            ctx.setLineDash([5, 4]);
          } else {
            ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.18)' : 'rgba(245, 239, 230, 0.18)';
            ctx.lineWidth = 1;
            ctx.setLineDash([3, 5]);
          }
          ctx.strokeRect(x0, y0, pw, ph);
          ctx.setLineDash([]);

          ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
          ctx.fillStyle = isAffected
            ? isLight
              ? '#B45309'
              : '#F7B955'
            : isLight
              ? 'rgba(15, 23, 42, 0.52)'
              : 'rgba(245, 239, 230, 0.42)';
          ctx.fillText(isAffected ? `${label} · Dirty` : label, x0 + 6, y0 + 14);
        }
      }
    }

    // 3. Wheelchair accessible paths from accessible doors to wheelchair tables
    if (layers.wheelchairPaths) {
      const accDoors = venue.doors.filter((d) => d.accessible);
      if (accDoors.length > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(59, 169, 196, 0.35)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        for (const t of venue.tables) {
          if (!t.wheelchairAccessible) continue;
          const tGuests = guestsByTable.get(t.id) ?? [];
          if (!tGuests.some((g) => g.mobility === 'wheelchair')) continue;

          // Nearest accessible door
          let bestSpan = getWallSpan(accDoors[0].edge, accDoors[0].offsetRatio, accDoors[0].widthM, venue.room);
          let bestDist = Infinity;
          for (const d of accDoors) {
            const sp = getWallSpan(d.edge, d.offsetRatio, d.widthM, venue.room);
            const dd = distance(t.x, t.y, sp.cx, sp.cy);
            if (dd < bestDist) {
              bestDist = dd;
              bestSpan = sp;
            }
          }
          const a = toPx(bestSpan.cx, bestSpan.cy);
          const b = toPx(t.x, t.y);
          ctx.beginPath();
          ctx.moveTo(a.px, a.py);
          ctx.lineTo(b.px, b.py);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 4. Cold Draught Flow Vectors from Open Doors & Drafty Windows
    if (layers.draughtVectors) {
      const drawPlumeArrows = (
        cx: number,
        cy: number,
        nx: number,
        ny: number,
        strength: number,
      ) => {
        ctx.save();
        ctx.strokeStyle = `rgba(114, 214, 235, ${clamp(0.45 * strength, 0.25, 0.85)})`;
        ctx.fillStyle = ctx.strokeStyle;
        ctx.lineWidth = 1.6;
        for (const lat of [-0.9, 0, 0.9]) {
          const sx = cx + -ny * lat + nx * 0.4;
          const sy = cy + nx * lat + ny * 0.4;
          const len = 2.6 * strength;
          const ex = sx + nx * len;
          const ey = sy + ny * len;
          const p1 = toPx(sx, sy);
          const p2 = toPx(ex, ey);
          ctx.beginPath();
          ctx.moveTo(p1.px, p1.py);
          ctx.lineTo(p2.px, p2.py);
          ctx.stroke();

          // Arrowhead
          const ang = Math.atan2(p2.py - p1.py, p2.px - p1.px);
          ctx.beginPath();
          ctx.moveTo(p2.px, p2.py);
          ctx.lineTo(p2.px - 6 * Math.cos(ang - 0.5), p2.py - 6 * Math.sin(ang - 0.5));
          ctx.lineTo(p2.px - 6 * Math.cos(ang + 0.5), p2.py - 6 * Math.sin(ang + 0.5));
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      };

      for (const d of venue.doors) {
        if (!d.isOpen) continue;
        const sp = getWallSpan(d.edge, d.offsetRatio, d.widthM, venue.room);
        drawPlumeArrows(sp.cx, sp.cy, sp.inwardNx, sp.inwardNy, d.draughtIntensity);
      }
      for (const w of venue.windows) {
        if (!w.drafty) continue;
        const sp = getWallSpan(w.edge, w.offsetRatio, w.widthM, venue.room);
        drawPlumeArrows(sp.cx, sp.cy, sp.inwardNx, sp.inwardNy, w.chillFactor * 0.65);
      }
    }

    // 5. Shaadi Mandap Sacred Focal Zone
    {
      const m = venue.mandap;
      const clearX = originX + (m.x - m.widthM / 2 - m.clearRadiusM) * scale;
      const clearY = originY + (m.y - m.heightM / 2 - m.clearRadiusM) * scale;
      const clearW = (m.widthM + m.clearRadiusM * 2) * scale;
      const clearH = (m.heightM + m.clearRadiusM * 2) * scale;

      // Clearance perimeter
      ctx.strokeStyle = 'rgba(232, 155, 45, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(clearX, clearY, clearW, clearH);
      ctx.setLineDash([]);

      const mx = originX + (m.x - m.widthM / 2) * scale;
      const my = originY + (m.y - m.heightM / 2) * scale;
      const mw = m.widthM * scale;
      const mh = m.heightM * scale;

      const isMandapSelected = selected?.kind === 'mandap';
      ctx.fillStyle = 'rgba(232, 155, 45, 0.22)';
      ctx.fillRect(mx, my, mw, mh);
      ctx.strokeStyle = isMandapSelected ? '#FFF3D6' : '#E89B2D';
      ctx.lineWidth = isMandapSelected ? 2.6 : 1.8;
      ctx.strokeRect(mx, my, mw, mh);

      // 4 Mandap corner pillars & sacred Havan glow
      const pillarR = Math.max(3, scale * 0.22);
      ctx.fillStyle = '#F7B955';
      for (const [px, py] of [
        [mx + 4, my + 4],
        [mx + mw - 4, my + 4],
        [mx + 4, my + mh - 4],
        [mx + mw - 4, my + mh - 4],
      ]) {
        ctx.beginPath();
        ctx.arc(px, py, pillarR, 0, Math.PI * 2);
        ctx.fill();
      }

      const center = toPx(m.x, m.y);
      const havanGrad = ctx.createRadialGradient(
        center.px,
        center.py,
        2,
        center.px,
        center.py,
        Math.min(mw, mh) * 0.45,
      );
      havanGrad.addColorStop(0, 'rgba(255, 204, 102, 0.85)');
      havanGrad.addColorStop(1, 'rgba(232, 155, 45, 0)');
      ctx.fillStyle = havanGrad;
      ctx.beginPath();
      ctx.arc(center.px, center.py, Math.min(mw, mh) * 0.45, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = isLight ? '#78350F' : '#FFF3D6';
      ctx.textAlign = 'center';
      ctx.fillText('Shaadi Mandap', center.px, center.py + 4);
      ctx.textAlign = 'left';
    }

    // 6. Rivalry Separation Arcs between feuding uncles
    if (layers.rivalryArcs) {
      const seen = new Set<string>();
      const guestById = new Map<string, Guest>();
      for (const g of guests) guestById.set(g.id, g);
      const tableById = new Map<string, BanquetTable>();
      for (const t of venue.tables) tableById.set(t.id, t);

      for (const g of guests) {
        for (const rivalId of g.conflictsWith) {
          const key = g.id < rivalId ? `${g.id}|${rivalId}` : `${rivalId}|${g.id}`;
          if (seen.has(key)) continue;
          seen.add(key);

          const rival = guestById.get(rivalId);
          if (!rival || !g.assignedTableId || !rival.assignedTableId) continue;
          const ta = tableById.get(g.assignedTableId);
          const tb = tableById.get(rival.assignedTableId);
          if (!ta || !tb) continue;

          const pa = toPx(ta.x, ta.y);
          const pb = toPx(tb.x, tb.y);
          const sameOrNear = ta.id === tb.id || distance(ta.x, ta.y, tb.x, tb.y) < 4.6;

          ctx.save();
          ctx.strokeStyle = sameOrNear
            ? 'rgba(217, 65, 72, 0.95)'
            : 'rgba(217, 65, 72, 0.32)';
          ctx.lineWidth = sameOrNear ? 2.6 : 1.2;
          ctx.setLineDash(sameOrNear ? [] : [5, 5]);
          ctx.beginPath();
          const midX = (pa.px + pb.px) / 2;
          const midY = (pa.py + pb.py) / 2 - 22;
          ctx.moveTo(pa.px, pa.py);
          ctx.quadraticCurveTo(midX, midY, pb.px, pb.py);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 7. Banquet Tables + Individual Guest Seat Dots
    for (const table of venue.tables) {
      const center = toPx(table.x, table.y);
      const radiusPx = Math.max(10, table.radiusM * scale);
      const tm = tableMetrics.get(table.id);
      const seated = guestsByTable.get(table.id) ?? [];
      const isSelected = selected?.kind === 'table' && selected.id === table.id;
      const hasHardIssue = tm?.issues.some((i) => i.severity === 'hard') ?? false;
      const hasSoftIssue = tm?.issues.some((i) => i.severity === 'soft') ?? false;

      // Table body
      ctx.beginPath();
      ctx.arc(center.px, center.py, radiusPx, 0, Math.PI * 2);
      ctx.fillStyle = hasHardIssue
        ? 'rgba(217, 65, 72, 0.25)'
        : table.wheelchairAccessible
          ? 'rgba(23, 35, 58, 0.92)'
          : 'rgba(19, 25, 42, 0.92)';
      ctx.fill();

      ctx.lineWidth = isSelected ? 3 : hasHardIssue ? 2.4 : 1.5;
      ctx.strokeStyle = isSelected
        ? '#FFF3D6'
        : hasHardIssue
          ? '#D94148'
          : hasSoftIssue
            ? '#F59E0B'
            : table.wheelchairAccessible
              ? '#3BA9C4'
              : 'rgba(245, 239, 230, 0.35)';
      ctx.stroke();

      // Seat dots around circumference
      const seatCount = Math.max(table.capacity, seated.length);
      const seatOrbit = radiusPx + Math.max(3.5, scale * 0.24);
      const dotR = clamp(scale * 0.14, 2.2, 4.4);

      for (let s = 0; s < seatCount; s++) {
        const ang = (s / seatCount) * Math.PI * 2 - Math.PI / 2;
        const sx = center.px + Math.cos(ang) * seatOrbit;
        const sy = center.py + Math.sin(ang) * seatOrbit;
        const guest = seated[s];

        ctx.beginPath();
        ctx.arc(sx, sy, dotR, 0, Math.PI * 2);
        if (!guest) {
          ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.22)' : 'rgba(245, 239, 230, 0.15)';
          ctx.fill();
        } else {
          if (guest.mobility === 'wheelchair') {
            ctx.fillStyle = '#3BA9C4';
            ctx.fill();
            ctx.strokeStyle = '#E0F7FA';
            ctx.lineWidth = 1.2;
            ctx.stroke();
          } else if (guest.conflictsWith.length > 0) {
            ctx.fillStyle = '#D94148';
            ctx.fill();
          } else if (guest.isLastMinuteRsvp) {
            ctx.fillStyle = '#34B37E';
            ctx.fill();
          } else if (guest.warmthNeed === 'critical') {
            ctx.fillStyle = '#F7B955';
            ctx.fill();
          } else {
            ctx.fillStyle = '#D8DFEE';
            ctx.fill();
          }
        }
      }

      // Table label & temperature readout
      if (!compact || radiusPx >= 11) {
        ctx.textAlign = 'center';
        ctx.font = `700 ${compact ? 9 : 10}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillStyle = '#F5EFE6';
        ctx.fillText(
          `${table.number}${table.locked ? '🔒' : ''}`,
          center.px,
          center.py - (compact ? 0 : 1),
        );
        if (tm && !compact) {
          ctx.font = '500 8.5px "Plus Jakarta Sans", sans-serif';
          ctx.fillStyle = tm.effectiveTempC >= 19.5 ? '#F7C97E' : '#8AD4E6';
          ctx.fillText(`${tm.effectiveTempC.toFixed(0)}°`, center.px, center.py + 9);
        }
        ctx.textAlign = 'left';
      }
    }

    // 8. Heaters
    for (const h of venue.heaters) {
      const p = toPx(h.x, h.y);
      const isSelected = selected?.kind === 'heater' && selected.id === h.id;

      if (h.active) {
        const glowR = h.radiusM * scale * 0.55;
        const grad = ctx.createRadialGradient(p.px, p.py, 2, p.px, p.py, glowR);
        grad.addColorStop(0, 'rgba(240, 120, 42, 0.36)');
        grad.addColorStop(1, 'rgba(240, 120, 42, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.px, p.py, glowR, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(p.px, p.py, compact ? 6 : 8, 0, Math.PI * 2);
      ctx.fillStyle = h.active ? '#E89B2D' : '#3A445C';
      ctx.fill();
      ctx.lineWidth = isSelected ? 2.5 : 1.5;
      ctx.strokeStyle = isSelected ? '#FFFFFF' : isLight ? '#78350F' : '#FFF3D6';
      ctx.stroke();

      // Inner flame icon dot
      ctx.beginPath();
      ctx.arc(p.px, p.py, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = h.active ? '#FFF7E6' : '#8C96AD';
      ctx.fill();

      if (!compact) {
        ctx.font = '600 9px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = h.active ? '#FFE0A6' : '#8C96AD';
        ctx.textAlign = 'center';
        ctx.fillText(`${h.powerKw.toFixed(1)}kW`, p.px, p.py - 11);
        ctx.textAlign = 'left';
      }
    }

    // 9. Room Walls
    ctx.strokeStyle = isLight ? '#1E293B' : '#3C496B';
    ctx.lineWidth = 3;
    ctx.strokeRect(originX, originY, drawW, drawH);

    // 10. Windows along walls
    for (const w of venue.windows) {
      const sp = getWallSpan(w.edge, w.offsetRatio, w.widthM, venue.room);
      const a = toPx(sp.x1, sp.y1);
      const b = toPx(sp.x2, sp.y2);
      const isSelected = selected?.kind === 'window' && selected.id === w.id;

      ctx.save();
      ctx.strokeStyle = isSelected ? '#FFFFFF' : w.drafty ? '#63D2EB' : '#3B82A6';
      ctx.lineWidth = isSelected ? 7 : 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.px, a.py);
      ctx.lineTo(b.px, b.py);
      ctx.stroke();

      if (!compact) {
        const mid = toPx(sp.cx, sp.cy);
        ctx.font = '600 9px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = '#9FE3F2';
        ctx.textAlign = 'center';
        const dy = w.edge === 'north' ? -9 : w.edge === 'south' ? 14 : 3;
        const dx = w.edge === 'west' ? -18 : w.edge === 'east' ? 18 : 0;
        ctx.fillText(w.drafty ? 'Win (Draft)' : 'Window', mid.px + dx, mid.py + dy);
        ctx.textAlign = 'left';
      }
      ctx.restore();
    }

    // 11. Doors along walls
    for (const d of venue.doors) {
      const sp = getWallSpan(d.edge, d.offsetRatio, d.widthM, venue.room);
      const a = toPx(sp.x1, sp.y1);
      const b = toPx(sp.x2, sp.y2);
      const isSelected = selected?.kind === 'door' && selected.id === d.id;

      ctx.save();
      ctx.strokeStyle = isSelected ? '#FFFFFF' : d.isOpen ? '#34B37E' : '#F59E0B';
      ctx.lineWidth = isSelected ? 8 : 6;
      ctx.beginPath();
      ctx.moveTo(a.px, a.py);
      ctx.lineTo(b.px, b.py);
      ctx.stroke();

      // Door swing indicator when open
      if (d.isOpen) {
        const mid = toPx(sp.cx, sp.cy);
        ctx.strokeStyle = 'rgba(52, 179, 126, 0.55)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(a.px, a.py);
        ctx.lineTo(mid.px + sp.inwardNx * 16, mid.py + sp.inwardNy * 16);
        ctx.stroke();
      }

      if (!compact) {
        const mid = toPx(sp.cx, sp.cy);
        ctx.font = '600 9.5px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = d.isOpen ? '#7CE5B7' : '#FCD34D';
        ctx.textAlign = 'center';
        const dy = d.edge === 'north' ? -10 : d.edge === 'south' ? 15 : 3;
        const dx = d.edge === 'west' ? -18 : d.edge === 'east' ? 18 : 0;
        ctx.fillText(
          `${d.isOpen ? 'Open' : 'Closed'}${d.accessible ? ' ♿' : ''}`,
          mid.px + dx,
          mid.py + dy,
        );
        ctx.textAlign = 'left';
      }
      ctx.restore();
    }

    // Dimension labels on outer perimeter
    if (!compact) {
      ctx.font = '500 10px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = 'rgba(245, 239, 230, 0.55)';
      ctx.textAlign = 'center';
      ctx.fillText(`${venue.room.widthM}m width`, originX + drawW / 2, originY - 12);
      ctx.save();
      ctx.translate(originX - 16, originY + drawH / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(`${venue.room.heightM}m depth`, 0, 0);
      ctx.restore();
      ctx.textAlign = 'left';
    }

    ctx.restore();
  }, [
    affectedPartitionIds,
    canvasSize,
    compact,
    guests,
    guestsByTable,
    layers,
    selected,
    tableMetrics,
    theme,
    transform,
    venue,
  ]);

  // Hit-testing helper in world meters
  const hitTest = useCallback(
    (wx: number, wy: number): DragTarget | { kind: 'mandap-select' } | null => {
      // Check heaters first (smaller handles on top)
      for (const h of venue.heaters) {
        if (distance(wx, wy, h.x, h.y) <= 1.15) {
          return { kind: 'heater', id: h.id, offsetX: wx - h.x, offsetY: wy - h.y };
        }
      }

      // Check doors on walls
      for (const d of venue.doors) {
        const sp = getWallSpan(d.edge, d.offsetRatio, d.widthM, venue.room);
        if (pointToSegmentDistance(wx, wy, sp.x1, sp.y1, sp.x2, sp.y2) <= 1.1) {
          return { kind: 'door', id: d.id };
        }
      }

      // Check windows on walls
      for (const w of venue.windows) {
        const sp = getWallSpan(w.edge, w.offsetRatio, w.widthM, venue.room);
        if (pointToSegmentDistance(wx, wy, sp.x1, sp.y1, sp.x2, sp.y2) <= 1.0) {
          return { kind: 'window', id: w.id };
        }
      }

      // Check tables
      for (const t of venue.tables) {
        if (distance(wx, wy, t.x, t.y) <= t.radiusM + 0.35) {
          return { kind: 'table', id: t.id, offsetX: wx - t.x, offsetY: wy - t.y };
        }
      }

      // Check Mandap
      const m = venue.mandap;
      if (
        Math.abs(wx - m.x) <= m.widthM / 2 + 0.4 &&
        Math.abs(wy - m.y) <= m.heightM / 2 + 0.4
      ) {
        return { kind: 'mandap', offsetX: wx - m.x, offsetY: wy - m.y };
      }

      return null;
    },
    [venue],
  );

  const getPointerWorld = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    return toWorld(px, py);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x: wx, y: wy } = getPointerWorld(e);

    if (toolMode !== 'select') {
      const clampedX = clamp(wx, 0.8, venue.room.widthM - 0.8);
      const clampedY = clamp(wy, 0.8, venue.room.heightM - 0.8);
      onPlaceFixture(toolMode, clampedX, clampedY);
      return;
    }

    const hit = hitTest(wx, wy);
    if (!hit) {
      onSelect(null);
      return;
    }

    if (hit.kind === 'heater') {
      onSelect({ kind: 'heater', id: hit.id });
      setDragTarget(hit);
      dragChangedRef.current = false;
      e.currentTarget.setPointerCapture(e.pointerId);
    } else if (hit.kind === 'door') {
      onSelect({ kind: 'door', id: hit.id });
      setDragTarget(hit);
      dragChangedRef.current = false;
      e.currentTarget.setPointerCapture(e.pointerId);
    } else if (hit.kind === 'window') {
      onSelect({ kind: 'window', id: hit.id });
      setDragTarget(hit);
      dragChangedRef.current = false;
      e.currentTarget.setPointerCapture(e.pointerId);
    } else if (hit.kind === 'table') {
      onSelect({ kind: 'table', id: hit.id });
      const tbl = venue.tables.find((t) => t.id === hit.id);
      if (tbl && !tbl.locked) {
        setDragTarget(hit);
        dragChangedRef.current = false;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    } else if (hit.kind === 'mandap') {
      onSelect({ kind: 'mandap' });
      setDragTarget(hit);
      dragChangedRef.current = false;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x: wx, y: wy } = getPointerWorld(e);

    if (wx >= 0 && wx <= venue.room.widthM && wy >= 0 && wy <= venue.room.heightM) {
      const cell = sampleFieldAtPoint(field, venue.room, wx, wy);
      const part = getPartitionCoords(wx, wy, venue.room);
      setHoverInfo({
        x: Number(wx.toFixed(1)),
        y: Number(wy.toFixed(1)),
        tempC: Number(cell.tempC.toFixed(1)),
        effC: Number(cell.effectiveTempC.toFixed(1)),
        draught: Number(cell.draughtSpeed.toFixed(2)),
        partition: part.label,
      });
    } else {
      setHoverInfo(null);
    }

    if (!dragTarget) return;

    const cur = latestVenueRef.current;
    dragChangedRef.current = true;

    if (dragTarget.kind === 'heater') {
      const nx = clamp(wx - dragTarget.offsetX, 0.9, cur.room.widthM - 0.9);
      const ny = clamp(wy - dragTarget.offsetY, 0.9, cur.room.heightM - 0.9);
      onLiveVenueUpdate({
        ...cur,
        heaters: cur.heaters.map((h) => (h.id === dragTarget.id ? { ...h, x: nx, y: ny } : h)),
      });
    } else if (dragTarget.kind === 'table') {
      const nx = clamp(wx - dragTarget.offsetX, 1.3, cur.room.widthM - 1.3);
      const ny = clamp(wy - dragTarget.offsetY, 1.3, cur.room.heightM - 1.3);
      const part = getPartitionCoords(nx, ny, cur.room);
      onLiveVenueUpdate({
        ...cur,
        tables: cur.tables.map((t) =>
          t.id === dragTarget.id ? { ...t, x: nx, y: ny, partitionId: part.id } : t,
        ),
      });
    } else if (dragTarget.kind === 'mandap') {
      const nx = clamp(wx - dragTarget.offsetX, 3.5, cur.room.widthM - 3.5);
      const ny = clamp(wy - dragTarget.offsetY, 3.2, cur.room.heightM - 3.2);
      onLiveVenueUpdate({
        ...cur,
        mandap: { ...cur.mandap, x: nx, y: ny },
      });
    } else if (dragTarget.kind === 'door') {
      const snapped = snapPointToWall(wx, wy, cur.room);
      onLiveVenueUpdate({
        ...cur,
        doors: cur.doors.map((d): DoorFixture =>
          d.id === dragTarget.id ? { ...d, edge: snapped.edge, offsetRatio: snapped.offsetRatio } : d,
        ),
      });
    } else if (dragTarget.kind === 'window') {
      const snapped = snapPointToWall(wx, wy, cur.room);
      onLiveVenueUpdate({
        ...cur,
        windows: cur.windows.map((w): WindowFixture =>
          w.id === dragTarget.id ? { ...w, edge: snapped.edge, offsetRatio: snapped.offsetRatio } : w,
        ),
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragTarget) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (dragChangedRef.current) {
      const cur = latestVenueRef.current;
      const reasonMap: Record<DragTarget['kind'], string> = {
        heater: 'Moved heater fixture',
        door: 'Repositioned door entrance',
        window: 'Repositioned window bay',
        table: 'Dragged banquet table',
        mandap: 'Relocated Shaadi Mandap',
      };
      onCommitVenueUpdate(cur, reasonMap[dragTarget.kind]);
    }
    setDragTarget(null);
    dragChangedRef.current = false;
  };

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full overflow-hidden select-none ${
        theme === 'light' ? 'bg-[#F1F5F9]' : 'bg-[#0B101B]'
      }`}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => setHoverInfo(null)}
        className={`block h-full w-full touch-none ${
          toolMode !== 'select' ? 'cursor-crosshair' : dragTarget ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      />

      {/* Live Thermal Probe HUD */}
      {hoverInfo && !compact && (
        <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-3 rounded-lg border border-[#2A334D] bg-[#0D1321]/90 px-3 py-1.5 text-xs text-[#F5EFE6] backdrop-blur-md">
          <span className="font-medium text-[#E89B2D] tabular-nums">
            Sector {hoverInfo.partition}
          </span>
          <span className="text-[#A7B0C4] tabular-nums">
            {hoverInfo.x}m, {hoverInfo.y}m
          </span>
          <span className="tabular-nums">
            Air <strong className="text-[#F5EFE6]">{hoverInfo.tempC}°C</strong>
          </span>
          <span className="tabular-nums">
            Feels <strong className={hoverInfo.effC >= 19.2 ? 'text-[#34B37E]' : 'text-[#63D2EB]'}>{hoverInfo.effC}°C</strong>
          </span>
          <span className="tabular-nums text-[#A7B0C4]">
            Draught {hoverInfo.draught} m/s
          </span>
        </div>
      )}

      {/* Placement Mode Hint */}
      {toolMode !== 'select' && (
        <div className="pointer-events-none absolute top-3 right-3 rounded-lg border border-[#E89B2D]/60 bg-[#E89B2D]/15 px-3 py-1.5 text-xs font-medium text-[#FFF3D6] backdrop-blur-md">
          Click inside arena to place {toolMode.replace('add-', '')}
        </div>
      )}
    </div>
  );
};
