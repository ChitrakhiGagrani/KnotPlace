import React from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Play,
  Wand2,
  Wind,
  Wrench,
  X,
} from 'lucide-react';
import { lintSeatingLayout } from '../engine/conflictLinter';
import { evaluateVenueTables } from '../engine/spatialScore';
import { useGuestStore } from '../store/guestStore';
import { useVenueStore } from '../store/venueStore';
import { findWorstSightlineTable } from '../utils/seatPov';

interface TourStepDef {
  title: string;
  subtitle: string;
  actionLabel: string;
  icon: React.ReactNode;
}

const STEPS: TourStepDef[] = [
  {
    title: '1. Auto-Seat 400 Guests',
    subtitle:
      'Loads 400 guests, enables the 56×42 thermal warmth heatmap, and runs our Web Worker Simulated Annealing solver.',
    actionLabel: 'Run 400-Guest Solve',
    icon: <Wand2 className="w-4 h-4 text-[#E5B869]" />,
  },
  {
    title: '2. Trigger Winter Gale + Heater Outage',
    subtitle:
      'Opens doors & windows to 2.4x gale wind (3°C outside) and fails a heater near elderly guests to expose live conflicts.',
    actionLabel: 'Trigger Winter Chaos',
    icon: <Wind className="w-4 h-4 text-sky-400" />,
  },
  {
    title: '3. Targeted Surgical Repair',
    subtitle:
      'Repairs only the violated tables and slack donors while keeping ~90%+ of unaffected guests seated at their original tables.',
    actionLabel: 'Run Surgical Repair',
    icon: <Wrench className="w-4 h-4 text-rose-400" />,
  },
  {
    title: '4. Inspect First-Person 3D Seat POV',
    subtitle:
      'Drops the 3D camera to guest eye level (1.25m) at the lowest-sightline seat facing the Shaadi Mandap.',
    actionLabel: 'Enter 3D Seat POV',
    icon: <Eye className="w-4 h-4 text-emerald-400" />,
  },
];

export const DemoTourOverlay: React.FC = () => {
  const isDemoTourOpen = useVenueStore((s) => s.isDemoTourOpen);
  const demoTourStep = useVenueStore((s) => s.demoTourStep);
  const closeDemoTour = useVenueStore((s) => s.closeDemoTour);
  const setDemoTourStep = useVenueStore((s) => s.setDemoTourStep);

  const isSolving = useGuestStore((s) => s.isSolving);

  if (!isDemoTourOpen) return null;

  const stepIdx = Math.max(0, Math.min(STEPS.length - 1, demoTourStep));
  const step = STEPS[stepIdx];

  const handleRunStep = () => {
    const vStore = useVenueStore.getState();
    const gStore = useGuestStore.getState();

    if (stepIdx === 0) {
      // Step 1: Ensure classic 400-seat hall + 400 guests, enable warmth heatmap, run Web Worker SA
      if (vStore.venue.tables.length < 30) {
        vStore.loadPreset('classic-banquet');
      }
      if (gStore.guests.length < 200) {
        gStore.loadDemo400Guests();
      }
      gStore.setHeatmapMode('warmth');
      vStore.setViewMode('split');
      const nextVenue = useVenueStore.getState().venue;
      const nextThermal = useVenueStore.getState().thermalConfig;
      useGuestStore.getState().runAutoSeat(nextVenue, nextThermal);
      setDemoTourStep(1);
      return;
    }

    if (stepIdx === 1) {
      // Step 2: Open doors/windows + 2.4x Winter Gale + fail an elderly-facing heater
      vStore.setViewMode('split');
      gStore.setHeatmapMode('warmth');
      useVenueStore.setState((s) => {
        const activeHeater = s.venue.fixtures.find(
          (f) => f.type === 'heater' && f.enabled !== false
        );
        return {
          venue: {
            ...s.venue,
            fixtures: s.venue.fixtures.map((f) => {
              if (f.type === 'door' || f.type === 'window') return { ...f, isOpen: true };
              if (activeHeater && f.id === activeHeater.id) return { ...f, enabled: false };
              return f;
            }),
          },
        };
      });
      vStore.setThermalConfig({ windMultiplier: 2.4, outsideTempC: 3.0 });
      vStore.showToast('Winter Gale + Heater failure triggered — inspect conflict alerts!', 'warning');
      setDemoTourStep(2);
      return;
    }

    if (stepIdx === 2) {
      // Step 3: Run targeted Surgical Repair preserving unaffected guests
      const report = lintSeatingLayout({
        layout: vStore.venue,
        groups: gStore.groups,
        guests: gStore.guests,
        assignments: gStore.assignments,
        unassignedGuestIds: gStore.unassignedGuestIds,
        thermalConfig: vStore.thermalConfig,
      });
      const conflictTableIds = Array.from(
        new Set(
          report.conflicts
            .filter((c) => c.type !== 'UNASSIGNED_OVERFLOW')
            .flatMap((c) => c.tableIds)
        )
      );
      gStore.runSurgicalRepair(vStore.venue, {
        thermalConfig: vStore.thermalConfig,
        conflictTableIds,
        violationsBefore: report.totalHardConflicts,
      });
      setDemoTourStep(3);
      return;
    }

    if (stepIdx === 3) {
      // Step 4: Drop into First-Person 3D Seat POV at the lowest-sightline table
      const metrics = evaluateVenueTables(vStore.venue, vStore.thermalConfig);
      const worst = findWorstSightlineTable(vStore.venue.tables, metrics) ?? vStore.venue.tables[0];
      if (worst) {
        vStore.enterSeatPov(worst.id, null);
        vStore.showToast(`Entered 3D Seat POV at ${worst.label} — drag 3D to look around!`, 'info');
      }
    }
  };

  return (
    <div className="fixed bottom-20 left-16 z-40 w-[335px] rounded-2xl bg-[#11141C]/95 backdrop-blur-xl text-zinc-100 border border-[#E5B869]/35 shadow-2xl p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#E5B869]">
          <img
            src="/images/logo-mark.png"
            alt="KnotPlace"
            className="w-4 h-4 rounded-sm border border-[#E5B869]/40 object-cover"
          />
          KnotPlace Demo Tour ({stepIdx + 1}/{STEPS.length})
        </span>
        <button
          type="button"
          onClick={closeDemoTour}
          aria-label="Close demo tour"
          className="text-zinc-400 hover:text-zinc-100 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Step progress pills */}
      <div className="grid grid-cols-4 gap-1">
        {STEPS.map((s, idx) => (
          <button
            key={s.title}
            type="button"
            onClick={() => setDemoTourStep(idx)}
            className={`h-1.5 rounded-full transition-colors cursor-pointer ${
              idx < stepIdx
                ? 'bg-emerald-400'
                : idx === stepIdx
                  ? 'bg-[#E5B869]'
                  : 'bg-white/15 hover:bg-white/25'
            }`}
            title={s.title}
          />
        ))}
      </div>

      <div className="space-y-1">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
          {step.icon}
          <span>{step.title}</span>
        </div>
        <p className="text-[11px] leading-relaxed text-zinc-300">{step.subtitle}</p>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={stepIdx === 0}
            onClick={() => setDemoTourStep(stepIdx - 1)}
            className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 disabled:opacity-35 cursor-pointer"
            title="Previous step"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={stepIdx === STEPS.length - 1}
            onClick={() => setDemoTourStep(stepIdx + 1)}
            className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 disabled:opacity-35 cursor-pointer"
            title="Next step"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          disabled={isSolving}
          onClick={handleRunStep}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#E5B869] hover:brightness-105 text-[#090B10] disabled:opacity-50 cursor-pointer"
        >
          {stepIdx === STEPS.length - 1 && isSolving ? (
            <CheckCircle2 className="w-3.5 h-3.5" />
          ) : (
            <Play className="w-3.5 h-3.5 fill-current" />
          )}
          <span>{isSolving ? 'Solving...' : step.actionLabel}</span>
        </button>
      </div>
    </div>
  );
};
