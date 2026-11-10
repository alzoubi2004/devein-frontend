"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronDown,
  CircleUserRound,
  Crown,
  LogOut,
  Radio,
  SlidersHorizontal,
  X,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Types & Interfaces                                                 */
/* ------------------------------------------------------------------ */
type Direction = "ltr" | "rtl";
type UserTier = "guest" | "free" | "vip";

interface DecodedToken {
  firstName?: string;
  lastName?: string;
  username?: string;
  isVip?: boolean;
  [key: string]: unknown;
}

interface AuthUser {
  name: string;
  isVip: boolean;
}

interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

/* ------------------------------------------------------------------ */
/* Auth helpers (localStorage 'authToken' -> ready for WordPress JWT)  */
/* ------------------------------------------------------------------ */
const AUTH_KEY = "authToken";
const DIR_KEY = "deveDir";

// SECURITY (Phase 1): the real session lives in HttpOnly cookies, which this
// component cannot read. The localStorage "authToken" + dev switcher below is a
// design-time mock only, so it is compiled out of production builds. Trusting a
// client-writable value for the signed-in / VIP state is forbidden in production.
// Phase 2 replaces this with the server-side session in the shared layout.
const IS_DEV = process.env.NODE_ENV !== "production";

function decodeToken(token: string): DecodedToken {
  try {
    const part = token.split(".")[1];
    if (!part) return {};
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    return JSON.parse(jsonPayload);
  } catch {
    return {};
  }
}

function toUser(token: string | null): AuthUser | null {
  if (!token) return null;
  const p = decodeToken(token);
  const full = [p.firstName, p.lastName].filter(Boolean).join(" ");
  return { name: full || p.username || "Member", isVip: Boolean(p.isVip) };
}

function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState<boolean>(false);

  const refresh = useCallback(() => {
    if (IS_DEV) {
      setUser(toUser(localStorage.getItem(AUTH_KEY)));
    } else {
      // Production: never trust localStorage, and clean up any stale/forged value.
      try {
        localStorage.removeItem(AUTH_KEY);
      } catch {
        /* storage unavailable: nothing to clean */
      }
      setUser(null);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    refresh();
    const onStorage = (e: StorageEvent) => {
      if (e.key === AUTH_KEY || e.key === null) refresh();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [refresh]);

  return { user, ready, refresh };
}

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

/* ------------------------------------------------------------------ */
/* A. <DeveLogo /> — inline SVG, 4 quadrants (top-right = royal blue)  */
/*    Star is vertically elongated (48 x 68 viewBox).                  */
/*    Hover: ONLY the blue quadrant + "DEVE" text glow smoothly.       */
/* ------------------------------------------------------------------ */
const blueHoverGlow =
  "transition-[filter] duration-300 ease-out group-hover:[filter:drop-shadow(0_0_5px_rgba(59,130,246,0.6))_drop-shadow(0_0_11px_rgba(29,78,216,0.32))]";

function DeveLogo({ className = "" }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <span className={`group inline-flex items-center gap-2 sm:gap-2.5 ${className}`}>
      <svg
        viewBox="0 0 48 68"
        className="h-10 aspect-[48/68] shrink-0 overflow-visible sm:h-12"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${id}-blue`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#2563EB" />
            <stop offset="1" stopColor="#1D4ED8" />
          </linearGradient>
          <linearGradient id={`${id}-slate`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#64748B" />
            <stop offset="1" stopColor="#334155" />
          </linearGradient>
        </defs>
        <g fill={`url(#${id}-slate)`}>
          {/* top-left */}
          <path d="M22 40 V14 Q21.2 36 3 40 Z" />
          {/* bottom-left */}
          <path d="M22 44 V66 Q21.2 48 3 44 Z" />
          {/* bottom-right */}
          <path d="M26 44 V66 Q26.8 48 45 44 Z" />
        </g>
        {/* top-right (royal blue) — glows on hover */}
        <path
          d="M26 40 V2 Q26.9 36 45 40 Z"
          fill={`url(#${id}-blue)`}
          className={blueHoverGlow}
        />
      </svg>

      <span className="inline-flex flex-col leading-none">
        <span
          className={`font-logo text-xl font-black tracking-wide text-[#1D4ED8] sm:text-[1.7rem] ${blueHoverGlow}`}
        >
          DEVE
        </span>
        <span
          className="font-logo mt-0.5 flex w-0 min-w-full justify-between text-[0.5rem] font-extrabold text-[#64748B] sm:text-[0.58rem]"
          aria-label="Initiative"
        >
          {"Initiative".split("").map((c, i) => (
            <span key={i} aria-hidden="true">
              {c}
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* B. <Header /> + profile dropdown                                    */
/* ------------------------------------------------------------------ */
const uiLabel = "font-body font-semibold uppercase tracking-[0.06em]";

function ProfileMenu({ user }: { user: AuthUser }) {
  const [open, setOpen] = useState<boolean>(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const logout = async () => {
    // End the real session (HttpOnly cookies are cleared by the server).
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });
    } catch {
      /* fall through: reload anyway so the UI reflects the server state */
    }
    if (IS_DEV) localStorage.removeItem(AUTH_KEY);
    window.location.reload();
  };

  const itemBase = `${uiLabel} deve-focus flex w-full items-center gap-3 rounded-lg px-3 py-3 text-start text-[0.68rem] transition-colors`;

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`${uiLabel} deve-focus flex min-h-[40px] items-center gap-2 rounded-full border border-slate-700/70 bg-white/[0.03] py-1 pe-2.5 ps-1 text-[0.62rem] text-[#F8FAFC] backdrop-blur-md transition hover:border-blue-500/60 hover:shadow-[0_0_18px_-4px_rgba(59,130,246,0.6)] sm:pe-3 sm:text-[0.68rem] ${
          user.isVip ? "border-[#E59A3C]/40" : ""
        }`}
      >
        <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full border border-slate-700 bg-slate-900">
          <CircleUserRound className="h-4 w-4 text-[#94A3B8]" aria-hidden="true" />
          {user.isVip && (
            <span
              className="absolute -end-0.5 -top-0.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-[#E59A3C] shadow-[0_0_10px_2px_rgba(229,154,60,0.55)]"
              title="VIP"
            >
              <Crown className="h-2 w-2 text-[#080A09]" aria-hidden="true" />
            </span>
          )}
        </span>
        <span className="max-w-[5.5rem] truncate sm:max-w-[10rem]">{user.name}</span>
        {user.isVip && (
          <span className="hidden rounded border border-[#E59A3C]/50 px-1 py-px text-[0.55rem] text-[#E59A3C] sm:inline">
            VIP
          </span>
        )}
        <ChevronDown
          className={`h-3.5 w-3.5 text-[#94A3B8] transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute end-0 top-[calc(100%+0.5rem)] w-[min(15rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-slate-800/80 bg-[#0B0F0D]/85 p-1.5 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.8)] backdrop-blur-xl"
        >
          <Link
            href="/profile"
            role="menuitem"
            onClick={() => setOpen(false)}
            className={`${itemBase} text-[#F8FAFC] hover:bg-white/[0.05]`}
          >
            <CircleUserRound className="h-4 w-4 text-[#94A3B8]" aria-hidden="true" />
            Profile
          </Link>
          <a
            href="#"
            role="menuitem"
            className={`${itemBase} text-[#E59A3C] hover:bg-[#E59A3C]/10 hover:shadow-[0_0_20px_-8px_rgba(229,154,60,0.9)]`}
          >
            <Crown className="h-4 w-4" aria-hidden="true" />
            VIP Subscription
          </a>
          <div className="mx-2 my-1 h-px bg-slate-800/80" />
          <button
            type="button"
            role="menuitem"
            onClick={logout}
            className={`${itemBase} text-[#EF4444] hover:bg-[#EF4444]/10`}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Logout
          </button>
        </div>
      )}
    </div>
  );
}

function Header({ user, ready }: { user: AuthUser | null; ready: boolean }) {
  const pathname = usePathname();
  const isHome = pathname === "/";

  // Smart logo navigation: on "/" go to About, anywhere else go Home.
  const logoHref = isHome ? "/about" : "/";
  const logoTitle = isHome ? "Go to About Us" : "Go to Homepage";

  return (
    <header className="sticky top-0 z-50 border-b border-slate-800/60 bg-[#080A09]/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-2 px-3 sm:h-[4.5rem] sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center">
          <Link
            href={logoHref}
            title={logoTitle}
            aria-label={`DEVE Initiative — ${logoTitle}`}
            className="deve-focus rounded-md"
          >
            <DeveLogo />
          </Link>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          {!ready ? (
            <div className="h-10 w-28 animate-pulse rounded-full bg-white/[0.04]" aria-hidden="true" />
          ) : user ? (
            <ProfileMenu user={user} />
          ) : (
            <>
              <Link
                href="/login"
                className={`${uiLabel} deve-focus inline-flex min-h-[40px] items-center rounded-lg border border-slate-700/70 bg-white/[0.03] px-2.5 text-[0.62rem] text-[#F8FAFC] backdrop-blur-md transition hover:border-blue-500/60 hover:shadow-[0_0_18px_-4px_rgba(59,130,246,0.6)] sm:px-4 sm:text-[0.68rem]`}
              >
                Login
              </Link>
              <Link
                href="/register"
                className={`${uiLabel} deve-focus inline-flex min-h-[40px] items-center rounded-lg border border-blue-500/50 bg-[#1D4ED8] px-2.5 text-[0.62rem] text-white shadow-[0_0_20px_-6px_rgba(59,130,246,0.9)] transition hover:bg-[#2563EB] sm:px-4 sm:text-[0.68rem]`}
              >
                Register
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* C. Main placeholder                                                 */
/* ------------------------------------------------------------------ */
function Corner({ className }: { className: string }) {
  return <span aria-hidden="true" className={`absolute h-3 w-3 border-[#3B82F6]/60 ${className}`} />;
}

function MainPlaceholder() {
  return (
    <main className="mx-auto flex min-h-[65vh] w-full max-w-7xl items-center justify-center px-4 py-14 sm:px-6 lg:px-8">
      <section className="relative w-full max-w-2xl rounded-2xl border border-slate-800/80 bg-white/[0.025] p-6 text-start backdrop-blur-md sm:p-10">
        <Corner className="-start-px -top-px rounded-ss-2xl border-s border-t" />
        <Corner className="-end-px -top-px rounded-se-2xl border-e border-t" />
        <Corner className="-bottom-px -start-px rounded-es-2xl border-b border-s" />
        <Corner className="-bottom-px -end-px rounded-ee-2xl border-b border-e" />

        <div className={`${uiLabel} flex items-center gap-2 text-[0.65rem] text-[#94A3B8]`}>
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#3B82F6] opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#3B82F6]" />
          </span>
          Phase 1 · Layout shell online
        </div>

        <h1 className="font-display mt-5 text-3xl font-semibold leading-tight text-[#F8FAFC] sm:text-5xl">
          The platform shell is ready.
        </h1>
        <p className="font-body mt-4 max-w-prose text-sm leading-relaxed text-[#94A3B8] sm:text-base">
          Phase 2 (Search Bar + Latest 3 Articles &amp; VIP Lock System) will be injected here.
        </p>
      </section>
    </main>
  );
}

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
/* E. Floating Dev State Switcher (development only)                   */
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

function DevSwitcher({
  user,
  refresh,
  dir,
  setDir,
}: {
  user: AuthUser | null;
  refresh: () => void;
  dir: Direction;
  setDir: (d: Direction) => void;
}) {
  const [open, setOpen] = useState<boolean>(false);
  const tier: UserTier = !user ? "guest" : user.isVip ? "vip" : "free";

  const setTier = (t: UserTier) => {
    if (!IS_DEV) return; // the fake-session switcher never runs in production
    if (t === "guest") {
      localStorage.removeItem(AUTH_KEY);
    } else {
      localStorage.setItem(
        AUTH_KEY,
        `dev.${btoa(
          JSON.stringify({
            firstName: "Layla",
            lastName: "Hassan",
            username: "layla",
            isVip: t === "vip",
          })
        )}.sig`
      );
    }
    refresh();
  };

  return (
    <div className="fixed bottom-3 end-3 z-[60] sm:bottom-4 sm:end-4">
      {open ? (
        <div className="w-52 rounded-xl border border-slate-800/80 bg-[#0B0F0D]/90 p-3 backdrop-blur-xl">
          <div className="mb-3 flex items-center justify-between">
            <span className={`${uiLabel} flex items-center gap-1.5 text-[0.6rem] text-[#94A3B8]`}>
              <Radio className="h-3 w-3 text-[#3B82F6]" aria-hidden="true" /> Dev switcher
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Collapse dev switcher"
              className="deve-focus grid h-7 w-7 place-items-center rounded-md text-[#94A3B8] hover:text-[#F8FAFC]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          {IS_DEV ? (
            <>
              <p className={`${uiLabel} mb-1.5 text-[0.55rem] text-[#94A3B8]`}>User state</p>
              <Segment<UserTier>
                value={tier}
                onChange={setTier}
                options={[
                  { value: "guest", label: "Guest" },
                  { value: "free", label: "Logged-in (Free)" },
                  { value: "vip", label: "Logged-in (VIP)" },
                ]}
              />
            </>
          ) : null}
          <p className={`${uiLabel} mb-1.5 ${IS_DEV ? "mt-3" : ""} text-[0.55rem] text-[#94A3B8]`}>Direction</p>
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
          aria-label="Open dev switcher"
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
export default function DeveLayoutShell() {
  const { user, ready, refresh } = useAuth();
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

      <Header user={user} ready={ready} />

      <div className="relative flex-1">
        <MainPlaceholder />
      </div>

      <TelemetryWave />
      <Footer />

      <DevSwitcher user={user} refresh={refresh} dir={dir} setDir={setDir} />
    </div>
  );
}
