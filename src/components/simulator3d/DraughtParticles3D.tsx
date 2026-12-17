import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Fixture, Hall } from '../../types/venue';

interface DraughtParticles3DProps {
  fixtures: Fixture[];
  hall: Hall;
  visible: boolean;
}

const PARTICLES_PER_OPENING = 28;

export const DraughtParticles3D: React.FC<DraughtParticles3DProps> = ({
  fixtures,
  hall,
  visible,
}) => {
  const pointsRef = useRef<THREE.Points>(null);

  const openings = useMemo(
    () =>
      fixtures.filter(
        (f) => (f.type === 'door' || f.type === 'window') && f.isOpen !== false
      ),
    [fixtures]
  );

  const { positions, seeds } = useMemo(() => {
    const count = openings.length * PARTICLES_PER_OPENING;
    const pos = new Float32Array(count * 3);
    const seedArr = new Float32Array(count * 3);
    for (let i = 0; i < openings.length; i++) {
      const f = openings[i];
      const cx = f.x - hall.width / 2;
      const cz = f.y - hall.length / 2;
      for (let j = 0; j < PARTICLES_PER_OPENING; j++) {
        const idx = (i * PARTICLES_PER_OPENING + j) * 3;
        seedArr[idx] = Math.random() * Math.PI * 2; // angle
        seedArr[idx + 1] = Math.random(); // radial phase
        seedArr[idx + 2] = 0.4 + Math.random() * 1.4; // speed
        pos[idx] = cx;
        pos[idx + 1] = 0.25 + Math.random() * 1.6;
        pos[idx + 2] = cz;
      }
    }
    return { positions: pos, seeds: seedArr };
  }, [openings, hall.width, hall.length]);

  useFrame(({ clock }) => {
    const pts = pointsRef.current;
    if (!pts || !visible || openings.length === 0) return;
    const attr = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const t = clock.getElapsedTime();

    for (let i = 0; i < openings.length; i++) {
      const f = openings[i];
      const cx = f.x - hall.width / 2;
      const cz = f.y - hall.length / 2;
      const maxR = Math.max(2, f.effectRadius * 0.85);

      for (let j = 0; j < PARTICLES_PER_OPENING; j++) {
        const idx = (i * PARTICLES_PER_OPENING + j) * 3;
        const angle = seeds[idx];
        const phase = (seeds[idx + 1] + t * 0.22 * seeds[idx + 2]) % 1;
        const r = phase * maxR;
        arr[idx] = cx + Math.cos(angle) * r;
        arr[idx + 1] = 0.2 + Math.sin(phase * Math.PI) * 1.3;
        arr[idx + 2] = cz + Math.sin(angle) * r;
      }
    }
    attr.needsUpdate = true;
  });

  if (!visible || openings.length === 0) return null;

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          args={[positions, 3]}
          count={positions.length / 3}
        />
      </bufferGeometry>
      <pointsMaterial
        color="#7dd3fc"
        size={0.14}
        transparent
        opacity={0.65}
        sizeAttenuation
        depthWrite={false}
      />
    </points>
  );
};
