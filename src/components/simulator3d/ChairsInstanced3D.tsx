import React, { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Hall, Table } from '../../types/venue';
import { getTableChairTransforms } from '../../utils/geometry';

interface ChairsInstanced3DProps {
  tables: Table[];
  hall: Hall;
}

function colorizeGeometry(geo: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  const count = nonIndexed.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const c = new THREE.Color(hex);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  nonIndexed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return nonIndexed;
}

/**
 * Builds a single vertex-colored BufferGeometry matching Assets/chair.png:
 * White Louis medallion frame, tufted ivory seat & backrest, and brushed gold leg tips & trim.
 */
function buildLuxuryChairGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const WHITE = '#f6f5f0';
  const IVORY = '#efe9dc';
  const GOLD = '#c9a24b';

  const addPart = (geo: THREE.BufferGeometry, color: string, matrix?: THREE.Matrix4) => {
    if (matrix) geo.applyMatrix4(matrix);
    parts.push(colorizeGeometry(geo, color));
  };

  // 4 tapered legs (white upper, gold ferrule tip)
  const legOffsets: Array<[number, number]> = [
    [-0.18, -0.18],
    [0.18, -0.18],
    [-0.18, 0.18],
    [0.18, 0.18],
  ];
  for (const [lx, lz] of legOffsets) {
    const upper = new THREE.CylinderGeometry(0.022, 0.017, 0.36, 8);
    upper.translate(lx, 0.25, lz);
    addPart(upper, WHITE);

    const tip = new THREE.CylinderGeometry(0.017, 0.014, 0.07, 8);
    tip.translate(lx, 0.035, lz);
    addPart(tip, GOLD);
  }

  // Side H-stretchers
  for (const sx of [-0.18, 0.18]) {
    const stretcher = new THREE.CylinderGeometry(0.01, 0.01, 0.36, 6);
    stretcher.rotateX(Math.PI / 2);
    stretcher.translate(sx, 0.16, 0);
    addPart(stretcher, WHITE);
  }

  // Seat apron frame
  const apron = new THREE.BoxGeometry(0.42, 0.06, 0.42);
  apron.translate(0, 0.43, 0);
  addPart(apron, WHITE);

  // Plush upholstered seat cushion
  const cushion = new THREE.BoxGeometry(0.43, 0.075, 0.43);
  cushion.translate(0, 0.485, 0);
  addPart(cushion, IVORY);

  // Backrest side uprights connecting seat to medallion oval
  for (const bx of [-0.17, 0.17]) {
    const post = new THREE.CylinderGeometry(0.02, 0.022, 0.24, 8);
    post.rotateX(-0.08);
    post.translate(bx, 0.56, 0.19);
    addPart(post, WHITE);
  }

  // Medallion oval outer frame (torus scaled vertically into oval)
  const ovalFrame = new THREE.TorusGeometry(0.19, 0.024, 10, 24);
  ovalFrame.scale(1.0, 1.24, 0.75);
  ovalFrame.rotateX(-0.08);
  ovalFrame.translate(0, 0.78, 0.2);
  addPart(ovalFrame, WHITE);

  // Inner gold trim ring on backrest
  const goldTrim = new THREE.TorusGeometry(0.168, 0.008, 8, 24);
  goldTrim.scale(1.0, 1.24, 0.8);
  goldTrim.rotateX(-0.08);
  goldTrim.translate(0, 0.78, 0.195);
  addPart(goldTrim, GOLD);

  // Tufted oval backrest cushion
  const backPad = new THREE.CylinderGeometry(0.165, 0.165, 0.045, 20);
  backPad.rotateX(Math.PI / 2 - 0.08);
  backPad.scale(1.0, 1.22, 1.0);
  backPad.translate(0, 0.78, 0.2);
  addPart(backPad, IVORY);

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

const MAX_INSTANCES = 800;

export const ChairsInstanced3D: React.FC<ChairsInstanced3DProps> = React.memo(({ tables, hall }) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => buildLuxuryChairGeometry(), []);

  const chairTransforms = useMemo(() => {
    const list: Array<{ x: number; z: number; rotY: number }> = [];
    for (const t of tables) {
      const chairs = getTableChairTransforms(t);
      for (const ch of chairs) {
        list.push({
          x: ch.x - hall.width / 2,
          z: ch.y - hall.length / 2,
          rotY: -ch.rotationRad,
        });
      }
    }
    return list;
  }, [tables, hall.width, hall.length]);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const count = Math.min(chairTransforms.length, MAX_INSTANCES);
    mesh.count = count;

    for (let i = 0; i < count; i++) {
      const c = chairTransforms[i];
      dummy.position.set(c.x, 0, c.z);
      dummy.rotation.set(0, c.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [chairTransforms]);

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, undefined, MAX_INSTANCES]}
      castShadow
      receiveShadow
      frustumCulled={false}
    >
      <meshStandardMaterial vertexColors roughness={0.45} metalness={0.18} />
    </instancedMesh>
  );
});
