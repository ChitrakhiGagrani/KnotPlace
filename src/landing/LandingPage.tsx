import React from 'react';
import { Link } from 'react-router-dom';
import {
  Accessibility,
  ArrowUpRight,
  CheckCircle2,
  Cpu,
  Grid2x2,
  Layers,
  MessageSquarePlus,
  ShieldAlert,
  Sparkles,
  Thermometer,
  Wind,
  Wrench,
} from 'lucide-react';
import './landing.css';

export const LandingPage: React.FC = () => {
  return (
    <div className="landing-page min-h-screen overflow-x-hidden bg-slate-950 text-[#111827]">
      {/* Seamless Dark Frosted-Glass Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-slate-950/75 text-white backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <img
              src="/images/logo-mark.png"
              alt="KnotPlace logo"
              className="h-9 w-9 shrink-0 rounded-xl border border-[#E5B869]/40 object-cover shadow-sm sm:h-10 sm:w-10"
            />
            <div className="min-w-0">
              <div className="truncate font-display text-base font-semibold tracking-tight text-white sm:text-lg">
                KnotPlace
              </div>
              <div className="truncate text-[10.5px] font-medium text-slate-300 sm:text-[11px]">
                2D &amp; 3D Seating Studio
              </div>
            </div>
          </div>

          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-200 md:flex">
            <a href="#studio-preview" className="transition-colors hover:text-white">
              Studio Showcase
            </a>
            <a href="#constraints" className="transition-colors hover:text-white">
              Constraint Engine
            </a>
            <a href="#venues" className="transition-colors hover:text-white">
              Venue Presets
            </a>
          </nav>

          <Link
            to="/studio"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 shadow-sm transition-all hover:bg-amber-400 hover:shadow sm:px-5 sm:text-sm"
          >
            <span className="sm:hidden">Open Studio</span>
            <span className="hidden sm:inline">Open 2D &amp; 3D Studio</span>
            <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
      </header>

      {/* Full-Bleed Unobstructed Cinematic Hero */}
      <section
        id="hero-arena"
        className="relative min-h-[480px] overflow-hidden bg-slate-950 sm:min-h-[540px] lg:min-h-[580px]"
      >
        {/* Crisp Full-Bleed Winter Shaadi Photography with Slow 20s Ken Burns Zoom */}
        <div
          aria-hidden="true"
          className="animate-ken-burns pointer-events-none absolute inset-0 bg-cover bg-center opacity-100 blur-none brightness-110 contrast-105 saturate-110"
          style={{ backgroundImage: "url('/images/hero-shaadi.jpg')" }}
        />

        {/* Light Left-Only Readability Scrim + Tight Bottom Seam Fade */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-slate-950/80 via-slate-950/35 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-slate-950 to-transparent"
        />

        <div className="relative z-10 mx-auto max-w-7xl px-4 pt-6 pb-12 sm:px-6 sm:pt-8 sm:pb-14 lg:pt-10 lg:pb-16">
          <div className="max-w-2xl space-y-5 sm:space-y-6">
            <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-white/15 bg-slate-900/65 px-3 py-1.5 text-[11px] font-semibold text-amber-200 shadow-lg backdrop-blur-xl sm:px-3.5 sm:text-xs">
              <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
              <span>2D thermal PDE &amp; constraint solver for 400+ winter guests</span>
            </div>

            <h1 className="font-display text-3xl leading-[1.08] font-semibold tracking-tight text-white sm:text-5xl lg:text-6xl">
              Seat 400 winter guests without freezing Grandma or seating rival uncles together.
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-slate-200 sm:text-lg">
              Place heaters, doors, windows, and the Shaadi Mandap inside your hall. KnotPlace
              models real winter draught plumes, clears wheelchair corridors, keeps feuding uncles
              apart, and repairs only affected tables on last-minute RSVPs.
            </p>

            <div className="flex flex-col items-stretch gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
              <Link
                to="/studio"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-amber-500 px-6 py-3 text-sm font-semibold text-slate-950 shadow-lg transition-all hover:bg-amber-400 hover:shadow-xl"
              >
                Launch 2D + 3D Studio
                <ArrowUpRight className="h-4 w-4" />
              </Link>
              <a
                href="#constraints"
                className="inline-flex items-center justify-center gap-2 rounded-full border border-white/20 bg-slate-900/60 px-5 py-3 text-sm font-semibold text-white shadow-sm backdrop-blur-xl transition-colors hover:bg-slate-900/80"
              >
                Explore Constraints
              </a>
            </div>

            {/* Representative Classic Banquet Preset Specs */}
            <div className="grid max-w-xl grid-cols-1 gap-2.5 pt-2 min-[420px]:grid-cols-3 sm:gap-3 sm:pt-3">
              <div className="rounded-xl border border-white/15 bg-slate-900/65 p-3 shadow-2xl backdrop-blur-xl sm:p-3.5">
                <div className="text-[11px] font-medium text-slate-300 sm:text-xs">Classic Preset</div>
                <div className="mt-1 font-display text-xl font-semibold text-white tabular-nums sm:text-2xl">
                  400 Seats
                </div>
                <div className="text-[11px] text-slate-400">40 banquet tables</div>
              </div>
              <div className="rounded-xl border border-white/15 bg-slate-900/65 p-3 shadow-2xl backdrop-blur-xl sm:p-3.5">
                <div className="text-[11px] font-medium text-slate-300 sm:text-xs">Thermal Engine</div>
                <div className="mt-1 font-display text-xl font-semibold text-amber-400 tabular-nums sm:text-2xl">
                  56×42 PDE
                </div>
                <div className="text-[11px] text-slate-400">Heat &amp; wind-chill</div>
              </div>
              <div className="rounded-xl border border-white/15 bg-slate-900/65 p-3 shadow-2xl backdrop-blur-xl sm:p-3.5">
                <div className="text-[11px] font-medium text-slate-300 sm:text-xs">Web Worker SA</div>
                <div className="mt-1 font-display text-xl font-semibold text-emerald-400 tabular-nums sm:text-2xl">
                  &lt; 350 ms
                </div>
                <div className="text-[11px] text-slate-400">60 FPS UI thread</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Dedicated Section 2: Studio Preview & Capabilities Showcase */}
      <section id="studio-preview" className="border-b border-slate-800 bg-slate-950 py-12 sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-slate-900 px-3 py-1 text-xs font-semibold text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                2D CAD Blueprint + 3D Three.js Studio
              </div>
              <h2 className="font-display text-2xl font-semibold text-white sm:text-3xl">
                Design your venue, simulate winter gales, and solve 400 seats in Split View
              </h2>
              <p className="text-sm leading-relaxed text-slate-300">
                Launch the obsidian studio to drag tables with solid-object collision checking,
                toggle individual heaters and doors, paste WhatsApp RSVPs, and inspect thermal
                plumes in real time.
              </p>
            </div>
            <Link
              to="/studio"
              className="inline-flex items-center gap-2 rounded-full bg-amber-500 px-5 py-2.5 text-xs font-semibold text-slate-950 shadow-sm transition-all hover:bg-amber-400"
            >
              Open Studio
              <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 overflow-hidden rounded-2xl border border-white/15 bg-slate-900/70 shadow-2xl backdrop-blur-xl lg:grid-cols-12">
            <div className="relative min-h-[280px] overflow-hidden lg:col-span-6">
              <img
                src="/images/winter-shaadi-hero.jpg"
                alt="Winter wedding Mandap, glowing brass heaters, and circular banquet tables"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent" />
              <div className="absolute right-0 bottom-0 left-0 flex flex-wrap items-center gap-2 p-5">
                <span className="rounded-full border border-white/20 bg-slate-950/75 px-3 py-1 text-[11px] font-semibold text-amber-300 backdrop-blur-md">
                  60 FPS Konva 2D
                </span>
                <span className="rounded-full border border-white/20 bg-slate-950/75 px-3 py-1 text-[11px] font-semibold text-sky-300 backdrop-blur-md">
                  Three.js 3D Walkthrough
                </span>
                <span className="rounded-full border border-white/20 bg-slate-950/75 px-3 py-1 text-[11px] font-semibold text-emerald-300 backdrop-blur-md">
                  0-Violation Linter
                </span>
              </div>
            </div>

            <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-6">
              <div className="space-y-4">
                <h3 className="font-display text-2xl font-semibold text-white">
                  Built for real Indian winter wedding chaos
                </h3>
                <ul className="space-y-3 text-sm text-slate-300">
                  <li className="flex items-start gap-2.5">
                    <Wind className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                    <span>
                      <strong className="text-white">2D Advection-Diffusion Thermal PDE:</strong>{' '}
                      Models heater warmth, pillar shadows, and wind-chill draught plumes from open
                      doors and windows.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <span>
                      <strong className="text-white">Live Conflict Linter &amp; 3D Arcs:</strong>{' '}
                      Flags elderly guests in draughts, blocked wheelchair clearances (&lt; 1.3m),
                      and rival pairs within 5m—including locked tables.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <span>
                      <strong className="text-white">1-Click Surgical Repair:</strong> Fixes chaos
                      triggers (Winter Gale, heater failures, deleted tables) while keeping ~90%+
                      of unaffected guests in place.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <MessageSquarePlus className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <span>
                      <strong className="text-white">Offline WhatsApp RSVP Parser:</strong> Paste
                      raw family texts to extract headcounts, elderly/wheelchair tags, and rivalries
                      into the Overflow Dock.
                    </span>
                  </li>
                </ul>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-white/10 pt-5">
                <Link
                  to="/studio"
                  className="inline-flex items-center gap-2 rounded-full bg-amber-500 px-6 py-2.5 text-sm font-semibold text-slate-950 transition-all hover:bg-amber-400"
                >
                  Open Studio
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                  <Cpu className="h-3.5 w-3.5 text-amber-400" />
                  3-seed multi-start + exhaustive 2-opt polish
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bento Showcase Cards with Real Unblurred Photography & Micro-Diagrams */}
      <section id="constraints" className="bg-[#F7F9FC] py-12 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-2xl space-y-2">
            <h2 className="font-display text-2xl font-semibold text-slate-900 sm:text-3xl">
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
                  elders warm beside heaters and away from cold perimeter draughts.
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
                    Requires ≥1.3m clearance around accessible tables and unobstructed aisle paths
                    toward venue entrances—enforced in real time by the conflict linter.
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between rounded-xl bg-sky-50/80 px-3.5 py-2.5 text-xs font-semibold text-sky-900">
                  <span>Clearance Threshold</span>
                  <span className="tabular-nums">≥ 1.30m Verified</span>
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
                    Hard-separates conflicted families across tables and enforces a strict &gt; 5.0m
                    buffer—rendering crimson 2D &amp; 3D alert arcs if moved too close.
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between gap-2 rounded-xl border border-rose-100 bg-rose-50/70 px-3 py-2 text-[11px] font-semibold text-rose-800">
                  <span>Sharma Uncle</span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-rose-600 shadow-2xs">
                    &gt; 5.0m buffer
                  </span>
                  <span>Verma Uncle</span>
                </div>
              </div>

              {/* Wide Card: Surgical Repair & LNS */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:col-span-2">
                <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-12">
                  <div className="space-y-2 md:col-span-7">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                      <Grid2x2 className="h-4 w-4" />
                      Targeted LNS Surgical Repair
                    </div>
                    <h3 className="font-display text-xl font-semibold text-slate-900">
                      Handle winter gales, heater failures, or late RSVPs without scrambling 400
                      seats
                    </h3>
                    <p className="text-sm leading-relaxed text-slate-600">
                      Surgical Repair ruins and repacks only the conflicting tables and donor slack
                      while penalizing unnecessary guest moves, keeping ~90%+ of guests anchored at
                      their original tables.
                    </p>
                  </div>

                  {/* Mini Stability Matrix Visual */}
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 min-[420px]:grid-cols-4 md:col-span-5">
                    {[
                      { id: 'T-01', repaired: false },
                      { id: 'T-02', repaired: true },
                      { id: 'T-03', repaired: false },
                      { id: 'T-04', repaired: false },
                      { id: 'T-05', repaired: false },
                      { id: 'T-06', repaired: true },
                      { id: 'T-07', repaired: false },
                      { id: 'T-08', repaired: false },
                      { id: 'T-09', repaired: false },
                      { id: 'T-10', repaired: true },
                      { id: 'T-11', repaired: false },
                      { id: 'T-12', repaired: false },
                    ].map((cell) => (
                      <div
                        key={cell.id}
                        className={`flex flex-col items-center justify-center rounded-lg border py-2 text-[10px] font-semibold ${
                          cell.repaired
                            ? 'border-amber-300 bg-amber-100/90 text-amber-900'
                            : 'border-emerald-200 bg-emerald-50/80 text-emerald-800'
                        }`}
                      >
                        <span>{cell.id}</span>
                        <span className="text-[9px] font-medium opacity-80">
                          {cell.repaired ? 'Repaired' : 'Anchored'}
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
                Switch effortlessly between the 60 FPS Konva 2D floor plan and an interactive Three.js
                walkthrough featuring the lit Shaadi Mandap, glowing brass heaters, openable entry
                doors, thermal heatmaps, and overhead rivalry alert arcs.
              </p>
              <Link
                to="/studio"
                className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-500 hover:text-slate-950"
              >
                Open Split 2D + 3D Studio
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Venue Presets Section */}
      <section id="venues" className="border-t border-slate-200 bg-white py-12 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold text-slate-900 sm:text-3xl">
                Three starter venue blueprints ready in the studio
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Load any preset inside the studio Venue Menu with 1-click 400-guest Indian winter
                wedding rosters and live thermal simulation.
              </p>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {[
              {
                id: 'classic-banquet',
                title: 'Classic Banquet Hall',
                dims: '36m × 28m · 400 Seats',
                tables: '40 round tables · 4 heaters · DJ & Buffet',
                desc: 'Full 400-guest rectangular banquet hall with central Shaadi Mandap, perimeter draught windows, and balanced brass heaters.',
                badgeColor: 'bg-amber-50 text-amber-800 border-amber-200',
              },
              {
                id: 'open-lawn-tent',
                title: 'Open Lawn Tent',
                dims: '32m × 26m · 192 Seats',
                tables: '24 tables · Garden entries · Extra heaters',
                desc: 'Breezy winter shamiana layout designed for testing open-gate wind plumes, VIP sightlines, and outdoor heater clustering.',
                badgeColor: 'bg-sky-50 text-sky-800 border-sky-200',
              },
              {
                id: 'l-shaped-hall',
                title: 'L-Shaped Heritage Hall',
                dims: '30m × 25m · 168 Seats',
                tables: '21 tables · Structural pillar · Corner wing',
                desc: 'Asymmetric heritage floor plan with insulated L-wall cutout and pillars that cast real thermal, draught, and Mandap sightline shadows.',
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

                <Link
                  to={`/studio?preset=${v.id}`}
                  className="mt-6 inline-flex items-center justify-center gap-2 rounded-full bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-500 hover:text-slate-950"
                >
                  <Sparkles className="h-4 w-4" />
                  Launch in Studio
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500 sm:py-7">
        <div className="inline-flex flex-wrap items-center justify-center gap-2">
          <img
            src="/images/logo-mark.png"
            alt="KnotPlace"
            className="h-5 w-5 rounded-md border border-[#E5B869]/40 object-cover"
          />
          <span>
            <strong className="font-semibold text-slate-700">KnotPlace</strong> — 2D thermal PDE,
            surgical repair, 2D CAD arena &amp; 3D Three.js studio
          </span>
        </div>
      </footer>
    </div>
  );
};
