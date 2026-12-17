import React, { useMemo, useState } from 'react';
import {
  Accessibility,
  ArrowUpRight,
  CheckCircle2,
  Flame,
  Grid2x2,
  Image as ImageIcon,
  Layers,
  Map as MapIcon,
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
import { DynamicThermalBackground } from './DynamicThermalBackground';

interface LandingPageProps {
  onLaunchStudio: (presetId: 'shamiana' | 'courtyard' | 'banquet') => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onLaunchStudio }) => {
  const [heroVisualTab, setHeroVisualTab] = useState<'photo' | 'blueprint'>('photo');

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
    <div className="min-h-screen bg-white text-[#111827]">
      {/* Crisp Light Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/88 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-sm">
              <Flame className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="font-display text-lg font-semibold tracking-tight text-slate-900">
                KnotPlace
              </div>
              <div className="text-[11px] font-medium text-slate-500">
                Shaadi Seating Solver
              </div>
            </div>
          </div>

          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex">
            <a href="#playground" className="transition-colors hover:text-slate-950">
              Live Simulator
            </a>
            <a href="#constraints" className="transition-colors hover:text-slate-950">
              Constraint Engine
            </a>
            <a href="#venues" className="transition-colors hover:text-slate-950">
              Venue Presets
            </a>
          </nav>

          <button
            type="button"
            onClick={() => onLaunchStudio('shamiana')}
            className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-5 py-2 text-sm font-semibold text-white shadow-sm transition-all hover:bg-slate-800 hover:shadow"
          >
            Open 2D &amp; 3D Studio
            <ArrowUpRight className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Hero Section with Dynamic Thermal Background & Real Photography */}
      <section className="relative overflow-hidden border-b border-slate-200/80 bg-gradient-to-b from-white via-[#F9FAFC] to-[#F3F6FB]">
        <DynamicThermalBackground />

        <div className="relative z-10 mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-6 pt-12 pb-16 lg:grid-cols-12 lg:pt-16 lg:pb-20">
          {/* Hero Left Column */}
          <div className="space-y-6 lg:col-span-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50/90 px-3.5 py-1.5 text-xs font-medium text-amber-900 shadow-xs">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Thermal physics and constraint solver for 400+ winter guests
            </div>

            <h1 className="font-display text-4xl leading-[1.08] font-semibold tracking-tight text-slate-900 sm:text-5xl">
              Seat 400 winter guests without freezing Grandma or seating rival uncles together.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-slate-600">
              Design your hall with heaters, doors, windows, and the Shaadi Mandap. KnotPlace models
              real winter draughts, clears wheelchair aisles, separates feuding uncles, and repairs
              only affected floor sectors when a family RSVPs at the last minute.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onLaunchStudio('shamiana')}
                className="inline-flex items-center gap-2 rounded-full bg-amber-500 px-6 py-3 text-sm font-semibold text-slate-950 shadow-sm transition-all hover:bg-amber-400 hover:shadow-md"
              >
                Launch 2D + 3D Studio
                <ArrowUpRight className="h-4 w-4" />
              </button>
              <a
                href="#playground"
                className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 shadow-xs transition-colors hover:border-slate-400 hover:bg-slate-50"
              >
                Try Live Floorplan
              </a>
            </div>

            {/* Crisp Light Telemetry Cards */}
            <div className="grid grid-cols-3 gap-3 pt-2">
              <div className="rounded-xl border border-slate-200/90 bg-white/90 p-3.5 shadow-xs backdrop-blur-sm">
                <div className="text-xs font-medium text-slate-500">Guests Seated</div>
                <div className="mt-1 font-display text-2xl font-semibold text-slate-900 tabular-nums">
                  {heroSim.evaluation.seatedGuests}/{heroSim.guests.length}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/90 bg-white/90 p-3.5 shadow-xs backdrop-blur-sm">
                <div className="text-xs font-medium text-slate-500">Min Elder Temp</div>
                <div className="mt-1 font-display text-2xl font-semibold text-amber-600 tabular-nums">
                  {heroSim.evaluation.minElderTempC}°C
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/90 bg-white/90 p-3.5 shadow-xs backdrop-blur-sm">
                <div className="text-xs font-medium text-slate-500">Repair Speed</div>
                <div className="mt-1 font-display text-2xl font-semibold text-emerald-600 tabular-nums">
                  {heroSim.report.durationMs} ms
                </div>
              </div>
            </div>
          </div>

          {/* Hero Right Column: Real Photography + Spatial Overlay Card / Blueprint Toggle */}
          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_60px_-15px_rgba(15,23,42,0.16)]">
              {/* Showcase Switcher Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-4 py-2.5">
                <div className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setHeroVisualTab('photo')}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold transition-colors ${
                      heroVisualTab === 'photo'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    Venue Atmosphere
                  </button>
                  <button
                    type="button"
                    onClick={() => setHeroVisualTab('blueprint')}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold transition-colors ${
                      heroVisualTab === 'blueprint'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <MapIcon className="h-3.5 w-3.5" />
                    Interactive Heatmap
                  </button>
                </div>

                <span className="text-xs font-medium text-slate-500 tabular-nums">
                  0 active alerts across 42 tables
                </span>
              </div>

              {heroVisualTab === 'photo' ? (
                <div className="relative h-[420px] w-full overflow-hidden bg-slate-100">
                  <img
                    src="/images/winter-shaadi-hero.jpg"
                    alt="Winter Indian wedding reception inside a glasshouse shamiana with glowing golden Mandap and brass patio heaters"
                    className="h-full w-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-slate-950/15" />

                  {/* Spatial Overlay Callout 1: Glass Window Perimeter Chill */}
                  <div className="absolute top-5 left-5 max-w-[215px] rounded-xl border border-white/65 bg-white/92 p-3 shadow-lg backdrop-blur-md">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-700">
                      <Wind className="h-3.5 w-3.5" />
                      Glass Perimeter Chill
                    </div>
                    <div className="mt-1 text-[11px] leading-snug text-slate-600">
                      Window zone reads <strong className="text-slate-900">13.8°C</strong>. Reserved
                      for younger guests, away from grandparents.
                    </div>
                  </div>

                  {/* Spatial Overlay Callout 2: Mandap Prestige & Wheelchair Path */}
                  <div className="absolute top-5 right-5 max-w-[225px] rounded-xl border border-white/65 bg-white/92 p-3 shadow-lg backdrop-blur-md">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                      <Accessibility className="h-3.5 w-3.5" />
                      Mandap &amp; Wheelchair Aisle
                    </div>
                    <div className="mt-1 text-[11px] leading-snug text-slate-600">
                      <strong className="text-slate-900">98% sightline</strong> with verified{' '}
                      <strong className="text-slate-900">1.4m</strong> clear corridor to entrance.
                    </div>
                  </div>

                  {/* Spatial Overlay Callout 3: Grandparents Warm Table */}
                  <div className="absolute right-5 bottom-5 left-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/60 bg-white/94 px-4 py-3 shadow-xl backdrop-blur-md">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                        <Thermometer className="h-4.5 w-4.5" />
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          Dada Harihar &amp; Dadi Kamla seated beside Copper Heater #2
                        </div>
                        <div className="text-[11px] text-slate-600">
                          22.6°C perceived warmth, 0.08 m/s draught, Chacha Ramesh 16.4m from Mama Suresh
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setHeroVisualTab('blueprint')}
                      className="rounded-full bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                    >
                      Inspect Thermal Map
                    </button>
                  </div>
                </div>
              ) : (
                <div className="h-[420px] w-full">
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
                    theme="light"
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
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Live Floorplan Playground */}
      <section id="playground" className="bg-white py-16">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <h2 className="font-display text-3xl font-semibold text-slate-900">
                Test winter wedding chaos right here
              </h2>
              <p className="text-sm leading-relaxed text-slate-600">
                Drag any heater or table directly on the daylight blueprint below, or trigger a gate
                draught, heater failure, or last-minute family RSVP to watch only affected sectors
                repair in milliseconds.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onLaunchStudio('shamiana')}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 shadow-xs hover:bg-slate-50"
            >
              Open Full 2D + 3D Studio
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg">
            {/* Scenario Control Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => runHeroScenario('toggle-door')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3.5 py-1.5 font-semibold text-sky-800 transition-colors hover:bg-sky-100"
                >
                  <Wind className="h-3.5 w-3.5" />
                  {heroSim.venue.doors[0].isOpen ? 'Close Baraat Gate' : 'Open Baraat Gate'}
                </button>
                <button
                  type="button"
                  onClick={() => runHeroScenario('fail-heater')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3.5 py-1.5 font-semibold text-amber-800 transition-colors hover:bg-amber-100"
                >
                  <Flame className="h-3.5 w-3.5" />
                  {heroSim.venue.heaters[2].active ? 'Fail West Heater' : 'Restore West Heater'}
                </button>
                <button
                  type="button"
                  onClick={() => runHeroScenario('add-rsvp')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  +8 Late RSVP Family
                </button>
                <button
                  type="button"
                  onClick={() => runHeroScenario('reset')}
                  className="rounded-full px-3 py-1.5 font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
                >
                  Reset
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-slate-600 tabular-nums">
                <span>
                  Trigger: <strong className="text-slate-900">{heroSim.report.triggerReason}</strong>
                </span>
                <span>
                  Dirty Sectors:{' '}
                  <strong className="text-amber-600">
                    {heroSim.report.affectedPartitionIds.length}/{heroSim.report.totalPartitions}
                  </strong>
                </span>
                <span>
                  Untouched:{' '}
                  <strong className="text-emerald-700">{heroSim.report.guestsUntouched}</strong>
                </span>
              </div>
            </div>

            <div className="h-[390px] w-full">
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
                theme="light"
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
          </div>
        </div>
      </section>

      {/* Bento Showcase Cards with Real Photography & Visual Micro-Diagrams */}
      <section id="constraints" className="border-t border-slate-200 bg-[#F7F9FC] py-16">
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
            <div className="group relative min-h-[380px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 shadow-sm lg:col-span-5">
              <img
                src="/images/grandparents-warm-table.jpg"
                alt="Smiling Indian grandparents seated comfortably beside a glowing brass patio heater"
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent" />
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
