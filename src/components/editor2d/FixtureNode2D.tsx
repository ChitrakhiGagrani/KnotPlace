import React, { useEffect, useRef } from 'react';
import { Circle, Group, Line, Rect, Text } from 'react-konva';
import Konva from 'konva';
import { Fixture } from '../../types/venue';

const CACHE_PIXEL_RATIO = Math.min(
  typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
  1.5
);

interface FixtureNode2DProps {
  fixture: Fixture;
  ppm: number;
  isSelected: boolean;
  showRotateHandle: boolean;
  snapStep: number | null;
  registerNodeRef: (key: string, node: Konva.Group | null) => void;
  onSelect: (kind: 'fixture', id: string, multiToggle: boolean) => void;
  onDragStart: (kind: 'fixture', id: string, xPx: number, yPx: number) => void;
  onDragMove: (kind: 'fixture', id: string, xPx: number, yPx: number) => void;
  onDragEnd: (kind: 'fixture', id: string, xPx: number, yPx: number) => void;
  onRotateStart: () => void;
  onRotateEnd: (id: string, rotationDeg: number) => boolean;
}

const FixtureNode2DInner: React.FC<FixtureNode2DProps> = ({
  fixture,
  ppm,
  isSelected,
  showRotateHandle,
  snapStep,
  registerNodeRef,
  onSelect,
  onDragStart,
  onDragMove,
  onDragEnd,
  onRotateStart,
  onRotateEnd,
}) => {
  const outerGroupRef = useRef<Konva.Group>(null);
  const rotatedGroupRef = useRef<Konva.Group>(null);
  const cachedBitmapRef = useRef<Konva.Group>(null);
  const labelRef = useRef<Konva.Text>(null);
  const lastRotRef = useRef(fixture.rotation);

  const xPx = fixture.x * ppm;
  const yPx = fixture.y * ppm;
  const wPx = fixture.width * ppm;
  const hPx = fixture.height * ppm;

  useEffect(() => {
    lastRotRef.current = fixture.rotation;
  }, [fixture.rotation]);

  useEffect(() => {
    registerNodeRef(`fixture:${fixture.id}`, outerGroupRef.current);
    return () => registerNodeRef(`fixture:${fixture.id}`, null);
  }, [fixture.id, registerNodeRef]);

  // Cache fixture CAD artwork as offscreen bitmap; never invalidated on x, y, or rotation
  useEffect(() => {
    const node = cachedBitmapRef.current;
    if (!node) return;
    node.clearCache();
    node.cache({
      pixelRatio: CACHE_PIXEL_RATIO,
      offset: 18,
    });
  }, [fixture.type, fixture.width, fixture.height, fixture.enabled, fixture.isOpen, isSelected, ppm]);

  const snapPx = (px: number) => {
    if (!snapStep) return px;
    const m = Math.round(px / ppm / snapStep) * snapStep;
    return m * ppm;
  };

  const handleDragMove = (e: Konva.KonvaEventObject<DragEvent>) => {
    const nx = snapPx(e.target.x());
    const ny = snapPx(e.target.y());
    e.target.position({ x: nx, y: ny });
    onDragMove('fixture', fixture.id, nx, ny);
  };

  const handleDragEnd = (e: Konva.KonvaEventObject<DragEvent>) => {
    const nx = snapPx(e.target.x());
    const ny = snapPx(e.target.y());
    e.target.position({ x: nx, y: ny });
    onDragEnd('fixture', fixture.id, nx, ny);
  };

  const computePointerAngle = (e: Konva.KonvaEventObject<DragEvent>): number | null => {
    const stage = e.target.getStage();
    const outer = outerGroupRef.current;
    if (!stage || !outer) return null;
    const pointer = stage.getPointerPosition();
    if (!pointer) return null;
    const absPos = outer.getAbsolutePosition();
    const dx = pointer.x - absPos.x;
    const dy = pointer.y - absPos.y;
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (snapStep) deg = Math.round(deg / 5) * 5;
    return ((deg % 360) + 360) % 360;
  };

  const handleRotateDragMove = (e: Konva.KonvaEventObject<DragEvent>) => {
    e.cancelBubble = true;
    const deg = computePointerAngle(e);
    if (deg === null) return;
    lastRotRef.current = deg;
    if (rotatedGroupRef.current) {
      rotatedGroupRef.current.rotation(deg);
    }
    if (labelRef.current) {
      labelRef.current.rotation(-deg);
    }
    e.target.position({ x: 0, y: -hPx / 2 - 22 });
    e.target.getLayer()?.batchDraw();
  };

  const handleRotateDragEnd = (e: Konva.KonvaEventObject<DragEvent>) => {
    e.cancelBubble = true;
    const deg = computePointerAngle(e) ?? lastRotRef.current;
    e.target.position({ x: 0, y: -hPx / 2 - 22 });
    const accepted = onRotateEnd(fixture.id, deg);
    if (!accepted) {
      lastRotRef.current = fixture.rotation;
      rotatedGroupRef.current?.rotation(fixture.rotation);
      labelRef.current?.rotation(-fixture.rotation);
      e.target.getLayer()?.batchDraw();
    }
  };

  const labelY =
    fixture.type === 'mandap'
      ? 16
      : fixture.type === 'exit'
      ? -5
      : fixture.type === 'heater'
      ? Math.max(13, hPx * 0.5 + 3)
      : hPx / 2 + 4;
  const labelW = fixture.type === 'mandap' || fixture.type === 'exit' ? Math.max(70, wPx) : 120;
  const labelText =
    fixture.type === 'mandap'
      ? fixture.label.toUpperCase()
      : fixture.type === 'exit'
      ? 'EXIT'
      : fixture.label;
  const labelColor =
    fixture.type === 'mandap'
      ? '#78350f'
      : fixture.type === 'heater'
      ? '#92400e'
      : fixture.type === 'door'
      ? '#0369a1'
      : fixture.type === 'window'
      ? '#0e7490'
      : fixture.type === 'dj'
      ? '#3730a3'
      : fixture.type === 'buffet'
      ? '#854d0e'
      : fixture.type === 'exit'
      ? '#065f46'
      : '#475569';

  return (
    <Group
      ref={outerGroupRef}
      x={xPx}
      y={yPx}
      draggable
      onClick={(e) => {
        e.cancelBubble = true;
        onSelect('fixture', fixture.id, e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey);
      }}
      onTap={(e) => {
        e.cancelBubble = true;
        onSelect('fixture', fixture.id, false);
      }}
      onDragStart={(e) => {
        e.cancelBubble = true;
        onDragStart('fixture', fixture.id, e.target.x(), e.target.y());
      }}
      onDragMove={handleDragMove}
      onDragEnd={handleDragEnd}
    >
      <Group ref={rotatedGroupRef} rotation={fixture.rotation}>
        {/* Cached static CAD symbol */}
        <Group ref={cachedBitmapRef} listening={false}>
          {fixture.type === 'mandap' && (
            <>
              <Rect
                x={-wPx / 2}
                y={-hPx / 2}
                width={wPx}
                height={hPx}
                cornerRadius={4}
                fill="#faf6ee"
                stroke="#c59b27"
                strokeWidth={2}
                listening={false}
                perfectDrawEnabled={false}
              />
              <Rect
                x={-wPx / 2 + 8}
                y={-hPx / 2 + 8}
                width={Math.max(10, wPx - 16)}
                height={Math.max(10, hPx - 16)}
                stroke="#e2c97d"
                strokeWidth={1}
                dash={[4, 3]}
                listening={false}
                perfectDrawEnabled={false}
              />
              <Rect
                x={-wPx * 0.22}
                y={hPx / 2 - 2}
                width={wPx * 0.44}
                height={10}
                fill="#f4ede0"
                stroke="#b48a1e"
                strokeWidth={1.2}
                listening={false}
                perfectDrawEnabled={false}
              />
              {[
                [-wPx / 2 + 10, -hPx / 2 + 10],
                [wPx / 2 - 10, -hPx / 2 + 10],
                [-wPx / 2 + 10, hPx / 2 - 10],
                [wPx / 2 - 10, hPx / 2 - 10],
              ].map(([cx, cy], i) => (
                <Circle
                  key={i}
                  x={cx}
                  y={cy}
                  radius={6}
                  fill="#ffffff"
                  stroke="#b48a1e"
                  strokeWidth={1.5}
                  listening={false}
                  perfectDrawEnabled={false}
                />
              ))}
              <Rect
                x={-11}
                y={-11}
                width={22}
                height={22}
                cornerRadius={2}
                fill="#fff7ed"
                stroke="#d97706"
                strokeWidth={1.5}
                listening={false}
                perfectDrawEnabled={false}
              />
              <Circle
                x={0}
                y={0}
                radius={5.5}
                fill="#f97316"
                opacity={0.85}
                listening={false}
                perfectDrawEnabled={false}
              />
            </>
          )}

          {fixture.type === 'heater' && (
            <>
              <Circle
                radius={Math.max(11, wPx * 0.48)}
                fill={fixture.enabled === false ? '#e2e8f0' : '#fff7ed'}
                stroke={fixture.enabled === false ? '#64748b' : '#d97706'}
                strokeWidth={2}
                listening={false}
                perfectDrawEnabled={false}
              />
              <Circle
                radius={6}
                fill={fixture.enabled === false ? '#94a3b8' : '#f59e0b'}
                stroke="#ffffff"
                strokeWidth={1.5}
                listening={false}
                perfectDrawEnabled={false}
              />
            </>
          )}

          {fixture.type === 'door' && (
            <>
              <Rect
                x={-wPx / 2}
                y={-hPx / 2}
                width={wPx}
                height={hPx}
                fill={fixture.isOpen === false ? '#e2e8f0' : '#e0f2fe'}
                stroke={fixture.isOpen === false ? '#475569' : '#0284c7'}
                strokeWidth={1.6}
                listening={false}
                perfectDrawEnabled={false}
              />
              {fixture.isOpen === false && (
                <Line
                  points={[-wPx / 2, 0, wPx / 2, 0]}
                  stroke="#334155"
                  strokeWidth={2}
                  listening={false}
                  perfectDrawEnabled={false}
                />
              )}
            </>
          )}

          {fixture.type === 'window' && (
            <>
              <Rect
                x={-wPx / 2}
                y={-hPx / 2}
                width={wPx}
                height={hPx}
                fill={fixture.isOpen === false ? '#e2e8f0' : '#cffafe'}
                stroke={fixture.isOpen === false ? '#64748b' : '#0891b2'}
                strokeWidth={1.8}
                listening={false}
                perfectDrawEnabled={false}
              />
              <Line
                points={
                  wPx >= hPx
                    ? [-wPx / 2, 0, wPx / 2, 0]
                    : [0, -hPx / 2, 0, hPx / 2]
                }
                stroke={fixture.isOpen === false ? '#475569' : '#0e7490'}
                strokeWidth={fixture.isOpen === false ? 2 : 1.2}
                listening={false}
                perfectDrawEnabled={false}
              />
            </>
          )}

          {fixture.type === 'pillar' && (
            <>
              <Rect
                x={-wPx / 2}
                y={-hPx / 2}
                width={wPx}
                height={hPx}
                cornerRadius={2}
                fill="#f8fafc"
                stroke="#64748b"
                strokeWidth={1.8}
                listening={false}
                perfectDrawEnabled={false}
              />
              <Circle
                radius={Math.min(wPx, hPx) * 0.34}
                fill="#ffffff"
                stroke="#b48a1e"
                strokeWidth={1.4}
                listening={false}
                perfectDrawEnabled={false}
              />
            </>
          )}

          {fixture.type === 'dj' && (
            <>
              <Rect
                x={-wPx / 2}
                y={-hPx / 2}
                width={wPx}
                height={hPx}
                cornerRadius={4}
                fill="#eef2ff"
                stroke="#4f46e5"
                strokeWidth={1.8}
                listening={false}
                perfectDrawEnabled={false}
              />
              <Circle
                x={-wPx * 0.22}
                y={0}
                radius={Math.min(9, hPx * 0.28)}
                stroke="#4338ca"
                strokeWidth={1.5}
                fill="#fff"
                listening={false}
                perfectDrawEnabled={false}
              />
              <Circle
                x={wPx * 0.22}
                y={0}
                radius={Math.min(9, hPx * 0.28)}
                stroke="#4338ca"
                strokeWidth={1.5}
                fill="#fff"
                listening={false}
                perfectDrawEnabled={false}
              />
              <Rect
                x={-6}
                y={-hPx * 0.24}
                width={12}
                height={hPx * 0.48}
                fill="#c7d2fe"
                stroke="#4338ca"
                strokeWidth={1}
                listening={false}
                perfectDrawEnabled={false}
              />
            </>
          )}

          {fixture.type === 'buffet' && (
            <>
              <Rect
                x={-wPx / 2}
                y={-hPx / 2}
                width={wPx}
                height={hPx}
                cornerRadius={3}
                fill="#fefce8"
                stroke="#a16207"
                strokeWidth={1.8}
                listening={false}
                perfectDrawEnabled={false}
              />
              {Array.from({ length: Math.max(2, Math.floor(Math.max(wPx, hPx) / 36)) }).map(
                (_, idx, arr) => {
                  const vertical = hPx > wPx;
                  const span = (vertical ? hPx : wPx) - 24;
                  const pos =
                    -span / 2 + (arr.length === 1 ? span / 2 : (idx / (arr.length - 1)) * span);
                  return (
                    <Rect
                      key={idx}
                      x={vertical ? -7 : pos - 9}
                      y={vertical ? pos - 9 : -7}
                      width={vertical ? 14 : 18}
                      height={vertical ? 18 : 14}
                      cornerRadius={2}
                      fill="#fde68a"
                      stroke="#b45309"
                      strokeWidth={1}
                      listening={false}
                      perfectDrawEnabled={false}
                    />
                  );
                }
              )}
            </>
          )}

          {fixture.type === 'exit' && (
            <Rect
              x={-wPx / 2}
              y={-hPx / 2}
              width={wPx}
              height={hPx}
              cornerRadius={4}
              fill="#ecfdf5"
              stroke="#059669"
              strokeWidth={1.8}
              listening={false}
              perfectDrawEnabled={false}
            />
          )}

          {isSelected && (
            <Rect
              x={-wPx / 2 - 5}
              y={-hPx / 2 - 5}
              width={wPx + 10}
              height={hPx + 10}
              cornerRadius={4}
              stroke="#2563eb"
              strokeWidth={1.8}
              dash={[5, 3]}
              listening={false}
              perfectDrawEnabled={false}
            />
          )}
        </Group>

        {/* Counter-rotated crisp label (always upright at any angle) */}
        <Text
          ref={labelRef}
          x={0}
          y={labelY + 5}
          width={labelW}
          offsetX={labelW / 2}
          offsetY={5}
          rotation={-fixture.rotation}
          align="center"
          text={labelText}
          fontSize={fixture.type === 'mandap' || fixture.type === 'exit' ? 9.5 : 8.5}
          fontStyle="bold"
          fill={labelColor}
          listening={false}
          perfectDrawEnabled={false}
        />

        {/* Single hit footprint */}
        <Rect
          x={-Math.max(wPx, 22) / 2 - 3}
          y={-Math.max(hPx, 22) / 2 - 3}
          width={Math.max(wPx, 22) + 6}
          height={Math.max(hPx, 22) + 6}
          fill="rgba(0,0,0,0)"
          perfectDrawEnabled={false}
        />

        {/* Rotation Handle */}
        {isSelected && showRotateHandle && (
          <>
            <Line
              points={[0, -hPx / 2 - 5, 0, -hPx / 2 - 22]}
              stroke="#2563eb"
              strokeWidth={1.5}
              listening={false}
              perfectDrawEnabled={false}
            />
            <Circle
              x={0}
              y={-hPx / 2 - 22}
              radius={6}
              fill="#ffffff"
              stroke="#2563eb"
              strokeWidth={2}
              perfectDrawEnabled={false}
              draggable
              onDragStart={(e) => {
                e.cancelBubble = true;
                onRotateStart();
              }}
              onDragMove={handleRotateDragMove}
              onDragEnd={handleRotateDragEnd}
            />
          </>
        )}
      </Group>
    </Group>
  );
};

export const FixtureNode2D = React.memo(FixtureNode2DInner);
