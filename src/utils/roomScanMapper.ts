import type { ScannedRoomObject, ScannedWall, ScanRoomResponse } from '../services/awsClient';
import { Fixture, Hall, Table, VenueLayout } from '../types/venue';
import {
  clampItemToHall,
  findNearestValidPosition,
  fixtureToCandidate,
} from './geometry';

export interface CompressedRoomImage {
  dataUrl: string;
  imageBase64: string;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
  approxKb: number;
}

export type ScanApplyMode = 'update-shell' | 'merge' | 'replace';

export interface MapScannedRoomOptions {
  currentVenue: VenueLayout;
  scanResult: ScanRoomResponse;
  selectedObjectIds: string[];
  mode: ScanApplyMode;
  applyEstimatedHall?: boolean;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function roundToHalf(val: number): number {
  return Math.round(val * 2) / 2;
}

function resolveOpeningWall(obj: ScannedRoomObject): Exclude<ScannedWall, 'interior'> {
  if (obj.wall !== 'interior') return obj.wall;
  const distances: Array<{ wall: Exclude<ScannedWall, 'interior'>; d: number }> = [
    { wall: 'north', d: obj.normY },
    { wall: 'south', d: 1 - obj.normY },
    { wall: 'west', d: obj.normX },
    { wall: 'east', d: 1 - obj.normX },
  ];
  distances.sort((a, b) => a.d - b.d);
  return distances[0].wall;
}

function createScannedFixtureTemplate(
  obj: ScannedRoomObject,
  hall: Hall,
  index: number
): Fixture {
  const id = `fix-scan-${Date.now().toString(36)}-${index}`;
  const label = obj.label.trim() || obj.kind;

  if (obj.kind === 'door' || obj.kind === 'window') {
    const wall = resolveOpeningWall(obj);
    const isHorizontal = wall === 'north' || wall === 'south';
    const openingLen = obj.kind === 'door' ? 3.0 : 3.0;
    const thickness = obj.kind === 'door' ? 0.45 : 0.4;
    const width = isHorizontal ? openingLen : thickness;
    const height = isHorizontal ? thickness : openingLen;

    let x = obj.normX * hall.width;
    let y = obj.normY * hall.length;

    if (wall === 'north') {
      y = height / 2;
      x = clamp(x, width / 2 + 0.5, Math.max(width / 2 + 0.5, hall.width - width / 2 - 0.5));
    } else if (wall === 'south') {
      y = hall.length - height / 2;
      x = clamp(x, width / 2 + 0.5, Math.max(width / 2 + 0.5, hall.width - width / 2 - 0.5));
    } else if (wall === 'west') {
      x = width / 2;
      y = clamp(y, height / 2 + 0.5, Math.max(height / 2 + 0.5, hall.length - height / 2 - 0.5));
    } else {
      x = hall.width - width / 2;
      y = clamp(y, height / 2 + 0.5, Math.max(height / 2 + 0.5, hall.length - height / 2 - 0.5));
    }

    const clamped = clampItemToHall(
      {
        x,
        y,
        width,
        height,
        rotation: 0,
        entityKind: 'fixture',
        fixtureType: obj.kind,
      },
      hall
    );

    return {
      id,
      type: obj.kind,
      label,
      x: clamped.x,
      y: clamped.y,
      width,
      height,
      rotation: 0,
      effectRadius: obj.kind === 'door' ? 4.2 : 4.0,
      strength: 2,
      isOpen: true,
    };
  }

  const defaults =
    obj.kind === 'mandap'
      ? { width: 6.2, height: 4.2, effectRadius: 9.0 }
      : obj.kind === 'heater'
      ? { width: 0.9, height: 0.9, effectRadius: 4.8, strength: 2, enabled: true }
      : { width: 0.85, height: 0.85, effectRadius: 1.4 };

  const rawX = clamp(
    obj.normX * hall.width,
    defaults.width / 2 + 0.5,
    Math.max(defaults.width / 2 + 0.5, hall.width - defaults.width / 2 - 0.5)
  );
  const rawY = clamp(
    obj.normY * hall.length,
    defaults.height / 2 + 0.5,
    Math.max(defaults.height / 2 + 0.5, hall.length - defaults.height / 2 - 0.5)
  );

  const clamped = clampItemToHall(
    {
      x: rawX,
      y: rawY,
      width: defaults.width,
      height: defaults.height,
      rotation: 0,
      entityKind: 'fixture',
      fixtureType: obj.kind,
    },
    hall
  );

  return {
    id,
    type: obj.kind,
    label,
    x: clamped.x,
    y: clamped.y,
    width: defaults.width,
    height: defaults.height,
    rotation: 0,
    effectRadius: defaults.effectRadius,
    ...('strength' in defaults ? { strength: defaults.strength } : {}),
    ...('enabled' in defaults ? { enabled: defaults.enabled } : {}),
  };
}

export function mapScannedRoomToVenueLayout(options: MapScannedRoomOptions): {
  layout: VenueLayout;
  addedCount: number;
  keptExistingDoors: boolean;
} {
  const { currentVenue, scanResult, selectedObjectIds, mode, applyEstimatedHall = true } = options;
  const selectedSet = new Set(selectedObjectIds);
  const selectedObjects = scanResult.objects.filter((obj) => selectedSet.has(obj.id));

  let nextHall: Hall = { ...currentVenue.hall };
  if (applyEstimatedHall) {
    const width = clamp(roundToHalf(scanResult.estimatedWidthM || nextHall.width), 12, 50);
    const length = clamp(roundToHalf(scanResult.estimatedLengthM || nextHall.length), 12, 50);
    const shape = scanResult.estimatedRoomShape === 'L-shaped' ? 'l-shaped' : 'rect';
    nextHall = {
      ...nextHall,
      width,
      length,
      shape,
      cutoutWidth: shape === 'l-shaped' ? Math.max(4, Math.round(width * 0.4)) : 0,
      cutoutLength: shape === 'l-shaped' ? Math.max(4, Math.round(length * 0.4)) : 0,
      venueType:
        shape === 'l-shaped'
          ? 'l-hall'
          : currentVenue.hall.venueType === 'tent'
          ? 'tent'
          : 'banquet',
    };
  }

  const nextTables: Table[] = currentVenue.tables.map((t) => {
    const clamped = clampItemToHall(
      {
        x: t.x,
        y: t.y,
        width: t.width,
        height: t.height,
        rotation: t.rotation,
        shape: t.shape,
        entityKind: 'table',
      },
      nextHall
    );
    return { ...t, x: clamped.x, y: clamped.y };
  });

  const hasScannedDoor = selectedObjects.some((o) => o.kind === 'door');
  const hasScannedMandap = selectedObjects.some((o) => o.kind === 'mandap');
  const hadExistingDoor = currentVenue.fixtures.some((f) => f.type === 'door');
  const keptExistingDoors = mode === 'update-shell' && !hasScannedDoor && hadExistingDoor;

  const baseFixtures =
    mode === 'replace'
      ? []
      : mode === 'update-shell'
      ? currentVenue.fixtures.filter((f) => {
          if (f.type === 'window' || f.type === 'pillar' || f.type === 'heater') {
            return false;
          }
          if (f.type === 'door') {
            return !hasScannedDoor;
          }
          if (f.type === 'mandap') {
            return !hasScannedMandap;
          }
          // Preserve buffet, dj, exit
          return true;
        })
      : currentVenue.fixtures;

  const nextFixtures: Fixture[] = baseFixtures.map((f) => {
    const clamped = clampItemToHall(
      {
        x: f.x,
        y: f.y,
        width: f.width,
        height: f.height,
        rotation: f.rotation,
        entityKind: 'fixture',
        fixtureType: f.type,
      },
      nextHall
    );
    return { ...f, x: clamped.x, y: clamped.y };
  });

  let addedCount = 0;

  selectedObjects.forEach((obj, idx) => {
    const candidate = createScannedFixtureTemplate(obj, nextHall, idx);
    const validPos = findNearestValidPosition(
      fixtureToCandidate(candidate),
      nextTables,
      nextFixtures,
      nextHall,
      new Set(),
      0.5,
      2.5
    );
    nextFixtures.push(validPos ? { ...candidate, x: validPos.x, y: validPos.y } : candidate);
    addedCount += 1;
  });

  return {
    layout: {
      version: 1,
      name: currentVenue.name,
      hall: nextHall,
      fixtures: nextFixtures,
      tables: nextTables,
    },
    addedCount,
    keptExistingDoors,
  };
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode selected image.'));
    img.src = src;
  });
}

export async function compressImageBlobToJpeg(
  blob: Blob,
  maxDimension = 1024,
  quality = 0.8
): Promise<CompressedRoomImage> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await loadImageElement(objectUrl);
    const srcW = img.naturalWidth || img.width || maxDimension;
    const srcH = img.naturalHeight || img.height || maxDimension;
    const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas 2D context is unavailable.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const commaIdx = dataUrl.indexOf(',');
    const imageBase64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    const approxKb = Math.max(1, Math.round((imageBase64.length * 3) / 4 / 1024));

    return {
      dataUrl,
      imageBase64,
      mimeType: 'image/jpeg',
      width,
      height,
      approxKb,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function compressImageUrlToJpeg(
  url: string,
  maxDimension = 1024,
  quality = 0.8
): Promise<CompressedRoomImage> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load sample hall image (${res.status}).`);
  }
  const blob = await res.blob();
  return compressImageBlobToJpeg(blob, maxDimension, quality);
}

export function compressVideoFrameToJpeg(
  video: HTMLVideoElement,
  maxDimension = 1024,
  quality = 0.8
): CompressedRoomImage {
  const srcW = video.videoWidth || 1024;
  const srcH = video.videoHeight || 768;
  const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas 2D context is unavailable.');
  }
  ctx.drawImage(video, 0, 0, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const commaIdx = dataUrl.indexOf(',');
  const imageBase64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const approxKb = Math.max(1, Math.round((imageBase64.length * 3) / 4 / 1024));

  return {
    dataUrl,
    imageBase64,
    mimeType: 'image/jpeg',
    width,
    height,
    approxKb,
  };
}
