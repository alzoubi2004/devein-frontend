"use client";

/**
 * ProfileForm: interactive profile UI, rendered inside the DEVE layout shell
 * (GlobalStyles, sticky Header, TelemetryWave, Footer) shared with HomeForm.
 *
 * Mutation contract (Route Handler: POST /api/profile/update)
 * Request body (JSON), only changed fields are sent:
 *   { firstName?, lastName?, email?, username?, currentPassword?, newPassword? }
 * Response:
 *   200 { ok: true, user: ProfileUser }
 *   4xx { ok: false, message?: string, errors?: { [field]: string } }
 *     - 401 -> client redirects to /login
 *     - 409 -> put the "already taken" text in errors.username / errors.email
 *     - wrong current password -> errors.currentPassword
 *
 * Logout contract (POST /api/auth/logout): on success the client removes
 * `authToken` from localStorage and redirects to /login. The header dropdown
 * and the card's logout button share the same handler.
 */
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  ChangeEvent,
  FormEvent,
  InputHTMLAttributes,
  PointerEvent,
  ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AtSign,
  Check,
  ChevronDown,
  Circle,
  CircleUserRound,
  Crown,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  RotateCcw,
  Star,
  TriangleAlert,
  UserRound,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

/* -------------------------------------------------------------------------- */
/*  Types                                                                      */
/* -------------------------------------------------------------------------- */

export type Membership = "free" | "vip";

export interface ProfileUser {
  firstName: string;
  lastName: string;
  email: string;
  username: string;
}

interface ProfileFormProps {
  initialUser: ProfileUser;
  membership: Membership;
}

type Direction = "ltr" | "rtl";

interface AuthUser {
  name: string;
  isVip: boolean;
}

type FieldKey =
  | "firstName"
  | "lastName"
  | "email"
  | "username"
  | "currentPassword"
  | "newPassword"
  | "confirmPassword";

type FieldErrors = Partial<Record<FieldKey, string>>;

interface UpdateProfileResponse {
  ok: boolean;
  user?: ProfileUser;
  errors?: FieldErrors;
  message?: string;
}

interface Banner {
  type: "success" | "error";
  text: string;
}

/* -------------------------------------------------------------------------- */
/*  Validation                                                                 */
/* -------------------------------------------------------------------------- */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_RE = /^[A-Za-z0-9._-]{3,60}$/;

interface PasswordRule {
  id: string;
  label: string;
  test: (value: string) => boolean;
}

const PASSWORD_RULES: readonly PasswordRule[] = [
  { id: "length", label: "At least 8 characters", test: (v) => v.length >= 8 },
  { id: "lower", label: "One lowercase letter", test: (v) => /[a-z]/.test(v) },
  { id: "upper", label: "One uppercase letter", test: (v) => /[A-Z]/.test(v) },
  { id: "number", label: "One number", test: (v) => /\d/.test(v) },
  {
    id: "symbol",
    label: "One symbol",
    test: (v) => /[^A-Za-z0-9]/.test(v),
  },
];

const ALL_TOUCHED: Record<FieldKey, boolean> = {
  firstName: true,
  lastName: true,
  email: true,
  username: true,
  currentPassword: true,
  newPassword: true,
  confirmPassword: true,
};

const EMPTY_PASSWORDS = { current: "", next: "", confirm: "" };

/* -------------------------------------------------------------------------- */
/*  Shared constants (same keys as HomeForm)                                   */
/* -------------------------------------------------------------------------- */

const AUTH_KEY = "authToken";
const DIR_KEY = "deveDir";

/* -------------------------------------------------------------------------- */
/*  Global styles: fonts + font utilities + focus ring                         */
/*  Inter = every UI label / nav / button / body.                              */
/*  Nunito is kept ONLY for the logo wordmark.                                 */
/* -------------------------------------------------------------------------- */

const GlobalStyles = () => (
  <style>{`
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Nunito:wght@800;900&family=Playfair+Display:wght@500;600;700&display=swap');
    .font-display { font-family: 'Playfair Display', Georgia, serif; }
    .font-body { font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif; }
    .font-logo { font-family: 'Nunito', 'Varela Round', system-ui, sans-serif; }
    .deve-focus:focus-visible { outline: 1.5px solid #3B82F6; outline-offset: 3px; }
  `}</style>
);

/* -------------------------------------------------------------------------- */
/*  <DeveLogo /> — inline SVG, 4 quadrants (top-right = royal blue)            */
/*  Star is vertically elongated (48 x 68 viewBox).                            */
/*  Hover: ONLY the blue quadrant + "DEVE" text glow smoothly.                 */
/* -------------------------------------------------------------------------- */

const blueHoverGlow =
  "transition-[filter] duration-300 ease-out group-hover:[filter:drop-shadow(0_0_5px_rgba(59,130,246,0.6))_drop-shadow(0_0_11px_rgba(29,78,216,0.32))]";

function DeveLogo({ className = "" }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <span
      className={`group inline-flex items-center gap-2 sm:gap-2.5 ${className}`}
    >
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

/* -------------------------------------------------------------------------- */
/*  <Header /> + profile dropdown                                              */
/* -------------------------------------------------------------------------- */

const uiLabel = "font-body font-semibold uppercase tracking-[0.06em]";

function ProfileMenu({
  user,
  onLogout,
  logoutDisabled,
  loggingOut,
}: {
  user: AuthUser;
  onLogout: () => void;
  logoutDisabled: boolean;
  loggingOut: boolean;
}) {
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
          <CircleUserRound
            className="h-4 w-4 text-[#94A3B8]"
            aria-hidden="true"
          />
          {user.isVip && (
            <span
              className="absolute -end-0.5 -top-0.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-[#E59A3C] shadow-[0_0_10px_2px_rgba(229,154,60,0.55)]"
              title="VIP"
            >
              <Crown className="h-2 w-2 text-[#080A09]" aria-hidden="true" />
            </span>
          )}
        </span>
        <span className="max-w-[5.5rem] truncate sm:max-w-[10rem]">
          {user.name}
        </span>
        {user.isVip && (
          <span className="hidden rounded border border-[#E59A3C]/50 px-1 py-px text-[0.55rem] text-[#E59A3C] sm:inline">
            VIP
          </span>
        )}
        <ChevronDown
          className={`h-3.5 w-3.5 text-[#94A3B8] transition-transform ${
            open ? "rotate-180" : ""
          }`}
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
            <CircleUserRound
              className="h-4 w-4 text-[#94A3B8]"
              aria-hidden="true"
            />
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
            onClick={() => {
              setOpen(false);
              onLogout();
            }}
            disabled={logoutDisabled}
            aria-busy={loggingOut}
            className={`${itemBase} text-[#EF4444] hover:bg-[#EF4444]/10 disabled:cursor-not-allowed disabled:opacity-50`}
          >
            {loggingOut ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <LogOut className="h-4 w-4" aria-hidden="true" />
            )}
            {loggingOut ? "Logging out…" : "Logout"}
          </button>
        </div>
      )}
    </div>
  );
}

function Header({
  user,
  onLogout,
  logoutDisabled,
  loggingOut,
}: {
  user: AuthUser;
  onLogout: () => void;
  logoutDisabled: boolean;
  loggingOut: boolean;
}) {
  const pathname = usePathname();
  const isHome = pathname === "/";

  // Smart logo navigation: on "/" go to About, anywhere else go Home.
  const logoHref = isHome ? "/about" : "/";
  const logoTitle = isHome ? "Go to About Us" : "Go to Homepage";

  return (
    <header className="sticky top-0 z-50 w-full border-b border-slate-800/60 bg-[#080A09]/80 backdrop-blur-xl">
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
          <ProfileMenu
            user={user}
            onLogout={onLogout}
            logoutDisabled={logoutDisabled}
            loggingOut={loggingOut}
          />
        </div>
      </div>
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/*  <TelemetryWave />                                                          */
/* -------------------------------------------------------------------------- */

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
      .map(
        ([px, py], i) => `${i === 0 ? "M" : "L"}${px.toFixed(1)} ${py.toFixed(2)}`,
      )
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
    <div className="relative z-10 w-full overflow-hidden" aria-hidden="true">
      <svg
        viewBox={`0 0 ${GRAPH_VIEW_W} 64`}
        preserveAspectRatio="none"
        className="block h-12 w-full sm:h-16 lg:h-20"
        style={{ filter: "drop-shadow(0 0 4px rgba(59,130,246,0.45))" }}
      >
        <defs>
          {/* Edge fade lives on a mask that does NOT move, so the fade stays put while the graph scrolls */}
          <linearGradient
            id={`${gid}-fade`}
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1="0"
            x2={GRAPH_VIEW_W}
            y2="0"
          >
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.2" stopColor="#fff" stopOpacity="0.55" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="1" />
            <stop offset="0.8" stopColor="#fff" stopOpacity="0.55" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <mask
            id={`${gid}-mask`}
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width={GRAPH_VIEW_W}
            height="64"
          >
            <rect
              x="0"
              y="0"
              width={GRAPH_VIEW_W}
              height="64"
              fill={`url(#${gid}-fade)`}
            />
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

/* -------------------------------------------------------------------------- */
/*  <Footer />                                                                 */
/* -------------------------------------------------------------------------- */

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
    <footer className="relative z-10 w-full border-t border-slate-800/60 bg-[#060807]">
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
                <svg
                  viewBox="0 0 24 24"
                  className="h-4 w-4 fill-current"
                  aria-hidden="true"
                >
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

/* -------------------------------------------------------------------------- */
/*  Spotlight hook (same effect as the Register card)                          */
/* -------------------------------------------------------------------------- */

function useSpotlight() {
  const cardRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);

  const onPointerMove = useCallback((event: PointerEvent<HTMLDivElement>) => {
    const card = cardRef.current;
    const glow = glowRef.current;
    if (!card || !glow) return;

    const rect = card.getBoundingClientRect();
    glow.style.setProperty("--mx", `${event.clientX - rect.left}px`);
    glow.style.setProperty("--my", `${event.clientY - rect.top}px`);
    glow.style.opacity = "1";
  }, []);

  const onPointerLeave = useCallback(() => {
    if (glowRef.current) glowRef.current.style.opacity = "0";
  }, []);

  return { cardRef, glowRef, onPointerMove, onPointerLeave };
}

/* -------------------------------------------------------------------------- */
/*  Small presentational pieces                                                */
/* -------------------------------------------------------------------------- */

const INPUT_BASE =
  "w-full rounded-xl border bg-white/[0.04] py-3 ps-11 text-sm text-[#F8FAFC] outline-none transition placeholder:text-[#94A3B8]/60 focus:ring-4 disabled:cursor-not-allowed disabled:opacity-60";
const INPUT_OK =
  "border-slate-800/80 focus:border-[#3B82F6]/60 focus:ring-[#3B82F6]/20";
const INPUT_ERROR =
  "border-[#EF4444]/50 focus:border-[#EF4444]/60 focus:ring-[#EF4444]/15";

type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id"> & {
  label: string;
  icon: LucideIcon;
  error?: string;
  hint?: ReactNode;
  trailing?: ReactNode;
};

function TextField({
  label,
  icon: Icon,
  error,
  hint,
  trailing,
  className,
  ...inputProps
}: TextFieldProps) {
  const id = useId();
  const messageId = `${id}-message`;
  const hasMessage = Boolean(error || hint);

  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1.5 block text-sm font-medium text-[#F8FAFC]"
      >
        {label}
      </label>
      <div className="group/field relative">
        <Icon
          aria-hidden="true"
          className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8] transition-colors group-focus-within/field:text-[#3B82F6]"
        />
        <input
          id={id}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={hasMessage ? messageId : undefined}
          className={`${INPUT_BASE} ${trailing ? "pe-12" : "pe-4"} ${
            error ? INPUT_ERROR : INPUT_OK
          } ${className ?? ""}`}
          {...inputProps}
        />
        {trailing ? (
          <div className="absolute end-2 top-1/2 -translate-y-1/2">
            {trailing}
          </div>
        ) : null}
      </div>
      {hasMessage ? (
        <p
          id={messageId}
          aria-live="polite"
          className={`mt-1.5 flex items-start gap-1.5 text-xs leading-relaxed ${
            error ? "text-red-300" : "text-[#94A3B8]"
          }`}
        >
          {error ? (
            <TriangleAlert
              aria-hidden="true"
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
            />
          ) : null}
          <span>{error ?? hint}</span>
        </p>
      ) : null}
    </div>
  );
}

function PasswordField(
  props: Omit<TextFieldProps, "type" | "trailing" | "icon">,
) {
  const [visible, setVisible] = useState(false);

  return (
    <TextField
      {...props}
      icon={Lock}
      type={visible ? "text" : "password"}
      trailing={
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#94A3B8] transition hover:bg-white/5 hover:text-[#F8FAFC] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B82F6]/25"
        >
          {visible ? (
            <EyeOff aria-hidden="true" className="h-4 w-4" />
          ) : (
            <Eye aria-hidden="true" className="h-4 w-4" />
          )}
        </button>
      }
    />
  );
}

function PasswordStrength({ value }: { value: string }) {
  const results = PASSWORD_RULES.map((rule) => ({
    ...rule,
    met: rule.test(value),
  }));
  const score = results.filter((rule) => rule.met).length;

  const tone =
    score <= 2
      ? { label: "Weak", bar: "bg-red-400", text: "text-red-300" }
      : score === 3
        ? { label: "Fair", bar: "bg-amber-400", text: "text-amber-300" }
        : score === 4
          ? { label: "Good", bar: "bg-[#3B82F6]", text: "text-blue-300" }
          : {
              label: "Strong",
              bar: "bg-emerald-400",
              text: "text-emerald-300",
            };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <div className="flex flex-1 gap-1.5" aria-hidden="true">
          {PASSWORD_RULES.map((rule, index) => (
            <span
              key={rule.id}
              className={`h-1 flex-1 rounded-full transition-colors duration-300 ${
                value && index < score ? tone.bar : "bg-slate-800"
              }`}
            />
          ))}
        </div>
        <span
          aria-live="polite"
          className={`w-14 text-end text-xs font-medium ${
            value ? tone.text : "text-[#94A3B8]"
          }`}
        >
          {value ? tone.label : "Not set"}
        </span>
      </div>
      <ul className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
        {results.map((rule) => (
          <li
            key={rule.id}
            className={`flex items-center gap-2 text-xs transition-colors ${
              rule.met ? "text-emerald-300" : "text-[#94A3B8]"
            }`}
          >
            {rule.met ? (
              <Check aria-hidden="true" className="h-3.5 w-3.5" />
            ) : (
              <Circle aria-hidden="true" className="h-3 w-3" />
            )}
            <span>
              {rule.label}
              <span className="sr-only">
                {rule.met ? " (met)" : " (not met)"}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MembershipBadge({ membership }: { membership: Membership }) {
  if (membership === "vip") {
    return (
      <div
        aria-label="Membership: VIP Member"
        className="inline-flex items-center gap-3 self-start rounded-2xl border border-[#E59A3C]/40 bg-[#E59A3C]/10 px-4 py-2.5 shadow-[0_0_32px_-10px_rgba(229,154,60,0.6)]"
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E59A3C]/15 text-[#E59A3C] shadow-[0_0_14px_-2px_rgba(229,154,60,0.55)] ring-1 ring-[#E59A3C]/35">
          <Crown aria-hidden="true" className="h-[18px] w-[18px]" />
        </span>
        <span className="leading-tight">
          <span className="block text-sm font-semibold text-[#E59A3C]">
            VIP Member
          </span>
          <span className="block text-xs text-[#94A3B8]">
            Premium access is active
          </span>
        </span>
      </div>
    );
  }

  return (
    <div
      aria-label="Membership: Free Member"
      className="inline-flex items-center gap-3 self-start rounded-2xl border border-slate-800/80 bg-white/[0.03] px-4 py-2.5"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-[#94A3B8] ring-1 ring-slate-700/70">
        <Star aria-hidden="true" className="h-[18px] w-[18px]" />
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-semibold text-[#F8FAFC]">
          Free Member
        </span>
        <span className="block text-xs text-[#94A3B8]">Your current plan</span>
      </span>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Main component                                                             */
/* -------------------------------------------------------------------------- */

export default function ProfileForm({
  initialUser,
  membership,
}: ProfileFormProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const passwordPanelId = useId();
  const { cardRef, glowRef, onPointerMove, onPointerLeave } = useSpotlight();

  const [dir, setDir] = useState<Direction>("ltr");
  const [saved, setSaved] = useState<ProfileUser>(initialUser);
  const [values, setValues] = useState<ProfileUser>(initialUser);
  const [passwords, setPasswords] = useState(EMPTY_PASSWORDS);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>(
    {},
  );
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [banner, setBanner] = useState<Banner | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  /* ---------------------------- derived state ----------------------------- */

  const trimmed = useMemo<ProfileUser>(
    () => ({
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
      email: values.email.trim(),
      username: values.username.trim(),
    }),
    [values],
  );

  const changedProfile = useMemo(() => {
    const diff: Partial<ProfileUser> = {};
    (Object.keys(trimmed) as Array<keyof ProfileUser>).forEach((key) => {
      if (trimmed[key] !== saved[key]) diff[key] = trimmed[key];
    });
    return diff;
  }, [trimmed, saved]);

  // A password change is requested once a NEW password is being typed.
  const wantsPasswordChange = Boolean(passwords.next || passwords.confirm);
  const emailChanged = trimmed.email !== saved.email;
  // Email and password changes must be confirmed with the current password.
  // The server re-verifies it against WordPress before applying anything.
  const needsCurrentPassword = wantsPasswordChange || emailChanged;
  const isDirty =
    Object.keys(changedProfile).length > 0 || wantsPasswordChange;
  const usernameChanged = trimmed.username !== saved.username;

  // Live header identity: follows the last *saved* profile, so the header
  // updates the moment a save succeeds (no reload needed).
  const headerUser = useMemo<AuthUser>(() => {
    const full = [saved.firstName, saved.lastName].filter(Boolean).join(" ");
    return {
      name: full || saved.username || "Member",
      isVip: membership === "vip",
    };
  }, [saved.firstName, saved.lastName, saved.username, membership]);

  const errors = useMemo<FieldErrors>(() => {
    const next: FieldErrors = {};

    if (trimmed.firstName.length > 60) {
      next.firstName = "First name must be 60 characters or fewer.";
    }
    if (trimmed.lastName.length > 60) {
      next.lastName = "Last name must be 60 characters or fewer.";
    }

    if (!trimmed.email) {
      next.email = "Enter your email address.";
    } else if (!EMAIL_RE.test(trimmed.email)) {
      next.email = "Enter a valid email address.";
    }

    if (!trimmed.username) {
      next.username = "Choose a username.";
    } else if (!USERNAME_RE.test(trimmed.username)) {
      next.username =
        "Use 3 to 60 letters, numbers, dots, dashes or underscores.";
    }

    if (needsCurrentPassword && !passwords.current) {
      next.currentPassword = wantsPasswordChange
        ? "Enter your current password to confirm this change."
        : "Enter your current password to confirm your new email.";
    }

    if (wantsPasswordChange) {
      if (!PASSWORD_RULES.every((rule) => rule.test(passwords.next))) {
        next.newPassword = "Your new password doesn't meet every requirement yet.";
      } else if (passwords.next === passwords.current) {
        next.newPassword = "Choose a password different from your current one.";
      }
      if (!passwords.confirm) {
        next.confirmPassword = "Confirm your new password.";
      } else if (passwords.confirm !== passwords.next) {
        next.confirmPassword = "Passwords don't match.";
      }
    }

    return next;
  }, [trimmed, passwords, wantsPasswordChange, needsCurrentPassword]);

  const errorFor = (key: FieldKey): string | undefined =>
    serverErrors[key] ?? (touched[key] ? errors[key] : undefined);

  /* ------------------------------- effects -------------------------------- */

  // Direction: read what the other pages stored so navigation stays consistent.
  useEffect(() => {
    try {
      const stored = localStorage.getItem(DIR_KEY);
      if (stored === "rtl" || stored === "ltr") setDir(stored);
    } catch {
      /* storage unavailable: keep the LTR default */
    }
  }, []);

  useEffect(() => {
    document.documentElement.dir = dir;
    document.documentElement.lang = dir === "rtl" ? "ar" : "en";
  }, [dir]);

  useEffect(() => {
    if (banner?.type !== "success") return;
    const timer = window.setTimeout(() => setBanner(null), 5000);
    return () => window.clearTimeout(timer);
  }, [banner]);

  /* ------------------------------- handlers ------------------------------- */

  const clearServerError = (key: FieldKey) =>
    setServerErrors((prev) => {
      if (!prev[key]) return prev;
      const { [key]: _removed, ...rest } = prev;
      return rest;
    });

  const markTouched = (key: FieldKey) =>
    setTouched((prev) => (prev[key] ? prev : { ...prev, [key]: true }));

  const handleProfileChange =
    (key: keyof ProfileUser) => (event: ChangeEvent<HTMLInputElement>) => {
      const { value } = event.target;
      setValues((prev) => ({ ...prev, [key]: value }));
      clearServerError(key as FieldKey);
      setBanner(null);
    };

  const handlePasswordChange =
    (key: keyof typeof EMPTY_PASSWORDS, field: FieldKey) =>
    (event: ChangeEvent<HTMLInputElement>) => {
      const { value } = event.target;
      setPasswords((prev) => ({ ...prev, [key]: value }));
      clearServerError(field);
      setBanner(null);
    };

  const resetPasswordSection = () => {
    setPasswordOpen(false);
    setPasswords(EMPTY_PASSWORDS);
    setTouched((prev) => ({
      ...prev,
      currentPassword: false,
      newPassword: false,
      confirmPassword: false,
    }));
    setServerErrors((prev) => {
      const {
        currentPassword: _a,
        newPassword: _b,
        confirmPassword: _c,
        ...rest
      } = prev;
      return rest;
    });
  };

  const togglePasswordSection = () => {
    if (passwordOpen) {
      resetPasswordSection();
    } else {
      setPasswordOpen(true);
    }
  };

  const handleReset = () => {
    setValues(saved);
    resetPasswordSection();
    setTouched({});
    setServerErrors({});
    setBanner(null);
  };

  const focusFirstInvalid = () =>
    window.requestAnimationFrame(() => {
      formRef.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus();
    });

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaving || !isDirty) return;

    if (Object.keys(errors).length > 0) {
      setTouched(ALL_TOUCHED);
      setBanner({
        type: "error",
        text: "Check the highlighted fields and try again.",
      });
      focusFirstInvalid();
      return;
    }

    setIsSaving(true);
    setBanner(null);
    setServerErrors({});

    try {
      const payload = {
        ...changedProfile,
        ...(needsCurrentPassword ? { currentPassword: passwords.current } : {}),
        ...(wantsPasswordChange ? { newPassword: passwords.next } : {}),
      };

      const response = await fetch("/api/profile/update", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (response.status === 401) {
        router.replace("/login");
        return;
      }

      const data = (await response
        .json()
        .catch(() => null)) as UpdateProfileResponse | null;

      if (!response.ok || !data?.ok) {
        setServerErrors(data?.errors ?? {});
        setBanner({
          type: "error",
          text:
            data?.message ??
            (response.status === 429
              ? "Too many attempts. Wait a few minutes and try again."
              : "We couldn't save your changes. Try again."),
        });
        focusFirstInvalid();
        return;
      }

      const next: ProfileUser = data.user ?? { ...saved, ...changedProfile };
      setSaved(next);
      setValues(next);
      resetPasswordSection();
      setTouched({});
      setBanner({ type: "success", text: "Your changes have been saved." });
      router.refresh();
    } catch {
      setBanner({
        type: "error",
        text: "Network error. Check your connection and try again.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Single logout path, shared by the header dropdown and the card button.
  const handleLogout = async () => {
    if (isLoggingOut || isSaving) return;

    setIsLoggingOut(true);
    setBanner(null);

    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("Logout failed");

      try {
        localStorage.removeItem(AUTH_KEY);
      } catch {
        /* storage unavailable: the server session is already closed */
      }

      router.replace("/login");
      router.refresh();
    } catch {
      setBanner({
        type: "error",
        text: "We couldn't log you out. Try again.",
      });
      setIsLoggingOut(false);
    }
  };

  /* -------------------------------- render -------------------------------- */

  return (
    <div
      dir={dir}
      className="relative isolate flex min-h-screen w-full flex-col overflow-x-clip bg-[#080A09] font-body text-[#F8FAFC] antialiased"
    >
      <GlobalStyles />

      {/* Ambient background glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(60%_45%_at_50%_0%,rgba(30,58,138,0.10),transparent_70%),radial-gradient(50%_40%_at_50%_100%,rgba(59,130,246,0.08),transparent_70%)]"
      />

      <Header
        user={headerUser}
        onLogout={handleLogout}
        logoutDisabled={isLoggingOut || isSaving}
        loggingOut={isLoggingOut}
      />

      <main className="relative z-10 mx-auto w-full max-w-2xl flex-1 px-4 py-12 sm:px-6">
        <div
          ref={cardRef}
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
          className="relative overflow-hidden rounded-2xl border border-slate-800/80 bg-[#0B0F0D]/75 p-6 text-start shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-10"
        >
          {/* Mouse spotlight */}
          <div
            ref={glowRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300"
            style={{
              background:
                "radial-gradient(520px circle at var(--mx, 50%) var(--my, 50%), rgba(59,130,246,0.12), transparent 60%)",
            }}
          />

          <div className="relative z-10">
            {/* Header */}
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-4">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-slate-700/70 bg-slate-900 text-[#3B82F6]">
                  <CircleUserRound aria-hidden="true" className="h-7 w-7" />
                </div>
                <div className="min-w-0">
                  <h1 className="font-body text-xl font-semibold tracking-tight text-[#F8FAFC]">
                    Your profile
                  </h1>
                  <p className="truncate text-sm text-[#94A3B8]">
                    Signed in as {saved.username}
                  </p>
                </div>
              </div>
              <MembershipBadge membership={membership} />
            </div>

            <form
              ref={formRef}
              onSubmit={handleSubmit}
              noValidate
              className="mt-8 space-y-5"
            >
              <div className="grid gap-5 sm:grid-cols-2">
                <TextField
                  label="First name"
                  name="firstName"
                  icon={UserRound}
                  autoComplete="given-name"
                  value={values.firstName}
                  onChange={handleProfileChange("firstName")}
                  onBlur={() => markTouched("firstName")}
                  error={errorFor("firstName")}
                  disabled={isSaving}
                />
                <TextField
                  label="Last name"
                  name="lastName"
                  icon={UserRound}
                  autoComplete="family-name"
                  value={values.lastName}
                  onChange={handleProfileChange("lastName")}
                  onBlur={() => markTouched("lastName")}
                  error={errorFor("lastName")}
                  disabled={isSaving}
                />
              </div>

              <TextField
                label="Email"
                name="email"
                type="email"
                icon={Mail}
                autoComplete="email"
                inputMode="email"
                value={values.email}
                onChange={handleProfileChange("email")}
                onBlur={() => markTouched("email")}
                error={errorFor("email")}
                disabled={isSaving}
              />

              {/* Changing the email must be confirmed with the current password.
                  When the "Change password" panel is open it provides this field. */}
              {emailChanged && !passwordOpen ? (
                <PasswordField
                  label="Current password"
                  name="currentPasswordConfirm"
                  autoComplete="current-password"
                  value={passwords.current}
                  onChange={handlePasswordChange("current", "currentPassword")}
                  onBlur={() => markTouched("currentPassword")}
                  error={errorFor("currentPassword")}
                  hint="Required to confirm your new email address."
                  disabled={isSaving}
                />
              ) : null}

              <TextField
                label="Username"
                name="username"
                icon={AtSign}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={values.username}
                onChange={handleProfileChange("username")}
                onBlur={() => markTouched("username")}
                error={errorFor("username")}
                hint={
                  usernameChanged
                    ? "You'll sign in with this new username from now on."
                    : "3 to 60 characters: letters, numbers, dots, dashes, underscores."
                }
                disabled={isSaving}
              />

              {/* Password (collapsible) */}
              <section className="rounded-2xl border border-slate-800/80 bg-white/[0.03]">
                <button
                  type="button"
                  onClick={togglePasswordSection}
                  aria-expanded={passwordOpen}
                  aria-controls={passwordPanelId}
                  disabled={isSaving}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3.5 text-start transition hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B82F6]/25 disabled:cursor-not-allowed"
                >
                  <span className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-[#94A3B8] ring-1 ring-slate-700/70">
                      <KeyRound aria-hidden="true" className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block text-sm font-medium text-[#F8FAFC]">
                        Change password
                      </span>
                      <span className="block text-xs text-[#94A3B8]">
                        Leave this closed to keep your current password.
                      </span>
                    </span>
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`h-4 w-4 shrink-0 text-[#94A3B8] transition-transform duration-300 ${
                      passwordOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                <div
                  id={passwordPanelId}
                  className={`grid transition-[grid-template-rows,opacity,visibility] duration-300 ease-out ${
                    passwordOpen
                      ? "visible grid-rows-[1fr] opacity-100"
                      : "invisible grid-rows-[0fr] opacity-0"
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="space-y-5 px-4 pb-5 pt-2">
                      <PasswordField
                        label="Current password"
                        name="currentPassword"
                        autoComplete="current-password"
                        value={passwords.current}
                        onChange={handlePasswordChange(
                          "current",
                          "currentPassword",
                        )}
                        onBlur={() => markTouched("currentPassword")}
                        error={errorFor("currentPassword")}
                        disabled={isSaving}
                      />
                      <PasswordField
                        label="New password"
                        name="newPassword"
                        autoComplete="new-password"
                        value={passwords.next}
                        onChange={handlePasswordChange("next", "newPassword")}
                        onBlur={() => markTouched("newPassword")}
                        error={errorFor("newPassword")}
                        disabled={isSaving}
                      />
                      <PasswordStrength value={passwords.next} />
                      <PasswordField
                        label="Confirm new password"
                        name="confirmPassword"
                        autoComplete="new-password"
                        value={passwords.confirm}
                        onChange={handlePasswordChange(
                          "confirm",
                          "confirmPassword",
                        )}
                        onBlur={() => markTouched("confirmPassword")}
                        error={errorFor("confirmPassword")}
                        disabled={isSaving}
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* Status banner */}
              {banner ? (
                <div
                  role={banner.type === "error" ? "alert" : "status"}
                  className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${
                    banner.type === "error"
                      ? "border-[#EF4444]/30 bg-[#EF4444]/10 text-red-200"
                      : "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
                  }`}
                >
                  {banner.type === "error" ? (
                    <TriangleAlert
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0"
                    />
                  ) : (
                    <Check
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0"
                    />
                  )}
                  <span>{banner.text}</span>
                </div>
              ) : null}

              {/* Actions */}
              <div className="flex flex-col-reverse gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
                {isDirty ? (
                  <button
                    type="button"
                    onClick={handleReset}
                    disabled={isSaving}
                    className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm text-[#94A3B8] transition hover:bg-white/5 hover:text-[#F8FAFC] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B82F6]/25 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <RotateCcw aria-hidden="true" className="h-4 w-4" />
                    Discard changes
                  </button>
                ) : (
                  <span aria-hidden="true" />
                )}

                <button
                  type="submit"
                  disabled={!isDirty || isSaving}
                  aria-busy={isSaving}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-blue-500/50 bg-[#1D4ED8] px-6 py-3 text-sm font-semibold text-white shadow-[0_0_20px_-6px_rgba(59,130,246,0.9)] transition hover:bg-[#2563EB] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B82F6]/40 disabled:cursor-not-allowed disabled:border-slate-800/80 disabled:bg-white/10 disabled:text-[#94A3B8] disabled:shadow-none sm:w-auto sm:min-w-[11rem]"
                >
                  {isSaving ? (
                    <>
                      <Loader2
                        aria-hidden="true"
                        className="h-4 w-4 animate-spin"
                      />
                      Saving…
                    </>
                  ) : (
                    "Save Changes"
                  )}
                </button>
              </div>
            </form>

            {/* Log out */}
            <div className="mt-8 flex items-center justify-between gap-4 border-t border-slate-800/80 pt-6">
              <p className="text-xs text-[#94A3B8]">
                Done for now? Sign out of this device.
              </p>
              <button
                type="button"
                onClick={handleLogout}
                disabled={isLoggingOut || isSaving}
                aria-busy={isLoggingOut}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-800/80 bg-white/[0.03] px-4 py-2.5 text-sm font-medium text-[#F8FAFC] transition hover:border-[#EF4444]/40 hover:bg-[#EF4444]/10 hover:text-red-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#EF4444]/15 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isLoggingOut ? (
                  <>
                    <Loader2
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin"
                    />
                    Logging out…
                  </>
                ) : (
                  <>
                    <LogOut aria-hidden="true" className="h-4 w-4" />
                    Log out
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </main>

      <TelemetryWave />
      <Footer />
    </div>
  );
}
