import React, { useMemo, useState } from 'react';
import {
  Accessibility,
  ArrowUpRight,
  Flame,
  Grid2x2,
  Layers,
  ShieldAlert,
  Sparkles,
  Thermometer,
  UserPlus,
  Wind,
} from 'lucide-react';
import { createLastMinuteRsvpBatch, createVenuePreset, generateInitialGuests } from '../data/presets';
import { computeHeatmapField } from '../engine/thermalField';
import { solveSeating } from '../engine/seatingSolver';
import { Arena2DEditor } from './Arena2DEditor';

interface LandingPageProps {
  onLaunchStudio: (presetId: 'shamiana' | 'courtyard' | 'banquet') => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onLaunchStudio }) => {
  // Self-contained live miniature simulation running the real physics & solver right on the landing hero
  const [heroSim, setHeroSim] = useState(() => {
    const venue = createVenuePreset('shamiana');
    const guests = generateInitialGuests();
    const field = computeHeatmapField(venue);
    const solved = solveSeating({
      venue,
      guests,
      field,
      mode: 'full',
      prevSnapshots: null,
      triggerReason: 'Hero live winter shamiana',
    });
    return {
      venue,
      field,
      guests: solved.guests,
      snapshots: solved.snapshots,
      evaluation: solved.evaluation,
      report: solved.report,
      rsvpBatch: 0,
    };
  });

  const heroLayers = useMemo(
    () => ({
      heatmap: true,
      draughtVectors: true,
      partitions: true,
      rivalryArcs: true,
      wheelchairPaths: true,
    }),
    [],
  );

  const runHeroScenario = (kind: 'toggle-door' | 'fail-heater' | 'add-rsvp' | 'reset') => {
    if (kind === 'reset') {
      const venue = createVenuePreset('shamiana');
      const guests = generateInitialGuests();
      const field = computeHeatmapField(venue);
      const solved = solveSeating({
        venue,
        guests,
        field,
        mode: 'full',
        prevSnapshots: null,
        triggerReason: 'Reset hero arena',
      });
      setHeroSim({
        venue,
        field,
        guests: solved.guests,
        snapshots: solved.snapshots,
        evaluation: solved.evaluation,
        report: solved.report,
        rsvpBatch: 0,
      });
      return;
    }

    let nextVenue = heroSim.venue;
    let nextGuests = heroSim.guests;
    let nextBatch = heroSim.rsvpBatch;
    let reason = '';

    if (kind === 'toggle-door') {
      const gate = nextVenue.doors[0];
      const nextOpen = !gate.isOpen;
      nextVenue = {
        ...nextVenue,
        doors: nextVenue.doors.map((d, idx) =>
          idx === 0 ? { ...d, isOpen: nextOpen, draughtIntensity: nextOpen ? 1.35 : 0.6 } : d,
        ),
      };
      reason = nextOpen ? 'Baraat Entry Gate swung open' : 'Baraat Entry Gate sealed';
    } else if (kind === 'fail-heater') {
      const target = nextVenue.heaters[2];
      nextVenue = {
        ...nextVenue,
        heaters: nextVenue.heaters.map((h) =>
          h.id === target.id ? { ...h, active: !h.active } : h,
        ),
      };
      reason = target.active ? `Disabled ${target.label}` : `Restored ${target.label}`;
    } else if (kind === 'add-rsvp') {
      nextBatch += 1;
      const lateFamily = createLastMinuteRsvpBatch(nextBatch, nextGuests.length, 8);
      nextGuests = [...nextGuests, ...lateFamily];
      reason = `Added +8 last-minute RSVP clan`;
    }

    const field = computeHeatmapField(nextVenue);
    const solved = solveSeating({
      venue: nextVenue,
      guests: nextGuests,
      field,
      mode: 'incremental',
      prevSnapshots: heroSim.snapshots,
      triggerReason: reason,
    });

    setHeroSim({
      venue: nextVenue,
      field,
      guests: solved.guests,
      snapshots: solved.snapshots,
      evaluation: solved.evaluation,
      report: solved.report,
      rsvpBatch: nextBatch,
    });
  };

  return (
    <div className="min-h-screen bg-[#0D1321] text-[#F5EFE6]">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[#2A334D] bg-[#0D1321]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E89B2D]/60 bg-[#E89B2D]/15 text-[#E89B2D]">
              <Flame className="h-4 w-4" />
            </div>
            <div>
              <div className="font-display text-base font-semibold tracking-tight text-[#F5EFE6]">
                KnotPlace
              </div>
              <div className="text-[11px] text-[#A7B0C4]">Shaadi Seating Solver · Winter Arena</div>
            </div>
          </div>

          <nav className="hidden items-center gap-7 text-sm text-[#A7B0C4] md:flex">
            <a href="#physics" className="hover:text-[#F5EFE6]">
              Thermal Physics
            </a>
            <a href="#partitions" className="hover:text-[#F5EFE6]">
              Partition Diff Engine
            </a>
            <a href="#venues" className="hover:text-[#F5EFE6]">
              Venue Presets
            </a>
          </nav>

          <button
            type="button"
            onClick={() => onLaunchStudio('shamiana')}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#E89B2D] px-4 py-2 text-sm font-semibold text-[#0D1321] transition-colors hover:bg-[#F3AA3F]"
          >
            Open Seating Studio
            <ArrowUpRight className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Asymmetric Architectural Hero with Live Interactive Simulation */}
      <section className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-6 pt-12 pb-16 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#2A334D] bg-[#171D2E] px-3 py-1 text-xs text-[#D5DDF0]">
            <span className="h-2 w-2 rounded-full bg-[#34B37E]" />
            400-guest real-time thermal &amp; constraint solver
          </div>

          <h1 className="font-display text-4xl leading-[1.08] font-semibold tracking-tight text-[#F5EFE6] sm:text-5xl">
            Seat 400 winter guests before the Baraat freezes the front row.
          </h1>

          <p className="max-w-xl text-base leading-relaxed text-[#A7B0C4]">
            Place heaters, doors, windows, and the Shaadi Mandap inside a custom room. The solver
            builds a live thermal-draught field, shields grandparents, clears wheelchair paths, keeps
            feuding uncles apart, and repairs only affected sectors when someone RSVPs late.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onLaunchStudio('shamiana')}
              className="inline-flex items-center gap-2 rounded-md bg-[#E89B2D] px-5 py-2.5 text-sm font-semibold text-[#0D1321] transition-colors hover:bg-[#F3AA3F]"
            >
              Launch 2D + 3D Studio
              <ArrowUpRight className="h-4 w-4" />
            </button>
            <a
              href="#partitions"
              className="inline-flex items-center gap-2 rounded-md border border-[#2A334D] bg-[#171D2E] px-4 py-2.5 text-sm font-medium text-[#F5EFE6] hover:border-[#3D4A6E]"
            >
              How Dirty-Partition Repair Works
            </a>
          </div>

          {/* Crisp Tabular Telemetry Strip */}
          <div className="grid grid-cols-3 gap-4 border-t border-[#2A334D] pt-5">
            <div>
              <div className="text-xs text-[#A7B0C4]">Seated Guests</div>
              <div className="mt-0.5 font-display text-2xl font-semibold text-[#F5EFE6] tabular-nums">
                {heroSim.evaluation.seatedGuests}/{heroSim.guests.length}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#A7B0C4]">Min Elder Temp</div>
              <div className="mt-0.5 font-display text-2xl font-semibold text-[#E89B2D] tabular-nums">
                {heroSim.evaluation.minElderTempC}°C
              </div>
            </div>
            <div>
              <div className="text-xs text-[#A7B0C4]">Last Solve</div>
              <div className="mt-0.5 font-display text-2xl font-semibold text-[#34B37E] tabular-nums">
                {heroSim.report.durationMs} ms
              </div>
            </div>
          </div>
        </div>

        {/* Interactive Live Arena Preview in Hero */}
        <div className="lg:col-span-7">
          <div className="overflow-hidden rounded-xl border border-[#2A334D] bg-[#121827]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A334D] bg-[#171D2E] px-4 py-2.5 text-xs">
              <span className="font-medium text-[#F5EFE6]">
                Live Preview — Drag any heater or table directly
              </span>
              <span className="text-[#A7B0C4] tabular-nums">
                Dirty sectors: {heroSim.report.affectedPartitionIds.length}/{heroSim.report.totalPartitions}
                {'  |  '}
                Untouched: {heroSim.report.guestsUntouched}
              </span>
            </div>

            <div className="h-[370px] w-full">
              <Arena2DEditor
                venue={heroSim.venue}
                guests={heroSim.guests}
                field={heroSim.field}
                tableMetrics={heroSim.evaluation.tableMetrics}
                selected={null}
                affectedPartitionIds={heroSim.report.affectedPartitionIds}
                toolMode="select"
                layers={heroLayers}
                compact
                onSelect={() => {}}
                onLiveVenueUpdate={(nextVenue) => {
                  const field = computeHeatmapField(nextVenue);
                  setHeroSim((prev) => ({ ...prev, venue: nextVenue, field }));
                }}
                onCommitVenueUpdate={(nextVenue, reason) => {
                  const field = computeHeatmapField(nextVenue);
                  const solved = solveSeating({
                    venue: nextVenue,
                    guests: heroSim.guests,
                    field,
                    mode: 'incremental',
                    prevSnapshots: heroSim.snapshots,
                    triggerReason: reason,
                  });
                  setHeroSim((prev) => ({
                    ...prev,
                    venue: nextVenue,
                    field,
                    guests: solved.guests,
                    snapshots: solved.snapshots,
                    evaluation: solved.evaluation,
                    report: solved.report,
                  }));
                }}
                onPlaceFixture={() => {}}
              />
            </div>

            {/* Interactive Chaos Test Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2A334D] bg-[#0D1321] px-3 py-2.5 text-xs">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => runHeroScenario('toggle-door')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#3BA9C4]/50 bg-[#3BA9C4]/12 px-2.5 py-1.5 font-medium text-[#A6E5F5] hover:bg-[#3BA9C4]/20"
                >
                  <Wind className="h-3.5 w-3.5" />
                  {heroSim.venue.doors[0].isOpen ? 'Close Baraat Gate' : 'Open Baraat Gate'}
                </button>
                <button
                  type="button"
                  onClick={() => runHeroScenario('fail-heater')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#E89B2D]/50 bg-[#E89B2D]/12 px-2.5 py-1.5 font-medium text-[#FFE0A6] hover:bg-[#E89B2D]/20"
                >
                  <Flame className="h-3.5 w-3.5" />
                  {heroSim.venue.heaters[2].active ? 'Fail West Heater' : 'Restore West Heater'}
                </button>
                <button
                  type="button"
                  onClick={() => runHeroScenario('add-rsvp')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#34B37E]/50 bg-[#34B37E]/12 px-2.5 py-1.5 font-medium text-[#A9F0CF] hover:bg-[#34B37E]/20"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  +8 Late RSVP
                </button>
              </div>
              <button
                type="button"
                onClick={() => runHeroScenario('reset')}
                className="text-[#A7B0C4] hover:text-[#F5EFE6]"
              >
                Reset Preview
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Band 1: Spatial & Thermal Physics */}
      <section id="physics" className="border-t border-[#2A334D] bg-[#121827] py-16">
        <div className="mx-auto max-w-7xl px-6">
          <div className="max-w-2xl space-y-2">
            <h2 className="font-display text-3xl font-semibold text-[#F5EFE6]">
              Four physical layers shape every seat assignment
            </h2>
            <p className="text-sm leading-relaxed text-[#A7B0C4]">
              Instead of treating banquet tables as abstract buckets, the venue engine computes a
              continuous 56 × 38 thermal-diffusion and draught-vector field across the actual hall
              footprint.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            <div className="border-t-2 border-[#E89B2D] pt-4">
              <div className="flex items-center gap-2 font-semibold text-[#F5EFE6]">
                <Thermometer className="h-4 w-4 text-[#E89B2D]" />
                Radiant &amp; Diffusive Heat
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[#A7B0C4]">
                Brass patio heaters, tower blowers, sigri braziers, and the Mandap Havan fire feed
                a 2D Jacobi heat-diffusion grid calibrated against winter exterior chill.
              </p>
            </div>

            <div className="border-t-2 border-[#3BA9C4] pt-4">
              <div className="flex items-center gap-2 font-semibold text-[#F5EFE6]">
                <Wind className="h-4 w-4 text-[#3BA9C4]" />
                Door &amp; Window Draught Plumes
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[#A7B0C4]">
                Open entry gates inject directional cold-air plumes along inward wall normals,
                computing wind-chill perceived temperature so elders never sit in invisible drafts.
              </p>
            </div>

            <div className="border-t-2 border-[#34B37E] pt-4">
              <div className="flex items-center gap-2 font-semibold text-[#F5EFE6]">
                <Accessibility className="h-4 w-4 text-[#34B37E]" />
                Wheelchair Aisle Verification
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[#A7B0C4]">
                Tables marked accessible verify ≥1.05m inter-table spacing, clear obstacle trails to
                ramped doors, and reserved wheelchair slots alongside family members.
              </p>
            </div>

            <div className="border-t-2 border-[#D94148] pt-4">
              <div className="flex items-center gap-2 font-semibold text-[#F5EFE6]">
                <ShieldAlert className="h-4 w-4 text-[#D94148]" />
                Uncle Rivalry Separation
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[#A7B0C4]">
                Feuding relatives like Chacha Ramesh and Mama Suresh are banned from sharing tables
                and penalized on adjacent tables while preserving family cohesion.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Band 2: Dirty-Partition Incremental Re-Solver */}
      <section id="partitions" className="border-t border-[#2A334D] py-16">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-start gap-12 px-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#E89B2D]">
              <Grid2x2 className="h-4 w-4" />
              Incremental Partition-Diff Solver
            </div>
            <h2 className="font-display text-3xl font-semibold text-[#F5EFE6]">
              Change a window or add late RSVPs without scrambling 400 seats
            </h2>
            <p className="text-sm leading-relaxed text-[#A7B0C4]">
              Most seating planners wipe the entire room whenever one variable moves. Our engine
              hashes every partition sector&apos;s thermal signature (`avgTemp`, `maxDraught`,
              `wheelchairClearance`, and fixture geometry) before and after every edit.
            </p>
            <p className="text-sm leading-relaxed text-[#A7B0C4]">
              Unaffected sectors stay anchored. Only guests inside dirty sectors—or newly arrived
              RSVP clans—enter the active relocation pool, swapping with minimal disruption while
              keeping manual guest pins respected.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:col-span-7">
            <div className="rounded-lg border border-[#2A334D] bg-[#171D2E] p-4">
              <div className="text-xs font-semibold text-[#3BA9C4]">1. Field Diff</div>
              <div className="mt-1.5 font-display text-lg font-medium text-[#F5EFE6]">
                Detect Dirty Sectors
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#A7B0C4]">
                Compares each sector&apos;s new effective temperature (`|ΔT| ≥ 0.65°C`), draught
                delta, and fixture hash against the previous snapshot.
              </p>
            </div>

            <div className="rounded-lg border border-[#2A334D] bg-[#171D2E] p-4">
              <div className="text-xs font-semibold text-[#E89B2D]">2. Scoped Pool</div>
              <div className="mt-1.5 font-display text-lg font-medium text-[#F5EFE6]">
                Anchor Clean Tables
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#A7B0C4]">
                Locks satisfied tables in clean partitions and opens only impacted families plus a
                tight buffer of flexible youth tables when late RSVPs need room.
              </p>
            </div>

            <div className="rounded-lg border border-[#2A334D] bg-[#171D2E] p-4">
              <div className="text-xs font-semibold text-[#34B37E]">3. Audited Swap</div>
              <div className="mt-1.5 font-display text-lg font-medium text-[#F5EFE6]">
                Explain Every Move
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#A7B0C4]">
                Runs family-aware placement + min-conflict swaps in milliseconds and prints a full
                partition diff and guest relocation log.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Band 3: Venue Presets */}
      <section id="venues" className="border-t border-[#2A334D] bg-[#121827] py-16">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-3xl font-semibold text-[#F5EFE6]">
                Start from a winter wedding venue blueprint
              </h2>
              <p className="mt-1 text-sm text-[#A7B0C4]">
                Every preset loads 400 realistic guests, grandparents, wheelchair users, and rival
                uncles ready for 2D editing and 3D inspection.
              </p>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
            {[
              {
                id: 'shamiana' as const,
                title: 'Jaipur Winter Shamiana',
                dims: '34m × 24m · 6°C exterior',
                desc: 'Classic winter marquee with an open Baraat South Gate, central sacred Mandap, 6 heaters, and 42 banquet tables.',
              },
              {
                id: 'courtyard' as const,
                title: 'Udaipur Palace Courtyard',
                dims: '38m × 26m · 5°C exterior',
                desc: 'Wide heritage courtyard with drafty jharokha window bays, 8 radiant heaters, and 44 generously spaced tables.',
              },
              {
                id: 'banquet' as const,
                title: 'Delhi Glasshouse Banquet',
                dims: '30m × 22m · 8°C exterior',
                desc: 'Tighter glass-curtain hall where corridor clearance, heater placement, and rival table buffers must work closely.',
              },
            ].map((v) => (
              <div
                key={v.id}
                className="flex flex-col justify-between rounded-xl border border-[#2A334D] bg-[#171D2E] p-5"
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-[#E89B2D]">
                    <span>{v.dims}</span>
                    <Layers className="h-4 w-4" />
                  </div>
                  <h3 className="mt-2 font-display text-xl font-semibold text-[#F5EFE6]">
                    {v.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#A7B0C4]">{v.desc}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchStudio(v.id)}
                  className="mt-5 inline-flex items-center justify-center gap-2 rounded-md border border-[#E89B2D]/60 bg-[#E89B2D]/12 px-4 py-2 text-sm font-semibold text-[#FFF3D6] transition-colors hover:bg-[#E89B2D] hover:text-[#0D1321]"
                >
                  <Sparkles className="h-4 w-4" />
                  Load in Studio
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-[#2A334D] py-6 text-center text-xs text-[#A7B0C4]">
        Shaadi Seating Solver — Real-time thermal diffusion, dirty-partition repair, 2D CAD arena &amp;
        3D Three.js walkthrough
      </footer>
    </div>
  );
};
