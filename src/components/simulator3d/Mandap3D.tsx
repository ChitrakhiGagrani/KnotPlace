import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Fixture, Hall } from '../../types/venue';

interface Mandap3DProps {
  fixture: Fixture;
  hall: Hall;
  isSelected: boolean;
  onSelect: () => void;
}

/**
 * Procedural 3D Royal Shaadi Mandap modeled directly after Assets/Saadi_Mandap.png:
 * Two-tier marble & gold plinth, front stairs + gold railings, 4 fluted Corinthian columns,
 * floral & draped canopy roof, crystal chandelier, glowing Havan Kund fire pit, and wedding chairs.
 */
export const Mandap3D: React.FC<Mandap3DProps> = ({
  fixture,
  hall,
  isSelected,
  onSelect,
}) => {
  const flameRef = useRef<THREE.Mesh>(null);
  const fireLightRef = useRef<THREE.PointLight>(null);

  const worldX = fixture.x - hall.width / 2;
  const worldZ = fixture.y - hall.length / 2;
  const rotY = -(fixture.rotation * Math.PI) / 180;

  const w = fixture.width;
  const d = fixture.height;
  const stageH = 0.44;
  const colH = 3.15;

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (flameRef.current) {
      flameRef.current.scale.y = 0.92 + Math.sin(t * 9) * 0.14;
      flameRef.current.scale.x = 0.95 + Math.cos(t * 7) * 0.08;
    }
    if (fireLightRef.current) {
      fireLightRef.current.intensity = 2.6 + Math.sin(t * 11) * 0.35;
    }
  });

  const colPositions: Array<[number, number]> = [
    [-w * 0.42, -d * 0.38],
    [w * 0.42, -d * 0.38],
    [-w * 0.42, d * 0.38],
    [w * 0.42, d * 0.38],
  ];

  const roofW = w * 0.88;
  const roofD = d * 0.82;

  return (
    <group
      position={[worldX, 0, worldZ]}
      rotation={[0, rotY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {/* Tier 1 Marble Plinth */}
      <mesh position={[0, 0.11, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, 0.22, d]} />
        <meshStandardMaterial color="#f5f2eb" roughness={0.35} metalness={0.05} />
      </mesh>
      <mesh position={[0, 0.225, 0]}>
        <boxGeometry args={[w + 0.04, 0.025, d + 0.04]} />
        <meshStandardMaterial color="#c9a24b" roughness={0.3} metalness={0.75} />
      </mesh>

      {/* Tier 2 Marble Plinth */}
      <mesh position={[0, 0.33, 0]} castShadow receiveShadow>
        <boxGeometry args={[w * 0.92, 0.22, d * 0.88]} />
        <meshStandardMaterial color="#faf8f3" roughness={0.3} metalness={0.05} />
      </mesh>
      <mesh position={[0, 0.445, 0]}>
        <boxGeometry args={[w * 0.92 + 0.04, 0.025, d * 0.88 + 0.04]} />
        <meshStandardMaterial color="#d4af37" roughness={0.28} metalness={0.8} />
      </mesh>

      {/* Front Center Steps + Ornate Gold Railings */}
      <group position={[0, 0, d * 0.47]}>
        <mesh position={[0, 0.075, 0.26]} castShadow receiveShadow>
          <boxGeometry args={[1.65, 0.15, 0.45]} />
          <meshStandardMaterial color="#f5f2eb" roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.22, 0.05]} castShadow receiveShadow>
          <boxGeometry args={[1.65, 0.16, 0.35]} />
          <meshStandardMaterial color="#faf8f3" roughness={0.35} />
        </mesh>
        {/* Left & Right Gold Railings */}
        {[-0.82, 0.82].map((rx, idx) => (
          <group key={idx} position={[rx, 0, 0.14]}>
            <mesh position={[0, 0.42, 0.24]}>
              <cylinderGeometry args={[0.022, 0.022, 0.72, 8]} />
              <meshStandardMaterial color="#c9a24b" roughness={0.25} metalness={0.85} />
            </mesh>
            <mesh position={[0, 0.62, -0.18]}>
              <cylinderGeometry args={[0.022, 0.022, 0.72, 8]} />
              <meshStandardMaterial color="#c9a24b" roughness={0.25} metalness={0.85} />
            </mesh>
            <mesh position={[0, 0.75, 0.03]} rotation={[0.42, 0, 0]}>
              <boxGeometry args={[0.04, 0.04, 0.56]} />
              <meshStandardMaterial color="#d4af37" roughness={0.25} metalness={0.85} />
            </mesh>
            {/* Floral cluster beside steps */}
            <mesh position={[rx > 0 ? 0.22 : -0.22, 0.16, 0.2]}>
              <sphereGeometry args={[0.2, 8, 8]} />
              <meshStandardMaterial color="#6e8c6a" roughness={0.85} />
            </mesh>
            <mesh position={[rx > 0 ? 0.22 : -0.22, 0.28, 0.22]}>
              <sphereGeometry args={[0.13, 8, 8]} />
              <meshStandardMaterial color="#fff7ed" roughness={0.7} />
            </mesh>
          </group>
        ))}
      </group>

      {/* 4 Fluted Corinthian Columns */}
      {colPositions.map(([cx, cz], idx) => (
        <group key={idx} position={[cx, stageH, cz]}>
          {/* Plinth & Gold Base Collar */}
          <mesh position={[0, 0.12, 0]}>
            <boxGeometry args={[0.38, 0.24, 0.38]} />
            <meshStandardMaterial color="#f8f6f0" roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.28, 0]}>
            <cylinderGeometry args={[0.17, 0.19, 0.08, 16]} />
            <meshStandardMaterial color="#c9a24b" roughness={0.28} metalness={0.82} />
          </mesh>
          {/* Fluted Column Shaft */}
          <mesh position={[0, colH / 2 + 0.12, 0]} castShadow>
            <cylinderGeometry args={[0.135, 0.15, colH - 0.35, 16]} />
            <meshStandardMaterial color="#faf8f3" roughness={0.4} />
          </mesh>
          {/* Mid Gold Band */}
          <mesh position={[0, 1.1, 0]}>
            <cylinderGeometry args={[0.16, 0.16, 0.12, 16]} />
            <meshStandardMaterial color="#d4af37" roughness={0.25} metalness={0.82} />
          </mesh>
          {/* Gold Corinthian Capital */}
          <mesh position={[0, colH - 0.15, 0]}>
            <cylinderGeometry args={[0.24, 0.14, 0.28, 12]} />
            <meshStandardMaterial color="#d4af37" roughness={0.28} metalness={0.82} />
          </mesh>
          <mesh position={[0, colH + 0.02, 0]}>
            <boxGeometry args={[0.42, 0.08, 0.42]} />
            <meshStandardMaterial color="#f8f6f0" roughness={0.35} />
          </mesh>

          {/* Draped Ivory Curtain Panels tied at mid-height */}
          <mesh position={[cx > 0 ? -0.14 : 0.14, colH * 0.52, 0]}>
            <cylinderGeometry args={[0.09, 0.15, colH * 0.88, 10]} />
            <meshStandardMaterial color="#f1e6d2" roughness={0.85} />
          </mesh>
          <mesh position={[cx > 0 ? -0.14 : 0.14, 1.15, 0]}>
            <sphereGeometry args={[0.13, 8, 8]} />
            <meshStandardMaterial color="#f6d6d6" roughness={0.75} />
          </mesh>
        </group>
      ))}

      {/* Coffered Canopy Roof + Gold Trim */}
      <group position={[0, stageH + colH + 0.14, 0]}>
        <mesh castShadow>
          <boxGeometry args={[roofW, 0.24, roofD]} />
          <meshStandardMaterial color="#faf8f3" roughness={0.38} />
        </mesh>
        <mesh position={[0, 0.14, 0]}>
          <boxGeometry args={[roofW + 0.18, 0.08, roofD + 0.18]} />
          <meshStandardMaterial color="#f5f2eb" roughness={0.35} />
        </mesh>
        <mesh position={[0, -0.13, 0]}>
          <boxGeometry args={[roofW + 0.04, 0.03, roofD + 0.04]} />
          <meshStandardMaterial color="#d4af37" roughness={0.28} metalness={0.8} />
        </mesh>

        {/* Floral Garlands along front & side canopy beams */}
        {Array.from({ length: 11 }).map((_, idx) => {
          const fx = -roofW * 0.42 + (idx / 10) * roofW * 0.84;
          const colors = ['#fffaf0', '#f5c6c6', '#fde2b8', '#7fa17a'];
          return (
            <mesh
              key={`f-${idx}`}
              position={[fx, -0.22, roofD * 0.48]}
            >
              <sphereGeometry args={[0.15, 8, 8]} />
              <meshStandardMaterial color={colors[idx % colors.length]} roughness={0.75} />
            </mesh>
          );
        })}

        {/* Central Hanging Crystal Chandelier */}
        <group position={[0, -0.5, 0]}>
          <mesh position={[0, 0.24, 0]}>
            <cylinderGeometry args={[0.02, 0.02, 0.45, 8]} />
            <meshStandardMaterial color="#d4af37" metalness={0.85} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0, 0]}>
            <coneGeometry args={[0.38, 0.4, 12, 1, true]} />
            <meshStandardMaterial
              color="#fff6d6"
              emissive="#ffcf70"
              emissiveIntensity={0.8}
              roughness={0.15}
              metalness={0.3}
              transparent
              opacity={0.85}
            />
          </mesh>
          <pointLight position={[0, -0.1, 0]} color="#ffd89b" intensity={3.2} distance={10} decay={2} />
        </group>
      </group>

      {/* Sacred Havan Kund Fire Pit + Floral Rangoli */}
      <group position={[0, stageH, 0]}>
        <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.45, 0.72, 24]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.09, 0]} castShadow>
          <boxGeometry args={[0.72, 0.16, 0.72]} />
          <meshStandardMaterial color="#c9a24b" roughness={0.3} metalness={0.75} />
        </mesh>
        <mesh position={[0, 0.2, 0]}>
          <boxGeometry args={[0.52, 0.12, 0.52]} />
          <meshStandardMaterial color="#b48a1e" roughness={0.35} metalness={0.75} />
        </mesh>
        {/* Glowing Fire */}
        <mesh ref={flameRef} position={[0, 0.36, 0]}>
          <coneGeometry args={[0.14, 0.34, 8]} />
          <meshStandardMaterial
            color="#ff9900"
            emissive="#ff5500"
            emissiveIntensity={2.6}
            roughness={0.2}
          />
        </mesh>
        <pointLight
          ref={fireLightRef}
          position={[0, 0.65, 0]}
          color="#ff9b3d"
          intensity={2.6}
          distance={7}
          decay={2}
        />

        {/* 4 Ceremonial Wedding Chairs around Havan Kund */}
        {[
          [-0.52, -0.82, 0],
          [0.52, -0.82, 0],
          [-0.95, 0.25, Math.PI / 2],
          [0.95, 0.25, -Math.PI / 2],
        ].map(([wx, wz, ry], idx) => (
          <group key={idx} position={[wx, 0, wz]} rotation={[0, ry, 0]}>
            <mesh position={[0, 0.24, 0]}>
              <boxGeometry args={[0.42, 0.45, 0.42]} />
              <meshStandardMaterial color="#f5efe6" roughness={0.6} />
            </mesh>
            <mesh position={[0, 0.56, -0.17]}>
              <boxGeometry args={[0.44, 0.44, 0.07]} />
              <meshStandardMaterial color="#fbf8f2" roughness={0.5} />
            </mesh>
          </group>
        ))}

        {/* Brass Kalash pots */}
        {[-0.85, 0.85].map((kx, i) => (
          <mesh key={i} position={[kx, 0.14, 0.85]}>
            <sphereGeometry args={[0.12, 10, 10]} />
            <meshStandardMaterial color="#d4af37" roughness={0.25} metalness={0.85} />
          </mesh>
        ))}
      </group>

      {isSelected && (
        <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry
            args={[Math.max(w, d) * 0.62, Math.max(w, d) * 0.65, 40]}
          />
          <meshBasicMaterial color="#2563eb" />
        </mesh>
      )}
    </group>
  );
};
