"use client";

import type { ReactNode } from "react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Radio,
  SlidersHorizontal,
  X,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Types & Interfaces                                                 */
/* ------------------------------------------------------------------ */
type Direction = "ltr" | "rtl";
interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

const DIR_KEY = "deveDir";

/* ------------------------------------------------------------------ */
/* Global styles: fonts + font utilities + focus ring                  */
/* Inter = every UI label / nav / button / body (matches Profile UI).  */
/* Nunito is kept ONLY for the logo wordmark.                          */
/* ------------------------------------------------------------------ */
const GlobalStyles = () => (
  <style>{`
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Nunito:wght@800;900&family=Playfair+Display:wght@500;600;700&display=swap');
    .font-display { font-family: 'Playfair Display', Georgia, serif; }
    .font-body { font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif; }
    .font-logo { font-family: 'Nunito', 'Varela Round', system-ui, sans-serif; }
    .deve-focus:focus-visible { outline: 1.5px solid #3B82F6; outline-offset: 3px; }
  `}</style>
);

const uiLabel = "font-body font-semibold uppercase tracking-[0.06em]";

/* ------------------------------------------------------------------ */
/* D. <TelemetryWave /> + <Footer />                                   */
/* ------------------------------------------------------------------ */
const GRAPH_VIEW_W = 1200; // matches the SVG viewBox width
const GRAPH_LOOP_W = 4800; // width of one full, non-repeating data run
const GRAPH_SCROLL_SPEED = 0.6; // viewBox units moved per px of vertical scroll

/** Tiny seeded PRNG: random-looking but identical on server and client (no hydration mismatch). */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds an irregular "server activity / stock chart" polyline:
 * flat baselines, sharp spikes, sudden valleys and jagged random walks.
 * The run starts and ends on the same baseline point, so it can wrap around
 * seamlessly when the page is scrolled a long way.
 */
function buildActivityPoints(): Array<[number, number]> {
  const rand = mulberry32(20261024);
  const BASE = 40;
  const MIN = 7;
  const MAX = 58;
  const clamp = (v: number) => Math.min(MAX, Math.max(MIN, v));

  const pts: Array<[number, number]> = [[0, BASE]];
  let x = 0;
  let y = BASE;

  while (x < GRAPH_LOOP_W - 60) {
    const r = rand();
    if (r < 0.2) {
      // flat baseline stretch
      x += 24 + rand() * 70;
      y = clamp(y + (rand() - 0.5) * 1.2);
      pts.push([x, y]);
    } else if (r < 0.38) {
      // sharp spike, then a quick fall back near the baseline
      x += 3 + rand() * 6;
      y = clamp(BASE - 14 - rand() * 24);
      pts.push([x, y]);
      x += 3 + rand() * 8;
      y = clamp(BASE + (rand() - 0.4) * 10);
      pts.push([x, y]);
    } else if (r < 0.5) {
      // sudden valley and partial recovery
      x += 3 + rand() * 6;
      y = clamp(BASE + 10 + rand() * 12);
      pts.push([x, y]);
      x += 4 + rand() * 9;
      y = clamp(BASE - 6 + rand() * 8);
      pts.push([x, y]);
    } else {
      // jagged random walk pulled gently towards the baseline
      const steps = 3 + Math.floor(rand() * 5);
      for (let i = 0; i < steps; i++) {
        x += 5 + rand() * 13;
        y = clamp(y + (BASE - y) * 0.18 + (rand() - 0.5) * 16);
        pts.push([x, y]);
      }
    }
  }

  // keep everything safely inside the loop, then close it on the baseline
  const body = pts.filter(([px]) => px < GRAPH_LOOP_W - 30);
  body.push([GRAPH_LOOP_W - 30, BASE], [GRAPH_LOOP_W, BASE]);
  return body;
}

function TelemetryWave() {
  const gid = useId().replace(/:/g, "");
  const groupRef = useRef<SVGGElement | null>(null);

  const d = useMemo(() => {
    const run = buildActivityPoints();
    // Append the start of the run again after the end so the viewport never runs dry.
    const tail = run
      .slice(1)
      .map(([px, py]) => [px + GRAPH_LOOP_W, py] as [number, number])
      .filter(([px]) => px <= GRAPH_LOOP_W + GRAPH_VIEW_W + 40);
    return [...run, ...tail]
      .map(([px, py], i) => `${i === 0 ? "M" : "L"}${px.toFixed(1)} ${py.toFixed(2)}`)
      .join(" ");
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      if (groupRef.current) {
        const shift = (window.scrollY * GRAPH_SCROLL_SPEED) % GRAPH_LOOP_W;
        groupRef.current.style.transform = `translateX(${-shift}px)`;
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div className="w-full overflow-hidden" aria-hidden="true">
      <svg
        viewBox={`0 0 ${GRAPH_VIEW_W} 64`}
        preserveAspectRatio="none"
        className="block h-12 w-full sm:h-16 lg:h-20"
        style={{ filter: "drop-shadow(0 0 4px rgba(59,130,246,0.45))" }}
      >
        <defs>
          {/* Edge fade lives on a mask that does NOT move, so the fade stays put while the graph scrolls */}
          <linearGradient id={`${gid}-fade`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={GRAPH_VIEW_W} y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.2" stopColor="#fff" stopOpacity="0.55" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="1" />
            <stop offset="0.8" stopColor="#fff" stopOpacity="0.55" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <mask id={`${gid}-mask`} maskUnits="userSpaceOnUse" x="0" y="0" width={GRAPH_VIEW_W} height="64">
            <rect x="0" y="0" width={GRAPH_VIEW_W} height="64" fill={`url(#${gid}-fade)`} />
          </mask>
        </defs>
        <g mask={`url(#${gid}-mask)`}>
          <g ref={groupRef}>
            <path
              d={d}
              fill="none"
              stroke="#3B82F6"
              strokeWidth="1.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        </g>
      </svg>
    </div>
  );
}

const CONTACT_EMAIL_HREF = "mailto:deve@devein.org";

const SOCIALS = [
  {
    name: "Facebook",
    href: "https://www.facebook.com/people/Mohammad-S-Alzoubi/61550229537069/",
    d: "M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.78-3.89 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.44 2.89h-2.34v6.99A10 10 0 0 0 22 12z",
  },
  {
    name: "X",
    href: "https://x.com/DeveInitiative",
    d: "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z",
  },
  {
    name: "YouTube",
    href: "https://www.youtube.com/channel/UC9dERjEHe-3Xyw0qC6o-k8Q",
    d: "M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2C0 8.1 0 12 0 12s0 3.9.5 5.8a3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1c.5-1.9.5-5.8.5-5.8s0-3.9-.5-5.8zM9.6 15.6V8.4l6.2 3.6-6.2 3.6z",
  },
  {
    name: "LinkedIn",
    href: "https://www.linkedin.com/company/deve-initiative/",
    d: "M20.45 20.45h-3.56v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z",
  },
];

function Footer() {
  return (
    <footer className="border-t border-slate-800/60 bg-[#060807]">
      {/* Stacked + centered on small screens; on lg+ a symmetric 3-column grid
          (equal side columns) keeps the middle link exactly centered. */}
      <div className="mx-auto grid w-full max-w-7xl grid-cols-1 items-center justify-items-center gap-6 px-4 py-8 text-center sm:px-6 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:px-8">
        <p className="font-body text-xs text-[#94A3B8] lg:justify-self-start lg:text-start">
          © 2026 DEVE Initiative. All rights reserved.
        </p>

        <a
          href={CONTACT_EMAIL_HREF}
          className={`${uiLabel} deve-focus relative py-1 text-[0.65rem] text-[#94A3B8] transition-colors hover:text-[#F8FAFC] after:absolute after:-bottom-0.5 after:start-0 after:h-px after:w-0 after:bg-[#3B82F6] after:transition-[width] after:duration-300 hover:after:w-full`}
        >
          Contact With Us
        </a>

        <ul className="flex items-center gap-2 lg:justify-self-end">
          {SOCIALS.map((s) => (
            <li key={s.name}>
              <a
                href={s.href}
                aria-label={s.name}
                className="deve-focus grid h-10 w-10 place-items-center rounded-lg border border-slate-800/80 text-[#94A3B8] transition hover:border-blue-500/60 hover:text-[#3B82F6] hover:shadow-[0_0_18px_-4px_rgba(59,130,246,0.7)]"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                  <path d={s.d} />
                </svg>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
}

/* ------------------------------------------------------------------ */
/* E. Floating direction controls                   */
/* ------------------------------------------------------------------ */
function Segment<T extends string>({
  options,
  value,
  onChange,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (val: T) => void;
}) {
  return (
    <div className="grid gap-1" role="group">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={`${uiLabel} deve-focus min-h-[36px] rounded-md border px-3 text-start text-[0.62rem] transition ${
            value === o.value
              ? "border-blue-500/60 bg-[#1D4ED8]/25 text-[#F8FAFC]"
              : "border-slate-800/80 text-[#94A3B8] hover:border-slate-600"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function DirectionSwitcher({
  dir,
  setDir,
}: {
  dir: Direction;
  setDir: (d: Direction) => void;
}) {
  const [open, setOpen] = useState<boolean>(false);
  return (
    <div className="fixed bottom-3 end-3 z-[60] sm:bottom-4 sm:end-4">
      {open ? (
        <div className="w-52 rounded-xl border border-slate-800/80 bg-[#0B0F0D]/90 p-3 backdrop-blur-xl">
          <div className="mb-3 flex items-center justify-between">
            <span className={`${uiLabel} flex items-center gap-1.5 text-[0.6rem] text-[#94A3B8]`}>
              <Radio className="h-3 w-3 text-[#3B82F6]" aria-hidden="true" /> Direction
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Collapse direction controls"
              className="deve-focus grid h-7 w-7 place-items-center rounded-md text-[#94A3B8] hover:text-[#F8FAFC]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <p className={`${uiLabel} mb-1.5 text-[0.55rem] text-[#94A3B8]`}>Direction</p>
          <Segment<Direction>
            value={dir}
            onChange={setDir}
            options={[
              { value: "ltr", label: "LTR (EN)" },
              { value: "rtl", label: "RTL (AR)" },
            ]}
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open direction controls"
          className="deve-focus grid h-11 w-11 place-items-center rounded-full border border-slate-700/70 bg-[#0B0F0D]/85 text-[#94A3B8] backdrop-blur-xl transition hover:border-blue-500/60 hover:text-[#3B82F6]"
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page shell                                                          */
/* ------------------------------------------------------------------ */
export default function HomeForm({ header, children }: { header: ReactNode; children: ReactNode }) {
  const [dir, setDir] = useState<Direction>("ltr");

  useEffect(() => {
    const saved = localStorage.getItem(DIR_KEY);
    if (saved === "rtl" || saved === "ltr") setDir(saved);
  }, []);

  useEffect(() => {
    document.documentElement.dir = dir;
    document.documentElement.lang = dir === "rtl" ? "ar" : "en";
    localStorage.setItem(DIR_KEY, dir);
  }, [dir]);

  return (
    <div
      dir={dir}
      className="font-body relative flex min-h-screen flex-col overflow-x-clip bg-[#080A09] text-[#F8FAFC] antialiased"
    >
      <GlobalStyles />

      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-0 bg-[radial-gradient(60%_45%_at_50%_0%,rgba(30,58,138,0.10),transparent_70%),radial-gradient(50%_40%_at_50%_100%,rgba(59,130,246,0.08),transparent_70%)]"
      />

      {header}

      <main className="relative mx-auto min-h-[65vh] w-full max-w-7xl flex-1 px-4 py-14 text-start sm:px-6 lg:px-8">
        {children}
      </main>

      <TelemetryWave />
      <Footer />

      <DirectionSwitcher dir={dir} setDir={setDir} />
    </div>
  );
}
