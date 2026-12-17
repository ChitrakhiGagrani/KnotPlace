import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type {
  BanquetTable,
  Guest,
  HeatmapField,
  SelectedEntity,
  TableMetrics,
  VenueState,
} from '../types/venue';
import { distance, getWallSpan } from '../engine/geometry';
import { tempToRgb } from '../utils/thermalColor';

type CameraPreset = 'aerial' | 'mandap' | 'draught' | 'elders';

interface Venue3DVisualizerProps {
  venue: VenueState;
  guests: Guest[];
  field: HeatmapField;
  tableMetrics: Map<string, TableMetrics>;
  selected: SelectedEntity;
  affectedPartitionIds: string[];
  showThermalFloor: boolean;
  onSelect: (entity: SelectedEntity) => void;
}

interface DraughtParticle {
  mesh: THREE.Mesh;
  originX: number;
  originZ: number;
  nx: number;
  nz: number;
  latX: number;
  latZ: number;
  latOffset: number;
  phase: number;
  reach: number;
  speed: number;
}

export const Venue3DVisualizer: React.FC<Venue3DVisualizerProps> = ({
  venue,
  guests,
  field,
  tableMetrics,
  selected,
  affectedPartitionIds,
  showThermalFloor,
  onSelect,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [preset, setPreset] = useState<CameraPreset>('aerial');

  // Keep refs to Three.js objects for incremental scene rebuild without tearing down WebGL context
  const sceneCtxRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    dynamicGroup: THREE.Group;
    floorMesh: THREE.Mesh;
    floorTexture: THREE.CanvasTexture;
    floorCanvas: HTMLCanvasElement;
    clickTargets: Array<{ mesh: THREE.Object3D; entity: SelectedEntity }>;
    draughtParticles: DraughtParticle[];
    flameMeshes: THREE.Mesh[];
    targetCamPos: THREE.Vector3 | null;
    targetLookAt: THREE.Vector3 | null;
  } | null>(null);

  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // Initialize Three.js WebGL renderer once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(300, container.clientWidth);
    const height = Math.max(240, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090E18');
    scene.fog = new THREE.Fog('#090E18', 38, 90);

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.2, 160);
    camera.position.set(0, 22, 24);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minDistance = 6;
    controls.maxDistance = 58;
    controls.target.set(0, 0.5, 0);

    // Studio nocturnal lighting
    const hemi = new THREE.HemisphereLight('#9DB8E8', '#1A1828', 0.85);
    scene.add(hemi);

    const dirLight = new THREE.DirectionalLight('#FFE5BE', 1.15);
    dirLight.position.set(14, 28, 18);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 75;
    dirLight.shadow.camera.left = -24;
    dirLight.shadow.camera.right = 24;
    dirLight.shadow.camera.top = 24;
    dirLight.shadow.camera.bottom = -24;
    scene.add(dirLight);

    // Subtle ground exterior apron
    const groundGeo = new THREE.PlaneGeometry(110, 110);
    const groundMat = new THREE.MeshStandardMaterial({
      color: '#0D1321',
      roughness: 0.95,
      metalness: 0.05,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.04;
    ground.receiveShadow = true;
    scene.add(ground);

    // Dynamic floor canvas texture
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = 256;
    floorCanvas.height = 192;
    const floorTexture = new THREE.CanvasTexture(floorCanvas);
    floorTexture.colorSpace = THREE.SRGBColorSpace;
    const floorGeo = new THREE.PlaneGeometry(1, 1);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTexture,
      roughness: 0.78,
      metalness: 0.08,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);

    const ctx = {
      scene,
      camera,
      renderer,
      controls,
      dynamicGroup,
      floorMesh,
      floorTexture,
      floorCanvas,
      clickTargets: [] as Array<{ mesh: THREE.Object3D; entity: SelectedEntity }>,
      draughtParticles: [] as DraughtParticle[],
      flameMeshes: [] as THREE.Mesh[],
      targetCamPos: null as THREE.Vector3 | null,
      targetLookAt: null as THREE.Vector3 | null,
    };
    sceneCtxRef.current = ctx;

    // Raycasting on pointer click (ignore drags)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const handleDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const handleUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const meshes = ctx.clickTargets.map((t) => t.mesh);
      const hits = raycaster.intersectObjects(meshes, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj) {
          const match = ctx.clickTargets.find((t) => t.mesh === obj);
          if (match) {
            onSelectRef.current(match.entity);
            return;
          }
          obj = obj.parent;
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', handleDown);
    renderer.domElement.addEventListener('pointerup', handleUp);

    // ResizeObserver
    const ro = new ResizeObserver(() => {
      if (!mountRef.current) return;
      const w = Math.max(300, mountRef.current.clientWidth);
      const h = Math.max(240, mountRef.current.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    // Animation loop
    let animId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;

      // Smooth camera preset transition
      if (ctx.targetCamPos && ctx.targetLookAt) {
        camera.position.lerp(ctx.targetCamPos, 0.08);
        controls.target.lerp(ctx.targetLookAt, 0.08);
        if (camera.position.distanceTo(ctx.targetCamPos) < 0.15) {
          ctx.targetCamPos = null;
          ctx.targetLookAt = null;
        }
      }

      // Animate winter cold draught wisps inward from open doors/windows
      for (const p of ctx.draughtParticles) {
        p.phase = (p.phase + dt * p.speed) % 1;
        const dist = p.phase * p.reach;
        const spread = p.latOffset * (1 + p.phase * 0.7);
        p.mesh.position.set(
          p.originX + p.nx * dist + p.latX * spread,
          0.35 + Math.sin(p.phase * Math.PI) * 0.35,
          p.originZ + p.nz * dist + p.latZ * spread,
        );
        const s = 0.7 + Math.sin(p.phase * Math.PI) * 0.6;
        p.mesh.scale.set(s, s * 0.6, s);
      }

      // Gentle flicker for Mandap havan & heater flames
      for (let i = 0; i < ctx.flameMeshes.length; i++) {
        const fm = ctx.flameMeshes[i];
        const pulse = 0.92 + Math.sin(elapsed * 7.5 + i * 1.7) * 0.12;
        fm.scale.set(pulse, 0.9 + Math.cos(elapsed * 9 + i) * 0.18, pulse);
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handleDown);
      renderer.domElement.removeEventListener('pointerup', handleUp);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Camera preset switcher
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;

    const halfW = venue.room.widthM / 2;
    const halfH = venue.room.heightM / 2;
    const to3D = (mx: number, my: number) => ({ x: mx - halfW, z: my - halfH });

    if (preset === 'aerial') {
      ctx.targetCamPos = new THREE.Vector3(0, Math.max(19, venue.room.widthM * 0.62), venue.room.heightM * 0.85);
      ctx.targetLookAt = new THREE.Vector3(0, 0.4, 0);
    } else if (preset === 'mandap') {
      const m = to3D(venue.mandap.x, venue.mandap.y);
      ctx.targetCamPos = new THREE.Vector3(m.x + 4, 6.2, m.z + 11);
      ctx.targetLookAt = new THREE.Vector3(m.x, 1.4, m.z);
    } else if (preset === 'draught') {
      const openDoor = venue.doors.find((d) => d.isOpen) ?? venue.doors[0];
      if (openDoor) {
        const sp = getWallSpan(openDoor.edge, openDoor.offsetRatio, openDoor.widthM, venue.room);
        const p = to3D(sp.cx, sp.cy);
        ctx.targetCamPos = new THREE.Vector3(p.x + sp.inwardNx * 9 + 4, 5.5, p.z + sp.inwardNy * 9 + 4);
        ctx.targetLookAt = new THREE.Vector3(p.x, 1.0, p.z);
      }
    } else if (preset === 'elders') {
      const dada = guests.find((g) => g.name.includes('Dada Harihar'));
      const tbl = dada?.assignedTableId
        ? venue.tables.find((t) => t.id === dada.assignedTableId)
        : venue.tables[0];
      if (tbl) {
        const p = to3D(tbl.x, tbl.y);
        ctx.targetCamPos = new THREE.Vector3(p.x + 5, 5.4, p.z + 6.5);
        ctx.targetLookAt = new THREE.Vector3(p.x, 0.9, p.z);
      }
    }
  }, [preset, venue.room.widthM, venue.room.heightM, venue.mandap, venue.doors, venue.tables, guests]);

  // Rebuild dynamic 3D scene & floor texture whenever venue, field, guests, or selection change
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;

    const { room } = venue;
    const halfW = room.widthM / 2;
    const halfH = room.heightM / 2;
    const to3DX = (mx: number) => mx - halfW;
    const to3DZ = (my: number) => my - halfH;

    // 1. Update floor size and canvas thermal texture
    ctx.floorMesh.scale.set(room.widthM, room.heightM, 1);
    const fCanvas = ctx.floorCanvas;
    const fCtx = fCanvas.getContext('2d');
    if (fCtx) {
      fCanvas.width = field.cols * 4;
      fCanvas.height = field.rows * 4;

      if (showThermalFloor) {
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = field.cols;
        tempCanvas.height = field.rows;
        const tCtx = tempCanvas.getContext('2d')!;
        const img = tCtx.createImageData(field.cols, field.rows);
        for (let i = 0; i < field.cells.length; i++) {
          const [r, g, b] = tempToRgb(field.cells[i].effectiveTempC);
          const p = i * 4;
          img.data[p] = r;
          img.data[p + 1] = g;
          img.data[p + 2] = b;
          img.data[p + 3] = 255;
        }
        tCtx.putImageData(img, 0, 0);
        fCtx.imageSmoothingEnabled = true;
        fCtx.drawImage(tempCanvas, 0, 0, fCanvas.width, fCanvas.height);

        // Darken slightly so tables & lights pop clearly
        fCtx.fillStyle = 'rgba(13, 19, 33, 0.25)';
        fCtx.fillRect(0, 0, fCanvas.width, fCanvas.height);
      } else {
        fCtx.fillStyle = '#1D2235';
        fCtx.fillRect(0, 0, fCanvas.width, fCanvas.height);
        // Ornate carpet runner down center aisle
        fCtx.fillStyle = '#5B1E28';
        const runnerW = fCanvas.width * 0.1;
        fCtx.fillRect((fCanvas.width - runnerW) / 2, fCanvas.height * 0.22, runnerW, fCanvas.height * 0.78);
      }

      // Draw affected partition highlights directly onto floor texture
      const affectedSet = new Set(affectedPartitionIds);
      const pw = fCanvas.width / room.partitionCols;
      const ph = fCanvas.height / room.partitionRows;
      for (let r = 0; r < room.partitionRows; r++) {
        for (let c = 0; c < room.partitionCols; c++) {
          const pid = `P-${r}-${c}`;
          const isAffected = affectedSet.has(pid);
          fCtx.strokeStyle = isAffected ? 'rgba(232, 155, 45, 0.8)' : 'rgba(245, 239, 230, 0.14)';
          fCtx.lineWidth = isAffected ? 2.5 : 1;
          fCtx.strokeRect(c * pw, r * ph, pw, ph);
        }
      }
      ctx.floorTexture.needsUpdate = true;
    }

    // 2. Dispose previous dynamic objects cleanly
    while (ctx.dynamicGroup.children.length > 0) {
      const child = ctx.dynamicGroup.children[0];
      ctx.dynamicGroup.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
    }
    ctx.clickTargets = [];
    ctx.draughtParticles = [];
    ctx.flameMeshes = [];

    const group = ctx.dynamicGroup;

    // 3. Perimeter low architectural walls so inside stays open to view
    const wallH = 2.6;
    const wallMat = new THREE.MeshStandardMaterial({
      color: '#25304A',
      transparent: true,
      opacity: 0.48,
      roughness: 0.8,
    });
    const addWall = (w: number, d: number, x: number, z: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), wallMat.clone());
      mesh.position.set(x, wallH / 2, z);
      group.add(mesh);
    };
    addWall(room.widthM, 0.18, 0, -halfH);
    addWall(room.widthM, 0.18, 0, halfH);
    addWall(0.18, room.heightM, -halfW, 0);
    addWall(0.18, room.heightM, halfW, 0);

    // 4. Windows + draft mist particles
    const winMat = new THREE.MeshStandardMaterial({
      color: '#63D2EB',
      emissive: '#1D6B82',
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.72,
    });
    for (const w of venue.windows) {
      const sp = getWallSpan(w.edge, w.offsetRatio, w.widthM, room);
      const isHoriz = w.edge === 'north' || w.edge === 'south';
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(isHoriz ? w.widthM : 0.26, 1.5, isHoriz ? 0.26 : w.widthM),
        winMat.clone(),
      );
      mesh.position.set(to3DX(sp.cx), 1.35, to3DZ(sp.cy));
      group.add(mesh);
      ctx.clickTargets.push({ mesh, entity: { kind: 'window', id: w.id } });

      if (w.drafty) {
        for (let k = 0; k < 5; k++) {
          const pMesh = new THREE.Mesh(
            new THREE.SphereGeometry(0.12, 8, 8),
            new THREE.MeshBasicMaterial({ color: '#7AE2F7', transparent: true, opacity: 0.55 }),
          );
          group.add(pMesh);
          ctx.draughtParticles.push({
            mesh: pMesh,
            originX: to3DX(sp.cx),
            originZ: to3DZ(sp.cy),
            nx: sp.inwardNx,
            nz: sp.inwardNy,
            latX: -sp.inwardNy,
            latZ: sp.inwardNx,
            latOffset: ((k % 3) - 1) * (w.widthM * 0.28),
            phase: k / 5,
            reach: 3.8 * w.chillFactor,
            speed: 0.45,
          });
        }
      }
    }

    // 5. Doors + strong open-door cold draught streams
    for (const d of venue.doors) {
      const sp = getWallSpan(d.edge, d.offsetRatio, d.widthM, room);
      const isHoriz = d.edge === 'north' || d.edge === 'south';
      const frameColor = d.isOpen ? '#34B37E' : '#F59E0B';
      const doorMesh = new THREE.Mesh(
        new THREE.BoxGeometry(isHoriz ? d.widthM : 0.34, 2.2, isHoriz ? 0.34 : d.widthM),
        new THREE.MeshStandardMaterial({
          color: frameColor,
          emissive: frameColor,
          emissiveIntensity: d.isOpen ? 0.28 : 0.12,
          transparent: true,
          opacity: d.isOpen ? 0.32 : 0.85,
        }),
      );
      doorMesh.position.set(to3DX(sp.cx), 1.1, to3DZ(sp.cy));
      group.add(doorMesh);
      ctx.clickTargets.push({ mesh: doorMesh, entity: { kind: 'door', id: d.id } });

      if (d.isOpen) {
        for (let k = 0; k < 9; k++) {
          const pMesh = new THREE.Mesh(
            new THREE.SphereGeometry(0.16, 8, 8),
            new THREE.MeshBasicMaterial({ color: '#58D3EE', transparent: true, opacity: 0.65 }),
          );
          group.add(pMesh);
          ctx.draughtParticles.push({
            mesh: pMesh,
            originX: to3DX(sp.cx),
            originZ: to3DZ(sp.cy),
            nx: sp.inwardNx,
            nz: sp.inwardNy,
            latX: -sp.inwardNy,
            latZ: sp.inwardNx,
            latOffset: ((k % 3) - 1) * (d.widthM * 0.32),
            phase: k / 9,
            reach: 7.5 * d.draughtIntensity,
            speed: 0.72 * d.draughtIntensity,
          });
        }
      }
    }

    // 6. Ornate 3D Shaadi Mandap
    {
      const m = venue.mandap;
      const mandapGroup = new THREE.Group();
      mandapGroup.position.set(to3DX(m.x), 0, to3DZ(m.y));

      // Raised stage dais
      const dais = new THREE.Mesh(
        new THREE.BoxGeometry(m.widthM, 0.36, m.heightM),
        new THREE.MeshStandardMaterial({ color: '#7D2832', roughness: 0.6, metalness: 0.15 }),
      );
      dais.position.y = 0.18;
      dais.castShadow = true;
      dais.receiveShadow = true;
      mandapGroup.add(dais);

      // Gold trim border
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(m.widthM + 0.14, 0.1, m.heightM + 0.14),
        new THREE.MeshStandardMaterial({ color: '#E89B2D', roughness: 0.35, metalness: 0.65 }),
      );
      trim.position.y = 0.34;
      mandapGroup.add(trim);

      // 4 carved pillars
      const pillarMat = new THREE.MeshStandardMaterial({
        color: '#E89B2D',
        roughness: 0.35,
        metalness: 0.65,
      });
      const px = m.widthM / 2 - 0.32;
      const pz = m.heightM / 2 - 0.32;
      for (const [cx, cz] of [
        [-px, -pz],
        [px, -pz],
        [-px, pz],
        [px, pz],
      ]) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 3.2, 12), pillarMat.clone());
        pillar.position.set(cx, 1.9, cz);
        pillar.castShadow = true;
        mandapGroup.add(pillar);
      }

      // Canopy roof
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(Math.max(m.widthM, m.heightM) * 0.72, 1.15, 4),
        new THREE.MeshStandardMaterial({
          color: '#A9323D',
          roughness: 0.7,
          transparent: true,
          opacity: 0.88,
        }),
      );
      roof.position.y = 4.05;
      roof.rotation.y = Math.PI / 4;
      mandapGroup.add(roof);

      // Sacred Havan Kund + warm flickering fire
      const kund = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.28, 0.95),
        new THREE.MeshStandardMaterial({ color: '#C2802B', roughness: 0.45, metalness: 0.5 }),
      );
      kund.position.y = 0.48;
      mandapGroup.add(kund);

      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.28, 0.65, 10),
        new THREE.MeshBasicMaterial({ color: '#FFBA42' }),
      );
      flame.position.y = 0.85;
      mandapGroup.add(flame);
      ctx.flameMeshes.push(flame);

      const havanLight = new THREE.PointLight('#FFAE38', 4.5, 14, 1.5);
      havanLight.position.set(0, 2.2, 0);
      mandapGroup.add(havanLight);

      group.add(mandapGroup);
      ctx.clickTargets.push({ mesh: mandapGroup, entity: { kind: 'mandap' } });
    }

    // 7. 3D Heaters (brass patio, tower blower, sigri)
    for (const h of venue.heaters) {
      const hGroup = new THREE.Group();
      hGroup.position.set(to3DX(h.x), 0, to3DZ(h.y));
      const isSelected = selected?.kind === 'heater' && selected.id === h.id;

      if (h.kind === 'sigri-brazier') {
        const bowl = new THREE.Mesh(
          new THREE.CylinderGeometry(0.42, 0.24, 0.55, 14),
          new THREE.MeshStandardMaterial({ color: '#B87A2B', metalness: 0.7, roughness: 0.35 }),
        );
        bowl.position.y = 0.32;
        hGroup.add(bowl);
      } else if (h.kind === 'tower-blower') {
        const tower = new THREE.Mesh(
          new THREE.BoxGeometry(0.45, 1.9, 0.45),
          new THREE.MeshStandardMaterial({ color: '#2F3952', metalness: 0.5, roughness: 0.45 }),
        );
        tower.position.y = 0.95;
        tower.castShadow = true;
        hGroup.add(tower);
      } else {
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.14, 2.25, 10),
          new THREE.MeshStandardMaterial({ color: '#D49A3A', metalness: 0.75, roughness: 0.3 }),
        );
        pole.position.y = 1.12;
        pole.castShadow = true;
        hGroup.add(pole);

        const cap = new THREE.Mesh(
          new THREE.ConeGeometry(0.58, 0.25, 16),
          new THREE.MeshStandardMaterial({ color: '#E8A845', metalness: 0.75, roughness: 0.25 }),
        );
        cap.position.y = 2.3;
        hGroup.add(cap);
      }

      if (h.active) {
        const glow = new THREE.Mesh(
          new THREE.SphereGeometry(0.24, 12, 12),
          new THREE.MeshBasicMaterial({ color: '#FF9E2C' }),
        );
        glow.position.y = h.kind === 'sigri-brazier' ? 0.62 : 1.75;
        hGroup.add(glow);
        ctx.flameMeshes.push(glow);

        const floorRing = new THREE.Mesh(
          new THREE.RingGeometry(0.55, h.radiusM * 0.45, 28),
          new THREE.MeshBasicMaterial({
            color: '#F59E2D',
            transparent: true,
            opacity: 0.14,
            side: THREE.DoubleSide,
          }),
        );
        floorRing.rotation.x = -Math.PI / 2;
        floorRing.position.y = 0.03;
        hGroup.add(floorRing);

        const light = new THREE.PointLight('#FF9C38', 2.4, h.radiusM * 1.4, 1.8);
        light.position.y = 1.9;
        hGroup.add(light);
      }

      if (isSelected) {
        const selRing = new THREE.Mesh(
          new THREE.RingGeometry(0.65, 0.8, 24),
          new THREE.MeshBasicMaterial({ color: '#FFFFFF', side: THREE.DoubleSide }),
        );
        selRing.rotation.x = -Math.PI / 2;
        selRing.position.y = 0.05;
        hGroup.add(selRing);
      }

      group.add(hGroup);
      ctx.clickTargets.push({ mesh: hGroup, entity: { kind: 'heater', id: h.id } });
    }

    // 8. 42 Banquet Tables + 400 Seated Guests
    const guestsByTable = new Map<string, Guest[]>();
    for (const t of venue.tables) guestsByTable.set(t.id, []);
    for (const g of guests) {
      if (g.assignedTableId && guestsByTable.has(g.assignedTableId)) {
        guestsByTable.get(g.assignedTableId)!.push(g);
      }
    }

    const tableById = new Map<string, BanquetTable>();
    for (const t of venue.tables) tableById.set(t.id, t);

    for (const t of venue.tables) {
      const tGroup = new THREE.Group();
      tGroup.position.set(to3DX(t.x), 0, to3DZ(t.y));
      const tm = tableMetrics.get(t.id);
      const seated = guestsByTable.get(t.id) ?? [];
      const hasHard = tm?.issues.some((i) => i.severity === 'hard') ?? false;
      const isSelected = selected?.kind === 'table' && selected.id === t.id;

      // Table top
      const clothColor = hasHard ? '#6D2430' : t.wheelchairAccessible ? '#24344E' : '#2B2B3F';
      const top = new THREE.Mesh(
        new THREE.CylinderGeometry(t.radiusM * 0.88, t.radiusM * 0.85, 0.14, 20),
        new THREE.MeshStandardMaterial({ color: clothColor, roughness: 0.7 }),
      );
      top.position.y = 0.74;
      top.castShadow = true;
      top.receiveShadow = true;
      tGroup.add(top);

      // Centerpiece floral diya
      const diya = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.12, 0.12, 10),
        new THREE.MeshStandardMaterial({
          color: '#E89B2D',
          emissive: '#D97B1E',
          emissiveIntensity: 0.45,
        }),
      );
      diya.position.y = 0.86;
      tGroup.add(diya);

      // Pedestal
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.35, 0.72, 10),
        new THREE.MeshStandardMaterial({ color: '#1E2433', roughness: 0.6 }),
      );
      leg.position.y = 0.36;
      tGroup.add(leg);

      // Status halo on floor
      if (isSelected || hasHard || t.wheelchairAccessible) {
        const ringColor = isSelected ? '#FFFFFF' : hasHard ? '#D94148' : '#3BA9C4';
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(t.radiusM + 0.12, t.radiusM + (isSelected ? 0.32 : 0.22), 24),
          new THREE.MeshBasicMaterial({
            color: ringColor,
            transparent: true,
            opacity: isSelected || hasHard ? 0.9 : 0.42,
            side: THREE.DoubleSide,
          }),
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.04;
        tGroup.add(ring);
      }

      // Seated guests around table
      const seatCount = Math.max(t.capacity, seated.length);
      const orbit = t.radiusM + 0.24;
      for (let i = 0; i < seatCount; i++) {
        const g = seated[i];
        if (!g) continue;
        const ang = (i / seatCount) * Math.PI * 2;
        const gx = Math.cos(ang) * orbit;
        const gz = Math.sin(ang) * orbit;

        const guestColor =
          g.mobility === 'wheelchair'
            ? '#3BA9C4'
            : g.conflictsWith.length > 0
              ? '#D94148'
              : g.isLastMinuteRsvp
                ? '#34B37E'
                : g.warmthNeed === 'critical'
                  ? '#F7B955'
                  : '#D5DDF0';

        // Torso
        const torso = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.14, 0.42, 8),
          new THREE.MeshStandardMaterial({ color: guestColor, roughness: 0.5 }),
        );
        torso.position.set(gx, 0.68, gz);
        torso.castShadow = true;
        tGroup.add(torso);

        // Head
        const head = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 8, 8),
          new THREE.MeshStandardMaterial({ color: '#F3DFC8', roughness: 0.6 }),
        );
        head.position.set(gx, 1.0, gz);
        tGroup.add(head);

        // Wheelchair wheel ring marker
        if (g.mobility === 'wheelchair') {
          const wheelRing = new THREE.Mesh(
            new THREE.TorusGeometry(0.24, 0.03, 6, 16),
            new THREE.MeshBasicMaterial({ color: '#58D3EE' }),
          );
          wheelRing.rotation.x = Math.PI / 2;
          wheelRing.position.set(gx, 0.22, gz);
          tGroup.add(wheelRing);
        }
      }

      group.add(tGroup);
      ctx.clickTargets.push({ mesh: tGroup, entity: { kind: 'table', id: t.id } });
    }

    // 9. Overhead 3D Rivalry Separation Arcs
    const seenPairs = new Set<string>();
    const guestById = new Map<string, Guest>();
    for (const g of guests) guestById.set(g.id, g);

    for (const g of guests) {
      for (const rid of g.conflictsWith) {
        const key = g.id < rid ? `${g.id}|${rid}` : `${rid}|${g.id}`;
        if (seenPairs.has(key)) continue;
        seenPairs.add(key);

        const rival = guestById.get(rid);
        if (!rival || !g.assignedTableId || !rival.assignedTableId) continue;
        const ta = tableById.get(g.assignedTableId);
        const tb = tableById.get(rival.assignedTableId);
        if (!ta || !tb) continue;

        const sameOrNear = ta.id === tb.id || distance(ta.x, ta.y, tb.x, tb.y) < 4.6;
        const p1 = new THREE.Vector3(to3DX(ta.x), 1.3, to3DZ(ta.y));
        const p2 = new THREE.Vector3(to3DX(tb.x), 1.3, to3DZ(tb.y));
        const mid = p1.clone().add(p2).multiplyScalar(0.5);
        mid.y += sameOrNear ? 3.8 : 2.6;

        const curve = new THREE.QuadraticBezierCurve3(p1, mid, p2);
        const points = curve.getPoints(28);
        const arcGeo = new THREE.BufferGeometry().setFromPoints(points);
        const arcMat = new THREE.LineBasicMaterial({
          color: sameOrNear ? '#FF4757' : '#D94148',
          transparent: true,
          opacity: sameOrNear ? 0.95 : 0.3,
        });
        const arcLine = new THREE.Line(arcGeo, arcMat);
        group.add(arcLine);
      }
    }
  }, [affectedPartitionIds, field, guests, selected, showThermalFloor, tableMetrics, venue]);

  return (
    <div ref={mountRef} className="relative h-full w-full overflow-hidden bg-[#090E18]">
      {/* Camera Presets Overlay */}
      <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-1.5 rounded-lg border border-[#2A334D] bg-[#0D1321]/88 p-1.5 backdrop-blur-md">
        {(
          [
            { id: 'aerial', label: 'Aerial Arena' },
            { id: 'mandap', label: 'Mandap Stage' },
            { id: 'elders', label: 'Grandparents Zone' },
            { id: 'draught', label: 'Baraat Draught' },
          ] as const
        ).map((cam) => (
          <button
            key={cam.id}
            type="button"
            onClick={() => setPreset(cam.id)}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              preset === cam.id
                ? 'bg-[#E89B2D] text-[#0D1321]'
                : 'text-[#A7B0C4] hover:bg-[#1F273D] hover:text-[#F5EFE6]'
            }`}
          >
            {cam.label}
          </button>
        ))}
      </div>

      {/* Orbit Helper Hint */}
      <div className="pointer-events-none absolute right-3 bottom-3 z-10 rounded-lg border border-[#2A334D] bg-[#0D1321]/85 px-3 py-1.5 text-[11px] text-[#A7B0C4] backdrop-blur-md">
        Drag to orbit · Scroll to zoom · Click any table, heater, or Mandap
      </div>
    </div>
  );
};
