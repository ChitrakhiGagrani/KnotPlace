import React, { useEffect, useMemo, useRef } from 'react';
import { Circle, Group, Line, Rect, Text } from 'react-konva';
import Konva from 'konva';
import { Table } from '../../types/venue';
import { getTableChairTransforms } from '../../utils/geometry';

const CACHE_PIXEL_RATIO = Math.min(
  typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
  1.5
);

interface TableNode2DProps {
  table: Table;
  ppm: number;
  isSelected: boolean;
  conflictCount: number;
  showRotateHandle: boolean;
  snapStep: number | null;
  heatmapFill: string | null;
  heatmapSubtitle: string | null;
  wheelchairAccessible?: boolean;
  registerNodeRef: (key: string, node: Konva.Group | null) => void;
  onSelect: (kind: 'table', id: string, multiToggle: boolean) => void;
  onDragStart: (kind: 'table', id: string, xPx: number, yPx: number) => void;
  onDragMove: (kind: 'table', id: string, xPx: number, yPx: number) => void;
  onDragEnd: (kind: 'table', id: string, xPx: number, yPx: number) => void;
  onRotateStart: () => void;
  onRotateEnd: (id: string, rotationDeg: number) => boolean;
}

const TableNode2DInner: React.FC<TableNode2DProps> = ({
  table,
  ppm,
  isSelected,
  conflictCount,
  showRotateHandle,
  snapStep,
  heatmapFill,
  heatmapSubtitle,
  wheelchairAccessible = false,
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
  const lastRotRef = useRef(table.rotation);

  const xPx = table.x * ppm;
  const yPx = table.y * ppm;
  const wPx = table.width * ppm;
  const hPx = table.height * ppm;

  useEffect(() => {
    lastRotRef.current = table.rotation;
  }, [table.rotation]);

  useEffect(() => {
    registerNodeRef(`table:${table.id}`, outerGroupRef.current);
    return () => registerNodeRef(`table:${table.id}`, null);
  }, [table.id, registerNodeRef]);

  const localChairs = useMemo(() => {
    const worldZeroTable: Table = { ...table, x: 0, y: 0, rotation: 0 };
    return getTableChairTransforms(worldZeroTable);
  }, [table.shape, table.width, table.height, table.capacity]);

  // Cache chairs + table top + selection border as an offscreen bitmap.
  // Never invalidated by x, y, or rotation changes.
  useEffect(() => {
    const node = cachedBitmapRef.current;
    if (!node) return;
    node.clearCache();
    node.cache({
      pixelRatio: CACHE_PIXEL_RATIO,
      offset: 24,
    });
  }, [
    table.capacity,
    table.shape,
    table.width,
    table.height,
    table.isLocked,
    isSelected,
    conflictCount,
    ppm,
    heatmapFill,
  ]);

  const snapPx = (px: number) => {
    if (!snapStep) return px;
    const m = Math.round(px / ppm / snapStep) * snapStep;
    return m * ppm;
  };

  const handleDragMove = (e: Konva.KonvaEventObject<DragEvent>) => {
    const nx = snapPx(e.target.x());
    const ny = snapPx(e.target.y());
    e.target.position({ x: nx, y: ny });
    onDragMove('table', table.id, nx, ny);
  };

  const handleDragEnd = (e: Konva.KonvaEventObject<DragEvent>) => {
    const nx = snapPx(e.target.x());
    const ny = snapPx(e.target.y());
    e.target.position({ x: nx, y: ny });
    onDragEnd('table', table.id, nx, ny);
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
    e.target.position({ x: 0, y: -hPx / 2 - 26 });
    e.target.getLayer()?.batchDraw();
  };

  const handleRotateDragEnd = (e: Konva.KonvaEventObject<DragEvent>) => {
    e.cancelBubble = true;
    const deg = computePointerAngle(e) ?? lastRotRef.current;
    e.target.position({ x: 0, y: -hPx / 2 - 26 });
    const accepted = onRotateEnd(table.id, deg);
    if (!accepted) {
      lastRotRef.current = table.rotation;
      rotatedGroupRef.current?.rotation(table.rotation);
      e.target.getLayer()?.batchDraw();
    }
  };

  return (
    <Group
      ref={outerGroupRef}
      x={xPx}
      y={yPx}
      draggable={!table.isLocked}
      onClick={(e) => {
        e.cancelBubble = true;
        onSelect('table', table.id, e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey);
      }}
      onTap={(e) => {
        e.cancelBubble = true;
        onSelect('table', table.id, false);
      }}
      onDragStart={(e) => {
        if (table.isLocked) return;
        e.cancelBubble = true;
        onDragStart('table', table.id, e.target.x(), e.target.y());
      }}
      onDragMove={handleDragMove}
      onDragEnd={handleDragEnd}
    >
      {/* Rotated visual + hit footprint */}
      <Group ref={rotatedGroupRef} rotation={table.rotation}>
        {/* Cached static offscreen bitmap (chairs + table + rim + selection border) */}
        <Group ref={cachedBitmapRef} listening={false}>
          {localChairs.map((ch, idx) => (
            <Group
              key={idx}
              x={ch.x * ppm}
              y={ch.y * ppm}
              rotation={(ch.rotationRad * 180) / Math.PI}
              listening={false}
            >
              <Rect
                x={-5.5}
                y={-5}
                width={11}
                height={10}
                cornerRadius={3}
                fill="#ffffff"
                stroke="#94a3b8"
                strokeWidth={1.1}
                listening={false}
                perfectDrawEnabled={false}
              />
              <Rect
                x={-6}
                y={3.5}
                width={12}
                height={3.2}
                cornerRadius={2}
                fill="#f8fafc"
                stroke="#c59b27"
                strokeWidth={1}
                listening={false}
                perfectDrawEnabled={false}
              />
            </Group>
          ))}

          {table.shape === 'round' ? (
            <>
              <Circle
                radius={wPx / 2}
                fill={heatmapFill ?? (isSelected ? '#eff6ff' : '#fffdf9')}
                stroke={isSelected ? '#2563eb' : '#475569'}
                strokeWidth={isSelected ? 2 : 1.5}
                listening={false}
                perfectDrawEnabled={false}
              />
              <Circle
                radius={Math.max(4, wPx / 2 - 4)}
                stroke="#d4af37"
                strokeWidth={0.8}
                opacity={0.75}
                listening={false}
                perfectDrawEnabled={false}
              />
            </>
          ) : (
            <>
              <Rect
                x={-wPx / 2}
                y={-hPx / 2}
                width={wPx}
                height={hPx}
                cornerRadius={5}
                fill={heatmapFill ?? (isSelected ? '#eff6ff' : '#fffdf9')}
                stroke={isSelected ? '#2563eb' : '#475569'}
                strokeWidth={isSelected ? 2 : 1.5}
                listening={false}
                perfectDrawEnabled={false}
              />
              <Rect
                x={-wPx / 2 + 4}
                y={-hPx / 2 + 4}
                width={Math.max(6, wPx - 8)}
                height={Math.max(6, hPx - 8)}
                cornerRadius={3}
                stroke="#d4af37"
                strokeWidth={0.8}
                opacity={0.75}
                listening={false}
                perfectDrawEnabled={false}
              />
            </>
          )}

          {conflictCount > 0 &&
            (table.shape === 'round' ? (
              <Circle
                radius={wPx / 2 + 4}
                stroke="#ef4444"
                strokeWidth={2.4}
                listening={false}
                perfectDrawEnabled={false}
              />
            ) : (
              <Rect
                x={-wPx / 2 - 4}
                y={-hPx / 2 - 4}
                width={wPx + 8}
                height={hPx + 8}
                cornerRadius={7}
                stroke="#ef4444"
                strokeWidth={2.4}
                listening={false}
                perfectDrawEnabled={false}
              />
            ))}

          {isSelected && (
            <Rect
              x={-wPx / 2 - 12}
              y={-hPx / 2 - 12}
              width={wPx + 24}
              height={hPx + 24}
              cornerRadius={6}
              stroke="#2563eb"
              strokeWidth={1.6}
              dash={[5, 3]}
              listening={false}
              perfectDrawEnabled={false}
            />
          )}
        </Group>

        {/* Single transparent hit target for table footprint (eliminates 400+ chair hit nodes) */}
        {table.shape === 'round' ? (
          <Circle
            radius={wPx / 2 + 4}
            fill="rgba(0,0,0,0)"
            perfectDrawEnabled={false}
          />
        ) : (
          <Rect
            x={-wPx / 2 - 4}
            y={-hPx / 2 - 4}
            width={wPx + 8}
            height={hPx + 8}
            fill="rgba(0,0,0,0)"
            perfectDrawEnabled={false}
          />
        )}

        {/* Rotation Handle (only when single-selected and unlocked) */}
        {isSelected && showRotateHandle && !table.isLocked && (
          <>
            <Line
              points={[0, -hPx / 2 - 12, 0, -hPx / 2 - 26]}
              stroke="#2563eb"
              strokeWidth={1.5}
              listening={false}
              perfectDrawEnabled={false}
            />
            <Circle
              x={0}
              y={-hPx / 2 - 26}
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

      {/* Upright Labels (never upside-down at any rotation, outside bitmap cache) */}
      <Text
        x={0}
        y={-8}
        width={wPx + 24}
        offsetX={(wPx + 24) / 2}
        align="center"
        text={table.label}
        fontSize={10.5}
        fontStyle="bold"
        fill="#0f172a"
        listening={false}
        perfectDrawEnabled={false}
      />
      <Text
        x={0}
        y={4}
        width={wPx + 24}
        offsetX={(wPx + 24) / 2}
        align="center"
        text={
          heatmapSubtitle
            ? `${heatmapSubtitle}${table.isLocked ? ' • 🔒' : ''}`
            : `${table.capacity} seats${table.isLocked ? ' • 🔒' : ''}`
        }
        fontSize={8}
        fontStyle={heatmapSubtitle ? 'bold' : 'normal'}
        fill={heatmapSubtitle ? '#1e293b' : '#64748b'}
        listening={false}
        perfectDrawEnabled={false}
      />

      {wheelchairAccessible && (
        <Group x={-wPx / 2 + 2} y={-hPx / 2 - 1} listening={false}>
          <Circle
            radius={7}
            fill="#0284c7"
            stroke="#ffffff"
            strokeWidth={1.2}
            listening={false}
            perfectDrawEnabled={false}
          />
          <Text
            x={-7}
            y={-4.5}
            width={14}
            align="center"
            text="♿"
            fontSize={8.5}
            fill="#ffffff"
            listening={false}
            perfectDrawEnabled={false}
          />
        </Group>
      )}

      {conflictCount > 0 && (
        <Group x={wPx / 2 - 2} y={-hPx / 2 - 2} listening={false}>
          <Circle
            radius={9}
            fill="#ef4444"
            stroke="#ffffff"
            strokeWidth={1.5}
            listening={false}
            perfectDrawEnabled={false}
          />
          <Text
            x={-9}
            y={-4.5}
            width={18}
            align="center"
            text={`!${conflictCount}`}
            fontSize={8.5}
            fontStyle="bold"
            fill="#ffffff"
            listening={false}
            perfectDrawEnabled={false}
          />
        </Group>
      )}
    </Group>
  );
};

export const TableNode2D = React.memo(TableNode2DInner);
