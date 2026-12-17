import React from 'react';
import { Fixture, Hall } from '../../types/venue';

interface Fixture3DProps {
  fixture: Fixture;
  hall: Hall;
  isSelected: boolean;
  showEffectZones: boolean;
  onSelect: () => void;
}

/**
 * Luxury White & Gold Mushroom Patio Heater (Assets/heater.png)
 */
const Heater3D: React.FC<Fixture3DProps> = ({
  fixture,
  hall,
  isSelected,
  showEffectZones,
  onSelect,
}) => {
  const worldX = fixture.x - hall.width / 2;
  const worldZ = fixture.y - hall.length / 2;
  const strength = fixture.strength ?? 2;
  const isEnabled = fixture.enabled !== false;

  return (
    <group
      position={[worldX, 0, worldZ]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {/* Weighted Bell Base */}
      <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.3, 0.34, 0.1, 20]} />
        <meshStandardMaterial color="#f8f7f3" roughness={0.25} metalness={0.1} />
      </mesh>
      <mesh position={[0, 0.12, 0]}>
        <cylinderGeometry args={[0.29, 0.3, 0.035, 20]} />
        <meshStandardMaterial color="#c9a24b" roughness={0.25} metalness={0.85} />
      </mesh>
      <mesh position={[0, 0.42, 0]} castShadow>
        <cylinderGeometry args={[0.17, 0.27, 0.56, 20]} />
        <meshStandardMaterial color="#f8f7f3" roughness={0.25} />
      </mesh>

      {/* Main White Post + Brass Regulator Collar */}
      <mesh position={[0, 1.25, 0]} castShadow>
        <cylinderGeometry args={[0.05, 0.055, 1.2, 14]} />
        <meshStandardMaterial color="#f8f7f3" roughness={0.25} />
      </mesh>
      <mesh position={[0, 1.22, 0]}>
        <cylinderGeometry args={[0.072, 0.072, 0.16, 14]} />
        <meshStandardMaterial color="#c9a24b" roughness={0.25} metalness={0.85} />
      </mesh>

      {/* Glowing Amber Heating Element + Gold Cage (extinguished when disabled) */}
      <mesh position={[0, 2.02, 0]}>
        <cylinderGeometry args={[0.14, 0.11, 0.34, 16]} />
        <meshStandardMaterial
          color={isEnabled ? '#ff9933' : '#475569'}
          emissive={isEnabled ? '#ff6a00' : '#000000'}
          emissiveIntensity={isEnabled ? 1.6 + strength * 0.5 : 0}
          roughness={isEnabled ? 0.3 : 0.85}
        />
      </mesh>
      <mesh position={[0, 2.02, 0]}>
        <cylinderGeometry args={[0.21, 0.14, 0.38, 12, 4, true]} />
        <meshStandardMaterial color="#c9a24b" wireframe metalness={0.8} roughness={0.3} />
      </mesh>

      {/* Dome Reflector Hood (white top, gold underside) */}
      <mesh position={[0, 2.28, 0]} castShadow>
        <coneGeometry args={[0.52, 0.18, 24]} />
        <meshStandardMaterial color="#ffffff" roughness={0.2} metalness={0.1} />
      </mesh>
      <mesh position={[0, 2.195, 0]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.51, 0.06, 24]} />
        <meshStandardMaterial color="#d4af37" roughness={0.25} metalness={0.85} />
      </mesh>

      {/* Warm Amber Point Light */}
      {isEnabled && (
        <pointLight
          position={[0, 2.0, 0]}
          color="#ffaa4c"
          intensity={2.0 + strength * 1.1}
          distance={fixture.effectRadius * 1.9}
          decay={2}
        />
      )}

      {/* Floor Warmth Zone Indicator */}
      {showEffectZones && isEnabled && (
        <mesh position={[0, 0.014, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[fixture.effectRadius, 36]} />
          <meshBasicMaterial
            color="#f59e0b"
            transparent
            opacity={0.09 + strength * 0.03}
            depthWrite={false}
          />
        </mesh>
      )}

      {isSelected && (
        <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.55, 0.66, 28]} />
          <meshBasicMaterial color="#2563eb" />
        </mesh>
      )}
    </group>
  );
};

/**
 * Grand Double French Entrance Doors (Assets/doors.png)
 */
const Door3D: React.FC<Fixture3DProps> = ({
  fixture,
  hall,
  isSelected,
  showEffectZones,
  onSelect,
}) => {
  const worldX = fixture.x - hall.width / 2;
  const worldZ = fixture.y - hall.length / 2;
  const rotY = -(fixture.rotation * Math.PI) / 180;
  const w = Math.max(1.8, fixture.width);
  const h = 3.2;
  const isOpen = fixture.isOpen !== false;
  const leafW = w * 0.42;
  const openAngleRad = isOpen ? (70 * Math.PI) / 180 : 0;

  return (
    <group
      position={[worldX, 0, worldZ]}
      rotation={[0, rotY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {/* Fluted Left & Right Pilasters */}
      {[-w / 2 + 0.12, w / 2 - 0.12].map((px, i) => (
        <mesh key={i} position={[px, h / 2, 0]} castShadow>
          <boxGeometry args={[0.22, h, 0.28]} />
          <meshStandardMaterial color="#f8f7f3" roughness={0.35} />
        </mesh>
      ))}
      {/* Top Architrave Header */}
      <mesh position={[0, h - 0.12, 0]} castShadow>
        <boxGeometry args={[w + 0.12, 0.24, 0.3]} />
        <meshStandardMaterial color="#f8f7f3" roughness={0.35} />
      </mesh>
      {/* Top Glass Transom */}
      <mesh position={[0, h - 0.52, 0]}>
        <boxGeometry args={[w - 0.44, 0.5, 0.06]} />
        <meshStandardMaterial
          color="#cfe8f7"
          roughness={0.1}
          metalness={0.2}
          transparent
          opacity={0.72}
        />
      </mesh>

      {/* Two White & Gold French Door Leaves (hinged at pilasters; open ~70 deg when isOpen) */}
      {[-1, 1].map((side) => {
        const hingeX = side * (w / 2 - 0.22);
        const leafCenterOffset = -side * (leafW / 2);
        const leafRotY = side * openAngleRad;
        return (
          <group key={side} position={[hingeX, 1.22, 0]} rotation={[0, leafRotY, 0]}>
            <group position={[leafCenterOffset, 0, 0]}>
              {/* Door Slab */}
              <mesh castShadow>
                <boxGeometry args={[leafW, 2.38, 0.1]} />
                <meshStandardMaterial color="#faf9f5" roughness={0.35} />
              </mesh>
              {/* Frosted Glass Window Upper Half */}
              <mesh position={[0, 0.48, 0]}>
                <boxGeometry args={[w * 0.3, 1.0, 0.115]} />
                <meshStandardMaterial
                  color="#d8eefc"
                  roughness={0.15}
                  transparent
                  opacity={0.75}
                />
              </mesh>
              {/* Gold Lower Panel Trim */}
              <mesh position={[0, -0.45, 0]}>
                <boxGeometry args={[w * 0.31, 0.55, 0.115]} />
                <meshStandardMaterial color="#c9a24b" roughness={0.3} metalness={0.8} />
              </mesh>
              {/* Brass Kickplate */}
              <mesh position={[0, -1.06, 0]}>
                <boxGeometry args={[w * 0.38, 0.22, 0.115]} />
                <meshStandardMaterial color="#c59b27" roughness={0.25} metalness={0.85} />
              </mesh>
              {/* Tall Brass Pull Handle */}
              <mesh position={[-side * w * 0.14, -0.05, 0.09]}>
                <cylinderGeometry args={[0.022, 0.022, 0.65, 8]} />
                <meshStandardMaterial color="#d4af37" roughness={0.2} metalness={0.9} />
              </mesh>
            </group>
          </group>
        );
      })}

      {/* Cool-blue Winter Draught Floor Glow (only when open) */}
      {showEffectZones && isOpen && (
        <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[fixture.effectRadius, 32]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.11} depthWrite={false} />
        </mesh>
      )}

      {isSelected && (
        <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[w * 0.58, w * 0.64, 32]} />
          <meshBasicMaterial color="#2563eb" />
        </mesh>
      )}
    </group>
  );
};

/**
 * Arched Palladian Window (Assets/window.png)
 */
const Window3D: React.FC<Fixture3DProps> = ({
  fixture,
  hall,
  isSelected,
  showEffectZones,
  onSelect,
}) => {
  const worldX = fixture.x - hall.width / 2;
  const worldZ = fixture.y - hall.length / 2;
  // Support elongated width or elongated height naturally
  const span = Math.max(fixture.width, fixture.height);
  const autoRotate90 = fixture.height > fixture.width ? Math.PI / 2 : 0;
  const rotY = -(fixture.rotation * Math.PI) / 180 + autoRotate90;
  const isOpen = fixture.isOpen !== false;

  return (
    <group
      position={[worldX, 0, worldZ]}
      rotation={[0, rotY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {/* Moulded White Window Sill */}
      <mesh position={[0, 0.35, 0]} castShadow>
        <boxGeometry args={[span, 0.7, 0.28]} />
        <meshStandardMaterial color="#f8f7f3" roughness={0.35} />
      </mesh>
      {/* Side Frames */}
      {[-span / 2 + 0.09, span / 2 - 0.09].map((wx, i) => (
        <mesh key={i} position={[wx, 1.75, 0]}>
          <boxGeometry args={[0.16, 2.2, 0.22]} />
          <meshStandardMaterial color="#f8f7f3" roughness={0.35} />
        </mesh>
      ))}
      {/* Glass Panes */}
      <mesh position={[0, 1.75, 0]}>
        <boxGeometry args={[span - 0.32, 2.1, 0.06]} />
        <meshStandardMaterial
          color={isOpen ? '#cbe7fa' : '#cbd5e1'}
          emissive={isOpen ? '#7dd3fc' : '#000000'}
          emissiveIntensity={isOpen ? 0.22 : 0}
          roughness={isOpen ? 0.12 : 0.25}
          transparent
          opacity={isOpen ? 0.78 : 0.9}
        />
      </mesh>
      {/* Arched Fanlight Top */}
      <mesh position={[0, 2.85, 0]}>
        <cylinderGeometry args={[span / 2, span / 2, 0.2, 20, 1, false, 0, Math.PI]} />
        <meshStandardMaterial color="#f8f7f3" roughness={0.35} />
      </mesh>
      {/* Center Brass Locking Rod */}
      <mesh position={[0, 1.7, 0.06]}>
        <cylinderGeometry args={[0.018, 0.018, 1.85, 8]} />
        <meshStandardMaterial color="#d4af37" roughness={0.2} metalness={0.88} />
      </mesh>

      {showEffectZones && isOpen && (
        <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[fixture.effectRadius, 32]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.1} depthWrite={false} />
        </mesh>
      )}

      {isSelected && (
        <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[span * 0.56, span * 0.62, 32]} />
          <meshBasicMaterial color="#2563eb" />
        </mesh>
      )}
    </group>
  );
};

/**
 * Fluted Corinthian Pillar (Assets/Pillars.png)
 */
const Pillar3D: React.FC<Fixture3DProps> = ({ fixture, hall, isSelected, onSelect }) => {
  const worldX = fixture.x - hall.width / 2;
  const worldZ = fixture.y - hall.length / 2;
  const h = hall.ceilingHeight;
  const r = Math.max(0.24, Math.min(fixture.width, fixture.height) * 0.36);

  return (
    <group
      position={[worldX, 0, worldZ]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {/* Stepped Plinth */}
      <mesh position={[0, 0.12, 0]} castShadow receiveShadow>
        <boxGeometry args={[r * 2.6, 0.24, r * 2.6]} />
        <meshStandardMaterial color="#f8f7f3" roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.3, 0]}>
        <boxGeometry args={[r * 2.2, 0.14, r * 2.2]} />
        <meshStandardMaterial color="#f5f3ed" roughness={0.35} />
      </mesh>
      {/* Gold Base Rings */}
      <mesh position={[0, 0.44, 0]}>
        <cylinderGeometry args={[r * 1.15, r * 1.25, 0.14, 18]} />
        <meshStandardMaterial color="#c9a24b" roughness={0.25} metalness={0.85} />
      </mesh>
      {/* Tall Fluted Shaft */}
      <mesh position={[0, h / 2 + 0.12, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[r * 0.92, r, h - 0.85, 18]} />
        <meshStandardMaterial color="#faf9f5" roughness={0.38} />
      </mesh>
      {/* Gold Capital */}
      <mesh position={[0, h - 0.32, 0]}>
        <cylinderGeometry args={[r * 1.5, r * 0.94, 0.42, 16]} />
        <meshStandardMaterial color="#d4af37" roughness={0.28} metalness={0.82} />
      </mesh>
      <mesh position={[0, h - 0.06, 0]}>
        <boxGeometry args={[r * 2.7, 0.12, r * 2.7]} />
        <meshStandardMaterial color="#f8f7f3" roughness={0.35} />
      </mesh>

      {isSelected && (
        <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[r * 1.8, r * 2.0, 28]} />
          <meshBasicMaterial color="#2563eb" />
        </mesh>
      )}
    </group>
  );
};

/**
 * White & Gold DJ Booth + Twin Speakers (Assets/DJ.png)
 */
const DJ3D: React.FC<Fixture3DProps> = ({
  fixture,
  hall,
  isSelected,
  showEffectZones,
  onSelect,
}) => {
  const worldX = fixture.x - hall.width / 2;
  const worldZ = fixture.y - hall.length / 2;
  const rotY = -(fixture.rotation * Math.PI) / 180;
  const w = fixture.width;
  const d = fixture.height;

  return (
    <group
      position={[worldX, 0, worldZ]}
      rotation={[0, rotY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {/* Central Paneled Booth */}
      <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
        <boxGeometry args={[w * 0.58, 1.1, d * 0.62]} />
        <meshStandardMaterial color="#f8f7f3" roughness={0.35} />
      </mesh>
      {/* Gold Panel Trim + LED Counter Strip */}
      <mesh position={[0, 1.08, 0]}>
        <boxGeometry args={[w * 0.6, 0.05, d * 0.64]} />
        <meshStandardMaterial
          color="#d4af37"
          emissive="#fbbf24"
          emissiveIntensity={0.45}
          metalness={0.7}
          roughness={0.3}
        />
      </mesh>
      {/* Turntable Decks + Mixer */}
      {[-w * 0.14, w * 0.14].map((tx, i) => (
        <mesh key={i} position={[tx, 1.14, 0]}>
          <cylinderGeometry args={[0.18, 0.18, 0.05, 16]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.5} roughness={0.3} />
        </mesh>
      ))}
      <mesh position={[0, 1.14, 0]}>
        <boxGeometry args={[0.35, 0.06, 0.35]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.4} roughness={0.35} />
      </mesh>

      {/* Left & Right Subwoofers + Pole-Mounted PA Speakers */}
      {[-w * 0.42, w * 0.42].map((sx, i) => (
        <group key={i} position={[sx, 0, 0]}>
          <mesh position={[0, 0.32, 0]} castShadow>
            <boxGeometry args={[0.62, 0.64, 0.62]} />
            <meshStandardMaterial color="#f8f7f3" roughness={0.35} />
          </mesh>
          <mesh position={[0, 1.05, 0]}>
            <cylinderGeometry args={[0.03, 0.03, 0.9, 8]} />
            <meshStandardMaterial color="#d4af37" metalness={0.8} roughness={0.25} />
          </mesh>
          <mesh position={[0, 1.75, 0]} castShadow>
            <boxGeometry args={[0.46, 0.72, 0.42]} />
            <meshStandardMaterial color="#ffffff" roughness={0.35} />
          </mesh>
          <mesh position={[0, 1.75, 0.215]}>
            <boxGeometry args={[0.38, 0.62, 0.02]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.4} roughness={0.5} />
          </mesh>
        </group>
      ))}

      {showEffectZones && (
        <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[fixture.effectRadius * 0.92, fixture.effectRadius, 36]} />
          <meshBasicMaterial color="#6366f1" transparent opacity={0.2} depthWrite={false} />
        </mesh>
      )}

      {isSelected && (
        <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[w * 0.55, w * 0.6, 32]} />
          <meshBasicMaterial color="#2563eb" />
        </mesh>
      )}
    </group>
  );
};

/**
 * White & Gold Luxury Buffet Counter with Gold Chafing Dishes (Assets/buffet.png)
 */
const Buffet3D: React.FC<Fixture3DProps> = ({ fixture, hall, isSelected, onSelect }) => {
  const worldX = fixture.x - hall.width / 2;
  const worldZ = fixture.y - hall.length / 2;
  const rotY = -(fixture.rotation * Math.PI) / 180;
  const w = fixture.width;
  const d = fixture.height;
  const isAlongZ = d >= w;
  const longSpan = Math.max(w, d);
  const dishCount = Math.max(2, Math.floor(longSpan / 1.4));

  return (
    <group
      position={[worldX, 0, worldZ]}
      rotation={[0, rotY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {/* Main Paneled Counter */}
      <mesh position={[0, 0.48, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, 0.96, d]} />
        <meshStandardMaterial color="#f8f7f3" roughness={0.35} />
      </mesh>
      {/* Marble Top */}
      <mesh position={[0, 0.98, 0]} receiveShadow>
        <boxGeometry args={[w + 0.08, 0.06, d + 0.08]} />
        <meshStandardMaterial color="#ffffff" roughness={0.22} />
      </mesh>
      {/* Gold Under-Counter Accent */}
      <mesh position={[0, 0.93, 0]}>
        <boxGeometry args={[w + 0.03, 0.035, d + 0.03]} />
        <meshStandardMaterial
          color="#d4af37"
          emissive="#fbbf24"
          emissiveIntensity={0.4}
          metalness={0.75}
          roughness={0.25}
        />
      </mesh>

      {/* Gold Roll-Top Chafing Dishes */}
      {Array.from({ length: dishCount }).map((_, idx) => {
        const offset =
          -((longSpan - 1.2) / 2) +
          (dishCount === 1 ? 0 : (idx / (dishCount - 1)) * (longSpan - 1.2));
        return (
          <group key={idx} position={[isAlongZ ? 0 : offset, 1.12, isAlongZ ? offset : 0]}>
            <mesh castShadow>
              <boxGeometry args={[0.52, 0.14, 0.36]} />
              <meshStandardMaterial color="#c9a24b" roughness={0.25} metalness={0.85} />
            </mesh>
            <mesh position={[0, 0.08, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.17, 0.17, 0.5, 14, 1, false, 0, Math.PI]} />
              <meshStandardMaterial color="#d4af37" roughness={0.22} metalness={0.88} />
            </mesh>
          </group>
        );
      })}

      {isSelected && (
        <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[longSpan * 0.54, longSpan * 0.58, 32]} />
          <meshBasicMaterial color="#2563eb" />
        </mesh>
      )}
    </group>
  );
};

/**
 * Ornate White & Gold Exit Signpost (Assets/exit.png)
 */
const Exit3D: React.FC<Fixture3DProps> = ({ fixture, hall, isSelected, onSelect }) => {
  const worldX = fixture.x - hall.width / 2;
  const worldZ = fixture.y - hall.length / 2;
  const rotY = -(fixture.rotation * Math.PI) / 180;

  return (
    <group
      position={[worldX, 0, worldZ]}
      rotation={[0, rotY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {/* Stepped Round Base */}
      <mesh position={[0, 0.08, 0]} castShadow>
        <cylinderGeometry args={[0.24, 0.3, 0.16, 18]} />
        <meshStandardMaterial color="#f8f7f3" roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.02, 0]}>
        <cylinderGeometry args={[0.31, 0.32, 0.04, 18]} />
        <meshStandardMaterial color="#c9a24b" roughness={0.25} metalness={0.85} />
      </mesh>
      {/* Post */}
      <mesh position={[0, 1.15, 0]} castShadow>
        <cylinderGeometry args={[0.04, 0.055, 2.1, 12]} />
        <meshStandardMaterial color="#f8f7f3" roughness={0.3} />
      </mesh>
      {/* Gold Framed Signboard */}
      <mesh position={[0, 1.92, 0]} castShadow>
        <boxGeometry args={[1.15, 0.36, 0.09]} />
        <meshStandardMaterial color="#c9a24b" roughness={0.25} metalness={0.85} />
      </mesh>
      <mesh position={[0, 1.92, 0]}>
        <boxGeometry args={[1.05, 0.28, 0.1]} />
        <meshStandardMaterial color="#faf8f3" roughness={0.4} />
      </mesh>
      {/* Glowing Emerald Exit Badge */}
      <mesh position={[0.32, 1.92, 0]}>
        <boxGeometry args={[0.2, 0.2, 0.115]} />
        <meshStandardMaterial
          color="#10b981"
          emissive="#10b981"
          emissiveIntensity={0.85}
        />
      </mesh>

      {isSelected && (
        <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.45, 0.55, 24]} />
          <meshBasicMaterial color="#2563eb" />
        </mesh>
      )}
    </group>
  );
};

export const Fixture3D: React.FC<Fixture3DProps> = (props) => {
  switch (props.fixture.type) {
    case 'heater':
      return <Heater3D {...props} />;
    case 'door':
      return <Door3D {...props} />;
    case 'window':
      return <Window3D {...props} />;
    case 'pillar':
      return <Pillar3D {...props} />;
    case 'dj':
      return <DJ3D {...props} />;
    case 'buffet':
      return <Buffet3D {...props} />;
    case 'exit':
      return <Exit3D {...props} />;
    default:
      return null;
  }
};
