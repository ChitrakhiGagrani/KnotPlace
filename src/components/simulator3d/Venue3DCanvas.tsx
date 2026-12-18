import React, { ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Eye,
  EyeOff,
  Hand,
  LogOut,
  RotateCcw,
  User,
} from 'lucide-react';
import { isItemSelected, useVenueStore } from '../../store/venueStore';
import { useGuestStore } from '../../store/guestStore';
import { evaluateVenueTables, getCachedThermalField } from '../../engine/spatialScore';
import { lintSeatingLayout, RivalryArc } from '../../engine/conflictLinter';
import { renderThermalCanvas } from '../../engine/thermalField';
import { getGroupTableColor, getWarmthTableColor } from '../../utils/heatmap';
import { getActiveCanvasPane, setActiveCanvasPane } from '../../utils/activePane';
import { getHallPolygon } from '../../utils/geometry';
import {
  computeSeatPovPose,
  findWorstSightlineTable,
  OVERVIEW_FOV,
  SEAT_POV_FOV,
  SeatPovPose,
} from '../../utils/seatPov';
import { ChairsInstanced3D } from './ChairsInstanced3D';
import { Tables3D } from './Tables3D';
import { Mandap3D } from './Mandap3D';
import { Fixture3D } from './Fixtures3D';
import { DraughtParticles3D } from './DraughtParticles3D';
import { Hall } from '../../types/venue';

type OrbitControlsImpl = ComponentRef<typeof OrbitControls>;

const DEFAULT_CAM_POS: [number, number, number] = [0, 22, 27];
const DEFAULT_TARGET: [number, number, number] = [0, 0, 0];
const WORLD_UP = new THREE.Vector3(0, 1, 0);

const RivalryArcs3D: React.FC<{
  rivalryPairs: RivalryArc[];
  tables: Array<{ id: string; x: number; y: number }>;
  hallWidth: number;
  hallLength: number;
}> = React.memo(({ rivalryPairs, tables, hallWidth, hallLength }) => {
  const curves = useMemo(() => {
    if (rivalryPairs.length === 0) return [];
    const tblMap = new Map(tables.map((t) => [t.id, t]));
    return rivalryPairs
      .map((arc) => {
        const a = tblMap.get(arc.tableIdA);
        const b = tblMap.get(arc.tableIdB);
        if (!a || !b) return null;
        const p0 = new THREE.Vector3(a.x - hallWidth / 2, 0.95, a.y - hallLength / 2);
        const p2 = new THREE.Vector3(b.x - hallWidth / 2, 0.95, b.y - hallLength / 2);
        const dist = p0.distanceTo(p2);
        const mid = p0.clone().add(p2).multiplyScalar(0.5);
        mid.y = Math.min(3.6, 1.5 + dist * 0.25);
        const bezier = new THREE.QuadraticBezierCurve3(p0, mid, p2);
        return {
          key: `${arc.tableIdA}-${arc.tableIdB}`,
          points: bezier.getPoints(24),
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [rivalryPairs, tables, hallWidth, hallLength]);

  if (curves.length === 0) return null;
  return (
    <group>
      {curves.map((c) => (
        <Line key={c.key} points={c.points} color="#ef4444" lineWidth={3} dashed dashSize={0.35} gapSize={0.2} />
      ))}
    </group>
  );
});

const FpsCounter: React.FC<{ onFps: (fps: number) => void }> = ({ onFps }) => {
  const frames = useRef(0);
  const last = useRef(performance.now());
  useFrame(() => {
    frames.current += 1;
    const now = performance.now();
    if (now - last.current >= 500) {
      onFps(Math.round((frames.current * 1000) / (now - last.current)));
      frames.current = 0;
      last.current = now;
    }
  });
  return null;
};

/**
 * Handles smooth WASD / Arrow-Key horizontal floor-plane camera glide,
 * smooth animated transitions into/out of First-Person Seat POV (y = 1.25m),
 * reactive tracking when tables/pillars/mandap move live, and view reset.
 */
const CameraRig3D: React.FC<{
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  keysRef: React.RefObject<Set<string>>;
  shiftRef: React.RefObject<boolean>;
  seatPovPose: SeatPovPose | null;
  seatPovTableId: string | null;
  seatPovRecenterNonce: number;
  onReady: (api: { resetView: () => void }) => void;
}> = ({
  controlsRef,
  keysRef,
  shiftRef,
  seatPovPose,
  seatPovTableId,
  seatPovRecenterNonce,
  onReady,
}) => {
  const { camera } = useThree();
  const forwardRef = useRef(new THREE.Vector3());
  const rightRef = useRef(new THREE.Vector3());

  const transitionRef = useRef<'none' | 'to-seat' | 'to-overview' | 'to-default'>('none');
  const savedOverviewRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const prevSeatTableRef = useRef<string | null>(null);
  const prevPoseKeyRef = useRef<string>('');
  const prevNonceRef = useRef<number>(seatPovRecenterNonce);

  const desiredEyeRef = useRef(new THREE.Vector3());
  const desiredTargetRef = useRef(new THREE.Vector3());
  const overviewPosRef = useRef(new THREE.Vector3(...DEFAULT_CAM_POS));
  const overviewTargetRef = useRef(new THREE.Vector3(...DEFAULT_TARGET));

  // Cancel scripted glide if user grabs controls while transitioning in Seat POV or overview
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    const onControlStart = () => {
      if (transitionRef.current === 'to-overview' || transitionRef.current === 'to-default') {
        transitionRef.current = 'none';
      } else if (transitionRef.current === 'to-seat') {
        // Snap eye position cleanly before releasing target lock so user orbits from the chair
        camera.position.copy(desiredEyeRef.current);
        transitionRef.current = 'none';
      }
    };
    controls.addEventListener('start', onControlStart);
    return () => controls.removeEventListener('start', onControlStart);
  }, [camera, controlsRef]);

  // Trigger camera transitions on Seat POV entry, seat/table/layout updates, recenter, or exit
  useEffect(() => {
    const controls = controlsRef.current;
    const prevTable = prevSeatTableRef.current;

    if (seatPovTableId && seatPovPose) {
      if (!prevTable) {
        // Entering Seat POV from aerial/free camera: preserve current overview pose
        savedOverviewRef.current = {
          pos: camera.position.clone(),
          target: controls ? controls.target.clone() : new THREE.Vector3(...DEFAULT_TARGET),
        };
      }

      const poseKey = `${seatPovTableId}:${seatPovPose.seatIndex}:${seatPovPose.eyePos[0].toFixed(3)},${seatPovPose.eyePos[2].toFixed(3)}:${seatPovPose.gazePoint[0].toFixed(3)},${seatPovPose.gazePoint[2].toFixed(3)}`;
      const nonceChanged = seatPovRecenterNonce !== prevNonceRef.current;

      if (poseKey !== prevPoseKeyRef.current || nonceChanged || !prevTable) {
        desiredEyeRef.current.set(...seatPovPose.eyePos);
        desiredTargetRef.current.set(...seatPovPose.orbitTarget);
        transitionRef.current = 'to-seat';
        prevPoseKeyRef.current = poseKey;
        prevNonceRef.current = seatPovRecenterNonce;
      }
    } else if (prevTable && !seatPovTableId) {
      // Exiting Seat POV: smoothly return to saved pre-POV overview
      const saved = savedOverviewRef.current;
      overviewPosRef.current.copy(saved ? saved.pos : new THREE.Vector3(...DEFAULT_CAM_POS));
      overviewTargetRef.current.copy(saved ? saved.target : new THREE.Vector3(...DEFAULT_TARGET));
      transitionRef.current = 'to-overview';
      prevPoseKeyRef.current = '';
    }

    prevSeatTableRef.current = seatPovTableId;
  }, [camera, controlsRef, seatPovPose, seatPovTableId, seatPovRecenterNonce]);

  useEffect(() => {
    const resetView = () => {
      const controls = controlsRef.current;
      transitionRef.current = 'none';
      savedOverviewRef.current = null;
      if (useVenueStore.getState().seatPovTableId) {
        useVenueStore.getState().exitSeatPov();
      }
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = OVERVIEW_FOV;
        camera.updateProjectionMatrix();
      }
      camera.position.set(...DEFAULT_CAM_POS);
      if (controls) {
        controls.target.set(...DEFAULT_TARGET);
        controls.update();
      }
    };

    onReady({ resetView });
  }, [camera, controlsRef, onReady]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const dt = Math.min(delta, 0.05);

    // Smoothly interpolate PerspectiveCamera FOV between Overview (44°) and Seat POV (58°)
    if (camera instanceof THREE.PerspectiveCamera) {
      const targetFov = seatPovTableId ? SEAT_POV_FOV : OVERVIEW_FOV;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-8 * dt));
        camera.updateProjectionMatrix();
      } else if (camera.fov !== targetFov) {
        camera.fov = targetFov;
        camera.updateProjectionMatrix();
      }
    }

    // Animated transition to Seat POV or back to Overview
    if (transitionRef.current === 'to-seat' && seatPovPose) {
      const alpha = 1 - Math.exp(-9 * dt);
      camera.position.lerp(desiredEyeRef.current, alpha);
      controls.target.lerp(desiredTargetRef.current, alpha);
      controls.update();

      if (
        camera.position.distanceTo(desiredEyeRef.current) < 0.015 &&
        controls.target.distanceTo(desiredTargetRef.current) < 0.015
      ) {
        camera.position.copy(desiredEyeRef.current);
        controls.target.copy(desiredTargetRef.current);
        controls.update();
        transitionRef.current = 'none';
      }
      return;
    }

    if (transitionRef.current === 'to-overview' || transitionRef.current === 'to-default') {
      const alpha = 1 - Math.exp(-8 * dt);
      camera.position.lerp(overviewPosRef.current, alpha);
      controls.target.lerp(overviewTargetRef.current, alpha);
      controls.update();

      if (
        camera.position.distanceTo(overviewPosRef.current) < 0.08 &&
        controls.target.distanceTo(overviewTargetRef.current) < 0.08
      ) {
        camera.position.copy(overviewPosRef.current);
        controls.target.copy(overviewTargetRef.current);
        controls.update();
        transitionRef.current = 'none';
      }
      return;
    }

    // Disable aerial WASD floor panning while seated in First-Person Seat POV
    if (seatPovTableId) return;

    const keys = keysRef.current;
    if (!keys || keys.size === 0) return;
    const mode = useVenueStore.getState().viewMode;
    if (mode === 'split' && getActiveCanvasPane() !== '3d') return;

    let fwdInput = 0;
    let rightInput = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) fwdInput += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) fwdInput -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) rightInput += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) rightInput -= 1;

    if (fwdInput === 0 && rightInput === 0) return;

    const speed = (shiftRef.current ? 24 : 12) * dt;

    const fwd = forwardRef.current;
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
    fwd.normalize();

    const right = rightRef.current;
    right.crossVectors(fwd, WORLD_UP).normalize();

    const len = Math.hypot(fwdInput, rightInput);
    const fNorm = (fwdInput / len) * speed;
    const rNorm = (rightInput / len) * speed;

    camera.position.addScaledVector(fwd, fNorm).addScaledVector(right, rNorm);
    controls.target.addScaledVector(fwd, fNorm).addScaledVector(right, rNorm);
    controls.update();
  });

  return null;
};

const HallArchitecture3D: React.FC<{
  hall: Hall;
  onFloorClick?: (worldX: number, worldZ: number, deltaPx: number) => void;
}> = React.memo(({ hall, onFloorClick }) => {
  const poly = useMemo(() => getHallPolygon(hall), [hall]);

  const floorGeo = useMemo(() => {
    const shape = new THREE.Shape();
    poly.forEach((pt, idx) => {
      const wx = pt.x - hall.width / 2;
      const wz = pt.y - hall.length / 2;
      if (idx === 0) shape.moveTo(wx, -wz);
      else shape.lineTo(wx, -wz);
    });
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    return geo;
  }, [poly, hall.width, hall.length]);

  const wallSegments = useMemo(() => {
    const segs: Array<{
      cx: number;
      cz: number;
      len: number;
      rotY: number;
      isFront: boolean;
    }> = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const ax = a.x - hall.width / 2;
      const az = a.y - hall.length / 2;
      const bx = b.x - hall.width / 2;
      const bz = b.y - hall.length / 2;
      const cx = (ax + bx) / 2;
      const cz = (az + bz) / 2;
      const len = Math.hypot(bx - ax, bz - az);
      const rotY = -Math.atan2(bz - az, bx - ax);
      const isFront = Math.abs(az - hall.length / 2) < 0.1 && Math.abs(bz - hall.length / 2) < 0.1;
      segs.push({ cx, cz, len, rotY, isFront });
    }
    return segs;
  }, [poly, hall.width, hall.length]);

  const wallH = hall.venueType === 'tent' ? 0.5 : hall.ceilingHeight;

  return (
    <group>
      <mesh
        geometry={floorGeo}
        receiveShadow
        position={[0, 0, 0]}
        onClick={(e) => {
          if (onFloorClick) {
            e.stopPropagation();
            onFloorClick(e.point.x, e.point.z, e.delta);
          }
        }}
      >
        <meshStandardMaterial color="#f6f3ec" roughness={0.55} metalness={0.05} />
      </mesh>

      <gridHelper
        args={[
          Math.max(hall.width, hall.length) + 12,
          Math.max(hall.width, hall.length) + 12,
          '#d6d3cb',
          '#ebe8e0',
        ]}
        position={[0, 0.004, 0]}
      />

      {wallSegments.map((seg, idx) => {
        const h = seg.isFront ? Math.min(0.65, wallH) : wallH;
        return (
          <group key={idx} position={[seg.cx, h / 2, seg.cz]} rotation={[0, seg.rotY, 0]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[seg.len + 0.24, h, 0.24]} />
              <meshStandardMaterial
                color={hall.venueType === 'tent' ? '#f3ece0' : '#f1efe9'}
                roughness={0.7}
              />
            </mesh>
            <mesh position={[0, h / 2 + 0.02, 0]}>
              <boxGeometry args={[seg.len + 0.26, 0.05, 0.27]} />
              <meshStandardMaterial color="#c9a24b" roughness={0.35} metalness={0.65} />
            </mesh>
          </group>
        );
      })}

      {hall.venueType === 'tent' &&
        poly.map((pt, idx) => (
          <group
            key={`pole-${idx}`}
            position={[pt.x - hall.width / 2, hall.ceilingHeight / 2, pt.y - hall.length / 2]}
          >
            <mesh castShadow>
              <cylinderGeometry args={[0.1, 0.12, hall.ceilingHeight, 10]} />
              <meshStandardMaterial color="#d4af37" roughness={0.3} metalness={0.75} />
            </mesh>
          </group>
        ))}
    </group>
  );
});

export const Venue3DCanvas: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const shiftRef = useRef(false);
  const cameraApiRef = useRef<{ resetView: () => void } | null>(null);

  const [fps, setFps] = useState(60);
  const [dragMode, setDragMode] = useState<'move' | 'rotate'>('move');
  const [spacePressed, setSpacePressed] = useState(false);
  const [altPressed, setAltPressed] = useState(false);

  const venue = useVenueStore((s) => s.venue);
  const viewMode = useVenueStore((s) => s.viewMode);
  const thermalConfig = useVenueStore((s) => s.thermalConfig);
  const activeTool = useVenueStore((s) => s.activeTool);
  const multiPlace = useVenueStore((s) => s.multiPlace);
  const selectedItems = useVenueStore((s) => s.selectedItems);
  const showEffectZones = useVenueStore((s) => s.showEffectZones);
  const clearSelection = useVenueStore((s) => s.clearSelection);
  const seatPovTableId = useVenueStore((s) => s.seatPovTableId);
  const seatPovChairIndex = useVenueStore((s) => s.seatPovChairIndex);
  const seatPovRecenterNonce = useVenueStore((s) => s.seatPovRecenterNonce);
  const enterSeatPov = useVenueStore((s) => s.enterSeatPov);
  const setSeatPovChairIndex = useVenueStore((s) => s.setSeatPovChairIndex);
  const recenterSeatPov = useVenueStore((s) => s.recenterSeatPov);
  const exitSeatPov = useVenueStore((s) => s.exitSeatPov);

  const heatmapMode = useGuestStore((s) => s.heatmapMode);
  const assignments = useGuestStore((s) => s.assignments);
  const unassignedGuestIds = useGuestStore((s) => s.unassignedGuestIds);
  const guests = useGuestStore((s) => s.guests);
  const groups = useGuestStore((s) => s.groups);
  const spotlightTableId = useGuestStore((s) => s.spotlightTableId);

  // Cached 2D PDE thermal floor texture: recomputes ONLY when hall/heaters/openings/pillars/wind change
  const thermalField = useMemo(
    () => (heatmapMode === 'warmth' ? getCachedThermalField(venue, thermalConfig) : null),
    [heatmapMode, venue, thermalConfig]
  );

  const thermalTexture = useMemo(() => {
    if (!thermalField) return null;
    const canvas = renderThermalCanvas(thermalField);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }, [thermalField]);

  useEffect(() => {
    return () => {
      thermalTexture?.dispose();
    };
  }, [thermalTexture]);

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

  const conflictTableIds = useMemo(
    () => new Set(Object.keys(lintReport.tableConflictMap)),
    [lintReport.tableConflictMap]
  );

  const heatmapColors = useMemo(() => {
    if (heatmapMode === 'off') return undefined;
    const map: Record<string, string> = {};
    if (heatmapMode === 'warmth') {
      const metrics = evaluateVenueTables(venue, thermalConfig);
      for (const t of venue.tables) {
        map[t.id] = getWarmthTableColor(metrics[t.id]);
      }
      return map;
    }
    const gMap = new Map(groups.map((g) => [g.id, g]));
    const gstMap = new Map(guests.map((g) => [g.id, g]));
    for (const t of venue.tables) {
      map[t.id] = getGroupTableColor(assignments[t.id] || [], gstMap, gMap);
    }
    return map;
  }, [heatmapMode, venue, thermalConfig, assignments, guests, groups]);

  const totalChairs = venue.tables.reduce((acc, t) => acc + t.capacity, 0);

  const tableMetricsMap = useMemo(
    () => evaluateVenueTables(venue, thermalConfig),
    [venue, thermalConfig]
  );

  const mandapFixture = useMemo(
    () => venue.fixtures.find((f) => f.type === 'mandap') ?? null,
    [venue.fixtures]
  );

  const activeSeatPovTable = useMemo(
    () => (seatPovTableId ? venue.tables.find((t) => t.id === seatPovTableId) ?? null : null),
    [seatPovTableId, venue.tables]
  );

  const activeSeatPovPose = useMemo(() => {
    if (!activeSeatPovTable) return null;
    return computeSeatPovPose(
      activeSeatPovTable,
      seatPovChairIndex,
      mandapFixture,
      venue.hall
    );
  }, [activeSeatPovTable, seatPovChairIndex, mandapFixture, venue.hall]);

  const activeSeatPovMetrics = activeSeatPovTable
    ? tableMetricsMap[activeSeatPovTable.id] ?? null
    : null;

  const activeSeatGuestInfo = useMemo(() => {
    if (!activeSeatPovTable || !activeSeatPovPose) return null;
    const tableGuestIds = assignments[activeSeatPovTable.id] ?? [];
    const guestMap = new Map(guests.map((g) => [g.id, g]));
    const groupMap = new Map(groups.map((g) => [g.id, g]));
    const seatedGuestId = tableGuestIds[activeSeatPovPose.seatIndex];
    const guest = seatedGuestId ? guestMap.get(seatedGuestId) ?? null : null;
    const group = guest ? groupMap.get(guest.familyGroupId) ?? null : null;
    return {
      guest,
      group,
      seatedCount: tableGuestIds.length,
    };
  }, [activeSeatPovTable, activeSeatPovPose, assignments, guests, groups]);

  const handleJumpWorstSightline = useCallback(() => {
    const worst = findWorstSightlineTable(venue.tables, tableMetricsMap);
    if (worst) enterSeatPov(worst.id, null);
  }, [venue.tables, tableMetricsMap, enterSeatPov]);

  // Dynamic Seat POV follow: if already in Seat POV and user selects a different table (e.g. in 2D),
  // smoothly glide the 3D guest camera straight into that newly selected table's seat.
  useEffect(() => {
    if (!seatPovTableId) return;
    if (selectedItems.length === 1 && selectedItems[0].kind === 'table') {
      const nextId = selectedItems[0].id;
      if (nextId !== seatPovTableId && venue.tables.some((t) => t.id === nextId)) {
        enterSeatPov(nextId, null);
      }
    }
  }, [seatPovTableId, selectedItems, venue.tables, enterSeatPov]);

  // Track WASD / Arrow Keys, Space (temporary pan), and Alt (temporary rotate)
  useEffect(() => {
    const isFormTarget = (el: EventTarget | null) => {
      const node = el as HTMLElement | null;
      return (
        node?.tagName === 'INPUT' ||
        node?.tagName === 'TEXTAREA' ||
        node?.tagName === 'SELECT'
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      shiftRef.current = e.shiftKey;
      setAltPressed(e.altKey);
      if (isFormTarget(e.target)) return;
      if (e.ctrlKey || e.metaKey) return;

      if (e.code === 'Space') {
        setSpacePressed(true);
        return;
      }

      const st = useVenueStore.getState();
      if (st.seatPovTableId) {
        if (e.key === 'Escape') {
          e.preventDefault();
          st.exitSeatPov();
          return;
        }
        if (e.key === '[' || e.code === 'ArrowLeft') {
          e.preventDefault();
          if (activeSeatPovPose) {
            st.setSeatPovChairIndex(
              (activeSeatPovPose.seatIndex - 1 + activeSeatPovPose.totalSeats) %
                activeSeatPovPose.totalSeats
            );
          }
          return;
        }
        if (e.key === ']' || e.code === 'ArrowRight') {
          e.preventDefault();
          if (activeSeatPovPose) {
            st.setSeatPovChairIndex(
              (activeSeatPovPose.seatIndex + 1) % activeSeatPovPose.totalSeats
            );
          }
          return;
        }
        if (e.key.toLowerCase() === 'r') {
          e.preventDefault();
          st.recenterSeatPov();
          return;
        }
      }

      if (e.altKey) return;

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
        keysRef.current.add(e.code);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      shiftRef.current = e.shiftKey;
      setAltPressed(e.altKey);
      if (e.code === 'Space') setSpacePressed(false);
      keysRef.current.delete(e.code);
    };

    const onBlur = () => {
      keysRef.current.clear();
      shiftRef.current = false;
      setSpacePressed(false);
      setAltPressed(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [activeSeatPovPose]);

  const handleRigReady = useCallback((api: { resetView: () => void }) => {
    cameraApiRef.current = api;
  }, []);

  const handleTableSelect = useCallback((id: string, multi: boolean) => {
    const store = useVenueStore.getState();
    if (multi) store.toggleSelectedItem({ kind: 'table', id });
    else store.selectSingle({ kind: 'table', id });
  }, []);

  const handleFixtureSelect = useCallback((id: string) => {
    useVenueStore.getState().selectSingle({ kind: 'fixture', id });
  }, []);

  const shadowBakeKey = useMemo(() => {
    const tKey = venue.tables
      .map(
        (t) =>
          `${t.id}:${t.x.toFixed(2)}:${t.y.toFixed(2)}:${t.width}:${t.height}:${t.rotation}:${t.shape}`
      )
      .join('|');
    const fKey = venue.fixtures
      .map(
        (f) =>
          `${f.id}:${f.x.toFixed(2)}:${f.y.toFixed(2)}:${f.width}:${f.height}:${f.rotation}`
      )
      .join('|');
    return `${venue.hall.width}x${venue.hall.length}:${venue.hall.shape}:${tKey}#${fKey}`;
  }, [venue.hall, venue.tables, venue.fixtures]);

  const handleFloorClick = useCallback((worldX: number, worldZ: number, deltaPx: number) => {
    if (deltaPx > 4) return;
    const store = useVenueStore.getState();
    const curTool = store.activeTool;
    if (curTool === 'select' || curTool === 'pan') {
      store.clearSelection();
      return;
    }
    const rawX = worldX + store.venue.hall.width / 2;
    const rawY = worldZ + store.venue.hall.length / 2;
    const step = store.snapToGrid ? store.gridStepMeters : null;
    const x = step ? Math.round(rawX / step) * step : rawX;
    const y = step ? Math.round(rawY / step) * step : rawY;
    const cx = Math.max(0.5, Math.min(store.venue.hall.width - 0.5, x));
    const cy = Math.max(0.5, Math.min(store.venue.hall.length - 0.5, y));

    if (curTool === 'table-round') store.addTable('round', cx, cy);
    else if (curTool === 'table-rect') store.addTable('rect', cx, cy);
    else store.addFixture(curTool, cx, cy);
  }, []);

  const isSeatPov = Boolean(activeSeatPovTable && activeSeatPovPose);

  const sortedTables = useMemo(
    () =>
      [...venue.tables].sort((a, b) =>
        a.label.localeCompare(b.label, undefined, { numeric: true })
      ),
    [venue.tables]
  );

  const handleToggleSeatPov = useCallback(() => {
    if (isSeatPov) {
      exitSeatPov();
      return;
    }
    const selTable = selectedItems.find((i) => i.kind === 'table');
    const targetId = selTable?.id ?? sortedTables[0]?.id;
    if (targetId) enterSeatPov(targetId, null);
  }, [isSeatPov, exitSeatPov, selectedItems, sortedTables, enterSeatPov]);

  const handleStepTable = useCallback(
    (delta: -1 | 1) => {
      if (!activeSeatPovTable || sortedTables.length === 0) return;
      const idx = sortedTables.findIndex((t) => t.id === activeSeatPovTable.id);
      const nextIdx = (idx + delta + sortedTables.length) % sortedTables.length;
      enterSeatPov(sortedTables[nextIdx].id, null);
    },
    [activeSeatPovTable, sortedTables, enterSeatPov]
  );

  // Effective Left-Drag mode: in Seat POV, left-drag always swivels guest gaze smoothly in place
  const effectiveMove = isSeatPov
    ? false
    : spacePressed
      ? true
      : altPressed
        ? false
        : dragMode === 'move';

  const mouseButtonsConfig = useMemo(() => {
    if (isSeatPov) {
      return {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.ROTATE,
        RIGHT: THREE.MOUSE.ROTATE,
      };
    }
    return effectiveMove
      ? {
          LEFT: THREE.MOUSE.PAN,
          MIDDLE: THREE.MOUSE.PAN,
          RIGHT: THREE.MOUSE.ROTATE,
        }
      : {
          LEFT: THREE.MOUSE.ROTATE,
          MIDDLE: THREE.MOUSE.PAN,
          RIGHT: THREE.MOUSE.PAN,
        };
  }, [effectiveMove, isSeatPov]);

  const touchesConfig = useMemo(() => {
    if (isSeatPov) {
      return {
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.ROTATE,
      };
    }
    return effectiveMove
      ? {
          ONE: THREE.TOUCH.PAN,
          TWO: THREE.TOUCH.DOLLY_ROTATE,
        }
      : {
          ONE: THREE.TOUCH.ROTATE,
          TWO: THREE.TOUCH.DOLLY_PAN,
        };
  }, [effectiveMove, isSeatPov]);

  return (
    <div
      ref={containerRef}
      onPointerEnter={() => setActiveCanvasPane('3d')}
      onPointerDown={() => setActiveCanvasPane('3d')}
      onContextMenu={(e) => e.preventDefault()}
      className={`relative w-full h-full touch-none bg-gradient-to-b from-slate-900 via-slate-800 to-amber-950/30 overflow-hidden ${
        effectiveMove ? 'cursor-grab active:cursor-grabbing' : isSeatPov ? 'cursor-move' : ''
      }`}
    >
      <Canvas
        shadows
        dpr={[1, 1.5]}
        camera={{ position: DEFAULT_CAM_POS, fov: OVERVIEW_FOV, near: 0.12, far: 180 }}
        onPointerMissed={() => clearSelection()}
      >
        <color attach="background" args={['#1c1b22']} />
        <fog attach="fog" args={['#1c1b22', 45, 115]} />

        <Environment resolution={256}>
          <group rotation={[-Math.PI / 3, 0, 1]}>
            <Lightformer
              form="circle"
              intensity={2.4}
              color="#ffcf87"
              scale={14}
              position={[0, 12, -10]}
            />
            <Lightformer
              form="rect"
              intensity={1.2}
              color="#ffe6c7"
              scale={[20, 6, 1]}
              position={[-12, 8, 10]}
            />
            <Lightformer
              form="rect"
              intensity={0.9}
              color="#a5c4e8"
              scale={[20, 6, 1]}
              position={[12, 6, -12]}
            />
          </group>
        </Environment>

        <ambientLight intensity={0.48} color="#fff3e0" />
        <hemisphereLight args={['#ffe8c8', '#3a3530', 0.42]} />
        <directionalLight
          position={[18, 28, 16]}
          intensity={1.35}
          color="#fff1db"
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-left={-28}
          shadow-camera-right={28}
          shadow-camera-top={28}
          shadow-camera-bottom={-28}
          shadow-bias={-0.0005}
        />

        <ContactShadows
          key={shadowBakeKey}
          frames={1}
          position={[0, 0.005, 0]}
          opacity={0.32}
          scale={Math.max(venue.hall.width, venue.hall.length) + 8}
          blur={1.8}
          far={4}
          resolution={512}
          color="#1e1b18"
        />

        <HallArchitecture3D hall={venue.hall} onFloorClick={handleFloorClick} />

        {thermalTexture && (
          <mesh
            position={[0, 0.008, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            raycast={() => null}
          >
            <planeGeometry args={[venue.hall.width, venue.hall.length]} />
            <meshBasicMaterial map={thermalTexture} transparent depthWrite={false} />
          </mesh>
        )}

        {venue.fixtures.map((fixture) => {
          const sel = isItemSelected(selectedItems, 'fixture', fixture.id);
          return fixture.type === 'mandap' ? (
            <Mandap3D
              key={fixture.id}
              fixture={fixture}
              hall={venue.hall}
              isSelected={sel}
              onSelect={() => handleFixtureSelect(fixture.id)}
            />
          ) : (
            <Fixture3D
              key={fixture.id}
              fixture={fixture}
              hall={venue.hall}
              isSelected={sel}
              showEffectZones={showEffectZones}
              onSelect={() => handleFixtureSelect(fixture.id)}
            />
          );
        })}

        <Tables3D
          tables={venue.tables}
          hall={venue.hall}
          selectedItems={selectedItems}
          conflictTableIds={conflictTableIds}
          spotlightTableId={spotlightTableId}
          heatmapColors={heatmapColors}
          onSelect={handleTableSelect}
        />

        <RivalryArcs3D
          rivalryPairs={lintReport.rivalryPairs}
          tables={venue.tables}
          hallWidth={venue.hall.width}
          hallLength={venue.hall.length}
        />

        <ChairsInstanced3D tables={venue.tables} hall={venue.hall} />

        <DraughtParticles3D
          fixtures={venue.fixtures}
          hall={venue.hall}
          visible={showEffectZones}
        />

        <OrbitControls
          ref={controlsRef}
          makeDefault
          screenSpacePanning={false}
          enableDamping
          dampingFactor={0.08}
          enablePan={!isSeatPov}
          enableZoom={!isSeatPov}
          zoomToCursor={!isSeatPov}
          rotateSpeed={isSeatPov ? -0.48 : 1}
          mouseButtons={mouseButtonsConfig}
          touches={touchesConfig}
          minPolarAngle={isSeatPov ? Math.PI * 0.22 : 0}
          maxPolarAngle={isSeatPov ? Math.PI * 0.72 : Math.PI / 2 - 0.05}
          minDistance={isSeatPov ? 0.2 : 4}
          maxDistance={isSeatPov ? 0.8 : 68}
        />

        <CameraRig3D
          controlsRef={controlsRef}
          keysRef={keysRef}
          shiftRef={shiftRef}
          seatPovPose={activeSeatPovPose}
          seatPovTableId={seatPovTableId}
          seatPovRecenterNonce={seatPovRecenterNonce}
          onReady={handleRigReady}
        />

        <FpsCounter onFps={setFps} />
      </Canvas>

      {/* Top-Left Performance & Placement HUD */}
      <div className="absolute top-3 left-3 right-3 flex items-center gap-2 pointer-events-none flex-wrap z-10">
        {viewMode === 'split' && (
          <div className="px-2.5 py-1 rounded-md bg-[#11141C]/85 backdrop-blur-md border border-white/[0.08] text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
            3D Walkthrough
          </div>
        )}
        <div className="px-2.5 py-1 rounded-lg bg-slate-900/80 backdrop-blur border border-white/10 text-[11px] font-medium text-slate-200 flex items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${
              fps >= 50 ? 'bg-emerald-400' : fps >= 30 ? 'bg-amber-400' : 'bg-rose-400'
            }`}
          />
          <span>{fps} FPS</span>
          <span className="text-slate-500">•</span>
          <span className="text-amber-300 font-semibold">{totalChairs} Instanced Chairs</span>
        </div>
        {activeTool !== 'select' && activeTool !== 'pan' && (
          <div className="px-2.5 py-1 rounded-lg bg-slate-900/90 border border-amber-400/40 text-[11px] font-medium text-white">
            Click 3D floor to place{' '}
            <strong className="text-amber-300 capitalize">{activeTool.replace('-', ' ')}</strong>
            {multiPlace ? ' (Multi-Place ON)' : ''}
          </div>
        )}
      </div>

      {/* Top-Center Active Seat POV HUD */}
      {isSeatPov && activeSeatPovTable && activeSeatPovPose && (
        <div className="absolute top-12 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1 rounded-xl bg-slate-950/90 backdrop-blur-xl border border-amber-400/40 px-3 py-1.5 text-[11px] text-slate-100 shadow-2xl max-w-[95%]">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
              <Eye className="w-3.5 h-3.5" />
              <span>
                {activeSeatPovTable.label} · Seat {activeSeatPovPose.seatIndex + 1}/
                {activeSeatPovPose.totalSeats}
              </span>
            </span>

            {activeSeatPovMetrics && (
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold tabular-nums border ${
                  activeSeatPovMetrics.mandapVisibility >= 0.45
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                }`}
              >
                Mandap {Math.round(activeSeatPovMetrics.mandapVisibility * 100)}%
                {activeSeatPovMetrics.mandapVisibility < 0.45 ? ' (Occluded)' : ' Clear'} ·{' '}
                {activeSeatPovMetrics.perceivedTempC.toFixed(1)}°C
              </span>
            )}

            <div className="flex items-center gap-1 pl-1 border-l border-white/10">
              <button
                type="button"
                onClick={() =>
                  setSeatPovChairIndex(
                    (activeSeatPovPose.seatIndex - 1 + activeSeatPovPose.totalSeats) %
                      activeSeatPovPose.totalSeats
                  )
                }
                title="Previous seat around this table ([)"
                className="p-1 rounded bg-white/5 hover:bg-white/15 text-slate-200 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="text-[10px] text-slate-400 px-0.5">Seat</span>
              <button
                type="button"
                onClick={() =>
                  setSeatPovChairIndex(
                    (activeSeatPovPose.seatIndex + 1) % activeSeatPovPose.totalSeats
                  )
                }
                title="Next seat around this table (])"
                className="p-1 rounded bg-white/5 hover:bg-white/15 text-slate-200 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1 pl-1 border-l border-white/10">
              <button
                type="button"
                onClick={() => handleStepTable(-1)}
                title="Jump to previous table"
                className="p-1 rounded bg-white/5 hover:bg-white/15 text-slate-200 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="text-[10px] text-slate-400 px-0.5">Table</span>
              <button
                type="button"
                onClick={() => handleStepTable(1)}
                title="Jump to next table"
                className="p-1 rounded bg-white/5 hover:bg-white/15 text-slate-200 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleJumpWorstSightline}
              title="Jump directly to the most Mandap-occluded table in the hall"
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-200 font-medium cursor-pointer"
            >
              <EyeOff className="w-3 h-3" />
              <span>Worst View</span>
            </button>

            <button
              type="button"
              onClick={recenterSeatPov}
              title="Re-center gaze directly at the Shaadi Mandap (R)"
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/5 hover:bg-amber-400/20 text-amber-200 font-medium cursor-pointer"
            >
              <Crosshair className="w-3 h-3" />
              <span>Mandap</span>
            </button>

            <button
              type="button"
              onClick={exitSeatPov}
              title="Exit First-Person Seat POV (Esc)"
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/30 text-rose-200 font-semibold cursor-pointer"
            >
              <LogOut className="w-3 h-3" />
              <span>Exit POV</span>
            </button>
          </div>

          {/* Live Sitting-As Guest Nameplate */}
          {activeSeatGuestInfo && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10.5px] text-slate-300 border-t border-white/10 pt-1 w-full">
              <User className="w-3 h-3 text-amber-300 shrink-0" />
              {activeSeatGuestInfo.guest ? (
                <>
                  <span>
                    Sitting as{' '}
                    <strong className="text-white">{activeSeatGuestInfo.guest.name}</strong>
                    {activeSeatGuestInfo.group ? ` (${activeSeatGuestInfo.group.name})` : ''}
                  </span>
                  {activeSeatGuestInfo.guest.tags
                    .filter((t) => t !== 'regular')
                    .map((tag) => (
                      <span
                        key={tag}
                        className={`px-1.5 py-0.2 rounded text-[9px] font-semibold uppercase ${
                          tag === 'elderly'
                            ? 'bg-amber-500/25 text-amber-200'
                            : tag === 'wheelchair'
                              ? 'bg-sky-500/25 text-sky-200'
                              : 'bg-indigo-500/25 text-indigo-200'
                        }`}
                      >
                        {tag}
                      </span>
                    ))}
                  <span className="text-slate-400 tabular-nums">
                    • {activeSeatGuestInfo.seatedCount}/{activeSeatPovTable.capacity} seated
                  </span>
                </>
              ) : (
                <span className="text-slate-400 tabular-nums">
                  Empty chair ({activeSeatGuestInfo.seatedCount}/{activeSeatPovTable.capacity}{' '}
                  seated at {activeSeatPovTable.label} — click Auto-Seat to assign guests)
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Bottom 3D Controls & Orbit Hint (scoped strictly inside 3D pane) */}
      <div className="absolute bottom-3 inset-x-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none z-10">
        <div className="flex items-center gap-1.5 flex-wrap pointer-events-auto">
          {!isSeatPov && (
            <div className="hidden md:inline-flex bg-slate-900/85 backdrop-blur border border-white/15 rounded-lg p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setDragMode('move')}
                title="Left-Drag glides forward/back/left/right across the floor; Right-Drag rotates"
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  dragMode === 'move'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Hand className="w-3 h-3" />
                Move
              </button>
              <button
                type="button"
                onClick={() => setDragMode('rotate')}
                title="Left-Drag rotates camera; Right-Drag pans across the floor"
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  dragMode === 'rotate'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Compass className="w-3 h-3" />
                Rotate
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleToggleSeatPov}
            disabled={venue.tables.length === 0}
            title={
              isSeatPov
                ? 'Return from Seat POV to overhead camera (Esc)'
                : 'Sit at selected table at guest eye-level (y = 1.25m) facing the Mandap'
            }
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg backdrop-blur border text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
              isSeatPov
                ? 'bg-amber-400 text-slate-950 border-amber-300 hover:bg-amber-300'
                : 'bg-slate-900/85 text-amber-300 border-amber-400/35 hover:bg-amber-400/15'
            }`}
          >
            <Eye className="w-3 h-3" />
            {isSeatPov ? 'Exit Seat POV' : 'Seat POV'}
          </button>

          <button
            type="button"
            onClick={() => cameraApiRef.current?.resetView()}
            title="Reset camera to full hall overview"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900/85 backdrop-blur border border-white/15 text-[11px] font-semibold text-slate-200 hover:text-amber-300 hover:border-amber-400/40 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Reset View
          </button>
        </div>

        <div
          className={`${
            viewMode === 'split' ? 'hidden 2xl:block' : 'hidden xl:block'
          } px-2.5 py-1 rounded-lg bg-slate-900/75 backdrop-blur border border-white/10 text-[10px] text-slate-300 max-w-full truncate`}
        >
          {isSeatPov
            ? 'Drag to Look Around • [ / ] Switch Seat • R Center Mandap • Esc Exit POV'
            : dragMode === 'move'
              ? 'Drag to Move • Right/Alt+Drag to Rotate • Scroll to Zoom • WASD'
              : 'Drag to Rotate • Right/Space+Drag to Move • Scroll to Zoom • WASD'}
        </div>
      </div>
    </div>
  );
};
