import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Arc, Circle, Group, Image as KonvaImage, Layer, Rect, Shape, Stage } from 'react-konva';
import Konva from 'konva';
import { isItemSelected, useVenueStore } from '../../store/venueStore';
import { useGuestStore } from '../../store/guestStore';
import { evaluateVenueTables, getCachedThermalField } from '../../engine/spatialScore';
import { lintSeatingLayout } from '../../engine/conflictLinter';
import { renderThermalCanvas } from '../../engine/thermalField';
import { getGroupTableColor, getWarmthTableColor } from '../../utils/heatmap';
import { getActiveCanvasPane, setActiveCanvasPane } from '../../utils/activePane';
import {
  checkOverlap,
  clampItemToHall,
  findNearestValidPosition,
  fixtureToCandidate,
  getHallPolygon,
  tableToCandidate,
} from '../../utils/geometry';
import { FixtureNode2D } from './FixtureNode2D';
import { TableNode2D } from './TableNode2D';
import { EditorTool, Fixture, SelectedItem } from '../../types/venue';
import { useViewportTier } from '../../utils/useViewportTier';

Konva.pixelRatio = Math.min(
  typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
  1.5
);

const BASE_PPM = 24;

interface MarqueeState {
  active: boolean;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  additive: boolean;
}

interface DragNodeEntry {
  kind: 'table' | 'fixture';
  id: string;
  node: Konva.Group;
  zoneNode?: Konva.Group;
  startX: number;
  startY: number;
}

interface DragGroupState {
  originX: number;
  originY: number;
  draggedNode: Konva.Group | null;
  draggedZoneNode?: Konva.Group;
  draggedZoneStartX: number;
  draggedZoneStartY: number;
  coNodes: DragNodeEntry[];
  ignoreIds: Set<string>;
}

interface OverlapVisual {
  isRound: boolean;
  xPx: number;
  yPx: number;
  wPx: number;
  hPx: number;
  rotation: number;
}

const ZoneItem2D: React.FC<{
  fixture: Fixture;
  ppm: number;
  registerZoneRef: (id: string, node: Konva.Group | null) => void;
}> = React.memo(({ fixture, ppm, registerZoneRef }) => {
  const ref = useRef<Konva.Group>(null);

  useEffect(() => {
    registerZoneRef(fixture.id, ref.current);
    return () => registerZoneRef(fixture.id, null);
  }, [fixture.id, registerZoneRef]);

  const xPx = fixture.x * ppm;
  const yPx = fixture.y * ppm;
  const wPx = fixture.width * ppm;
  const radiusPx = fixture.effectRadius * ppm;
  const strength = fixture.strength ?? 2;

  const isHeaterDisabled = fixture.type === 'heater' && fixture.enabled === false;

  return (
    <Group ref={ref} x={xPx} y={yPx} rotation={fixture.rotation} listening={false}>
      {fixture.type === 'heater' && (
        <Circle
          radius={radiusPx}
          opacity={isHeaterDisabled ? 0.14 : 1}
          listening={false}
          perfectDrawEnabled={false}
          fillRadialGradientStartPoint={{ x: 0, y: 0 }}
          fillRadialGradientStartRadius={4}
          fillRadialGradientEndPoint={{ x: 0, y: 0 }}
          fillRadialGradientEndRadius={radiusPx}
          fillRadialGradientColorStops={
            isHeaterDisabled
              ? [0, 'rgba(148, 163, 184, 0.25)', 1, 'rgba(148, 163, 184, 0)']
              : [
                  0,
                  `rgba(245, 158, 11, ${0.22 + strength * 0.08})`,
                  0.55,
                  `rgba(251, 191, 36, ${0.1 + strength * 0.04})`,
                  1,
                  'rgba(251, 191, 36, 0)',
                ]
          }
        />
      )}

      {(fixture.type === 'door' || fixture.type === 'window') && fixture.isOpen !== false && (
        <>
          <Circle
            radius={radiusPx}
            listening={false}
            perfectDrawEnabled={false}
            fillRadialGradientStartPoint={{ x: 0, y: 0 }}
            fillRadialGradientStartRadius={4}
            fillRadialGradientEndPoint={{ x: 0, y: 0 }}
            fillRadialGradientEndRadius={radiusPx}
            fillRadialGradientColorStops={[
              0,
              `rgba(56, 189, 248, ${0.2 + strength * 0.06})`,
              0.65,
              `rgba(125, 211, 252, ${0.08 + strength * 0.03})`,
              1,
              'rgba(186, 230, 253, 0)',
            ]}
          />
          {fixture.type === 'door' && (
            <>
              <Arc
                x={-wPx / 2}
                y={0}
                innerRadius={0}
                outerRadius={wPx / 2}
                angle={75}
                rotation={-75}
                stroke="#38bdf8"
                strokeWidth={1}
                dash={[3, 3]}
                listening={false}
                perfectDrawEnabled={false}
              />
              <Arc
                x={wPx / 2}
                y={0}
                innerRadius={0}
                outerRadius={wPx / 2}
                angle={75}
                rotation={180}
                stroke="#38bdf8"
                strokeWidth={1}
                dash={[3, 3]}
                listening={false}
                perfectDrawEnabled={false}
              />
            </>
          )}
        </>
      )}

      {fixture.type === 'dj' && (
        <>
          {[0.45, 0.72, 1.0].map((frac, idx) => (
            <Arc
              key={idx}
              innerRadius={radiusPx * frac - 1}
              outerRadius={radiusPx * frac}
              angle={130}
              rotation={-155}
              stroke="rgba(99, 102, 241, 0.28)"
              strokeWidth={1.5}
              dash={[6, 4]}
              listening={false}
              perfectDrawEnabled={false}
            />
          ))}
        </>
      )}
    </Group>
  );
});

export const Venue2DCanvas: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const zonesLayerRef = useRef<Konva.Layer>(null);
  const interactiveLayerRef = useRef<Konva.Layer>(null);
  const marqueeLayerRef = useRef<Konva.Layer>(null);
  const marqueeRectRef = useRef<Konva.Rect>(null);
  const overlapVisualsRef = useRef<OverlapVisual[]>([]);

  const nodeRefsMap = useRef<Map<string, Konva.Group>>(new Map());
  const zoneRefsMap = useRef<Map<string, Konva.Group>>(new Map());
  const dragStateRef = useRef<DragGroupState | null>(null);
  const marqueeRef = useRef<MarqueeState | null>(null);
  const panDragRef = useRef<{
    startClientX: number;
    startClientY: number;
    startStageX: number;
    startStageY: number;
    moved: boolean;
  } | null>(null);
  const touchGestureRef = useRef<{
    mode: 'pan' | 'pinch';
    startClientX: number;
    startClientY: number;
    startStageX: number;
    startStageY: number;
    lastDist: number;
    lastCenter: { x: number; y: number };
    moved: boolean;
  } | null>(null);
  const viewportTier = useViewportTier();
  const isMobileViewer = viewportTier === 'mobile';
  const keys2DRef = useRef<Set<string>>(new Set());
  const shift2DRef = useRef(false);
  const justFinishedMarqueeRef = useRef(false);
  const justPannedRef = useRef(false);
  const zoomTimerRef = useRef<number | null>(null);
  const lastImperativeZoomRef = useRef<number>(1);

  const [size, setSize] = useState({ width: 800, height: 600 });
  const [hasFitted, setHasFitted] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);

  const venue = useVenueStore((s) => s.venue);
  const activeTool = useVenueStore((s) => s.activeTool);
  const multiPlace = useVenueStore((s) => s.multiPlace);
  const selectedItems = useVenueStore((s) => s.selectedItems);
  const snapToGrid = useVenueStore((s) => s.snapToGrid);
  const gridStepMeters = useVenueStore((s) => s.gridStepMeters);
  const showEffectZones = useVenueStore((s) => s.showEffectZones);
  const zoom2D = useVenueStore((s) => s.zoom2D);
  const fit2DNonce = useVenueStore((s) => s.fit2DNonce);

  const thermalConfig = useVenueStore((s) => s.thermalConfig);
  const heatmapMode = useGuestStore((s) => s.heatmapMode);
  const assignments = useGuestStore((s) => s.assignments);
  const unassignedGuestIds = useGuestStore((s) => s.unassignedGuestIds);
  const guests = useGuestStore((s) => s.guests);
  const groups = useGuestStore((s) => s.groups);
  const spotlightTableId = useGuestStore((s) => s.spotlightTableId);
  const spotlightCircleRef = useRef<Konva.Circle>(null);

  // Cached 2D PDE thermal field: recomputes ONLY when hall/heaters/openings/pillars/wind change
  const thermalField = useMemo(
    () => (heatmapMode === 'warmth' ? getCachedThermalField(venue, thermalConfig) : null),
    [heatmapMode, venue, thermalConfig]
  );

  const thermalCanvas = useMemo(
    () => (thermalField ? renderThermalCanvas(thermalField) : null),
    [thermalField]
  );

  const lintReport = useMemo(
    () =>
      lintSeatingLayout({
        layout: venue,
        groups,
        guests,
        assignments,
        unassignedGuestIds,
        thermalConfig,
      }),
    [venue, groups, guests, assignments, unassignedGuestIds, thermalConfig]
  );

  const tableMetricsMap = useMemo(
    () => evaluateVenueTables(venue, thermalConfig),
    [venue, thermalConfig]
  );

  const heatmapVisuals = useMemo(() => {
    const fills: Record<string, string | null> = {};
    const subs: Record<string, string | null> = {};
    if (heatmapMode === 'off') {
      const anySeated = venue.tables.some((t) => (assignments[t.id]?.length ?? 0) > 0);
      if (anySeated) {
        for (const t of venue.tables) {
          subs[t.id] = `${assignments[t.id]?.length ?? 0}/${t.capacity}`;
        }
      }
      return { fills, subs };
    }

    if (heatmapMode === 'warmth') {
      for (const t of venue.tables) {
        const m = tableMetricsMap[t.id];
        fills[t.id] = getWarmthTableColor(m);
        subs[t.id] = m
          ? m.inDraughtZone
            ? `${m.perceivedTempC.toFixed(1)}°C · ${m.draughtSpeedMs.toFixed(1)}m/s`
            : `${m.temperatureC.toFixed(1)}°C`
          : null;
      }
      return { fills, subs };
    }

    const gMap = new Map(groups.map((g) => [g.id, g]));
    const gstMap = new Map(guests.map((g) => [g.id, g]));
    for (const t of venue.tables) {
      const seated = assignments[t.id] || [];
      fills[t.id] = getGroupTableColor(seated, gstMap, gMap);
      subs[t.id] = `${seated.length}/${t.capacity}`;
    }
    return { fills, subs };
  }, [heatmapMode, venue, tableMetricsMap, assignments, guests, groups]);

  const setZoom2D = useVenueStore((s) => s.setZoom2D);
  const snapStep = snapToGrid ? gridStepMeters : null;
  const isPanMode = activeTool === 'pan' || spacePressed;

  const selectedTableIds = useMemo(
    () => new Set(selectedItems.filter((i) => i.kind === 'table').map((i) => i.id)),
    [selectedItems]
  );
  const selectedFixtureIds = useMemo(
    () => new Set(selectedItems.filter((i) => i.kind === 'fixture').map((i) => i.id)),
    [selectedItems]
  );
  const singleSelected = selectedItems.length === 1;

  const registerNodeRef = useCallback((key: string, node: Konva.Group | null) => {
    if (node) nodeRefsMap.current.set(key, node);
    else nodeRefsMap.current.delete(key);
  }, []);

  const registerZoneRef = useCallback((id: string, node: Konva.Group | null) => {
    if (node) zoneRefsMap.current.set(id, node);
    else zoneRefsMap.current.delete(id);
  }, []);

  // Spacebar temporary pan + WASD / Arrow Keys smooth 2D panning
  useEffect(() => {
    const isFormTarget = (el: EventTarget | null) => {
      const node = el as HTMLElement | null;
      return (
        node?.tagName === 'INPUT' ||
        node?.tagName === 'TEXTAREA' ||
        node?.tagName === 'SELECT'
      );
    };

    const down = (e: KeyboardEvent) => {
      shift2DRef.current = e.shiftKey;
      if (isFormTarget(e.target)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.code === 'Space') {
        if (!e.repeat) e.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (
        e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        keys2DRef.current.add(e.code);
      }
    };

    const up = (e: KeyboardEvent) => {
      shift2DRef.current = e.shiftKey;
      if (e.code === 'Space') setSpacePressed(false);
      keys2DRef.current.delete(e.code);
    };

    const blur = () => {
      setSpacePressed(false);
      keys2DRef.current.clear();
      shift2DRef.current = false;
    };

    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);

    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;

      const keys = keys2DRef.current;
      const stage = stageRef.current;
      const mode = useVenueStore.getState().viewMode;
      const allow = mode === '2d' || (mode === 'split' && getActiveCanvasPane() === '2d');

      if (allow && keys.size > 0 && stage) {
        let vx = 0;
        let vy = 0;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) vx += 1;
        if (keys.has('KeyD') || keys.has('ArrowRight')) vx -= 1;
        if (keys.has('KeyW') || keys.has('ArrowUp')) vy += 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) vy -= 1;

        if (vx !== 0 || vy !== 0) {
          const len = Math.hypot(vx, vy);
          const pxSpeed = (shift2DRef.current ? 760 : 380) * dt;
          stage.position({
            x: stage.x() + (vx / len) * pxSpeed,
            y: stage.y() + (vy / len) * pxSpeed,
          });
          stage.batchDraw();
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  // Global mousemove/mouseup for imperative Stage panning (Left-empty, Space+Left, Middle, Right)
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const pd = panDragRef.current;
      const stage = stageRef.current;
      if (!pd || !stage) return;
      const dx = e.clientX - pd.startClientX;
      const dy = e.clientY - pd.startClientY;
      if (!pd.moved && Math.hypot(dx, dy) > 3) {
        pd.moved = true;
        justPannedRef.current = true;
      }
      if (pd.moved) {
        stage.position({ x: pd.startStageX + dx, y: pd.startStageY + dy });
        stage.batchDraw();
      }
    };
    const onMouseUp = () => {
      panDragRef.current = null;
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  // Observe container dimensions
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(200, Math.floor(entry.contentRect.width));
        const h = Math.max(200, Math.floor(entry.contentRect.height));
        setSize({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const applyStageViewport = useCallback((scale: number, x: number, y: number) => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.scale({ x: scale, y: scale });
    stage.position({ x, y });
    stage.batchDraw();
    lastImperativeZoomRef.current = scale;
  }, []);

  const fitToScreen = useCallback(() => {
    const fitZoomX = (size.width - 80) / (venue.hall.width * BASE_PPM);
    const fitZoomY = (size.height - 80) / (venue.hall.length * BASE_PPM);
    const idealZoom = Math.max(0.4, Math.min(1.8, Math.min(fitZoomX, fitZoomY)));
    const hallPxW = venue.hall.width * BASE_PPM * idealZoom;
    const hallPxH = venue.hall.length * BASE_PPM * idealZoom;
    applyStageViewport(
      idealZoom,
      Math.round((size.width - hallPxW) / 2),
      Math.round((size.height - hallPxH) / 2)
    );
    setZoom2D(idealZoom);
  }, [size.width, size.height, venue.hall.width, venue.hall.length, applyStageViewport, setZoom2D]);

  useEffect(() => {
    if (size.width <= 200 || size.height <= 200 || hasFitted) return;
    fitToScreen();
    setHasFitted(true);
  }, [size.width, size.height, hasFitted, fitToScreen]);

  useEffect(() => {
    if (fit2DNonce > 0) fitToScreen();
  }, [fit2DNonce, fitToScreen]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    if (Math.abs(zoom2D - lastImperativeZoomRef.current) < 0.002) return;
    const oldScale = stage.scaleX();
    const center = { x: size.width / 2, y: size.height / 2 };
    const worldPoint = {
      x: (center.x - stage.x()) / oldScale,
      y: (center.y - stage.y()) / oldScale,
    };
    const nextPos = {
      x: center.x - worldPoint.x * zoom2D,
      y: center.y - worldPoint.y * zoom2D,
    };
    applyStageViewport(zoom2D, nextPos.x, nextPos.y);
  }, [zoom2D, size.width, size.height, applyStageViewport]);

  const getPointerWorldMeters = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return null;
    const pos = stage.getPointerPosition();
    if (!pos) return null;
    const scale = stage.scaleX() || 1;
    return {
      x: (pos.x - stage.x()) / (BASE_PPM * scale),
      y: (pos.y - stage.y()) / (BASE_PPM * scale),
    };
  }, []);

  const placeToolAt = useCallback((tool: EditorTool, rawX: number, rawY: number) => {
    if (tool === 'select' || tool === 'pan') return;
    const store = useVenueStore.getState();
    const step = store.snapToGrid ? store.gridStepMeters : null;
    const x = step ? Math.round(rawX / step) * step : rawX;
    const y = step ? Math.round(rawY / step) * step : rawY;

    if (tool === 'table-round') store.addTable('round', x, y);
    else if (tool === 'table-rect') store.addTable('rect', x, y);
    else store.addFixture(tool, x, y);
  }, []);

  // Spotlight table focus & 60 FPS Konva pulse animation (zero React re-renders)
  useEffect(() => {
    if (!spotlightTableId) return;
    const tbl = venue.tables.find((t) => t.id === spotlightTableId);
    const stage = stageRef.current;
    const layer = marqueeLayerRef.current;
    if (!tbl || !stage) return;

    const scale = stage.scaleX();
    if (scale > 1.05) {
      applyStageViewport(
        scale,
        Math.round(size.width / 2 - tbl.x * BASE_PPM * scale),
        Math.round(size.height / 2 - tbl.y * BASE_PPM * scale)
      );
    }

    const baseR = (Math.max(tbl.width, tbl.height) / 2) * BASE_PPM + 14;
    const anim = new Konva.Animation((frame) => {
      const circle = spotlightCircleRef.current;
      if (!circle || !frame) return;
      const pulse = 0.5 + 0.5 * Math.sin(frame.time * 0.008);
      circle.radius(baseR + pulse * 14);
      circle.opacity(0.95 - pulse * 0.55);
    }, layer ?? undefined);
    anim.start();
    return () => {
      anim.stop();
    };
  }, [spotlightTableId, venue.tables, size.width, size.height, applyStageViewport]);

  // Layer 2 clipFunc: keeps all thermal/draught glows strictly inside hall walls
  const zoneClipFunc = useCallback(
    (ctx: Konva.Context) => {
      const poly = getHallPolygon(venue.hall);
      if (poly.length === 0) return;
      ctx.beginPath();
      for (let i = 0; i < poly.length; i++) {
        const px = poly[i].x * BASE_PPM;
        const py = poly[i].y * BASE_PPM;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    },
    [venue.hall]
  );

  // Layer 1: single Canvas 2D sceneFunc for floor, clipped grid, walls, and dimension labels
  const hallSceneFunc = useCallback(
    (ctx: Konva.Context) => {
      const hall = venue.hall;
      const poly = getHallPolygon(hall);
      if (poly.length === 0) return;

      const drawPolyPath = () => {
        ctx.beginPath();
        for (let i = 0; i < poly.length; i++) {
          const px = poly[i].x * BASE_PPM;
          const py = poly[i].y * BASE_PPM;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      };

      drawPolyPath();
      ctx.fillStyle = '#fcfbf7';
      ctx.fill();

      ctx.save();
      drawPolyPath();
      ctx.clip();

      ctx.lineWidth = 0.75;
      ctx.strokeStyle = '#f1f5f9';
      ctx.beginPath();
      for (let x = 1; x < hall.width; x += 1) {
        if (x % 4 === 0) continue;
        ctx.moveTo(x * BASE_PPM, 0);
        ctx.lineTo(x * BASE_PPM, hall.length * BASE_PPM);
      }
      for (let y = 1; y < hall.length; y += 1) {
        if (y % 4 === 0) continue;
        ctx.moveTo(0, y * BASE_PPM);
        ctx.lineTo(hall.width * BASE_PPM, y * BASE_PPM);
      }
      ctx.stroke();

      ctx.lineWidth = 1.1;
      ctx.strokeStyle = '#e2e8f0';
      ctx.beginPath();
      for (let x = 4; x < hall.width; x += 4) {
        ctx.moveTo(x * BASE_PPM, 0);
        ctx.lineTo(x * BASE_PPM, hall.length * BASE_PPM);
      }
      for (let y = 4; y < hall.length; y += 4) {
        ctx.moveTo(0, y * BASE_PPM);
        ctx.lineTo(hall.width * BASE_PPM, y * BASE_PPM);
      }
      ctx.stroke();
      ctx.restore();

      drawPolyPath();
      ctx.lineJoin = 'miter';
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#334155';
      ctx.stroke();

      drawPolyPath();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#f8fafc';
      ctx.stroke();

      ctx.fillStyle = '#475569';
      ctx.font = 'bold 11px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${hall.width}m`, (hall.width * BASE_PPM) / 2, -12);
      ctx.textAlign = 'right';
      ctx.fillText(`${hall.length}m`, -10, (hall.length * BASE_PPM) / 2 + 4);
    },
    [venue.hall]
  );

  const rivalrySceneFunc = useCallback(
    (ctx: Konva.Context) => {
      if (lintReport.rivalryPairs.length === 0) return;
      const tblMap = new Map(venue.tables.map((t) => [t.id, t]));
      for (const arc of lintReport.rivalryPairs) {
        const tA = tblMap.get(arc.tableIdA);
        const tB = tblMap.get(arc.tableIdB);
        if (!tA || !tB) continue;

        const ax = tA.x * BASE_PPM;
        const ay = tA.y * BASE_PPM;
        const bx = tB.x * BASE_PPM;
        const by = tB.y * BASE_PPM;
        const mx = (ax + bx) / 2;
        const my = (ay + by) / 2;
        const dx = bx - ax;
        const dy = by - ay;
        const len = Math.hypot(dx, dy) || 1;
        // Perpendicular arc bow so line never overlaps straight center axis
        const bow = Math.min(34, Math.max(16, len * 0.22));
        const cx = mx - (dy / len) * bow;
        const cy = my + (dx / len) * bow;

        ctx.save();
        ctx.beginPath();
        ctx.setLineDash([6, 4]);
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = '#dc2626';
        ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo(cx, cy, bx, by);
        ctx.stroke();

        // Midpoint curve anchor at t = 0.5
        const qx = 0.25 * ax + 0.5 * cx + 0.25 * bx;
        const qy = 0.25 * ay + 0.5 * cy + 0.25 * by;
        ctx.setLineDash([]);
        ctx.font = 'bold 9.5px Inter, system-ui, sans-serif';
        const tw = ctx.measureText(arc.label).width + 10;
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(qx - tw / 2, qy - 8, tw, 16);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(arc.label, qx, qy);
        ctx.restore();
      }
    },
    [lintReport.rivalryPairs, venue.tables]
  );

  // Layer 4: imperative red overlap highlights + "Overlap" pills
  const overlapSceneFunc = useCallback((ctx: Konva.Context) => {
    const items = overlapVisualsRef.current;
    if (items.length === 0) return;

    for (const ov of items) {
      ctx.save();
      ctx.translate(ov.xPx, ov.yPx);
      ctx.rotate((ov.rotation * Math.PI) / 180);

      ctx.fillStyle = 'rgba(239, 68, 68, 0.24)';
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 2.2;

      if (ov.isRound) {
        ctx.beginPath();
        ctx.arc(0, 0, ov.wPx / 2 + 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        const rx = -ov.wPx / 2 - 10;
        const ry = -ov.hPx / 2 - 10;
        const rw = ov.wPx + 20;
        const rh = ov.hPx + 20;
        ctx.beginPath();
        ctx.rect(rx, ry, rw, rh);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      // Upright "Overlap" pill above colliding item
      ctx.save();
      ctx.translate(ov.xPx, ov.yPx - ov.hPx / 2 - 22);
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.roundRect(-24, -9, 48, 17, 6);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 9.5px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Overlap', 0, 0);
      ctx.restore();
    }
  }, []);

  // Imperative Pan & Shift+Drag Marquee Handlers
  const handleStageMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const stage = stageRef.current;
    if (!stage) return;

    // Middle-mouse (button 1) or Right-mouse (button 2) pans from anywhere on canvas
    if (e.evt.button === 1 || e.evt.button === 2) {
      e.evt.preventDefault();
      panDragRef.current = {
        startClientX: e.evt.clientX,
        startClientY: e.evt.clientY,
        startStageX: stage.x(),
        startStageY: stage.y(),
        moved: false,
      };
      return;
    }

    if (e.evt.button !== 0) return;

    // Space+Drag or Pan tool pans from anywhere (Layer 3 ignores hits when isPanMode)
    if (isPanMode) {
      panDragRef.current = {
        startClientX: e.evt.clientX,
        startClientY: e.evt.clientY,
        startStageX: stage.x(),
        startStageY: stage.y(),
        moved: false,
      };
      return;
    }

    // Only act on empty canvas clicks/drags (tables/fixtures handle their own drags)
    if (e.target !== stage) return;

    // Shift + Left-Drag on empty canvas -> Marquee box multi-select
    if (e.evt.shiftKey && activeTool === 'select') {
      const pt = getPointerWorldMeters();
      if (!pt) return;

      marqueeRef.current = {
        active: true,
        startX: pt.x,
        startY: pt.y,
        endX: pt.x,
        endY: pt.y,
        additive: e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey,
      };

      const rect = marqueeRectRef.current;
      if (rect) {
        rect.setAttrs({
          x: pt.x * BASE_PPM,
          y: pt.y * BASE_PPM,
          width: 0,
          height: 0,
          visible: true,
        });
        marqueeLayerRef.current?.batchDraw();
      }
      return;
    }

    // Default Left-Click + Drag on empty canvas -> smooth panning in any tool
    panDragRef.current = {
      startClientX: e.evt.clientX,
      startClientY: e.evt.clientY,
      startStageX: stage.x(),
      startStageY: stage.y(),
      moved: false,
    };
  };

  const handleStageMouseMove = () => {
    const m = marqueeRef.current;
    if (!m || !m.active) return;
    const pt = getPointerWorldMeters();
    if (!pt) return;
    m.endX = pt.x;
    m.endY = pt.y;

    const rect = marqueeRectRef.current;
    if (rect) {
      rect.setAttrs({
        x: Math.min(m.startX, m.endX) * BASE_PPM,
        y: Math.min(m.startY, m.endY) * BASE_PPM,
        width: Math.abs(m.endX - m.startX) * BASE_PPM,
        height: Math.abs(m.endY - m.startY) * BASE_PPM,
      });
      marqueeLayerRef.current?.batchDraw();
    }
  };

  const handleStageMouseUp = () => {
    const m = marqueeRef.current;
    if (!m || !m.active) return;
    marqueeRef.current = null;

    const rect = marqueeRectRef.current;
    if (rect) {
      rect.visible(false);
      marqueeLayerRef.current?.batchDraw();
    }

    const minX = Math.min(m.startX, m.endX);
    const maxX = Math.max(m.startX, m.endX);
    const minY = Math.min(m.startY, m.endY);
    const maxY = Math.max(m.startY, m.endY);

    if (maxX - minX > 0.25 || maxY - minY > 0.25) {
      justFinishedMarqueeRef.current = true;
      const store = useVenueStore.getState();
      const boxed: SelectedItem[] = [];
      for (const t of store.venue.tables) {
        if (t.x >= minX && t.x <= maxX && t.y >= minY && t.y <= maxY) {
          boxed.push({ kind: 'table', id: t.id });
        }
      }
      for (const f of store.venue.fixtures) {
        if (f.x >= minX && f.x <= maxX && f.y >= minY && f.y <= maxY) {
          boxed.push({ kind: 'fixture', id: f.id });
        }
      }

      if (m.additive) {
        const merged = [...store.selectedItems];
        for (const item of boxed) {
          if (!isItemSelected(merged, item.kind, item.id)) merged.push(item);
        }
        store.setSelectedItems(merged);
      } else {
        store.setSelectedItems(boxed);
      }
    }
  };

  const handleStageTouchStart = (e: Konva.KonvaEventObject<TouchEvent>) => {
    const stage = stageRef.current;
    const touches = e.evt.touches;
    if (!stage || !touches) return;

    if (touches.length === 2) {
      e.evt.preventDefault();
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const t1 = touches[0];
      const t2 = touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY) || 1;
      const center = {
        x: (t1.clientX + t2.clientX) / 2 - rect.left,
        y: (t1.clientY + t2.clientY) / 2 - rect.top,
      };
      touchGestureRef.current = {
        mode: 'pinch',
        startClientX: 0,
        startClientY: 0,
        startStageX: stage.x(),
        startStageY: stage.y(),
        lastDist: dist,
        lastCenter: center,
        moved: true,
      };
      return;
    }

    if (touches.length === 1 && (e.target === stage || isPanMode || isMobileViewer)) {
      const t = touches[0];
      touchGestureRef.current = {
        mode: 'pan',
        startClientX: t.clientX,
        startClientY: t.clientY,
        startStageX: stage.x(),
        startStageY: stage.y(),
        lastDist: 0,
        lastCenter: { x: 0, y: 0 },
        moved: false,
      };
    }
  };

  const handleStageTouchMove = (e: Konva.KonvaEventObject<TouchEvent>) => {
    const g = touchGestureRef.current;
    const stage = stageRef.current;
    const touches = e.evt.touches;
    if (!g || !stage || !touches) return;

    if (g.mode === 'pinch' && touches.length === 2) {
      e.evt.preventDefault();
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const t1 = touches[0];
      const t2 = touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY) || 1;
      const center = {
        x: (t1.clientX + t2.clientX) / 2 - rect.left,
        y: (t1.clientY + t2.clientY) / 2 - rect.top,
      };
      const oldScale = stage.scaleX() || 1;
      const nextScale = Math.min(3.0, Math.max(0.35, oldScale * (dist / g.lastDist)));
      const pointTo = {
        x: (g.lastCenter.x - stage.x()) / oldScale,
        y: (g.lastCenter.y - stage.y()) / oldScale,
      };
      const nextPos = {
        x: center.x - pointTo.x * nextScale,
        y: center.y - pointTo.y * nextScale,
      };
      applyStageViewport(nextScale, nextPos.x, nextPos.y);
      g.lastDist = dist;
      g.lastCenter = center;
      return;
    }

    if (g.mode === 'pan' && touches.length === 1) {
      const t = touches[0];
      const dx = t.clientX - g.startClientX;
      const dy = t.clientY - g.startClientY;
      if (!g.moved && Math.hypot(dx, dy) > 4) {
        g.moved = true;
      }
      if (g.moved) {
        e.evt.preventDefault();
        stage.position({ x: g.startStageX + dx, y: g.startStageY + dy });
        stage.batchDraw();
      }
    }
  };

  const handleStageTouchEnd = (e: Konva.KonvaEventObject<TouchEvent>) => {
    const g = touchGestureRef.current;
    const stage = stageRef.current;
    if (g?.mode === 'pinch' && stage) {
      const finalZoom = stage.scaleX() || 1;
      lastImperativeZoomRef.current = finalZoom;
      setZoom2D(finalZoom);
    }
    if (!e.evt.touches || e.evt.touches.length === 0) {
      touchGestureRef.current = null;
    }
  };

  const handleStageClick = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (justFinishedMarqueeRef.current) {
      justFinishedMarqueeRef.current = false;
      return;
    }
    if (justPannedRef.current) {
      justPannedRef.current = false;
      return;
    }
    if (e.target !== e.target.getStage()) return;

    if (activeTool !== 'select' && activeTool !== 'pan') {
      const pt = getPointerWorldMeters();
      if (pt) placeToolAt(activeTool, pt.x, pt.y);
    } else if (!isPanMode && !e.evt.shiftKey) {
      useVenueStore.getState().clearSelection();
    }
  };

  // Scroll wheel strictly zooms toward the cursor
  const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;

    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    const oldScale = stage.scaleX() || 1;
    const scaleBy = 1.08;
    const nextScale = Math.min(
      3,
      Math.max(0.35, e.evt.deltaY < 0 ? oldScale * scaleBy : oldScale / scaleBy)
    );

    const mousePointTo = {
      x: (pointer.x - stage.x()) / oldScale,
      y: (pointer.y - stage.y()) / oldScale,
    };

    const nextPos = {
      x: pointer.x - mousePointTo.x * nextScale,
      y: pointer.y - mousePointTo.y * nextScale,
    };

    applyStageViewport(nextScale, nextPos.x, nextPos.y);

    if (zoomTimerRef.current !== null) {
      window.clearTimeout(zoomTimerRef.current);
    }
    zoomTimerRef.current = window.setTimeout(() => {
      useVenueStore.getState().setZoom2D(nextScale);
    }, 100);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const tool = e.dataTransfer.getData('application/x-shaadi-tool') as EditorTool;
    if (!tool || tool === 'select' || tool === 'pan') return;
    const rect = containerRef.current?.getBoundingClientRect();
    const stage = stageRef.current;
    if (!rect || !stage) return;
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const scale = stage.scaleX() || 1;
    placeToolAt(
      tool,
      (px - stage.x()) / (BASE_PPM * scale),
      (py - stage.y()) / (BASE_PPM * scale)
    );
  };

  const handleItemSelect = useCallback(
    (kind: 'table' | 'fixture', id: string, multiToggle: boolean) => {
      const store = useVenueStore.getState();
      if (multiToggle) store.toggleSelectedItem({ kind, id });
      else store.selectSingle({ kind, id });
    },
    []
  );

  const handleItemDragStart = useCallback(
    (kind: 'table' | 'fixture', id: string, xPx: number, yPx: number) => {
      const store = useVenueStore.getState();
      let activeSel = store.selectedItems;
      if (!isItemSelected(activeSel, kind, id)) {
        const single: SelectedItem = { kind, id };
        store.selectSingle(single);
        activeSel = [single];
      }

      const lockedTableIds = new Set(
        store.venue.tables.filter((t) => t.isLocked).map((t) => t.id)
      );

      const coNodes: DragNodeEntry[] = [];
      const ignoreIds = new Set<string>([id]);

      for (const item of activeSel) {
        if (item.kind === kind && item.id === id) continue;
        if (item.kind === 'table' && lockedTableIds.has(item.id)) continue;
        const key = `${item.kind}:${item.id}`;
        const node = nodeRefsMap.current.get(key);
        if (!node) continue;
        ignoreIds.add(item.id);
        const zoneNode = item.kind === 'fixture' ? zoneRefsMap.current.get(item.id) : undefined;
        coNodes.push({
          kind: item.kind,
          id: item.id,
          node,
          zoneNode,
          startX: node.x(),
          startY: node.y(),
        });
      }

      const draggedNode = nodeRefsMap.current.get(`${kind}:${id}`) ?? null;
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        draggedNode?.stopDrag();
        return;
      }
      const draggedZoneNode = kind === 'fixture' ? zoneRefsMap.current.get(id) : undefined;

      dragStateRef.current = {
        originX: xPx,
        originY: yPx,
        draggedNode,
        draggedZoneNode,
        draggedZoneStartX: draggedZoneNode ? draggedZoneNode.x() : 0,
        draggedZoneStartY: draggedZoneNode ? draggedZoneNode.y() : 0,
        coNodes,
        ignoreIds,
      };
    },
    []
  );

  const handleItemDragMove = useCallback(
    (kind: 'table' | 'fixture', id: string, nxPx: number, nyPx: number) => {
      const ds = dragStateRef.current;
      if (!ds) return;
      const store = useVenueStore.getState();
      const { hall, tables, fixtures } = store.venue;

      // Clamp primary dragged item to hall bounds during drag so corners never poke outside walls
      let clampedX = nxPx / BASE_PPM;
      let clampedY = nyPx / BASE_PPM;

      if (kind === 'table') {
        const tbl = tables.find((t) => t.id === id);
        if (tbl) {
          const c = clampItemToHall(
            {
              x: clampedX,
              y: clampedY,
              width: tbl.width,
              height: tbl.height,
              rotation: tbl.rotation,
              shape: tbl.shape,
              entityKind: 'table',
            },
            hall
          );
          clampedX = c.x;
          clampedY = c.y;
        }
      } else {
        const fix = fixtures.find((f) => f.id === id);
        if (fix) {
          const c = clampItemToHall(
            {
              x: clampedX,
              y: clampedY,
              width: fix.width,
              height: fix.height,
              rotation: fix.rotation,
              entityKind: 'fixture',
              fixtureType: fix.type,
            },
            hall
          );
          clampedX = c.x;
          clampedY = c.y;
        }
      }

      const finalNxPx = clampedX * BASE_PPM;
      const finalNyPx = clampedY * BASE_PPM;
      if (ds.draggedNode) {
        ds.draggedNode.position({ x: finalNxPx, y: finalNyPx });
      }

      const dxPx = finalNxPx - ds.originX;
      const dyPx = finalNyPx - ds.originY;
      let zonesMoved = false;

      if (ds.draggedZoneNode) {
        ds.draggedZoneNode.position({
          x: ds.draggedZoneStartX + dxPx,
          y: ds.draggedZoneStartY + dyPx,
        });
        zonesMoved = true;
      }

      for (const co of ds.coNodes) {
        co.node.position({ x: co.startX + dxPx, y: co.startY + dyPx });
        if (co.zoneNode) {
          co.zoneNode.position({ x: co.startX + dxPx, y: co.startY + dyPx });
          zonesMoved = true;
        }
      }

      // Live 60 FPS overlap detection drawn onto Layer 4
      const overlaps: OverlapVisual[] = [];

      const checkOne = (itemKind: 'table' | 'fixture', itemId: string, curXPx: number, curYPx: number) => {
        const mx = curXPx / BASE_PPM;
        const my = curYPx / BASE_PPM;
        if (itemKind === 'table') {
          const t = tables.find((tbl) => tbl.id === itemId);
          if (!t) return;
          const cand = tableToCandidate({ ...t, x: mx, y: my });
          if (checkOverlap(cand, tables, fixtures, hall, ds.ignoreIds).overlaps) {
            overlaps.push({
              isRound: t.shape === 'round',
              xPx: curXPx,
              yPx: curYPx,
              wPx: t.width * BASE_PPM,
              hPx: t.height * BASE_PPM,
              rotation: t.rotation,
            });
          }
        } else {
          const f = fixtures.find((fx) => fx.id === itemId);
          if (!f) return;
          const cand = fixtureToCandidate({ ...f, x: mx, y: my });
          if (checkOverlap(cand, tables, fixtures, hall, ds.ignoreIds).overlaps) {
            overlaps.push({
              isRound: f.type === 'heater',
              xPx: curXPx,
              yPx: curYPx,
              wPx: f.width * BASE_PPM,
              hPx: f.height * BASE_PPM,
              rotation: f.rotation,
            });
          }
        }
      };

      checkOne(kind, id, finalNxPx, finalNyPx);
      for (const co of ds.coNodes) {
        checkOne(co.kind, co.id, co.startX + dxPx, co.startY + dyPx);
      }

      overlapVisualsRef.current = overlaps;
      marqueeLayerRef.current?.batchDraw();

      if (ds.coNodes.length > 0) {
        interactiveLayerRef.current?.batchDraw();
      }
      if (zonesMoved) {
        zonesLayerRef.current?.batchDraw();
      }
    },
    []
  );

  const handleItemDragEnd = useCallback(
    (kind: 'table' | 'fixture', id: string, nxPx: number, nyPx: number) => {
      const ds = dragStateRef.current;
      dragStateRef.current = null;

      // Clear live overlap overlay
      if (overlapVisualsRef.current.length > 0) {
        overlapVisualsRef.current = [];
        marqueeLayerRef.current?.batchDraw();
      }

      const store = useVenueStore.getState();
      const { hall, tables, fixtures } = store.venue;

      const revertAllNodes = () => {
        if (!ds) return;
        if (ds.draggedNode) ds.draggedNode.position({ x: ds.originX, y: ds.originY });
        if (ds.draggedZoneNode) {
          ds.draggedZoneNode.position({ x: ds.draggedZoneStartX, y: ds.draggedZoneStartY });
        }
        for (const co of ds.coNodes) {
          co.node.position({ x: co.startX, y: co.startY });
          if (co.zoneNode) co.zoneNode.position({ x: co.startX, y: co.startY });
        }
        interactiveLayerRef.current?.batchDraw();
        zonesLayerRef.current?.batchDraw();
      };

      // Multi-select group drop
      if (ds && ds.coNodes.length > 0) {
        const curX = ds.draggedNode ? ds.draggedNode.x() : nxPx;
        const curY = ds.draggedNode ? ds.draggedNode.y() : nyPx;
        const dxM = (curX - ds.originX) / BASE_PPM;
        const dyM = (curY - ds.originY) / BASE_PPM;
        if (dxM === 0 && dyM === 0) return;

        store.commitHistory();
        const ok = store.moveSelectedBy(dxM, dyM);
        if (!ok) {
          revertAllNodes();
        }
        return;
      }

      // Single item drop: clamp + snap within 1.5m or revert cleanly
      const rawX = (ds?.draggedNode ? ds.draggedNode.x() : nxPx) / BASE_PPM;
      const rawY = (ds?.draggedNode ? ds.draggedNode.y() : nyPx) / BASE_PPM;

      if (kind === 'table') {
        const cur = tables.find((t) => t.id === id);
        if (!cur) return;
        const cand = tableToCandidate({ ...cur, x: rawX, y: rawY });
        const valid = findNearestValidPosition(
          cand,
          tables,
          fixtures,
          hall,
          new Set(),
          store.gridStepMeters,
          1.5
        );
        if (!valid) {
          revertAllNodes();
          store.showToast('Overlap detected — reverted table to previous position.', 'warning');
          return;
        }
        if (valid.x !== cur.x || valid.y !== cur.y) {
          store.commitHistory();
          store.updateTable(id, { x: valid.x, y: valid.y }, false);
        } else {
          revertAllNodes();
        }
      } else {
        const cur = fixtures.find((f) => f.id === id);
        if (!cur) return;
        const cand = fixtureToCandidate({ ...cur, x: rawX, y: rawY });
        const valid = findNearestValidPosition(
          cand,
          tables,
          fixtures,
          hall,
          new Set(),
          store.gridStepMeters,
          1.5
        );
        if (!valid) {
          revertAllNodes();
          store.showToast('Overlap detected — reverted fixture to previous position.', 'warning');
          return;
        }
        if (valid.x !== cur.x || valid.y !== cur.y) {
          store.commitHistory();
          store.updateFixture(id, { x: valid.x, y: valid.y }, false);
        } else {
          revertAllNodes();
        }
      }
    },
    []
  );

  const handleRotateStart = useCallback(() => {
    useVenueStore.getState().commitHistory();
  }, []);

  const handleTableRotateEnd = useCallback((id: string, rotation: number): boolean => {
    return useVenueStore.getState().updateTable(id, { rotation }, false);
  }, []);

  const handleFixtureRotateEnd = useCallback((id: string, rotation: number): boolean => {
    return useVenueStore.getState().updateFixture(id, { rotation }, false);
  }, []);

  const zoneFixtures = useMemo(
    () =>
      showEffectZones
        ? venue.fixtures.filter(
            (f) =>
              f.type === 'heater' ||
              f.type === 'door' ||
              f.type === 'window' ||
              f.type === 'dj'
          )
        : [],
    [showEffectZones, venue.fixtures]
  );

  return (
    <div
      ref={containerRef}
      onPointerEnter={() => setActiveCanvasPane('2d')}
      onPointerDown={() => setActiveCanvasPane('2d')}
      onContextMenu={(e) => e.preventDefault()}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
      className={`relative w-full h-full touch-none bg-slate-100 overflow-hidden select-none ${
        isPanMode
          ? 'cursor-grab active:cursor-grabbing'
          : activeTool !== 'select'
          ? 'cursor-crosshair'
          : 'cursor-grab active:cursor-grabbing'
      }`}
    >
      <div
        className="absolute inset-0 pointer-events-none opacity-45"
        style={{
          backgroundImage:
            'linear-gradient(to right, #cbd5e1 1px, transparent 1px), linear-gradient(to bottom, #cbd5e1 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      />

      <Stage
        ref={stageRef}
        width={size.width}
        height={size.height}
        onMouseDown={handleStageMouseDown}
        onMouseMove={handleStageMouseMove}
        onMouseUp={handleStageMouseUp}
        onTouchStart={handleStageTouchStart}
        onTouchMove={handleStageTouchMove}
        onTouchEnd={handleStageTouchEnd}
        onClick={handleStageClick}
        onWheel={handleWheel}
      >
        {/* LAYER 1: Static Hall Floor, Clipped Grid & Perimeter Walls (listening=false) */}
        <Layer listening={false}>
          <Shape sceneFunc={hallSceneFunc} listening={false} perfectDrawEnabled={false} />
        </Layer>

        {/* LAYER 2: Clipped Environmental Zones + PDE Thermal Heatmap (listening=false) */}
        <Layer ref={zonesLayerRef} listening={false} clipFunc={zoneClipFunc}>
          {thermalCanvas && (
            <KonvaImage
              image={thermalCanvas}
              x={0}
              y={0}
              width={venue.hall.width * BASE_PPM}
              height={venue.hall.length * BASE_PPM}
              listening={false}
              perfectDrawEnabled={false}
            />
          )}
          {zoneFixtures.map((fixture) => (
            <ZoneItem2D
              key={fixture.id}
              fixture={fixture}
              ppm={BASE_PPM}
              registerZoneRef={registerZoneRef}
            />
          ))}
        </Layer>

        {/* LAYER 3: Interactive Tables & Fixtures */}
        <Layer ref={interactiveLayerRef} listening={!isPanMode}>
          {venue.fixtures.map((fixture) => (
            <FixtureNode2D
              key={fixture.id}
              fixture={fixture}
              ppm={BASE_PPM}
              isSelected={selectedFixtureIds.has(fixture.id)}
              showRotateHandle={singleSelected}
              snapStep={snapStep}
              registerNodeRef={registerNodeRef}
              onSelect={handleItemSelect}
              onDragStart={handleItemDragStart}
              onDragMove={handleItemDragMove}
              onDragEnd={handleItemDragEnd}
              onRotateStart={handleRotateStart}
              onRotateEnd={handleFixtureRotateEnd}
            />
          ))}

          {venue.tables.map((table) => (
            <TableNode2D
              key={table.id}
              table={table}
              ppm={BASE_PPM}
              isSelected={selectedTableIds.has(table.id)}
              conflictCount={lintReport.tableConflictMap[table.id]?.length ?? 0}
              showRotateHandle={singleSelected}
              snapStep={snapStep}
              heatmapFill={heatmapVisuals.fills[table.id] ?? null}
              heatmapSubtitle={heatmapVisuals.subs[table.id] ?? null}
              wheelchairAccessible={tableMetricsMap[table.id]?.wheelchairAccessible ?? false}
              registerNodeRef={registerNodeRef}
              onSelect={handleItemSelect}
              onDragStart={handleItemDragStart}
              onDragMove={handleItemDragMove}
              onDragEnd={handleItemDragEnd}
              onRotateStart={handleRotateStart}
              onRotateEnd={handleTableRotateEnd}
            />
          ))}
        </Layer>

        {/* LAYER 4: Selection Marquee & Overlap Highlights (listening=false) */}
        <Layer ref={marqueeLayerRef} listening={false}>
          <Rect
            ref={marqueeRectRef}
            visible={false}
            fill="rgba(37, 99, 235, 0.1)"
            stroke="#2563eb"
            strokeWidth={1.5}
            dash={[5, 3]}
            listening={false}
            perfectDrawEnabled={false}
          />
          <Shape sceneFunc={overlapSceneFunc} listening={false} perfectDrawEnabled={false} />
          <Shape sceneFunc={rivalrySceneFunc} listening={false} perfectDrawEnabled={false} />
          {spotlightTableId && (() => {
            const st = venue.tables.find((t) => t.id === spotlightTableId);
            if (!st) return null;
            return (
              <Circle
                ref={spotlightCircleRef}
                x={st.x * BASE_PPM}
                y={st.y * BASE_PPM}
                radius={(Math.max(st.width, st.height) / 2) * BASE_PPM + 16}
                stroke="#f59e0b"
                strokeWidth={3.5}
                fill="rgba(245, 158, 11, 0.14)"
                listening={false}
                perfectDrawEnabled={false}
              />
            );
          })()}
        </Layer>
      </Stage>

      {/* Active Tool or Multi-Select Hint Banner */}
      {activeTool !== 'select' && activeTool !== 'pan' && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-full bg-slate-900 text-white text-xs font-medium shadow-md flex items-center gap-2 pointer-events-none">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
          Click floor to place{' '}
          <strong className="text-amber-300 capitalize">{activeTool.replace('-', ' ')}</strong>
          {multiPlace && (
            <span className="text-slate-300 font-normal">• Multi-Place ON (Esc to stop)</span>
          )}
        </div>
      )}

      {activeTool === 'select' && selectedItems.length > 1 && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-full bg-blue-600 text-white text-xs font-semibold shadow-md flex items-center gap-2 pointer-events-none">
          <span>{selectedItems.length} items selected</span>
          <span className="text-blue-200 font-normal">• Drag any item to move group</span>
        </div>
      )}

      {/* Bottom-left Compact Scale Bar */}
      <div className="absolute bottom-3 left-3 flex items-center gap-2 bg-[#11141C]/85 backdrop-blur-md px-2.5 py-1.5 rounded-lg border border-white/[0.08] shadow-lg text-[10px] text-zinc-300 pointer-events-none">
        <div className="flex flex-col gap-0.5">
          <div className="flex justify-between text-[9px] font-mono text-zinc-400">
            <span>0</span>
            <span>5m</span>
          </div>
          <div
            className="h-1.5 border border-zinc-400/70 flex overflow-hidden rounded-[1px]"
            style={{ width: Math.max(36, Math.round(5 * BASE_PPM * zoom2D)) }}
          >
            <div className="w-1/2 h-full bg-[#E5B869]" />
            <div className="w-1/2 h-full bg-zinc-700" />
          </div>
        </div>
      </div>
    </div>
  );
};
