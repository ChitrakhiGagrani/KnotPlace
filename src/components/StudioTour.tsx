import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Compass, Sparkles, X } from 'lucide-react';
import { useCloudStore } from '../store/cloudStore';
import { useVenueStore } from '../store/venueStore';

export const TOUR_STORAGE_KEY = 'knotplace_tour_seen_v1';

export interface StudioTourStepDef {
  id: 'venue-menu' | 'auto-seat' | 'view-switcher' | 'rsvp-action' | 'cloud-sync';
  title: string;
  description: string;
}

export const STUDIO_TOUR_STEPS: StudioTourStepDef[] = [
  {
    id: 'venue-menu',
    title: 'Venue & AI Room Scan',
    description:
      'Switch winter halls or use Gemini Vision to scan a real room photo into a live floor plan.',
  },
  {
    id: 'auto-seat',
    title: 'Auto-Seat 400 Guests',
    description:
      'Places grandparents in warm zones, keeps wheelchair aisles clear, and separates rival uncles automatically.',
  },
  {
    id: 'view-switcher',
    title: '2D, Split & 3D Thermal Views',
    description:
      'Toggle Split or 3D Walkthrough to inspect heater warmth, cold draughts, and Seat POV.',
  },
  {
    id: 'rsvp-action',
    title: 'Last-Minute RSVPs & Chaos',
    description:
      'Add a late WhatsApp family (+ RSVP) or trigger Chaos under Simulate to stress-test the hall.',
  },
  {
    id: 'cloud-sync',
    title: 'Surgical Repair & AWS Sync',
    description:
      'When plans change, Surgical Repair fixes only affected tables (90%+ chart preserved) and saves shareable plans on AWS.',
  },
];

function readTourSeen(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(TOUR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function markTourSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TOUR_STORAGE_KEY, '1');
  } catch {
    // Storage unavailable (private browsing / sandboxed context)
  }
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export const StudioTour: React.FC = () => {
  const studioTourNonce = useVenueStore((s) => s.studioTourNonce);
  const closeStudioTour = useVenueStore((s) => s.closeStudioTour);
  const isViewOnly = useCloudStore((s) => s.isViewOnly);
  const syncStatus = useCloudStore((s) => s.syncStatus);
  const cloudPlanId = useCloudStore((s) => s.planId);

  const [phase, setPhase] = useState<'idle' | 'prompt' | 'touring'>('idle');
  const [stepIndex, setStepIndex] = useState(0);
  const [activeSteps, setActiveSteps] = useState<StudioTourStepDef[]>(STUDIO_TOUR_STEPS);
  const [targetRect, setTargetRect] = useState<SpotlightRect | null>(null);
  const [popoverHeight, setPopoverHeight] = useState(190);
  const popoverRef = useRef<HTMLDivElement>(null);
  const handledNonceRef = useRef(0);

  // Measure visible tour targets cleanly on desktop, skipping missing elements
  const collectVisibleSteps = useCallback((): StudioTourStepDef[] => {
    if (typeof document === 'undefined') return [];
    return STUDIO_TOUR_STEPS.filter((step) => {
      const el = document.querySelector(`[data-tour="${step.id}"]`);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
  }, []);

  const measureCurrentTarget = useCallback(() => {
    if (typeof document === 'undefined' || phase !== 'touring') return;
    const available = collectVisibleSteps();
    if (available.length === 0) {
      setTargetRect(null);
      setPhase('idle');
      closeStudioTour();
      return;
    }

    const currentDef = activeSteps[stepIndex];
    const resolvedIdx = currentDef
      ? available.findIndex((s) => s.id === currentDef.id)
      : -1;
    const safeIdx =
      resolvedIdx >= 0 ? resolvedIdx : Math.min(stepIndex, available.length - 1);

    if (
      available.length !== activeSteps.length ||
      available.some((s, i) => s.id !== activeSteps[i]?.id)
    ) {
      setActiveSteps(available);
      setStepIndex(safeIdx);
    }

    const targetStep = available[safeIdx];
    const el = targetStep
      ? document.querySelector(`[data-tour="${targetStep.id}"]`)
      : null;
    if (!el) {
      setTargetRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setTargetRect({
      top: r.top,
      left: r.left,
      width: r.width,
      height: r.height,
    });
  }, [phase, activeSteps, stepIndex, collectVisibleSteps, closeStudioTour]);

  // Opt-in prompt on first desktop visit when NOT in read-only ?planId= viewer mode
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (phase !== 'idle') return;
    if (window.innerWidth < 768) return;
    if (readTourSeen()) return;

    const urlHasPlanId = Boolean(new URLSearchParams(window.location.search).get('planId'));
    if (urlHasPlanId) {
      // Wait for ?planId= hydration to resolve token check; stay hidden in read-only viewer mode
      if (syncStatus === 'syncing' || isViewOnly || Boolean(cloudPlanId && isViewOnly)) {
        return;
      }
    } else if (isViewOnly) {
      return;
    }

    setPhase('prompt');
  }, [phase, isViewOnly, syncStatus, cloudPlanId]);

  // Manual replay trigger from Help / Simulate menu
  useEffect(() => {
    if (studioTourNonce <= 0 || studioTourNonce === handledNonceRef.current) return;
    handledNonceRef.current = studioTourNonce;
    const visible = collectVisibleSteps();
    if (visible.length === 0) {
      closeStudioTour();
      return;
    }
    setActiveSteps(visible);
    setStepIndex(0);
    setPhase('touring');
  }, [studioTourNonce, collectVisibleSteps, closeStudioTour]);

  // Re-measure spotlight bounds on step change, resize, or scroll
  useLayoutEffect(() => {
    if (phase !== 'touring') return;
    const raf = window.requestAnimationFrame(measureCurrentTarget);
    const onViewportChange = () => measureCurrentTarget();
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [phase, stepIndex, measureCurrentTarget]);

  // Keep measured popover height updated so vertical clamping stays exact
  useLayoutEffect(() => {
    if (phase !== 'touring' || !popoverRef.current) return;
    const h = popoverRef.current.offsetHeight;
    if (h > 0 && Math.abs(h - popoverHeight) > 2) {
      setPopoverHeight(h);
    }
  }, [phase, stepIndex, targetRect, popoverHeight]);

  const dismissTour = useCallback(() => {
    markTourSeen();
    setPhase('idle');
    setTargetRect(null);
    closeStudioTour();
  }, [closeStudioTour]);

  const startTour = useCallback(() => {
    const visible = collectVisibleSteps();
    if (visible.length === 0) {
      dismissTour();
      return;
    }
    setActiveSteps(visible);
    setStepIndex(0);
    setPhase('touring');
  }, [collectVisibleSteps, dismissTour]);

  // Escape key dismissal during tour
  useEffect(() => {
    if (phase !== 'touring') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        dismissTour();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, dismissTour]);

  if (phase === 'idle') return null;

  if (phase === 'prompt') {
    return (
      <div
        role="dialog"
        aria-label="Welcome to KnotPlace Studio"
        className="fixed bottom-4 right-4 z-40 w-[332px] max-w-[calc(100vw-24px)] rounded-2xl bg-[#11141C]/96 backdrop-blur-xl border border-white/[0.12] shadow-2xl p-4 text-zinc-200 space-y-3"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#E5B869]/15 border border-[#E5B869]/35 text-[#E5B869] flex items-center justify-center shrink-0">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <h3 className="text-xs font-semibold text-zinc-100">Welcome to KnotPlace Studio</h3>
          </div>
          <button
            type="button"
            onClick={dismissTour}
            aria-label="Dismiss welcome prompt"
            className="text-zinc-500 hover:text-zinc-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <p className="text-[11.5px] text-zinc-400 leading-relaxed">
          Want a 20-second walkthrough of the 400-guest winter seating solver?
        </p>

        <div className="flex items-center justify-end gap-2 pt-0.5">
          <button
            type="button"
            onClick={dismissTour}
            className="px-3 py-1.5 rounded-lg text-[11px] font-medium text-zinc-300 hover:text-zinc-100 hover:bg-white/[0.07] transition-colors cursor-pointer"
          >
            Skip
          </button>
          <button
            type="button"
            onClick={startTour}
            className="px-3.5 py-1.5 rounded-lg text-[11px] font-semibold bg-gradient-to-r from-[#E5B869] to-[#D4A353] hover:brightness-105 text-[#090B10] shadow-sm transition-all cursor-pointer"
          >
            Start 5-Step Tour
          </button>
        </div>
      </div>
    );
  }

  // Touring mode
  const currentStep = activeSteps[stepIndex];
  if (!currentStep || !targetRect) return null;

  const pad = 6;
  const spotTop = Math.max(2, targetRect.top - pad);
  const spotLeft = Math.max(2, targetRect.left - pad);
  const spotW = targetRect.width + pad * 2;
  const spotH = targetRect.height + pad * 2;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const popW = Math.min(328, vw - 24);
  const margin = 12;

  const idealLeft = targetRect.left + targetRect.width / 2 - popW / 2;
  const clampedLeft = Math.max(margin, Math.min(vw - popW - margin, idealLeft));

  const belowTop = spotTop + spotH + 12;
  const aboveTop = spotTop - popoverHeight - 12;
  const topPos =
    belowTop + popoverHeight <= vh - margin
      ? belowTop
      : aboveTop >= margin
      ? aboveTop
      : Math.max(margin, vh - popoverHeight - margin);

  const isLastStep = stepIndex >= activeSteps.length - 1;

  return (
    <div
      className="fixed inset-0 z-[70]"
      role="dialog"
      aria-modal="true"
      aria-label={`Studio tour step ${stepIndex + 1} of ${activeSteps.length}`}
    >
      {/* Click-safe backdrop (dimming comes from spotlight box-shadow so hole stays bright & crisp) */}
      <div className="fixed inset-0 bg-transparent" onClick={dismissTour} />

      {/* Crisp gold spotlight cutout */}
      <div
        style={{
          top: spotTop,
          left: spotLeft,
          width: spotW,
          height: spotH,
          boxShadow: '0 0 0 9999px rgba(6, 8, 13, 0.72)',
        }}
        className="fixed rounded-xl border-2 border-[#E5B869] ring-4 ring-[#E5B869]/20 pointer-events-none transition-all duration-200 ease-out"
      />

      {/* Clamped Tooltip Popover */}
      <div
        ref={popoverRef}
        style={{
          top: topPos,
          left: clampedLeft,
          width: popW,
        }}
        onClick={(e) => e.stopPropagation()}
        className="fixed rounded-2xl bg-[#11141C]/98 backdrop-blur-xl border border-white/[0.14] shadow-2xl p-4 text-zinc-200 space-y-3 transition-all duration-200 ease-out"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Compass className="w-4 h-4 text-[#E5B869] shrink-0" />
            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#E5B869]">
              {stepIndex + 1} of {activeSteps.length}
            </span>
          </div>
          <button
            type="button"
            onClick={dismissTour}
            className="text-[11px] font-medium text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            Skip tour
          </button>
        </div>

        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-zinc-100">{currentStep.title}</h3>
          <p className="text-[11.5px] text-zinc-400 leading-relaxed">{currentStep.description}</p>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.08]">
          <button
            type="button"
            disabled={stepIndex === 0}
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-zinc-300 hover:bg-white/[0.08] disabled:opacity-35 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (isLastStep) {
                dismissTour();
              } else {
                setStepIndex((i) => Math.min(activeSteps.length - 1, i + 1));
              }
            }}
            className="px-3.5 py-1.5 rounded-lg text-[11px] font-semibold bg-gradient-to-r from-[#E5B869] to-[#D4A353] hover:brightness-105 text-[#090B10] shadow-sm flex items-center gap-1 cursor-pointer"
          >
            <span>{isLastStep ? 'Done' : 'Next'}</span>
            {!isLastStep && <ChevronRight className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
};
