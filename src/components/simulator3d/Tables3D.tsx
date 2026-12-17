import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Hall, SelectedItem, Table } from '../../types/venue';
import { getTableChairTransforms } from '../../utils/geometry';
import { isItemSelected } from '../../store/venueStore';

interface Tables3DProps {
  tables: Table[];
  hall: Hall;
  selectedItems: SelectedItem[];
  conflictTableIds?: Set<string>;
  spotlightTableId?: string | null;
  heatmapColors?: Record<string, string>;
  onSelect: (id: string, multiToggle: boolean) => void;
}

// Shared static geometries & materials across all 40+ tables (zero per-render allocation)
const SHARED_CHARGER_GEO = new THREE.CylinderGeometry(0.145, 0.135, 0.012, 16);
const SHARED_NAPKIN_GEO = new THREE.BoxGeometry(0.11, 0.015, 0.15);
const SHARED_VASE_GEO = new THREE.CylinderGeometry(0.12, 0.08, 0.08, 12);
const SHARED_FOLIAGE_GEO = new THREE.SphereGeometry(0.19, 10, 8);
const SHARED_BLOOM_LG_GEO = new THREE.SphereGeometry(0.09, 8, 8);
const SHARED_BLOOM_MD_GEO = new THREE.SphereGeometry(0.075, 8, 8);
const SHARED_STAND_GEO = new THREE.BoxGeometry(0.08, 0.1, 0.02);

const SHARED_GOLD_MAT = new THREE.MeshStandardMaterial({
  color: '#c9a24b',
  roughness: 0.3,
  metalness: 0.78,
});
const SHARED_GOLD_STAND_MAT = new THREE.MeshStandardMaterial({
  color: '#d4af37',
  roughness: 0.25,
  metalness: 0.8,
});
const SHARED_NAPKIN_MAT = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  roughness: 0.85,
});
const SHARED_FOLIAGE_MAT = new THREE.MeshStandardMaterial({
  color: '#6b8e6b',
  roughness: 0.8,
});
const SHARED_BLOOM_IVORY_MAT = new THREE.MeshStandardMaterial({
  color: '#fffaf0',
  roughness: 0.7,
});
const SHARED_BLOOM_BLUSH_MAT = new THREE.MeshStandardMaterial({
  color: '#f6d6d6',
  roughness: 0.7,
});
const SHARED_BLOOM_CREAM_MAT = new THREE.MeshStandardMaterial({
  color: '#f4e1c1',
  roughness: 0.7,
});
const SHARED_SELECT_MAT = new THREE.MeshBasicMaterial({
  color: '#2563eb',
});
const SHARED_CONFLICT_MAT = new THREE.MeshBasicMaterial({
  color: '#ef4444',
  transparent: true,
  opacity: 0.9,
});

const SpotlightRing3D: React.FC<{ radius: number }> = ({ radius }) => {
  const meshRef = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const m = meshRef.current;
    if (!m) return;
    const s = 1 + 0.14 * Math.sin(clock.getElapsedTime() * 6.0);
    m.scale.set(s, s, 1);
  });
  return (
    <mesh ref={meshRef} position={[0, 1.15, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[radius + 0.35, radius + 0.58, 36]} />
      <meshBasicMaterial color="#f59e0b" transparent opacity={0.95} side={THREE.DoubleSide} />
    </mesh>
  );
};

const TableDecorations3D: React.FC<{
  placeSettings: Array<{ px: number; pz: number }>;
}> = React.memo(({ placeSettings }) => (
  <>
    {placeSettings.map((ps, idx) => (
      <group key={idx} position={[ps.px, 0.768, ps.pz]}>
        <mesh geometry={SHARED_CHARGER_GEO} material={SHARED_GOLD_MAT} />
        <mesh position={[0, 0.012, 0]} geometry={SHARED_NAPKIN_GEO} material={SHARED_NAPKIN_MAT} />
      </group>
    ))}

    <group position={[0, 0.77, 0]}>
      <mesh position={[0, 0.04, 0]} geometry={SHARED_VASE_GEO} material={SHARED_GOLD_MAT} />
      <mesh position={[0, 0.1, 0]} geometry={SHARED_FOLIAGE_GEO} material={SHARED_FOLIAGE_MAT} />
      <mesh position={[0, 0.18, 0]} geometry={SHARED_BLOOM_LG_GEO} material={SHARED_BLOOM_IVORY_MAT} />
      <mesh position={[0.1, 0.15, 0.06]} geometry={SHARED_BLOOM_MD_GEO} material={SHARED_BLOOM_BLUSH_MAT} />
      <mesh position={[-0.1, 0.15, -0.05]} geometry={SHARED_BLOOM_MD_GEO} material={SHARED_BLOOM_IVORY_MAT} />
      <mesh position={[0.04, 0.14, -0.1]} geometry={SHARED_BLOOM_MD_GEO} material={SHARED_BLOOM_CREAM_MAT} />
      <mesh position={[-0.08, 0.14, 0.09]} geometry={SHARED_BLOOM_MD_GEO} material={SHARED_BLOOM_BLUSH_MAT} />
      <mesh position={[0.2, 0.06, 0.18]} geometry={SHARED_STAND_GEO} material={SHARED_GOLD_STAND_MAT} />
    </group>
  </>
));

const SingleTable3D: React.FC<{
  table: Table;
  hallWidth: number;
  hallLength: number;
  isSelected: boolean;
  hasConflict: boolean;
  isSpotlight: boolean;
  heatmapColor: string | null;
  onSelect: (id: string, multiToggle: boolean) => void;
}> = React.memo(
  ({
    table,
    hallWidth,
    hallLength,
    isSelected,
    hasConflict,
    isSpotlight,
    heatmapColor,
    onSelect,
  }) => {
  const worldX = table.x - hallWidth / 2;
  const worldZ = table.y - hallLength / 2;
  const rotY = -(table.rotation * Math.PI) / 180;

  // Per-table cloth & top materials created once and mutated in-place (zero WebGL shader recompiles)
  const clothMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#f6f1e7',
        roughness: 0.82,
        metalness: 0.02,
      }),
    []
  );
  const topMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#fbf8f2',
        roughness: 0.7,
      }),
    []
  );

  useEffect(() => {
    return () => {
      clothMat.dispose();
      topMat.dispose();
    };
  }, [clothMat, topMat]);

  useLayoutEffect(() => {
    clothMat.color.set(heatmapColor ?? '#f6f1e7');
    topMat.color.set(heatmapColor ?? '#fbf8f2');
  }, [heatmapColor, clothMat, topMat]);

  const placeSettings = useMemo(() => {
    const localZero: Table = { ...table, x: 0, y: 0, rotation: 0 };
    const chairs = getTableChairTransforms(localZero);
    return chairs.map((c) => {
      const len = Math.hypot(c.x, c.y) || 1;
      const px = table.shape === 'round' ? (c.x / len) * (table.width / 2 - 0.24) : c.x * 0.62;
      const pz = table.shape === 'round' ? (c.y / len) * (table.width / 2 - 0.24) : c.y * 0.56;
      return { px, pz };
    });
  }, [table.shape, table.width, table.height, table.capacity]);

  return (
    <group
      position={[worldX, 0, worldZ]}
      rotation={[0, rotY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(
          table.id,
          e.nativeEvent.shiftKey || e.nativeEvent.ctrlKey || e.nativeEvent.metaKey
        );
      }}
    >
      {table.shape === 'round' ? (
        <group>
          <mesh position={[0, 0.37, 0]} castShadow receiveShadow material={clothMat}>
            <cylinderGeometry args={[table.width / 2, table.width / 2 + 0.08, 0.74, 28]} />
          </mesh>
          <mesh position={[0, 0.04, 0]} material={SHARED_GOLD_MAT}>
            <cylinderGeometry
              args={[table.width / 2 + 0.075, table.width / 2 + 0.082, 0.035, 28, 1, true]}
            />
          </mesh>
          <mesh position={[0, 0.75, 0]} receiveShadow material={topMat}>
            <cylinderGeometry args={[table.width / 2 + 0.01, table.width / 2 + 0.01, 0.025, 28]} />
          </mesh>
        </group>
      ) : (
        <group>
          <mesh position={[0, 0.37, 0]} castShadow receiveShadow material={clothMat}>
            <boxGeometry args={[table.width, 0.74, table.height]} />
          </mesh>
          <mesh position={[0, 0.03, 0]} material={SHARED_GOLD_MAT}>
            <boxGeometry args={[table.width + 0.02, 0.04, table.height + 0.02]} />
          </mesh>
          <mesh position={[0, 0.75, 0]} receiveShadow material={topMat}>
            <boxGeometry args={[table.width + 0.03, 0.025, table.height + 0.03]} />
          </mesh>
        </group>
      )}

      <TableDecorations3D placeSettings={placeSettings} />

      {hasConflict && (
        <mesh position={[0, 1.05, 0]} rotation={[-Math.PI / 2, 0, 0]} material={SHARED_CONFLICT_MAT}>
          <ringGeometry
            args={[
              Math.max(table.width, table.height) / 2 + 0.16,
              Math.max(table.width, table.height) / 2 + 0.28,
              32,
            ]}
          />
        </mesh>
      )}

      {isSpotlight && (
        <SpotlightRing3D radius={Math.max(table.width, table.height) / 2} />
      )}

      {isSelected && (
        <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]} material={SHARED_SELECT_MAT}>
          <ringGeometry
            args={[
              Math.max(table.width, table.height) / 2 + 0.45,
              Math.max(table.width, table.height) / 2 + 0.56,
              32,
            ]}
          />
        </mesh>
      )}
    </group>
  );
});

export const Tables3D: React.FC<Tables3DProps> = React.memo(
  ({
    tables,
    hall,
    selectedItems,
    conflictTableIds,
    spotlightTableId,
    heatmapColors,
    onSelect,
  }) => {
    return (
      <group>
        {tables.map((t) => (
          <SingleTable3D
            key={t.id}
            table={t}
            hallWidth={hall.width}
            hallLength={hall.length}
            isSelected={isItemSelected(selectedItems, 'table', t.id)}
            hasConflict={Boolean(conflictTableIds?.has(t.id))}
            isSpotlight={spotlightTableId === t.id}
            heatmapColor={heatmapColors?.[t.id] ?? null}
            onSelect={onSelect}
          />
        ))}
      </group>
    );
  }
);
