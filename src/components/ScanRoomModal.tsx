import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Columns,
  DoorOpen,
  Flame,
  Image as ImageIcon,
  Loader2,
  ScanLine,
  Sparkles,
  Upload,
  Video,
  X,
} from 'lucide-react';
import {
  ScannedFixtureKind,
  ScanRoomResponse,
  scanRoomWithGemini,
} from '../services/awsClient';
import { useCloudStore } from '../store/cloudStore';
import { useVenueStore } from '../store/venueStore';
import {
  CompressedRoomImage,
  compressImageBlobToJpeg,
  compressImageUrlToJpeg,
  compressVideoFrameToJpeg,
  mapScannedRoomToVenueLayout,
  ScanApplyMode,
} from '../utils/roomScanMapper';

const SAMPLE_HALL_IMAGE_PATH = '/images/winter-shaadi-hero.jpg';

const KIND_META: Record<
  ScannedFixtureKind,
  { label: string; badgeClass: string; icon: React.ReactNode }
> = {
  door: {
    label: 'Door',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    icon: <DoorOpen className="w-3.5 h-3.5 text-sky-400" />,
  },
  window: {
    label: 'Window',
    badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    icon: <DoorOpen className="w-3.5 h-3.5 text-cyan-300" />,
  },
  heater: {
    label: 'Heater',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    icon: <Flame className="w-3.5 h-3.5 text-amber-400" />,
  },
  pillar: {
    label: 'Pillar',
    badgeClass: 'bg-zinc-500/20 text-zinc-200 border-zinc-500/35',
    icon: <Columns className="w-3.5 h-3.5 text-zinc-300" />,
  },
  mandap: {
    label: 'Mandap',
    badgeClass: 'bg-[#E5B869]/15 text-[#E5B869] border-[#E5B869]/40',
    icon: <Sparkles className="w-3.5 h-3.5 text-[#E5B869]" />,
  },
};

export const ScanRoomModal: React.FC<{ forceOpen?: boolean }> = ({ forceOpen }) => {
  const storeIsOpen = useVenueStore((s) => s.isScanRoomOpen);
  const isOpen = forceOpen ?? storeIsOpen;
  const setOpen = useVenueStore((s) => s.setScanRoomOpen);
  const venue = useVenueStore((s) => s.venue);
  const importVenue = useVenueStore((s) => s.importVenue);
  const showToast = useVenueStore((s) => s.showToast);

  const apiEndpoint = useCloudStore((s) => s.apiEndpoint);

  const uploadInputRef = useRef<HTMLInputElement>(null);
  const cameraCaptureInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanAbortRef = useRef<AbortController | null>(null);

  const [photo, setPhoto] = useState<CompressedRoomImage | null>(null);
  const [photoSourceLabel, setPhotoSourceLabel] = useState<string>('');
  const [roomWidth, setRoomWidth] = useState<number>(venue.hall.width);
  const [roomDepth, setRoomDepth] = useState<number>(venue.hall.length);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<ScanRoomResponse | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [applyMode, setApplyMode] = useState<ScanApplyMode>('update-shell');
  const [applyEstimatedHall, setApplyEstimatedHall] = useState(false);

  const stopCameraStream = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    if (isOpen) {
      setRoomWidth(venue.hall.width);
      setRoomDepth(venue.hall.length);
      setError(null);
    } else {
      stopCameraStream();
      scanAbortRef.current?.abort();
    }
  }, [isOpen, venue.hall.width, venue.hall.length]);

  useEffect(() => {
    return () => {
      stopCameraStream();
      scanAbortRef.current?.abort();
    };
  }, []);

  const countsByKind = useMemo(() => {
    const counts: Record<ScannedFixtureKind, number> = {
      door: 0,
      window: 0,
      heater: 0,
      pillar: 0,
      mandap: 0,
    };
    if (!scanResult) return counts;
    for (const obj of scanResult.objects) {
      counts[obj.kind] = (counts[obj.kind] || 0) + 1;
    }
    return counts;
  }, [scanResult]);

  const selectedHasDoor = useMemo(() => {
    if (!scanResult) return false;
    const sel = new Set(selectedIds);
    return scanResult.objects.some((o) => sel.has(o.id) && o.kind === 'door');
  }, [scanResult, selectedIds]);

  const hasExistingDoor = useMemo(
    () => venue.fixtures.some((f) => f.type === 'door'),
    [venue.fixtures]
  );

  if (!isOpen) return null;

  const handleFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>,
    sourceLabel: string
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    stopCameraStream();
    setError(null);
    setScanResult(null);
    try {
      const compressed = await compressImageBlobToJpeg(file, 1024, 0.8);
      setPhoto(compressed);
      setPhotoSourceLabel(file.name || sourceLabel);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to prepare image.');
    }
  };

  const handleOpenCamera = async () => {
    setError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      cameraCaptureInputRef.current?.click();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => undefined);
        }
      });
    } catch {
      // Fall back cleanly to native capture="environment" file picker if camera stream is blocked/unavailable
      cameraCaptureInputRef.current?.click();
    }
  };

  const handleCaptureCameraFrame = () => {
    const video = videoRef.current;
    if (!video) return;
    setError(null);
    setScanResult(null);
    try {
      const compressed = compressVideoFrameToJpeg(video, 1024, 0.8);
      setPhoto(compressed);
      setPhotoSourceLabel('Camera Capture');
      stopCameraStream();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to capture camera frame.');
    }
  };

  const handleLoadSamplePhoto = async () => {
    stopCameraStream();
    setError(null);
    setScanResult(null);
    try {
      const compressed = await compressImageUrlToJpeg(SAMPLE_HALL_IMAGE_PATH, 1024, 0.8);
      setPhoto(compressed);
      setPhotoSourceLabel('Sample Winter Banquet Hall');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load sample hall photo.');
    }
  };

  const handleRunScan = async () => {
    if (!photo || isScanning) return;
    if (!apiEndpoint) {
      setError('Configure your AWS / LocalStack API URL in the TopBar Cloud menu first.');
      return;
    }

    scanAbortRef.current?.abort();
    const controller = new AbortController();
    scanAbortRef.current = controller;

    setIsScanning(true);
    setError(null);
    try {
      const res = await scanRoomWithGemini(
        {
          imageBase64: photo.imageBase64,
          mimeType: photo.mimeType,
          roomWidth,
          roomDepth,
        },
        apiEndpoint,
        controller.signal
      );
      setScanResult(res);
      setSelectedIds(res.objects.map((o) => o.id));
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : 'Room scan failed.');
    } finally {
      setIsScanning(false);
    }
  };

  const toggleObject = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleApplyToFloorPlan = () => {
    if (!scanResult) return;
    const { layout, addedCount, keptExistingDoors } = mapScannedRoomToVenueLayout({
      currentVenue: venue,
      scanResult,
      selectedObjectIds: selectedIds,
      mode: applyMode,
      applyEstimatedHall,
    });
    importVenue(layout, { preserveThermal: true, recordHistory: true });
    setOpen(false);
    const modeNote =
      applyMode === 'replace'
        ? 'replaced all fixtures'
        : applyMode === 'update-shell'
        ? keptExistingDoors
          ? 'updated shell; kept Main Entrance'
          : 'updated room shell'
        : 'merged into hall';
    showToast(
      `Applied ${addedCount} scanned venue element${addedCount === 1 ? '' : 's'} (${modeNote}).`,
      'info'
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="bg-[#11141C]/98 backdrop-blur-xl rounded-2xl border border-white/[0.1] shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden text-zinc-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between bg-[#0B0E14]/90">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#E5B869]/15 border border-[#E5B869]/35 text-[#E5B869] flex items-center justify-center">
              <ScanLine className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Scan Room (Camera / Photo)
              </h2>
              <p className="text-[11px] text-zinc-400">
                Detect doors, windows, heaters, pillars &amp; mandap via Gemini Vision
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Action Buttons: Upload / Camera / Sample */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="px-3 py-2 rounded-xl text-xs font-medium bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-zinc-100 flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#E5B869]" />
              Upload Photo
            </button>

            <button
              type="button"
              onClick={handleOpenCamera}
              className="px-3 py-2 rounded-xl text-xs font-medium bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-zinc-100 flex items-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-sky-400" />
              Take Photo / Camera
            </button>

            <button
              type="button"
              onClick={handleLoadSamplePhoto}
              className="px-3 py-2 rounded-xl text-xs font-semibold bg-[#E5B869]/15 hover:bg-[#E5B869]/25 border border-[#E5B869]/40 text-[#E5B869] flex items-center gap-1.5 cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              Try Sample Hall Photo
            </button>

            <input
              ref={uploadInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => void handleFileSelected(e, 'Uploaded Photo')}
            />
            <input
              ref={cameraCaptureInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => void handleFileSelected(e, 'Camera Photo')}
            />
          </div>

          {/* Live Camera Viewfinder */}
          {cameraOpen && (
            <div className="rounded-xl border border-sky-500/35 bg-black/60 overflow-hidden p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-sky-300">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Video className="w-3.5 h-3.5" />
                  Live Camera Preview
                </span>
                <button
                  type="button"
                  onClick={stopCameraStream}
                  className="text-zinc-400 hover:text-zinc-100 cursor-pointer text-[11px]"
                >
                  Cancel Camera
                </button>
              </div>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full max-h-64 rounded-lg bg-black object-contain"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={handleCaptureCameraFrame}
                  className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs cursor-pointer"
                >
                  Capture Photo
                </button>
              </div>
            </div>
          )}

          {/* Selected Photo Preview & Room Scale Inputs */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
            <div className="md:col-span-7 rounded-xl border border-white/[0.08] bg-black/30 overflow-hidden min-h-[180px] flex items-center justify-center relative">
              {photo ? (
                <>
                  <img
                    src={photo.dataUrl}
                    alt={photoSourceLabel || 'Selected hall'}
                    className="w-full max-h-60 object-contain"
                  />
                  <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-black/75 border border-white/10 text-[10px] text-zinc-300">
                    {photoSourceLabel} • {photo.width}×{photo.height}px (~{photo.approxKb} KB)
                  </div>
                </>
              ) : (
                <div className="p-6 text-center text-xs text-zinc-500 space-y-1">
                  <ImageIcon className="w-6 h-6 mx-auto text-zinc-600" />
                  <p>Upload a hall photo, capture with camera, or try the sample banquet hall.</p>
                </div>
              )}
            </div>

            <div className="md:col-span-5 rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5 space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Reference Hall Scale (m)
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-1">Width (m)</label>
                  <input
                    type="number"
                    min={8}
                    max={60}
                    step={0.5}
                    value={roomWidth}
                    onChange={(e) =>
                      setRoomWidth(Math.max(8, Math.min(60, Number(e.target.value) || 28)))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-white/[0.1] text-xs text-zinc-100 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-1">Length (m)</label>
                  <input
                    type="number"
                    min={8}
                    max={60}
                    step={0.5}
                    value={roomDepth}
                    onChange={(e) =>
                      setRoomDepth(Math.max(8, Math.min(60, Number(e.target.value) || 24)))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-white/[0.1] text-xs text-zinc-100 tabular-nums"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={!photo || isScanning || !apiEndpoint}
                onClick={handleRunScan}
                className="w-full py-2 px-3 rounded-xl text-xs font-semibold bg-gradient-to-r from-[#E5B869] to-[#D4A353] hover:brightness-105 text-[#090B10] flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                {isScanning ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {isScanning ? 'Scanning with Gemini...' : 'Detect Elements (Gemini Vision)'}
              </button>

              {!apiEndpoint && (
                <p className="text-[10.5px] text-amber-300/90">
                  Set your AWS API URL in the TopBar Cloud menu to enable scanning.
                </p>
              )}
            </div>
          </div>

          {error && (
            <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}

          {/* Detected Elements Preview */}
          {scanResult && (
            <div className="rounded-xl border border-white/[0.1] bg-white/[0.025] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-zinc-100">
                    Detected Elements Preview ({selectedIds.length}/{scanResult.objects.length}{' '}
                    selected)
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-white/[0.06] border border-white/[0.1] text-zinc-300">
                    Shape: {scanResult.estimatedRoomShape} ({scanResult.estimatedWidthM}m ×{' '}
                    {scanResult.estimatedLengthM}m)
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(Object.keys(countsByKind) as ScannedFixtureKind[]).map((k) =>
                    countsByKind[k] > 0 ? (
                      <span
                        key={k}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${KIND_META[k].badgeClass}`}
                      >
                        {countsByKind[k]} {KIND_META[k].label}
                        {countsByKind[k] === 1 ? '' : 's'}
                      </span>
                    ) : null
                  )}
                </div>
              </div>

              {scanResult.objects.length === 0 ? (
                <p className="text-xs text-zinc-400 py-2">
                  No doors, windows, heaters, pillars, or mandap were detected in this image.
                </p>
              ) : (
                <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                  {scanResult.objects.map((obj) => {
                    const checked = selectedIds.includes(obj.id);
                    const meta = KIND_META[obj.kind] ?? KIND_META.window;
                    return (
                      <label
                        key={obj.id}
                        className={`flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-white/[0.05] border-[#E5B869]/35 text-zinc-100'
                            : 'bg-black/20 border-white/[0.06] text-zinc-500'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleObject(obj.id)}
                            className="accent-[#E5B869] cursor-pointer"
                          />
                          {meta.icon}
                          <div className="min-w-0">
                            <div className="font-medium truncate">{obj.label}</div>
                            <div className="text-[10px] text-zinc-400 tabular-nums">
                              Wall: {obj.wall} • Est: ({obj.x.toFixed(1)}m, {obj.y.toFixed(1)}m)
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[10px] font-mono tabular-nums text-zinc-300">
                            {Math.round(obj.confidence * 100)}%
                          </span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}

              {/* Apply Options: Update Room Shell (default) / Merge / Replace + Update Hall Dimensions */}
              <div className="pt-2 border-t border-white/[0.08] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="inline-flex flex-wrap rounded-lg bg-black/30 p-0.5 border border-white/[0.08] text-[11px]">
                    <button
                      type="button"
                      onClick={() => setApplyMode('update-shell')}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                        applyMode === 'update-shell'
                          ? 'bg-white/[0.12] text-[#E5B869]'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      Update Room Shell
                    </button>
                    <button
                      type="button"
                      onClick={() => setApplyMode('merge')}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                        applyMode === 'merge'
                          ? 'bg-white/[0.12] text-[#E5B869]'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      Merge with Hall
                    </button>
                    <button
                      type="button"
                      onClick={() => setApplyMode('replace')}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                        applyMode === 'replace'
                          ? 'bg-white/[0.12] text-[#E5B869]'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      Replace All Fixtures
                    </button>
                  </div>

                  <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyEstimatedHall}
                      onChange={(e) => setApplyEstimatedHall(e.target.checked)}
                      className="accent-[#E5B869] cursor-pointer"
                    />
                    <span>
                      Apply hall shape/size ({scanResult.estimatedRoomShape},{' '}
                      {scanResult.estimatedWidthM}×{scanResult.estimatedLengthM}m)
                    </span>
                  </label>
                </div>

                {applyMode === 'update-shell' && (
                  <p className="text-[10.5px] text-zinc-400">
                    Replaces windows, pillars &amp; heaters with scan results while keeping tables,
                    buffet &amp; DJ.{' '}
                    {!selectedHasDoor && hasExistingDoor && (
                      <span className="text-[#E5B869]">
                        Kept Main Entrance — no door visible in photo.
                      </span>
                    )}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/[0.08] bg-[#0B0E14]/90 flex flex-wrap items-center justify-between gap-2.5">
          <span className="text-[11px] text-zinc-500">
            Doors &amp; windows auto-snap to nearest hall walls for thermal draught accuracy
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-3 py-2 rounded-xl text-xs font-medium bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-zinc-200 cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              disabled={
                !scanResult ||
                (applyMode === 'merge' && selectedIds.length === 0 && !applyEstimatedHall)
              }
              onClick={handleApplyToFloorPlan}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-sm flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Apply to Floor Plan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
