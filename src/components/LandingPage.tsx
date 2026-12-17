import React, { useMemo, useState } from 'react';
import {
  Accessibility,
  ArrowUpRight,
  CheckCircle2,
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
      reason = 'Added +8 last-minute RSVP clan';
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
    <div className="min-h-screen bg-slate-950 text-[#111827]">
      {/* Seamless Dark Frosted-Glass Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-slate-950/60 text-white backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-sm">
              <Flame className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="font-display text-lg font-semibold tracking-tight text-white">
                KnotPlace
              </div>
              <div className="text-[11px] font-medium text-slate-300">
                Shaadi Seating Solver
              </div>
            </div>
          </div>

          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-200 md:flex">
            <a href="#live-simulator" className="transition-colors hover:text-white">
              Live Simulator
            </a>
            <a href="#constraints" className="transition-colors hover:text-white">
              Constraint Engine
            </a>
            <a href="#venues" className="transition-colors hover:text-white">
              Venue Presets
            </a>
          </nav>

          <button
            type="button"
            onClick={() => onLaunchStudio('shamiana')}
            className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-5 py-2 text-sm font-semibold text-slate-950 shadow-sm transition-all hover:bg-amber-400 hover:shadow"
          >
            Open 2D &amp; 3D Studio
            <ArrowUpRight className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Full-Bleed Unobstructed Cinematic Hero */}
      <section
        id="hero-arena"
        className="relative min-h-[540px] overflow-hidden bg-slate-950 lg:min-h-[580px]"
      >
        {/* Crisp Full-Bleed Winter Shaadi Photography with Slow 20s Ken Burns Zoom */}
        <div
          aria-hidden="true"
          className="animate-ken-burns pointer-events-none absolute inset-0 bg-cover bg-center opacity-100 blur-none brightness-110 contrast-105 saturate-110"
          style={{ backgroundImage: "url('/images/hero-shaadi.jpg')" }}
        />

        {/* Light Left-Only Readability Scrim + Tight Bottom Seam Fade so Mandap & Heaters Shine Clearly */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-slate-950/75 via-slate-950/30 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-slate-950 to-transparent"
        />

        <div className="relative z-10 mx-auto max-w-7xl px-6 pt-6 pb-14 lg:pt-8 lg:pb-16">
          <div className="max-w-2xl space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-slate-900/65 px-3.5 py-1.5 text-xs font-semibold text-amber-200 shadow-lg backdrop-blur-xl">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Thermal physics and constraint solver for 400+ winter guests
            </div>

            <h1 className="font-display text-4xl leading-[1.06] font-semibold tracking-tight text-white sm:text-5xl lg:text-6xl">
              Seat 400 winter guests without freezing Grandma or seating rival uncles together.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-slate-200 sm:text-lg">
              Place heaters, doors, windows, and the Shaadi Mandap inside your hall. KnotPlace
              models real winter draught plumes, clears wheelchair corridors, keeps feuding uncles
              apart, and repairs only affected floor sectors on last-minute RSVPs.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onLaunchStudio('shamiana')}
                className="inline-flex items-center gap-2 rounded-full bg-amber-500 px-6 py-3 text-sm font-semibold text-slate-950 shadow-lg transition-all hover:bg-amber-400 hover:shadow-xl"
              >
                Launch 2D + 3D Studio
                <ArrowUpRight className="h-4 w-4" />
              </button>
              <a
                href="#constraints"
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-slate-900/60 px-5 py-3 text-sm font-semibold text-white shadow-sm backdrop-blur-xl transition-colors hover:bg-slate-900/80"
              >
                Explore Constraints
              </a>
            </div>

            {/* Frosted Glassmorphism Live Stat Cards */}
            <div className="grid max-w-xl grid-cols-3 gap-3 pt-3">
              <div className="rounded-xl border border-white/15 bg-slate-900/65 p-3.5 shadow-2xl backdrop-blur-xl">
                <div className="text-xs font-medium text-slate-300">Guests Seated</div>
                <div className="mt-1 font-display text-2xl font-semibold text-white tabular-nums">
                  {heroSim.evaluation.seatedGuests}/{heroSim.guests.length}
                </div>
              </div>
              <div className="rounded-xl border border-white/15 bg-slate-900/65 p-3.5 shadow-2xl backdrop-blur-xl">
                <div className="text-xs font-medium text-slate-300">Min Elder Temp</div>
                <div className="mt-1 font-display text-2xl font-semibold text-amber-400 tabular-nums">
                  {heroSim.evaluation.minElderTempC}°C
                </div>
              </div>
              <div className="rounded-xl border border-white/15 bg-slate-900/65 p-3.5 shadow-2xl backdrop-blur-xl">
                <div className="text-xs font-medium text-slate-300">Solve Latency</div>
                <div className="mt-1 font-display text-2xl font-semibold text-emerald-400 tabular-nums">
                  {heroSim.report.durationMs} ms
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Dedicated Section 2: Full-Width Live Interactive Sandbox */}
      <section id="live-simulator" className="border-b border-slate-800 bg-slate-950 py-16">
        <div className="mx-auto max-w-6xl px-6">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-slate-900 px-3 py-1 text-xs font-semibold text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                Live Interactive Sandbox
              </div>
              <h2 className="font-display text-3xl font-semibold text-white">
                Drag heaters, open gates, and stress-test 400 seats live
              </h2>
              <p className="text-sm leading-relaxed text-slate-300">
                Move any heater or banquet table directly on the canvas, or trigger a winter gale,
                heater failure, or late family RSVP below to inspect real-time partition repair.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onLaunchStudio('shamiana')}
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-slate-800/80 px-4 py-2 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-700"
            >
              Open Full 2D + 3D Studio
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-white/15 bg-slate-900/65 shadow-2xl backdrop-blur-xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 bg-slate-900/90 px-4 py-3 text-xs">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                <span className="font-semibold text-slate-100">
                  Interactive Thermal Arena — Drag any heater or table
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4 font-medium text-slate-200 tabular-nums">
                <span>
                  Dirty sectors:{' '}
                  <strong className="text-amber-300">
                    {heroSim.report.affectedPartitionIds.length}/{heroSim.report.totalPartitions}
                  </strong>
                </span>
                <span>
                  Untouched: <strong className="text-emerald-300">{heroSim.report.guestsUntouched}</strong>
                </span>
              </div>
            </div>

            <div className="h-[460px] w-full sm:h-[520px]">
              <Arena2DEditor
                venue={heroSim.venue}
                guests={heroSim.guests}
                field={heroSim.field}
                tableMetrics={heroSim.evaluation.tableMetrics}
                selected={null}
                affectedPartitionIds={heroSim.report.affectedPartitionIds}
                toolMode="select"
                layers={heroLayers}
                theme="dark"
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

            {/* High-Contrast Instant Chaos Stress Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/15 bg-slate-900/90 px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => runHeroScenario('toggle-door')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-slate-800/80 px-3.5 py-1.5 font-semibold text-slate-100 transition-colors hover:bg-slate-700"
                >
                  <Wind className="h-3.5 w-3.5 text-sky-400" />
                  {heroSim.venue.doors[0].isOpen ? 'Close Baraat Gate' : 'Open Baraat Gate'}
                </button>
                <button
                  type="button"
                  onClick={() => runHeroScenario('fail-heater')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-slate-800/80 px-3.5 py-1.5 font-semibold text-slate-100 transition-colors hover:bg-slate-700"
                >
                  <Flame className="h-3.5 w-3.5 text-amber-400" />
                  {heroSim.venue.heaters[2].active ? 'Fail West Heater' : 'Restore West Heater'}
                </button>
                <button
                  type="button"
                  onClick={() => runHeroScenario('add-rsvp')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-slate-800/80 px-3.5 py-1.5 font-semibold text-slate-100 transition-colors hover:bg-slate-700"
                >
                  <UserPlus className="h-3.5 w-3.5 text-emerald-400" />
                  +8 Late RSVP
                </button>
              </div>
              <button
                type="button"
                onClick={() => runHeroScenario('reset')}
                className="rounded-full border border-white/15 bg-slate-800/80 px-3.5 py-1.5 font-semibold text-slate-100 transition-colors hover:bg-slate-700"
              >
                Reset
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Bento Showcase Cards with Real Unblurred Photography & Micro-Diagrams */}
      <section id="constraints" className="bg-[#F7F9FC] py-16">
        <div className="mx-auto max-w-7xl px-6">
          <div className="max-w-2xl space-y-2">
            <h2 className="font-display text-3xl font-semibold text-slate-900">
              Every human detail modeled cleanly in space and temperature
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Built around the real constraints of a 400-guest winter wedding—not just abstract
              table numbers.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Tall Real Photo Card: Grandparents */}
            <div className="group relative min-h-[390px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 shadow-sm lg:col-span-5">
              <img
                src="/images/grandparents-warm-table.jpg"
                alt="Smiling Indian grandparents seated comfortably beside a glowing brass patio heater"
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/30 to-transparent" />
              <div className="absolute right-0 bottom-0 left-0 p-6 text-white">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/95 px-2.5 py-1 text-[11px] font-semibold text-slate-950">
                  <Thermometer className="h-3 w-3" />
                  Grandparents Priority
                </div>
                <h3 className="mt-3 font-display text-2xl font-semibold">
                  Shield elders from invisible winter door draughts
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-200">
                  Wind-chill effective temperature penalizes seats inside open gate plumes, keeping
                  elders above 19.2°C perceived warmth and 0.34 m/s air speed.
                </p>
              </div>
            </div>

            {/* Right Bento Cluster */}
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:col-span-7">
              {/* Card: Wheelchair Aisle Verification */}
              <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                    <Accessibility className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 font-display text-xl font-semibold text-slate-900">
                    Verified wheelchair corridors
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    Reserves 2 wheelchair cutouts per accessible table and verifies ≥1.05m
                    unobstructed aisle clearance back to ramped entries.
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between rounded-xl bg-sky-50/80 px-3.5 py-2.5 text-xs font-semibold text-sky-900">
                  <span>Accessible Slots</span>
                  <span className="tabular-nums">
                    {heroSim.evaluation.wheelchairSatisfied}/{heroSim.evaluation.wheelchairTotal} Clear
                  </span>
                </div>
              </div>

              {/* Card: Feuding Uncles Separation */}
              <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                    <ShieldAlert className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 font-display text-xl font-semibold text-slate-900">
                    Keep rival uncles apart
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    Hard-separates conflicted pairs across tables and penalizes adjacent tables within
                    4.6m—with instant alerts if you drag them together manually.
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between gap-2 rounded-xl border border-rose-100 bg-rose-50/70 px-3 py-2 text-[11px] font-semibold text-rose-800">
                  <span>Chacha Ramesh</span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-rose-600 shadow-2xs">
                    16m buffer
                  </span>
                  <span>Mama Suresh</span>
                </div>
              </div>

              {/* Wide Card: Dirty-Partition Incremental Solver */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:col-span-2">
                <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-12">
                  <div className="space-y-2 md:col-span-7">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                      <Grid2x2 className="h-4 w-4" />
                      Dirty-Partition Incremental Re-Solver
                    </div>
                    <h3 className="font-display text-xl font-semibold text-slate-900">
                      Adjust windows, heaters, or late RSVPs without scrambling 400 seats
                    </h3>
                    <p className="text-sm leading-relaxed text-slate-600">
                      Every edit hashes each of the 12 floor sectors (`A1`–`C4`). Clean sectors stay
                      anchored so 90%+ of guests remain untouched while impacted tables heal in
                      milliseconds.
                    </p>
                  </div>

                  {/* Mini 4x3 Partition Matrix Visual */}
                  <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 md:col-span-5">
                    {[
                      { id: 'A1', dirty: false },
                      { id: 'A2', dirty: false },
                      { id: 'A3', dirty: false },
                      { id: 'A4', dirty: false },
                      { id: 'B1', dirty: true },
                      { id: 'B2', dirty: true },
                      { id: 'B3', dirty: false },
                      { id: 'B4', dirty: false },
                      { id: 'C1', dirty: true },
                      { id: 'C2', dirty: false },
                      { id: 'C3', dirty: false },
                      { id: 'C4', dirty: false },
                    ].map((cell) => (
                      <div
                        key={cell.id}
                        className={`flex flex-col items-center justify-center rounded-lg border py-2 text-[10px] font-semibold ${
                          cell.dirty
                            ? 'border-amber-300 bg-amber-100/90 text-amber-900'
                            : 'border-emerald-200 bg-emerald-50/80 text-emerald-800'
                        }`}
                      >
                        <span>{cell.id}</span>
                        <span className="text-[9px] font-medium opacity-80">
                          {cell.dirty ? 'Repaired' : 'Anchored'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Clean Unblurred Venue Showcase Strip */}
          <div className="mt-8 grid grid-cols-1 items-center gap-8 overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:grid-cols-12">
            <div className="overflow-hidden rounded-xl border border-slate-200 lg:col-span-6">
              <img
                src="/images/winter-shaadi-hero.jpg"
                alt="Winter glasshouse wedding Mandap and glowing brass heaters"
                className="h-64 w-full object-cover"
              />
            </div>
            <div className="space-y-3 lg:col-span-6">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                2D CAD Blueprint + 3D Three.js Walkthrough
              </div>
              <h3 className="font-display text-2xl font-semibold text-slate-900">
                Inspect every table in 2D precision and 3D perspective
              </h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Switch effortlessly between the draggable 2D thermal arena and an interactive 3D
                Three.js hall featuring the lit Shaadi Mandap, animated cold-air draught streams,
                400+ color-coded guest seats, and overhead uncle-conflict arcs.
              </p>
              <button
                type="button"
                onClick={() => onLaunchStudio('shamiana')}
                className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-500 hover:text-slate-950"
              >
                Open Split 2D + 3D Studio
                <ArrowUpRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Venue Presets Section */}
      <section id="venues" className="border-t border-slate-200 bg-white py-16">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-3xl font-semibold text-slate-900">
                Choose a winter venue blueprint to explore
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Every venue opens in Split 2D Blueprint + 3D Three.js Walkthrough with 400 pre-modeled
                guests.
              </p>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {[
              {
                id: 'shamiana' as const,
                title: 'Jaipur Winter Shamiana',
                dims: '34m × 24m · 6°C outside',
                tables: '42 tables · 6 heaters',
                desc: 'Classic winter marquee with an open Baraat South Gate, central sacred Mandap, and wide radial aisles.',
                badgeColor: 'bg-amber-50 text-amber-800 border-amber-200',
              },
              {
                id: 'courtyard' as const,
                title: 'Udaipur Palace Courtyard',
                dims: '38m × 26m · 5°C outside',
                tables: '44 tables · 8 heaters',
                desc: 'Expansive courtyard surrounded by drafty jharokha arches and dual garden gates needing balanced heat pockets.',
                badgeColor: 'bg-sky-50 text-sky-800 border-sky-200',
              },
              {
                id: 'banquet' as const,
                title: 'Delhi Glasshouse Banquet',
                dims: '30m × 22m · 8°C outside',
                tables: '42 tables · 5 heaters',
                desc: 'Compact glass-walled pavilion where window perimeter chill and uncle buffer spacing tighten quickly.',
                badgeColor: 'bg-emerald-50 text-emerald-800 border-emerald-200',
              },
            ].map((v) => (
              <div
                key={v.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition-shadow hover:shadow-md"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full border px-3 py-1 text-xs font-semibold ${v.badgeColor}`}
                    >
                      {v.dims}
                    </span>
                    <Layers className="h-4 w-4 text-slate-400" />
                  </div>
                  <h3 className="mt-4 font-display text-xl font-semibold text-slate-900">
                    {v.title}
                  </h3>
                  <div className="mt-1 flex items-center gap-1.5 text-xs font-medium text-slate-500">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    {v.tables}
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600">{v.desc}</p>
                </div>

                <button
                  type="button"
                  onClick={() => onLaunchStudio(v.id)}
                  className="mt-6 inline-flex items-center justify-center gap-2 rounded-full bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-500 hover:text-slate-950"
                >
                  <Sparkles className="h-4 w-4" />
                  Launch in Studio
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-slate-50 py-7 text-center text-xs text-slate-500">
        KnotPlace · Shaadi Seating Solver — Real-time thermal diffusion, dirty-partition repair,
        2D CAD arena &amp; 3D Three.js visualizer
      </footer>
    </div>
  );
};
